import { randomBytes } from "node:crypto";
import type { ModelMessage } from "ai";
import pg from "pg";
import type { FeedbackRequest, ProductCard } from "../schemas.js";
import { jakartaDay } from "./dailyLimitStore.js";
import { runMigrations } from "./migrate.js";

export const SESSION_TTL_DAYS = 7;
export const FINISHED_WATCH_RETENTION_DAYS = 30;
const CLEANUP_EVERY_MS = 30 * 60 * 1000;
const FINISHED_WATCH_RETENTION_MS = FINISHED_WATCH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export interface ShelfItem {
  card: ProductCard;
  /** False for products that were only seen in a search list. */
  opened: boolean;
  /** True when the user attached or pasted this product's link in the chat. */
  attached?: boolean;
  /** Price from the user's Share text when a shop page has a different public price (e.g. account promo). */
  shared_price_idr?: number;
}

export interface ChatState {
  messages: ModelMessage[];
  /** Every product seen in this chat, by the short id the model uses for it. */
  products: Record<string, ShelfItem>;
}

export class DatabaseUnavailableError extends Error {
  constructor(message = "Database is temporarily unavailable") {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

export interface SessionStore {
  readonly configured: boolean;
  init(): Promise<boolean>;
  ping(): Promise<boolean>;
  /** Null for an unknown or expired session. Throws DatabaseUnavailableError. */
  get(sessionId: string): Promise<ChatState | null>;
  /** Stores a new chat, or adds one turn to an existing one. */
  save(sessionId: string, turn: ChatState): Promise<void>;
  withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T>;
  /** Adds feedback, or replaces what was stored under the same id. Throws DatabaseUnavailableError. */
  saveFeedback(feedback: FeedbackRequest): Promise<void>;
  deleteExpired(now?: Date): Promise<number>;
  close(): Promise<void>;
}

export function generateSessionId(): string {
  return `ses_${randomBytes(24).toString("base64url")}`;
}

/** PostgreSQL text cannot hold NUL, which pages sometimes contain. */
const toJson = (value: unknown) => JSON.stringify(value).replaceAll("\\u0000", "");

export class PostgresSessionStore implements SessionStore {
  readonly configured: boolean;
  private pool: pg.Pool | null;
  private migrated = false;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private readonly sessionLocks = new Map<string, Promise<unknown>>();

  constructor(databaseUrl: string) {
    this.configured = databaseUrl.trim().length > 0;
    this.pool = this.configured
      ? new pg.Pool({
          connectionString: databaseUrl.trim(),
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 2_500,
        })
      : null;
    this.pool?.on("error", (err) => {
      console.warn(`[SiPasti] PostgreSQL pool idle client error: ${err.message}`);
    });
  }

  private async ensureMigrated(): Promise<pg.Pool> {
    if (!this.pool) throw new DatabaseUnavailableError("DATABASE_URL is not configured.");
    try {
      if (!this.migrated) {
        await runMigrations(this.pool);
        this.migrated = true;
      }
      return this.pool;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL unavailable: ${msg}`);
    }
  }

  async runQuery<R extends pg.QueryResultRow>(sql: string, params: unknown[]): Promise<pg.QueryResult<R>> {
    const pool = await this.ensureMigrated();
    try {
      return await pool.query<R>(sql, params);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL unavailable: ${msg}`);
    }
  }

  async withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const pool = await this.ensureMigrated();
    let client: pg.PoolClient;
    try {
      client = await pool.connect();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL unavailable: ${msg}`);
    }
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL unavailable: ${msg}`);
    } finally {
      client.release();
    }
  }

  private query<R extends pg.QueryResultRow>(sql: string, params: unknown[]): Promise<pg.QueryResult<R>> {
    return this.runQuery<R>(sql, params);
  }

  async init(): Promise<boolean> {
    if (!(await this.ping())) return false;
    await this.deleteExpired();
    this.cleanupTimer ??= setInterval(() => void this.deleteExpired(), CLEANUP_EVERY_MS).unref();
    return true;
  }

  async ping(): Promise<boolean> {
    if (!this.pool) return false;
    try {
      await this.query("SELECT 1", []);
      return true;
    } catch (error) {
      console.warn(`[SiPasti] ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  /** One message at a time per chat, so a second one sees the answer to the first. */
  async withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.sessionLocks.get(sessionId) ?? Promise.resolve();
    const run = previous.then(fn);
    const tail = run.catch(() => undefined);
    this.sessionLocks.set(sessionId, tail);
    try {
      return await run;
    } finally {
      if (this.sessionLocks.get(sessionId) === tail) this.sessionLocks.delete(sessionId);
    }
  }

  async deleteExpired(now: Date = new Date()): Promise<number> {
    try {
      const sessions = (await this.query("DELETE FROM chat_sessions WHERE expires_at <= $1", [now])).rowCount ?? 0;
      const finishedBefore = new Date(now.getTime() - FINISHED_WATCH_RETENTION_MS);
      await this.query(
        `DELETE FROM price_watches
         WHERE (status IN ('proposed', 'rejected') AND expires_at <= $1)
            OR (status IN ('reached', 'unavailable', 'ended') AND finished_at IS NOT NULL AND finished_at <= $2)`,
        [now, finishedBefore],
      );
      await this.query("DELETE FROM daily_questions WHERE day < $1", [jakartaDay(now)]);
      return sessions;
    } catch (error) {
      console.warn(`[SiPasti] Expired session cleanup error: ${String(error)}`);
      return 0;
    }
  }

  async get(sessionId: string): Promise<ChatState | null> {
    const { rows } = await this.query<ChatState & pg.QueryResultRow>(
      "SELECT messages, products FROM chat_sessions WHERE session_id = $1 AND expires_at > NOW()",
      [sessionId],
    );
    return rows[0] ?? null;
  }

  async save(sessionId: string, turn: ChatState): Promise<void> {
    await this.query(
      `INSERT INTO chat_sessions (session_id, messages, products, expires_at)
       VALUES ($1, $2::jsonb, $3::jsonb, NOW() + make_interval(days => $4))
       ON CONFLICT (session_id) DO UPDATE SET
         messages = chat_sessions.messages || EXCLUDED.messages,
         products = EXCLUDED.products,
         expires_at = EXCLUDED.expires_at`,
      [sessionId, toJson(turn.messages), toJson(turn.products), SESSION_TTL_DAYS],
    );
  }

  async saveFeedback({ id, kind, rating, comment, session_id, question, answer }: FeedbackRequest): Promise<void> {
    await this.query(
      `INSERT INTO feedback (id, kind, rating, comment, session_id, question, answer)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET
         kind = EXCLUDED.kind, rating = EXCLUDED.rating, comment = EXCLUDED.comment,
         session_id = EXCLUDED.session_id, question = EXCLUDED.question, answer = EXCLUDED.answer,
         updated_at = NOW()`,
      [id, kind, rating, comment, session_id, question, answer],
    );
  }

  async close(): Promise<void> {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.cleanupTimer = null;
    await this.pool?.end();
    this.pool = null;
  }
}
