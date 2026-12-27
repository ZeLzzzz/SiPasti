import { randomBytes } from "node:crypto";
import pg from "pg";
import type {
  AlternativeProduct,
  ConversationMessage,
  PreviewRequest,
  ProductPreview,
  UserProfile,
} from "../schemas.js";
import { runMigrations } from "./migrate.js";

export const SESSION_TTL_DAYS = 7;

export interface StoredVerdict {
  verdict: "green" | "yellow" | "red";
  /** Missing on sessions stored before labels existed. */
  label?: string | null;
  headline: string;
  summary: string;
  reasons: string[];
  evidence: string[];
  analysis_mode: "live" | "mock";
  reviews_checked: boolean;
}

export interface StoredProductSpecs {
  description: string;
  specs: Record<string, string>;
  scrape_mode: "live" | "mock";
  unresolved_product?: boolean;
}

/** One thing that was looked up: the search query or page URL, and what it said (keyed by source). */
export interface ResearchLookup {
  query: string;
  specs: Record<string, string>;
  notes: string[];
}

export interface StoredResearchNotes {
  spec_lookups: ResearchLookup[];
  agent_notes?: string;
  vision_summary?: string | null;
  reviews_checked: boolean;
  /** The second product as the client sent it, and as it was read. */
  compare_with?: PreviewRequest | null;
  compared_product?: ProductPreview | null;
}

export interface SessionRecord {
  session_id: string;
  status: "needs_clarification" | "complete";
  product_url: string | null;
  raw_text: string | null;
  locked_product: ProductPreview;
  product_specs: StoredProductSpecs;
  research_notes: StoredResearchNotes;
  verdict: StoredVerdict | null;
  alternatives: AlternativeProduct[];
  profile: UserProfile;
  clarification_question: string | null;
  missing_fields: string[];
  messages: ConversationMessage[];
  created_at: Date;
  last_used_at: Date;
  expires_at: Date;
}

export interface CreateSessionInput {
  status: "needs_clarification" | "complete";
  product_url: string | null;
  raw_text: string | null;
  locked_product: ProductPreview;
  product_specs: StoredProductSpecs;
  research_notes: StoredResearchNotes;
  verdict: StoredVerdict | null;
  alternatives: AlternativeProduct[];
  profile: UserProfile;
  clarification_question: string | null;
  missing_fields: string[];
  initial_messages: ConversationMessage[];
}

export interface UpdateSessionInput {
  status: "needs_clarification" | "complete";
  product_url?: string | null;
  raw_text?: string | null;
  locked_product?: ProductPreview;
  product_specs?: StoredProductSpecs;
  research_notes?: StoredResearchNotes;
  verdict?: StoredVerdict | null;
  alternatives?: AlternativeProduct[];
  profile?: UserProfile;
  clarification_question?: string | null;
  missing_fields?: string[];
  append_messages?: ConversationMessage[];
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
  createSession(input: CreateSessionInput): Promise<string | null>;
  getSession(sessionId: string): Promise<SessionRecord | null>;
  appendMessages(sessionId: string, messages: ConversationMessage[]): Promise<SessionRecord | null>;
  updateSession(sessionId: string, input: UpdateSessionInput): Promise<SessionRecord | null>;
  withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T>;
  deleteExpired(): Promise<number>;
  close(): Promise<void>;
}

export function generateSessionId(): string {
  return `ses_${randomBytes(24).toString("base64url")}`;
}

interface SessionRow {
  session_id: string;
  status: "needs_clarification" | "complete";
  product_url: string | null;
  raw_text: string | null;
  locked_product: ProductPreview;
  product_specs: StoredProductSpecs;
  research_notes: StoredResearchNotes;
  verdict: StoredVerdict | null;
  alternatives: AlternativeProduct[];
  profile: UserProfile;
  clarification_question: string | null;
  missing_fields: string[];
  created_at: Date;
  last_used_at: Date;
  expires_at: Date;
}

interface MessageRow {
  role: "user" | "assistant";
  content: string;
}

export class PostgresSessionStore implements SessionStore {
  readonly configured: boolean;
  private pool: pg.Pool | null;
  private migrated = false;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private lastCleanupAt = 0;
  private readonly sessionLocks = new Map<string, Promise<unknown>>();

  constructor(databaseUrl: string) {
    const trimmed = databaseUrl.trim();
    this.configured = trimmed.length > 0;
    this.pool = this.configured
      ? new pg.Pool({
          connectionString: trimmed,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 2_500,
        })
      : null;

    if (this.pool) {
      this.pool.on("error", (err) => {
        console.warn(`[SiPasti] PostgreSQL pool idle client error: ${err.message}`);
      });
    }
  }

  async init(): Promise<boolean> {
    if (!this.pool) return false;
    try {
      await runMigrations(this.pool);
      this.migrated = true;
      await this.deleteExpired();
      if (!this.cleanupTimer) {
        this.cleanupTimer = setInterval(() => {
          void this.deleteExpired().catch((err) => {
            console.warn(`[SiPasti] Scheduled session cleanup failed: ${err.message}`);
          });
        }, 30 * 60 * 1000);
        this.cleanupTimer.unref();
      }
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] PostgreSQL init failed (will retry on demand): ${msg}`);
      return false;
    }
  }

  private async ensureReady(): Promise<pg.Pool> {
    if (!this.pool) {
      throw new DatabaseUnavailableError("DATABASE_URL is not configured.");
    }
    if (!this.migrated) {
      try {
        await runMigrations(this.pool);
        this.migrated = true;
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        throw new DatabaseUnavailableError(`PostgreSQL unavailable: ${msg}`);
      }
    }
    return this.pool;
  }

  async ping(): Promise<boolean> {
    if (!this.pool) return false;
    try {
      await this.pool.query("SELECT 1");
      if (!this.migrated) {
        await runMigrations(this.pool);
        this.migrated = true;
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Serializes concurrent operations on the same session_id within this process
   * while PostgreSQL row locks (`FOR UPDATE`) protect across processes.
   */
  async withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.sessionLocks.get(sessionId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.catch(() => undefined).then(() => next);
    this.sessionLocks.set(sessionId, tail);

    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.sessionLocks.get(sessionId) === tail) {
        this.sessionLocks.delete(sessionId);
      }
    }
  }

  async deleteExpired(): Promise<number> {
    if (!this.pool) return 0;
    try {
      const res = await this.pool.query(
        "DELETE FROM analysis_sessions WHERE expires_at <= NOW()",
      );
      this.lastCleanupAt = Date.now();
      return res.rowCount ?? 0;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Expired session cleanup error: ${msg}`);
      return 0;
    }
  }

  private maybeCleanup(): void {
    if (Date.now() - this.lastCleanupAt > 5 * 60 * 1000) {
      this.lastCleanupAt = Date.now();
      void this.deleteExpired();
    }
  }

  async createSession(input: CreateSessionInput): Promise<string | null> {
    let pool: pg.Pool;
    try {
      pool = await this.ensureReady();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Skipping session persistence (DB unavailable): ${msg}`);
      return null;
    }

    this.maybeCleanup();
    const sessionId = generateSessionId();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO analysis_sessions (
          session_id, status, product_url, raw_text, locked_product,
          product_specs, research_notes, verdict, alternatives, profile,
          clarification_question, missing_fields, created_at, last_used_at, expires_at
        ) VALUES (
          $1, $2, $3, $4, $5::jsonb,
          $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb,
          $11, $12::jsonb, NOW(), NOW(), NOW() + ($13 || ' days')::interval
        )`,
        [
          sessionId,
          input.status,
          input.product_url,
          input.raw_text,
          JSON.stringify(input.locked_product),
          JSON.stringify(input.product_specs),
          JSON.stringify(input.research_notes),
          input.verdict ? JSON.stringify(input.verdict) : null,
          JSON.stringify(input.alternatives),
          JSON.stringify(input.profile),
          input.clarification_question,
          JSON.stringify(input.missing_fields),
          String(SESSION_TTL_DAYS),
        ],
      );

      for (const msg of input.initial_messages) {
        if (!msg.content.trim()) continue;
        await client.query(
          "INSERT INTO session_messages (session_id, role, content) VALUES ($1, $2, $3)",
          [sessionId, msg.role, msg.content],
        );
      }

      await client.query("COMMIT");
      return sessionId;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] createSession failed (continuing without persistence): ${msg}`);
      return null;
    } finally {
      client.release();
    }
  }

  private async loadMessages(client: pg.PoolClient, sessionId: string): Promise<ConversationMessage[]> {
    const msgRes = await client.query<MessageRow>(
      "SELECT role, content FROM session_messages WHERE session_id = $1 ORDER BY id ASC",
      [sessionId],
    );
    return msgRes.rows.map((r) => ({ role: r.role, content: r.content }));
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    const pool = await this.ensureReady();
    let client: pg.PoolClient;
    try {
      client = await pool.connect();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL connection failed: ${msg}`);
    }

    try {
      const res = await client.query<SessionRow>(
        "SELECT * FROM analysis_sessions WHERE session_id = $1",
        [sessionId],
      );
      const row = res.rows[0];
      if (!row) return null;

      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await client.query("DELETE FROM analysis_sessions WHERE session_id = $1", [sessionId]);
        return null;
      }

      const messages = await this.loadMessages(client, sessionId);
      return { ...row, messages };
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL query failed: ${msg}`);
    } finally {
      client.release();
    }
  }

  async appendMessages(
    sessionId: string,
    messages: ConversationMessage[],
  ): Promise<SessionRecord | null> {
    const pool = await this.ensureReady();
    let client: pg.PoolClient;
    try {
      client = await pool.connect();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL connection failed: ${msg}`);
    }

    try {
      await client.query("BEGIN");
      const res = await client.query<SessionRow>(
        "SELECT * FROM analysis_sessions WHERE session_id = $1 FOR UPDATE",
        [sessionId],
      );
      const row = res.rows[0];
      if (!row) {
        await client.query("ROLLBACK");
        return null;
      }
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await client.query("DELETE FROM analysis_sessions WHERE session_id = $1", [sessionId]);
        await client.query("COMMIT");
        return null;
      }

      for (const msg of messages) {
        if (!msg.content.trim()) continue;
        await client.query(
          "INSERT INTO session_messages (session_id, role, content) VALUES ($1, $2, $3)",
          [sessionId, msg.role, msg.content],
        );
      }

      const updated = await client.query<SessionRow>(
        `UPDATE analysis_sessions
         SET last_used_at = NOW(), expires_at = NOW() + ($2 || ' days')::interval
         WHERE session_id = $1
         RETURNING *`,
        [sessionId, String(SESSION_TTL_DAYS)],
      );

      const allMessages = await this.loadMessages(client, sessionId);
      await client.query("COMMIT");
      return { ...updated.rows[0], messages: allMessages };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (error instanceof DatabaseUnavailableError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL appendMessages failed: ${msg}`);
    } finally {
      client.release();
    }
  }

  async updateSession(
    sessionId: string,
    input: UpdateSessionInput,
  ): Promise<SessionRecord | null> {
    const pool = await this.ensureReady();
    let client: pg.PoolClient;
    try {
      client = await pool.connect();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL connection failed: ${msg}`);
    }

    try {
      await client.query("BEGIN");
      const existingRes = await client.query<SessionRow>(
        "SELECT * FROM analysis_sessions WHERE session_id = $1 FOR UPDATE",
        [sessionId],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        await client.query("ROLLBACK");
        return null;
      }
      if (new Date(existing.expires_at).getTime() <= Date.now()) {
        await client.query("DELETE FROM analysis_sessions WHERE session_id = $1", [sessionId]);
        await client.query("COMMIT");
        return null;
      }

      const updatedRes = await client.query<SessionRow>(
        `UPDATE analysis_sessions SET
          status = $2,
          product_url = $3,
          raw_text = $4,
          locked_product = $5::jsonb,
          product_specs = $6::jsonb,
          research_notes = $7::jsonb,
          verdict = $8::jsonb,
          alternatives = $9::jsonb,
          profile = $10::jsonb,
          clarification_question = $11,
          missing_fields = $12::jsonb,
          last_used_at = NOW(),
          expires_at = NOW() + ($13 || ' days')::interval
        WHERE session_id = $1
        RETURNING *`,
        [
          sessionId,
          input.status,
          input.product_url !== undefined ? input.product_url : existing.product_url,
          input.raw_text !== undefined ? input.raw_text : existing.raw_text,
          JSON.stringify(input.locked_product ?? existing.locked_product),
          JSON.stringify(input.product_specs ?? existing.product_specs),
          JSON.stringify(input.research_notes ?? existing.research_notes),
          input.verdict !== undefined
            ? input.verdict
              ? JSON.stringify(input.verdict)
              : null
            : existing.verdict
              ? JSON.stringify(existing.verdict)
              : null,
          JSON.stringify(input.alternatives ?? existing.alternatives),
          JSON.stringify(input.profile ?? existing.profile),
          input.clarification_question !== undefined
            ? input.clarification_question
            : existing.clarification_question,
          JSON.stringify(input.missing_fields ?? existing.missing_fields),
          String(SESSION_TTL_DAYS),
        ],
      );

      for (const msg of input.append_messages ?? []) {
        if (!msg.content.trim()) continue;
        await client.query(
          "INSERT INTO session_messages (session_id, role, content) VALUES ($1, $2, $3)",
          [sessionId, msg.role, msg.content],
        );
      }

      const allMessages = await this.loadMessages(client, sessionId);
      await client.query("COMMIT");
      return { ...updatedRes.rows[0], messages: allMessages };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (error instanceof DatabaseUnavailableError) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      throw new DatabaseUnavailableError(`PostgreSQL updateSession failed: ${msg}`);
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
