import pg from "pg";

/** After a database error, skip the cache this long instead of slowing every search down. */
const RETRY_AFTER_MS = 30_000;
const CLEANUP_EVERY_MS = 60 * 60 * 1000;

export interface MonthlyUsage {
  month: string;
  searches: number;
  pages: number;
  cache_hits: number;
}

/**
 * Search results and usage counts in PostgreSQL. Searching must work without it, so every method
 * swallows database errors: reads report a miss and writes are dropped.
 */
export class SearchCache {
  private readonly pool: pg.Pool;
  private downUntil = 0;
  private lastCleanupAt = 0;

  constructor(databaseUrl: string) {
    this.pool = new pg.Pool({
      connectionString: databaseUrl,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 1_500,
      query_timeout: 2_000,
      allowExitOnIdle: true,
    });
    this.pool.on("error", (err) => this.markDown(err));
  }

  private markDown(error: unknown): void {
    this.downUntil = Date.now() + RETRY_AFTER_MS;
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[SiPasti] Search cache unavailable, searching without it: ${msg}`);
  }

  private async query<R extends pg.QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<R[] | null> {
    if (Date.now() < this.downUntil) return null;
    try {
      return (await this.pool.query<R>(sql, params)).rows;
    } catch (error) {
      this.markDown(error);
      return null;
    }
  }

  async get(key: string): Promise<unknown> {
    const rows = await this.query<{ payload: unknown }>(
      "SELECT payload FROM search_cache WHERE cache_key = $1 AND expires_at > NOW()",
      [key],
    );
    return rows?.[0]?.payload ?? null;
  }

  async set(key: string, payload: unknown, ttlSeconds: number): Promise<void> {
    await this.query(
      `INSERT INTO search_cache (cache_key, payload, expires_at)
       VALUES ($1, $2::jsonb, NOW() + make_interval(secs => $3))
       ON CONFLICT (cache_key) DO UPDATE
         SET payload = EXCLUDED.payload, created_at = NOW(), expires_at = EXCLUDED.expires_at`,
      // PostgreSQL text cannot hold NUL, which scraped pages sometimes contain.
      [key, JSON.stringify(payload).replaceAll("\\u0000", ""), ttlSeconds],
    );
    if (Date.now() - this.lastCleanupAt > CLEANUP_EVERY_MS) {
      this.lastCleanupAt = Date.now();
      await this.query("DELETE FROM search_cache WHERE expires_at <= NOW()");
    }
  }

  async count(kind: "searches" | "pages" | "cache_hits"): Promise<void> {
    await this.query(
      `INSERT INTO search_usage (month, ${kind})
       VALUES (to_char(NOW() AT TIME ZONE 'utc', 'YYYY-MM'), 1)
       ON CONFLICT (month) DO UPDATE SET ${kind} = search_usage.${kind} + 1`,
    );
  }

  /** Null when the database cannot be read. */
  async currentMonth(): Promise<MonthlyUsage | null> {
    const rows = await this.query<MonthlyUsage>(
      `SELECT m.month, COALESCE(u.searches, 0) AS searches, COALESCE(u.pages, 0) AS pages,
              COALESCE(u.cache_hits, 0) AS cache_hits
       FROM (SELECT to_char(NOW() AT TIME ZONE 'utc', 'YYYY-MM') AS month) m
       LEFT JOIN search_usage u USING (month)`,
    );
    return rows?.[0] ?? null;
  }
}
