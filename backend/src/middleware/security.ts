import { createHash, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import type { AppConfig } from "../config.js";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function constantTimeKeyMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = sha256Digest(provided);
  const b = sha256Digest(expected);
  return timingSafeEqual(a, b);
}

export function extractClientIp(headers: { get(name: string): string | undefined }): string {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

export function apiKeyAuth(resolveConfig: () => AppConfig): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method === "OPTIONS") {
      return next();
    }

    const config = resolveConfig();
    if (!config.apiKeyRequired) {
      return next();
    }

    const providedKey = c.req.header("x-api-key")?.trim() ?? "";
    if (!constantTimeKeyMatch(providedKey, config.sipastiApiKey)) {
      return c.json(
        { error: "Unauthorized: missing or invalid X-API-Key" },
        401,
      );
    }

    return next();
  };
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/** Every limiter counts on its own. `limit` replaces the configured number of requests. */
export function rateLimiter(resolveConfig: () => AppConfig, limit?: number): MiddlewareHandler {
  const buckets = new Map<string, RateLimitBucket>();
  let lastCleanupAt = Date.now();

  const cleanupExpired = (now: number, windowMs: number) => {
    if (now - lastCleanupAt < windowMs && buckets.size < 1000) return;
    lastCleanupAt = now;
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  };

  return async (c, next) => {
    if (c.req.method === "OPTIONS") {
      return next();
    }

    const config = resolveConfig();
    const windowMs = config.rateLimitWindowMs;
    const maxRequests = limit ?? config.rateLimitMaxRequests;
    const now = Date.now();

    cleanupExpired(now, windowMs);

    const clientIp = extractClientIp({
      get: (name) => c.req.header(name),
    });

    let bucket = buckets.get(clientIp);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(clientIp, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);

    c.header("X-RateLimit-Limit", String(maxRequests));
    c.header("X-RateLimit-Remaining", String(remaining));

    if (bucket.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      c.header("Retry-After", String(retryAfterSeconds));
      return c.json(
        { error: "Too many requests. Please try again shortly." },
        429,
      );
    }

    return next();
  };
}
