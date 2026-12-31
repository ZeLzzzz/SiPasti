import "dotenv/config";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { PostgresSessionStore, type SessionStore } from "../src/db/sessionStore.js";

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;
const KEY = "sipasti_0123456789abcdef0123456789abcdef";

function appWith(sessionStore: SessionStore | null) {
  const app = createApp({
    config: loadConfig({ DATABASE_URL: "", SIPASTI_API_KEY: KEY, RATE_LIMIT_MAX_REQUESTS: "2" }),
    sessionStore,
  });
  return (body: unknown, { path = "/api/v1/feedback", key = KEY }: { path?: string; key?: string } = {}) =>
    app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key && { "X-API-Key": key }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
}
const thumb = (more: Record<string, unknown> = {}) => ({ id: randomUUID(), kind: "answer", rating: "up", ...more });

afterEach(() => vi.restoreAllMocks());

describe.skipIf(!testDbUrl)("stored feedback (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let pool: pg.Pool;
  const rows = async () => (await pool.query("SELECT * FROM feedback")).rows;

  beforeAll(async () => {
    store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    pool = new pg.Pool({ connectionString: testDbUrl! });
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE TABLE feedback, chat_sessions");
  });
  afterAll(async () => {
    try {
      await pool.query("TRUNCATE TABLE feedback, chat_sessions");
    } finally {
      await store.close();
      await pool.end();
    }
  });

  it("stores a thumb with its context and answers 204 without a body", async () => {
    const sent = thumb({ comment: " pas\u0000 ", session_id: "ses_x", question: "mending mana?", answer: "Yang A." });
    const res = await appWith(store)(sent);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    const [row] = await rows();
    expect(row).toMatchObject({ ...sent, comment: "pas" });
    expect(row.created_at).toEqual(row.updated_at);
  });

  it("stores general feedback without a rating", async () => {
    expect((await appWith(store)({ id: randomUUID(), kind: "general", comment: "tambah mode terang" })).status).toBe(204);
    expect(await rows()).toMatchObject([{ kind: "general", rating: null, comment: "tambah mode terang" }]);
  });

  it("replaces everything sent under the same id, and clears a thumb", async () => {
    const send = appWith(store);
    const first = thumb({ rating: "down", comment: "salah harga" });
    await send(first);
    const [before] = await rows();

    await send({ ...first, id: first.id.toUpperCase(), rating: "up", comment: null });
    const [replaced, ...others] = await rows();
    expect(others).toEqual([]);
    expect(replaced).toMatchObject({ id: first.id, rating: "up", comment: null, created_at: before.created_at });
    expect(replaced.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());

    expect((await send({ ...first, rating: "none" })).status).toBe(204);
    expect(await rows()).toMatchObject([{ rating: "none" }]);
  });

  it("accepts feedback on a chat that has expired and been removed", async () => {
    await store.save("ses_lama", { messages: [], products: {} });
    const send = appWith(store);
    const sent = thumb({ session_id: "ses_lama" });
    await send(sent);
    await pool.query("UPDATE chat_sessions SET expires_at = NOW() - INTERVAL '1 minute'");
    expect(await store.deleteExpired()).toBe(1);
    expect((await send({ ...sent, rating: "down" })).status).toBe(204);
    expect(await rows()).toMatchObject([{ session_id: "ses_lama", rating: "down" }]);
  });

  it("does not use up questions, nor the other way round, and has a limit of its own", async () => {
    const send = appWith(store);
    const sent = thumb();
    for (let i = 0; i < 60; i++) expect((await send(sent)).status).toBe(204);
    const refused = await send(sent);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(await refused.json()).toHaveProperty("error");

    const ask = () => send({ raw_text: "tanpa link" }, { path: "/api/v1/preview" });
    expect([(await ask()).status, (await ask()).status, (await ask()).status]).toEqual([200, 200, 429]);

    const fresh = appWith(store);
    for (let i = 0; i < 3; i++) await fresh({ raw_text: "tanpa link" }, { path: "/api/v1/preview" });
    expect((await fresh(sent)).status).toBe(204);
  });
});

describe("feedback that cannot be stored", () => {
  it.each([
    ["no JSON", "bukan json", undefined],
    ["an id that is no UUID", thumb({ id: "1" }), "id"],
    ["an unknown kind", thumb({ kind: "bug" }), "kind"],
    ["an unknown rating", thumb({ rating: "5" }), "rating"],
    ["an answer without a rating", thumb({ rating: undefined }), "rating"],
    ["general feedback with a rating", { ...thumb(), kind: "general", comment: "a" }, "rating"],
    ["general feedback with an empty comment", { id: randomUUID(), kind: "general", comment: "  " }, "comment"],
    ["a comment that is too long", thumb({ comment: "a".repeat(2_001) }), "comment"],
    ["a question that is too long", thumb({ question: "a".repeat(4_001) }), "question"],
    ["an answer that is too long", thumb({ answer: "a".repeat(20_001) }), "answer"],
  ])("answers 400 for %s", async (_name, body, path) => {
    const res = await appWith(null)(body);
    expect(res.status).toBe(400);
    const { detail, errors } = (await res.json()) as { detail: string; errors?: { path: string }[] };
    expect(detail).toBeTruthy();
    if (path) expect(errors?.map((e) => e.path)).toEqual([path]);
  });

  it("answers 401 for a missing or wrong key", async () => {
    for (const key of ["", "salah"]) {
      const res = await appWith(null)(thumb(), { key });
      expect(res.status).toBe(401);
      expect(await res.json()).toHaveProperty("error");
    }
  });

  it("answers 503 when the database is down, and keeps the text out of the log", async () => {
    const logged = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
    const down = new PostgresSessionStore("postgresql://x:x@127.0.0.1:1/x");
    try {
      for (const store of [down, null]) {
        const res = await appWith(store)(thumb({ comment: "komentar rahasia", answer: "jawaban rahasia" }));
        expect(res.status).toBe(503);
        expect(await res.json()).toMatchObject({ code: "DATABASE_UNAVAILABLE", error: expect.any(String) });
      }
    } finally {
      await down.close();
    }
    expect(JSON.stringify(logged.map((spy) => spy.mock.calls))).not.toContain("rahasia");
  });
});
