import { randomUUID } from "node:crypto";
import type pg from "pg";
import {
  DEFAULT_CHECK_EVERY_HOURS,
  DEFAULT_WATCH_DAYS,
  MAX_ACTIVE_WATCHES,
  type ProductCard,
  type Watch,
  type WatchProposal,
  type WatchStatus,
} from "../schemas.js";
import type { PostgresSessionStore } from "./sessionStore.js";

export type WatchRowStatus = "proposed" | "rejected" | WatchStatus;

export interface WatchRow {
  id: string;
  status: WatchRowStatus;
  device_id: string | null;
  session_id: string | null;
  product: ProductCard;
  start_price_idr: number;
  target_price_idr: number;
  last_price_idr: number | null;
  check_every_hours: number;
  days: 7 | 14 | 30;
  consecutive_failures: number;
  created_at: Date;
  expires_at: Date;
  approved_at: Date | null;
  last_checked_at: Date | null;
  next_check_at: Date | null;
  ends_at: Date | null;
  reached_at: Date | null;
  finished_at: Date | null;
  claim_until: Date | null;
  updated_at: Date;
}

export interface CreateProposalInput {
  sessionId: string | null;
  product: ProductCard;
  targetPriceIdr: number;
  now: Date;
}

export interface ApproveWatchInput {
  id: string;
  deviceId: string;
  targetPriceIdr?: number;
  days?: 7 | 14 | 30;
  now: Date;
}

export type ApproveWatchResult =
  | { kind: "not_found" }
  | { kind: "limit" }
  | { kind: "existing"; watch: WatchRow }
  | { kind: "approved"; watch: WatchRow };

export interface WatchCheckUpdate {
  status: WatchStatus;
  lastPriceIdr: number | null;
  lastCheckedAt: Date | null;
  nextCheckAt: Date | null;
  reachedAt: Date | null;
  finishedAt: Date | null;
  consecutiveFailures: number;
  now: Date;
}

export interface WatchStore {
  readonly configured: boolean;
  createProposal(input: CreateProposalInput): Promise<WatchRow>;
  approve(input: ApproveWatchInput): Promise<ApproveWatchResult>;
  reject(id: string, deviceId: string, now: Date): Promise<void>;
  listByDevice(deviceId: string): Promise<WatchRow[]>;
  listBySession(sessionId: string): Promise<WatchRow[]>;
  getForDevice(id: string, deviceId: string): Promise<WatchRow | null>;
  getById(id: string): Promise<WatchRow | null>;
  remove(id: string, deviceId: string): Promise<void>;
  claimDue(now: Date, limit?: number, claimMs?: number): Promise<WatchRow[]>;
  releaseClaim(id: string, now: Date): Promise<void>;
  applyCheckResult(id: string, update: WatchCheckUpdate): Promise<WatchRow | null>;
}

const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
const INITIAL_RETRY_MS = 60 * 60 * 1000;
const DEFAULT_CLAIM_MS = 2 * 60 * 1000;

const toJson = (value: unknown) => JSON.stringify(value).replaceAll("\\u0000", "");

interface RawWatchRow extends pg.QueryResultRow {
  id: string;
  status: WatchRowStatus;
  device_id: string | null;
  session_id: string | null;
  product: ProductCard;
  start_price_idr: string | number;
  target_price_idr: string | number;
  last_price_idr: string | number | null;
  check_every_hours: number;
  days: 7 | 14 | 30;
  consecutive_failures: number;
  created_at: Date;
  expires_at: Date;
  approved_at: Date | null;
  last_checked_at: Date | null;
  next_check_at: Date | null;
  ends_at: Date | null;
  reached_at: Date | null;
  finished_at: Date | null;
  claim_until: Date | null;
  updated_at: Date;
}

function mapRow(raw: RawWatchRow): WatchRow {
  return {
    id: raw.id,
    status: raw.status,
    device_id: raw.device_id,
    session_id: raw.session_id,
    product: raw.product,
    start_price_idr: Number(raw.start_price_idr),
    target_price_idr: Number(raw.target_price_idr),
    last_price_idr: raw.last_price_idr == null ? null : Number(raw.last_price_idr),
    check_every_hours: Number(raw.check_every_hours),
    days: Number(raw.days) as 7 | 14 | 30,
    consecutive_failures: Number(raw.consecutive_failures),
    created_at: new Date(raw.created_at),
    expires_at: new Date(raw.expires_at),
    approved_at: raw.approved_at ? new Date(raw.approved_at) : null,
    last_checked_at: raw.last_checked_at ? new Date(raw.last_checked_at) : null,
    next_check_at: raw.next_check_at ? new Date(raw.next_check_at) : null,
    ends_at: raw.ends_at ? new Date(raw.ends_at) : null,
    reached_at: raw.reached_at ? new Date(raw.reached_at) : null,
    finished_at: raw.finished_at ? new Date(raw.finished_at) : null,
    claim_until: raw.claim_until ? new Date(raw.claim_until) : null,
    updated_at: new Date(raw.updated_at),
  };
}

export function toProposal(row: WatchRow): WatchProposal {
  return {
    id: row.id,
    type: "price_watch",
    product: row.product,
    target_price_idr: row.target_price_idr,
    check_every_hours: row.check_every_hours,
    days: row.days,
    expires_at: row.expires_at.toISOString(),
  };
}

export function toWatch(row: WatchRow): Watch {
  if (row.status === "proposed" || row.status === "rejected" || !row.approved_at || !row.ends_at) {
    throw new Error(`Watch ${row.id} is not in a visible state (${row.status})`);
  }
  return {
    id: row.id,
    status: row.status,
    product: row.product,
    start_price_idr: row.start_price_idr,
    target_price_idr: row.target_price_idr,
    last_price_idr: row.last_price_idr,
    check_every_hours: row.check_every_hours,
    approved_at: row.approved_at.toISOString(),
    last_checked_at: row.last_checked_at?.toISOString() ?? null,
    next_check_at: row.status === "active" ? (row.next_check_at?.toISOString() ?? null) : null,
    ends_at: row.ends_at.toISOString(),
    reached_at: row.reached_at?.toISOString() ?? null,
  };
}

export class PostgresWatchStore implements WatchStore {
  readonly configured: boolean;

  constructor(private readonly db: PostgresSessionStore) {
    this.configured = db.configured;
  }

  async createProposal({ sessionId, product, targetPriceIdr, now }: CreateProposalInput): Promise<WatchRow> {
    if (product.price_idr == null || product.price_idr <= 0) {
      throw new Error("Cannot create a price watch proposal without a known product price.");
    }
    const id = randomUUID();
    const expiresAt = new Date(now.getTime() + PROPOSAL_TTL_MS);
    const { rows } = await this.db.runQuery<RawWatchRow>(
      `INSERT INTO price_watches (
         id, status, session_id, product, start_price_idr, target_price_idr,
         check_every_hours, days, created_at, expires_at, updated_at
       )
       VALUES ($1, 'proposed', $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $8)
       RETURNING *`,
      [
        id,
        sessionId,
        toJson(product),
        product.price_idr,
        targetPriceIdr,
        DEFAULT_CHECK_EVERY_HOURS,
        DEFAULT_WATCH_DAYS,
        now,
        expiresAt,
      ],
    );
    return mapRow(rows[0]);
  }

  async approve({ id, deviceId, targetPriceIdr, days, now }: ApproveWatchInput): Promise<ApproveWatchResult> {
    return this.db.withTransaction(async (client) => {
      // Serialize approvals for the same device so two concurrent taps cannot exceed MAX_ACTIVE_WATCHES.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('price_watch_device:' || $1))", [deviceId]);
      const found = await client.query<RawWatchRow>("SELECT * FROM price_watches WHERE id = $1 FOR UPDATE", [id]);
      const existing = found.rows[0] ? mapRow(found.rows[0]) : null;
      if (!existing || existing.status === "rejected") return { kind: "not_found" };

      if (existing.status === "proposed") {
        if (existing.expires_at.getTime() <= now.getTime()) return { kind: "not_found" };
        const active = await client.query<{ count: number }>(
          "SELECT COUNT(*)::int AS count FROM price_watches WHERE device_id = $1 AND status = 'active'",
          [deviceId],
        );
        if ((active.rows[0]?.count ?? 0) >= MAX_ACTIVE_WATCHES) return { kind: "limit" };

        const finalTarget = targetPriceIdr ?? existing.target_price_idr;
        const finalDays = days ?? existing.days;
        const endsAt = new Date(now.getTime() + finalDays * 24 * 60 * 60 * 1000);
        const fallbackNext = new Date(Math.min(now.getTime() + INITIAL_RETRY_MS, endsAt.getTime()));
        const claimUntil = new Date(now.getTime() + DEFAULT_CLAIM_MS);

        const updated = await client.query<RawWatchRow>(
          `UPDATE price_watches
           SET status = 'active',
               device_id = $2,
               target_price_idr = $3,
               days = $4,
               approved_at = $5,
               ends_at = $6,
               next_check_at = $7,
               claim_until = $8,
               updated_at = $5
           WHERE id = $1
           RETURNING *`,
          [id, deviceId, finalTarget, finalDays, now, endsAt, fallbackNext, claimUntil],
        );
        return { kind: "approved", watch: mapRow(updated.rows[0]) };
      }

      if (existing.device_id !== deviceId) return { kind: "not_found" };

      const nextTarget = targetPriceIdr ?? existing.target_price_idr;
      const nextDays = days ?? existing.days;
      const changed =
        existing.status === "active" &&
        (nextTarget !== existing.target_price_idr || nextDays !== existing.days);
      if (changed) {
        const baseTime = (existing.approved_at ?? now).getTime();
        const endsAt = new Date(baseTime + nextDays * 24 * 60 * 60 * 1000);
        const claimUntil = new Date(now.getTime() + DEFAULT_CLAIM_MS);
        const updated = await client.query<RawWatchRow>(
          `UPDATE price_watches
           SET target_price_idr = $2,
               days = $3,
               ends_at = $4,
               claim_until = $5,
               updated_at = $6
           WHERE id = $1
           RETURNING *`,
          [id, nextTarget, nextDays, endsAt, claimUntil, now],
        );
        return { kind: "approved", watch: mapRow(updated.rows[0]) };
      }

      return { kind: "existing", watch: existing };
    });
  }

  async reject(id: string, deviceId: string, now: Date): Promise<void> {
    await this.db.withTransaction(async (client) => {
      const found = await client.query<RawWatchRow>("SELECT * FROM price_watches WHERE id = $1 FOR UPDATE", [id]);
      const existing = found.rows[0] ? mapRow(found.rows[0]) : null;
      if (!existing || existing.status === "rejected") return;
      if (existing.status === "proposed") {
        await client.query(
          `UPDATE price_watches
           SET status = 'rejected',
               device_id = $2,
               next_check_at = NULL,
               claim_until = NULL,
               updated_at = $3
           WHERE id = $1`,
          [id, deviceId, now],
        );
        return;
      }
      // If the same device already approved (e.g. its earlier response was lost), the user's latest choice wins.
      // Another device's approved watch is never touched.
      if (existing.device_id === deviceId) {
        await client.query(
          `UPDATE price_watches
           SET status = 'rejected',
               next_check_at = NULL,
               claim_until = NULL,
               updated_at = $2
           WHERE id = $1`,
          [id, now],
        );
      }
    });
  }

  async listByDevice(deviceId: string): Promise<WatchRow[]> {
    const { rows } = await this.db.runQuery<RawWatchRow>(
      `SELECT * FROM price_watches
       WHERE device_id = $1
         AND status IN ('active', 'reached', 'unavailable', 'ended')
       ORDER BY (status = 'active') DESC, COALESCE(approved_at, created_at) DESC, created_at DESC`,
      [deviceId],
    );
    return rows.map(mapRow);
  }

  async listBySession(sessionId: string): Promise<WatchRow[]> {
    const { rows } = await this.db.runQuery<RawWatchRow>(
      `SELECT * FROM price_watches
       WHERE session_id = $1
       ORDER BY created_at ASC`,
      [sessionId],
    );
    return rows.map(mapRow);
  }

  async getForDevice(id: string, deviceId: string): Promise<WatchRow | null> {
    const { rows } = await this.db.runQuery<RawWatchRow>(
      `SELECT * FROM price_watches
       WHERE id = $1
         AND device_id = $2
         AND status IN ('active', 'reached', 'unavailable', 'ended')`,
      [id, deviceId],
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async getById(id: string): Promise<WatchRow | null> {
    const { rows } = await this.db.runQuery<RawWatchRow>("SELECT * FROM price_watches WHERE id = $1", [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async remove(id: string, deviceId: string): Promise<void> {
    await this.db.runQuery(
      `DELETE FROM price_watches
       WHERE id = $1
         AND device_id = $2
         AND status IN ('active', 'reached', 'unavailable', 'ended')`,
      [id, deviceId],
    );
  }

  async claimDue(now: Date, limit = 10, claimMs = DEFAULT_CLAIM_MS): Promise<WatchRow[]> {
    const claimUntil = new Date(now.getTime() + claimMs);
    const { rows } = await this.db.runQuery<RawWatchRow>(
      `WITH due AS (
         SELECT id
         FROM price_watches
         WHERE status = 'active'
           AND (next_check_at <= $1 OR ends_at <= $1)
           AND (claim_until IS NULL OR claim_until <= $1)
         ORDER BY next_check_at ASC NULLS FIRST, created_at ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       )
       UPDATE price_watches pw
       SET claim_until = $3, updated_at = $1
       FROM due
       WHERE pw.id = due.id
       RETURNING pw.*`,
      [now, limit, claimUntil],
    );
    return rows.map(mapRow);
  }

  async releaseClaim(id: string, now: Date): Promise<void> {
    await this.db.runQuery("UPDATE price_watches SET claim_until = NULL, updated_at = $2 WHERE id = $1", [id, now]);
  }

  async applyCheckResult(id: string, update: WatchCheckUpdate): Promise<WatchRow | null> {
    const { rows } = await this.db.runQuery<RawWatchRow>(
      `UPDATE price_watches
       SET status = $2,
           last_price_idr = $3,
           last_checked_at = $4,
           next_check_at = $5,
           reached_at = $6,
           finished_at = $7,
           consecutive_failures = $8,
           claim_until = NULL,
           updated_at = $9
       WHERE id = $1
         AND status = 'active'
       RETURNING *`,
      [
        id,
        update.status,
        update.lastPriceIdr,
        update.lastCheckedAt,
        update.nextCheckAt,
        update.reachedAt,
        update.finishedAt,
        update.consecutiveFailures,
        update.now,
      ],
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }
}
