import type { AppConfig } from "../config.js";
import {
  toWatch,
  type WatchCheckUpdate,
  type WatchRow,
  type WatchStore,
} from "../db/watchStore.js";
import type { Watch } from "../schemas.js";
import { readShopPageFresh, type ShopPage, type ShopPageResult } from "./shopPage.js";
import { asOneCaller } from "./shopQueue.js";

export const FIRST_CHECK_TIMEOUT_MS = 15_000;
export const SCHEDULED_CHECK_TIMEOUT_MS = 15_000;
export const MANUAL_CHECK_COOLDOWN_MS = 60_000;
export const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;
export const MAX_CONSECUTIVE_FAILURES = 8;
export const SCHEDULER_INTERVAL_MS = 60_000;

export interface WatchClock {
  now(): Date;
}

export const systemClock: WatchClock = {
  now: () => new Date(),
};

export type ShopPageReader = (url: string, config: AppConfig) => Promise<ShopPageResult>;

export type CheckOutcome =
  | { kind: "ok"; priceIdr: number; inStock: boolean }
  | { kind: "gone" }
  | { kind: "failed" };

const normalizeVariant = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Extracts the price and stock of the exact watched variant.
 * A missing variant returns null so it counts as a failed check instead of using another variant's price.
 */
export function extractWatchedPrice(
  page: ShopPage,
  watchedVariant: string | null,
): { priceIdr: number; inStock: boolean } | null {
  if (watchedVariant != null) {
    const wanted = normalizeVariant(watchedVariant);
    const match = page.variants.find((variant) => normalizeVariant(variant.name) === wanted);
    if (!match || match.price_idr == null) return null;
    return { priceIdr: match.price_idr, inStock: match.in_stock };
  }
  if (page.variants.length > 0) return null;
  if (page.price_idr == null) return null;
  return { priceIdr: page.price_idr, inStock: page.in_stock };
}

export function computeCheckUpdate(row: WatchRow, outcome: CheckOutcome, now: Date): WatchCheckUpdate {
  const endsAt = row.ends_at;
  const expired = endsAt != null && now.getTime() >= endsAt.getTime();
  const cappedNext = (targetMs: number) =>
    new Date(endsAt ? Math.min(targetMs, endsAt.getTime()) : targetMs);

  if (outcome.kind === "gone") {
    return {
      status: "unavailable",
      lastPriceIdr: row.last_price_idr,
      lastCheckedAt: row.last_checked_at,
      nextCheckAt: null,
      reachedAt: null,
      finishedAt: now,
      consecutiveFailures: row.consecutive_failures + 1,
      now,
    };
  }

  if (outcome.kind === "failed") {
    const failures = row.consecutive_failures + 1;
    if (failures >= MAX_CONSECUTIVE_FAILURES) {
      return {
        status: "unavailable",
        lastPriceIdr: row.last_price_idr,
        lastCheckedAt: row.last_checked_at,
        nextCheckAt: null,
        reachedAt: null,
        finishedAt: now,
        consecutiveFailures: failures,
        now,
      };
    }
    if (expired) {
      return {
        status: "ended",
        lastPriceIdr: row.last_price_idr,
        lastCheckedAt: row.last_checked_at,
        nextCheckAt: null,
        reachedAt: null,
        finishedAt: now,
        consecutiveFailures: failures,
        now,
      };
    }
    return {
      status: "active",
      lastPriceIdr: row.last_price_idr,
      lastCheckedAt: row.last_checked_at,
      nextCheckAt: cappedNext(now.getTime() + RETRY_AFTER_FAILURE_MS),
      reachedAt: null,
      finishedAt: null,
      consecutiveFailures: failures,
      now,
    };
  }

  if (outcome.priceIdr <= row.target_price_idr && outcome.inStock) {
    return {
      status: "reached",
      lastPriceIdr: outcome.priceIdr,
      lastCheckedAt: now,
      nextCheckAt: null,
      reachedAt: now,
      finishedAt: now,
      consecutiveFailures: 0,
      now,
    };
  }

  if (expired) {
    return {
      status: "ended",
      lastPriceIdr: outcome.priceIdr,
      lastCheckedAt: now,
      nextCheckAt: null,
      reachedAt: null,
      finishedAt: now,
      consecutiveFailures: 0,
      now,
    };
  }

  const nextMs = now.getTime() + row.check_every_hours * 60 * 60 * 1000;
  return {
    status: "active",
    lastPriceIdr: outcome.priceIdr,
    lastCheckedAt: now,
    nextCheckAt: cappedNext(nextMs),
    reachedAt: null,
    finishedAt: null,
    consecutiveFailures: 0,
    now,
  };
}

export function endedUpdate(row: WatchRow, now: Date): WatchCheckUpdate {
  return {
    status: "ended",
    lastPriceIdr: row.last_price_idr,
    lastCheckedAt: row.last_checked_at,
    nextCheckAt: null,
    reachedAt: null,
    finishedAt: now,
    consecutiveFailures: row.consecutive_failures,
    now,
  };
}

export type ApproveServiceResult =
  | { kind: "not_found" }
  | { kind: "limit" }
  | { kind: "ok"; watch: Watch };

export type ManualCheckServiceResult =
  | { kind: "not_found" }
  | { kind: "ok"; watch: Watch };

export interface PriceWatchServiceOptions {
  store: WatchStore;
  resolveConfig: () => AppConfig;
  clock?: WatchClock;
  reader?: ShopPageReader;
  firstCheckTimeoutMs?: number;
  scheduledCheckTimeoutMs?: number;
}

export class PriceWatchService {
  private readonly store: WatchStore;
  private readonly resolveConfig: () => AppConfig;
  private readonly clock: WatchClock;
  private readonly reader: ShopPageReader;
  private readonly firstCheckTimeoutMs: number;
  private readonly scheduledCheckTimeoutMs: number;
  private readonly watchLocks = new Map<string, Promise<unknown>>();
  private readonly inFlightFirstChecks = new Map<string, Promise<Watch>>();

  constructor(options: PriceWatchServiceOptions) {
    this.store = options.store;
    this.resolveConfig = options.resolveConfig;
    this.clock = options.clock ?? systemClock;
    this.reader = options.reader ?? readShopPageFresh;
    this.firstCheckTimeoutMs = options.firstCheckTimeoutMs ?? FIRST_CHECK_TIMEOUT_MS;
    this.scheduledCheckTimeoutMs = options.scheduledCheckTimeoutMs ?? SCHEDULED_CHECK_TIMEOUT_MS;
  }

  private async withWatchLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.watchLocks.get(id) ?? Promise.resolve();
    const run = previous.then(fn);
    const tail = run.catch(() => undefined);
    this.watchLocks.set(id, tail);
    try {
      return await run;
    } finally {
      if (this.watchLocks.get(id) === tail) this.watchLocks.delete(id);
    }
  }

  async approve(
    id: string,
    deviceId: string,
    overrides: { targetPriceIdr?: number; days?: 7 | 14 | 30 },
  ): Promise<ApproveServiceResult> {
    const result = await this.store.approve({
      id,
      deviceId,
      targetPriceIdr: overrides.targetPriceIdr,
      days: overrides.days,
      now: this.clock.now(),
    });
    if (result.kind === "not_found" || result.kind === "limit") return result;

    if (result.kind === "existing") {
      const pending = this.inFlightFirstChecks.get(id);
      if (pending) return { kind: "ok", watch: await pending };
      const fresh = await this.store.getForDevice(id, deviceId);
      return { kind: "ok", watch: toWatch(fresh ?? result.watch) };
    }

    const firstCheck = this.runFirstCheck(result.watch);
    this.inFlightFirstChecks.set(id, firstCheck);
    try {
      return { kind: "ok", watch: await firstCheck };
    } finally {
      if (this.inFlightFirstChecks.get(id) === firstCheck) this.inFlightFirstChecks.delete(id);
    }
  }

  private runFirstCheck(approved: WatchRow): Promise<Watch> {
    return this.withWatchLock(approved.id, async () => {
      const current = (await this.store.getById(approved.id)) ?? approved;
      if (current.status !== "active") {
        return toWatch(current.status === "proposed" || current.status === "rejected" ? approved : current);
      }
      const outcome = await this.readAndEvaluate(current, this.firstCheckTimeoutMs);
      const updated = await this.store.applyCheckResult(
        current.id,
        computeCheckUpdate(current, outcome, this.clock.now()),
      );
      return toWatch(updated ?? current);
    });
  }

  async manualCheck(id: string, deviceId: string): Promise<ManualCheckServiceResult> {
    const initial = await this.store.getForDevice(id, deviceId);
    if (!initial) return { kind: "not_found" };

    return this.withWatchLock(id, async () => {
      const current = await this.store.getForDevice(id, deviceId);
      if (!current) return { kind: "not_found" };
      if (current.status !== "active") return { kind: "ok", watch: toWatch(current) };

      const now = this.clock.now();
      if (current.ends_at && now.getTime() >= current.ends_at.getTime()) {
        const updated = await this.store.applyCheckResult(current.id, endedUpdate(current, now));
        return { kind: "ok", watch: toWatch(updated ?? current) };
      }

      if (
        current.last_checked_at &&
        now.getTime() - current.last_checked_at.getTime() < MANUAL_CHECK_COOLDOWN_MS
      ) {
        return { kind: "ok", watch: toWatch(current) };
      }

      const outcome = await this.readAndEvaluate(current, this.firstCheckTimeoutMs);
      if (outcome.kind === "failed") {
        // Manual checks never count towards the 8-failure limit and never move the schedule.
        return { kind: "ok", watch: toWatch(current) };
      }
      const updated = await this.store.applyCheckResult(
        current.id,
        computeCheckUpdate(current, outcome, this.clock.now()),
      );
      return { kind: "ok", watch: toWatch(updated ?? current) };
    });
  }

  /** Claims due active watches one at a time so shutdown stops right after the current check. */
  async runScheduledTick(shouldStop: () => boolean = () => false): Promise<number> {
    let processed = 0;
    const seen = new Set<string>();

    while (!shouldStop()) {
      const [row] = await this.store.claimDue(this.clock.now(), 1);
      if (!row) break;
      if (seen.has(row.id)) {
        await this.store.releaseClaim(row.id, this.clock.now()).catch(() => undefined);
        break;
      }
      seen.add(row.id);

      try {
        const didCheck = await this.withWatchLock(row.id, async () => {
          const current = await this.store.getById(row.id);
          const now = this.clock.now();
          if (!current || current.status !== "active") {
            if (current) await this.store.releaseClaim(current.id, now);
            return false;
          }

          if (current.ends_at && now.getTime() >= current.ends_at.getTime()) {
            await this.store.applyCheckResult(current.id, endedUpdate(current, now));
            return true;
          }

          if (current.next_check_at && current.next_check_at.getTime() > now.getTime()) {
            // Checked recently (e.g. via a manual check while waiting for the lock).
            await this.store.releaseClaim(current.id, now);
            return false;
          }

          const outcome = await this.readAndEvaluate(current, this.scheduledCheckTimeoutMs);
          await this.store.applyCheckResult(
            current.id,
            computeCheckUpdate(current, outcome, this.clock.now()),
          );
          return true;
        });
        if (didCheck) processed += 1;
      } catch (error) {
        console.warn(`[SiPasti] Watch check failed: ${error instanceof Error ? error.message.slice(0, 120) : "unknown error"}`);
        await this.store.releaseClaim(row.id, this.clock.now()).catch(() => undefined);
      }
    }

    return processed;
  }

  private async readAndEvaluate(row: WatchRow, timeoutMs: number): Promise<CheckOutcome> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const timedOut = new Promise<null>((resolve) => {
      controller.signal.addEventListener("abort", () => resolve(null), { once: true });
    });
    try {
      const result = await Promise.race([
        asOneCaller(controller.signal, () => this.reader(row.product.url, this.resolveConfig())),
        timedOut,
      ]);
      if (!result || controller.signal.aborted) return { kind: "failed" };
      if (result.status === "gone") return { kind: "gone" };
      if (result.status === "unreadable") return { kind: "failed" };
      const found = extractWatchedPrice(result.page, row.product.variant);
      if (!found) return { kind: "failed" };
      return { kind: "ok", priceIdr: found.priceIdr, inStock: found.inStock };
    } catch {
      return { kind: "failed" };
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
}

export class WatchScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly service: PriceWatchService,
    private readonly intervalMs = SCHEDULER_INTERVAL_MS,
  ) {}

  start(): void {
    if (this.timer) return;
    this.stopped = false;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.intervalMs);
    this.timer.unref();
  }

  tick(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.running) return this.running;
    const job = this.service
      .runScheduledTick(() => this.stopped)
      .then(() => undefined)
      .catch((error) => {
        console.warn(`[SiPasti] Watch scheduler tick failed: ${error instanceof Error ? error.message.slice(0, 120) : "unknown error"}`);
      })
      .finally(() => {
        if (this.running === job) this.running = null;
      });
    this.running = job;
    return job;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.running) {
      await this.running;
    }
  }
}
