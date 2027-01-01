import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { PostgresSessionStore } from "./sessionStore.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const JAKARTA_DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar day (YYYY-MM-DD) in Asia/Jakarta (WIB, UTC+7). */
export function jakartaDay(now: Date): string {
  return JAKARTA_DAY_FORMAT.format(now);
}

/** Whole seconds remaining until 00:00:00 WIB of the next day (at least 1). */
export function secondsUntilJakartaMidnight(now: Date): number {
  const day = jakartaDay(now);
  const startOfDayMs = Date.parse(`${day}T00:00:00+07:00`);
  const nextMidnightMs = startOfDayMs + DAY_MS;
  return Math.max(1, Math.ceil((nextMidnightMs - now.getTime()) / 1000));
}

function parseIpv6Groups(ip: string): number[] | null {
  let work = ip.toLowerCase();
  const lastColon = work.lastIndexOf(":");
  if (lastColon !== -1 && work.slice(lastColon + 1).includes(".")) {
    const ipv4Part = work.slice(lastColon + 1);
    if (isIP(ipv4Part) !== 4) return null;
    const octets = ipv4Part.split(".").map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    work = `${work.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = work.split("::");
  if (halves.length > 2) return null;

  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(":");
    const nums: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      nums.push(Number.parseInt(token, 16));
    }
    return nums;
  };

  if (halves.length === 1) {
    const groups = parsePart(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parsePart(halves[0]);
  const right = parsePart(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function stripDecorations(rawIp: string): string {
  let value = rawIp.trim();
  if (!value) return "unknown";

  // Bracketed IPv6 with optional port: [2001:db8::1] or [2001:db8::1]:443
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end !== -1) value = value.slice(1, end);
  }

  // IPv6 zone identifier: fe80::1%eth0
  const percent = value.indexOf("%");
  if (percent !== -1) value = value.slice(0, percent);

  // IPv4 with port: 1.2.3.4:12345
  if (isIP(value) === 0) {
    const colon = value.indexOf(":");
    if (colon !== -1 && value.indexOf(":", colon + 1) === -1) {
      const host = value.slice(0, colon);
      const port = value.slice(colon + 1);
      if (isIP(host) === 4 && /^\d+$/.test(port)) {
        value = host;
      }
    }
  }

  return value || "unknown";
}

/**
 * Normalizes a client IP to its network bucket:
 * - IPv4 -> canonical IPv4 address
 * - IPv4-mapped IPv6 (e.g. ::ffff:1.2.3.4) -> that IPv4 address
 * - Other IPv6 -> its canonical /64 prefix
 */
export function normalizeNetwork(rawIp: string): string {
  const cleaned = stripDecorations(rawIp);
  const family = isIP(cleaned);

  if (family === 4) {
    return cleaned.split(".").map(Number).join(".");
  }

  if (family === 6) {
    const groups = parseIpv6Groups(cleaned);
    if (groups) {
      const isIpv4Mapped =
        groups[0] === 0 &&
        groups[1] === 0 &&
        groups[2] === 0 &&
        groups[3] === 0 &&
        groups[4] === 0 &&
        groups[5] === 0xffff;
      if (isIpv4Mapped) {
        return `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
      }
      const prefix = groups
        .slice(0, 4)
        .map((g) => g.toString(16).padStart(4, "0"))
        .join(":");
      return `${prefix}::/64`;
    }
  }

  return cleaned.toLowerCase();
}

/** HMAC-SHA256 of the Jakarta day and normalized network, keyed by a server-only secret. */
export function hashNetwork(day: string, rawIp: string, secret: string): string {
  const network = normalizeNetwork(rawIp);
  return createHmac("sha256", secret)
    .update(`daily_questions:v1:${day}:${network}`, "utf8")
    .digest("hex");
}

export interface DailyLimitCheckInput {
  day: string;
  rawIp: string;
  totalLimit: number;
  perNetworkLimit: number;
}

export type DailyLimitCheckResult =
  | { allowed: true; total: number; networkCount: number }
  | { allowed: false; reason: "total" | "network"; total: number; networkCount: number };

export interface DailyLimitStore {
  readonly configured: boolean;
  consume(input: DailyLimitCheckInput): Promise<DailyLimitCheckResult>;
  usedOnDay(day: string): Promise<number>;
}

export class PostgresDailyLimitStore implements DailyLimitStore {
  readonly configured: boolean;

  constructor(
    private readonly db: PostgresSessionStore,
    private readonly hmacSecret: string,
  ) {
    this.configured = db.configured && hmacSecret.trim().length > 0;
  }

  async consume({
    day,
    rawIp,
    totalLimit,
    perNetworkLimit,
  }: DailyLimitCheckInput): Promise<DailyLimitCheckResult> {
    const networkHash = hashNetwork(day, rawIp, this.hmacSecret);
    return this.db.withTransaction(async (client) => {
      // Serialize concurrent requests for the same calendar day so neither limit can be exceeded.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('daily_questions'), hashtext($1))",
        [day],
      );
      const current = await client.query<{ total: number; network_count: number }>(
        `SELECT
           COALESCE(SUM(count), 0)::int AS total,
           COALESCE(SUM(count) FILTER (WHERE network = $2), 0)::int AS network_count
         FROM daily_questions
         WHERE day = $1`,
        [day, networkHash],
      );
      const total = current.rows[0]?.total ?? 0;
      const networkCount = current.rows[0]?.network_count ?? 0;
      if (networkCount >= perNetworkLimit) {
        return { allowed: false, reason: "network", total, networkCount };
      }
      if (total >= totalLimit) {
        return { allowed: false, reason: "total", total, networkCount };
      }
      await client.query(
        `INSERT INTO daily_questions (day, network, count)
         VALUES ($1, $2, 1)
         ON CONFLICT (day, network) DO UPDATE
           SET count = daily_questions.count + 1`,
        [day, networkHash],
      );
      return { allowed: true, total: total + 1, networkCount: networkCount + 1 };
    });
  }

  async usedOnDay(day: string): Promise<number> {
    const { rows } = await this.db.runQuery<{ used: number }>(
      "SELECT COALESCE(SUM(count), 0)::int AS used FROM daily_questions WHERE day = $1",
      [day],
    );
    return rows[0]?.used ?? 0;
  }
}
