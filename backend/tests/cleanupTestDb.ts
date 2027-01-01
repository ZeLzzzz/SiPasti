import "dotenv/config";
import pg from "pg";

const TEST_TABLES = ["search_cache", "search_usage", "chat_sessions", "feedback", "price_watches", "daily_questions"];

/**
 * Empties sipasti_test tables when the test run ends, also when a test fails,
 * so fixture pages never linger in search_cache under real shop URLs.
 */
export default function setup() {
  const baseUrl = process.env.DATABASE_URL?.trim();
  if (!baseUrl) return;
  const testDbUrl = Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString();

  return async () => {
    const pool = new pg.Pool({ connectionString: testDbUrl, connectionTimeoutMillis: 2_500 });
    try {
      const { rows } = await pool.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1::text[])",
        [TEST_TABLES],
      );
      const existing = rows.map((row) => row.tablename);
      if (existing.length > 0) {
        await pool.query(`TRUNCATE TABLE ${existing.join(", ")}`);
      }
    } catch {
      // Ignore if test database is not reachable (DB tests were skipped).
    } finally {
      await pool.end().catch(() => undefined);
    }
  };
}
