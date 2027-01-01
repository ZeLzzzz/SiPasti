import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { DatabaseUnavailableError, PostgresSessionStore, type SessionStore } from "../src/db/sessionStore.js";
import { ChatResponseSchema } from "../src/schemas.js";
import { STUB_LLM_ENV, stubLlm } from "./stubLlm.js";

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;
const PRODUCT_URL = "https://shopee.co.id/product/171064051/25935268986";
const page = readFileSync(new URL("./fixtures/shopee-product.html", import.meta.url), "utf8");

function appWith(store: SessionStore) {
  const config = loadConfig({ ...STUB_LLM_ENV, DATABASE_URL: testDbUrl ?? "", RATE_LIMIT_MAX_REQUESTS: "100" });
  const app = createApp({ config, sessionStore: store });
  return (body: Record<string, unknown>, path = "/api/v1/chat") =>
    app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
}
const read = async (res: Response) => ChatResponseSchema.parse(await res.json());

describe.skipIf(!testDbUrl)("stored chats (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let pool: pg.Pool;

  beforeAll(async () => {
    store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    pool = new pg.Pool({ connectionString: testDbUrl! });
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE TABLE chat_sessions, search_cache");
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    try {
      await pool.query("TRUNCATE TABLE chat_sessions, search_cache");
    } finally {
      await store.close();
      await pool.end();
    }
  });

  it("remembers pages, products and what the user said for the next message, also after a restart", async () => {
    stubLlm({
      web: () => new Response(page),
      steps: [
        { tools: [{ name: "buka_halaman", input: { url: "BRG1" } }] },
        "Bagus.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const first = await read(await appWith(store)({ message: "hpku samsung a54, bagus?", links: [{ url: PRODUCT_URL }] }));
    expect(first.session_id).toMatch(/^ses_[\w-]{20,}$/);

    const restarted = new PostgresSessionStore(testDbUrl!);
    try {
      const llm = stubLlm({ web: () => new Response(page), steps: ["Setahun.\n@KARTU: BRG1\n@SARAN:"] });
      const second = await read(await appWith(restarted)({ session_id: first.session_id, message: "garansinya?" }));
      expect(second).toMatchObject({ session_id: first.session_id, answer: "Setahun.", sources: [] });
      expect(second.cards[0].url).toBe(PRODUCT_URL);
      const sent = JSON.stringify(llm.requests[0].messages);
      expect(sent).toContain("Garansi Resmi 1 Tahun");
      expect(sent).toContain("hpku samsung a54, bagus?");
      expect(sent).toContain("BRG1 = SIMGOT EW300");
      // Everything the model did in the first message is still there, in order.
      expect(llm.requests[0].messages.map((m) => m.role)).toEqual([
        "system", "user", "assistant", "tool", "assistant", "tool", "assistant", "user",
      ]);
    } finally {
      await restarted.close();
    }
  });

  it("answers two messages at the same time one after the other, without losing any", async () => {
    stubLlm({});
    const send = appWith(store);
    const { session_id } = await read(await send({ message: "satu" }));
    const both = await Promise.all([send({ session_id, message: "dua" }), send({ session_id, message: "tiga" })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    const { messages } = (await store.get(session_id!))!;
    expect(messages.filter((m) => m.role === "user").map((m) => m.content)).toEqual(["satu", "dua", "tiga"]);
    expect(messages).toHaveLength(6);
  });

  it("answers 404 for unknown and expired chats before streaming, and cleans up", async () => {
    stubLlm({});
    const send = appWith(store);
    const { session_id } = await read(await send({ message: "halo" }));
    await pool.query("UPDATE chat_sessions SET expires_at = NOW() - INTERVAL '1 minute'");
    for (const id of [session_id, "ses_tidak_ada"]) {
      for (const path of ["/api/v1/chat", "/api/v1/chat/stream"]) {
        const res = await send({ session_id: id, message: "lagi" }, path);
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ code: "SESSION_NOT_FOUND" });
      }
    }
    expect(await store.deleteExpired()).toBe(1);
  });
});

describe("without a database", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("still answers a new chat, and refuses to continue one", async () => {
    const down = () => Promise.reject(new DatabaseUnavailableError("down"));
    const store: SessionStore = {
      configured: true,
      init: async () => false,
      ping: async () => false,
      get: down,
      save: down,
      saveFeedback: down,
      withSessionLock: (_id, fn) => fn(),
      deleteExpired: async () => 0,
      close: async () => {},
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    stubLlm({});
    const send = appWith(store);
    expect(await read(await send({ message: "halo" }))).toMatchObject({ session_id: null, answer: "Oke." });
    for (const path of ["/api/v1/chat", "/api/v1/chat/stream"]) {
      const res = await send({ session_id: "ses_x", message: "lagi" }, path);
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ code: "DATABASE_UNAVAILABLE" });
    }
  });
});
