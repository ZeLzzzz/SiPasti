import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function getMigrationsDir(): string {
  // Works from both src/db/ (tsx/vitest) and dist/db/ (compiled node)
  return path.resolve(__dirname, "..", "..", "migrations");
}

export async function runMigrations(pool: pg.Pool): Promise<string[]> {
  const migrationsDir = getMigrationsDir();
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const applied: string[] = [];
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existing = await client.query<{ id: string }>("SELECT id FROM schema_migrations");
    const appliedSet = new Set(existing.rows.map((r) => r.id));

    for (const file of files) {
      if (appliedSet.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING", [
          file,
        ]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    client.release();
  }

  return applied;
}

// Allow running standalone via `npm run migrate`
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const dotenv = await import("dotenv");
  dotenv.config();
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("[SiPasti] DATABASE_URL is not set.");
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    const applied = await runMigrations(pool);
    console.log(
      applied.length > 0
        ? `[SiPasti] Applied migrations: ${applied.join(", ")}`
        : "[SiPasti] All migrations already applied.",
    );
  } finally {
    await pool.end();
  }
}
