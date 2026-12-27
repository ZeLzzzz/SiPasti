import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import {
  DatabaseUnavailableError,
  PostgresSessionStore,
  type SessionStore,
} from "../src/db/sessionStore.js";
import { AnalyzeResponseSchema } from "../src/schemas.js";
import { STUB_LLM_ENV, replyJson, stubLlm, understandingJson } from "./stubLlm.js";

function deriveTestDatabaseUrl(): string | null {
  const baseUrl = process.env.DATABASE_URL?.trim();
  if (!baseUrl) return null;
  try {
    const parsed = new URL(baseUrl);
    parsed.pathname = "/sipasti_test";
    return parsed.toString();
  } catch {
    return null;
  }
}

const TEST_DB_URL = deriveTestDatabaseUrl();

function makeMockConfig(envOverrides: Record<string, string> = {}) {
  return loadConfig({
    PORT: "8000",
    DATABASE_URL: TEST_DB_URL ?? "",
    SIPASTI_API_KEY: "",
    RATE_LIMIT_WINDOW_MS: "60000",
    RATE_LIMIT_MAX_REQUESTS: "100",
    TAVILY_API_KEY: "",
    APIFY_API_TOKEN: "",
    BRIGHTDATA_API_KEY: "",
    LLM_PROVIDER: "gemini",
    GEMINI_API_KEY: "",
    OPENAI_API_KEY: "",
    OPENROUTER_API_KEY: "",
    ARNICT_API_KEY: "",
    SIPASTI_ALLOW_MOCK_FALLBACK: "true",
    ...envOverrides,
  });
}

describe.skipIf(!TEST_DB_URL)("PostgreSQL Session Persistence (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let adminPool: pg.Pool;

  beforeAll(async () => {
    store = new PostgresSessionStore(TEST_DB_URL!);
    const ok = await store.init();
    expect(ok).toBe(true);
    adminPool = new pg.Pool({ connectionString: TEST_DB_URL! });
  });

  beforeEach(async () => {
    await adminPool.query("TRUNCATE TABLE session_messages, analysis_sessions, search_cache RESTART IDENTITY CASCADE");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await store.close();
    await adminPool.end();
  });

  it("keeps the second product of a comparison for later questions", async () => {
    const page = readFileSync(new URL("./fixtures/shopee-product.html", import.meta.url), "utf8");
    const llm = stubLlm({ web: () => new Response(page) });
    const app = createApp({ config: makeMockConfig(STUB_LLM_ENV), sessionStore: store });
    const send = async (body: Record<string, unknown>) => {
      const res = await app.request("/api/v1/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return AnalyzeResponseSchema.parse(await res.json());
    };
    const first = await send({
      url: "https://shopee.co.id/product/171064051/25935268986",
      compare_with: { url: "https://shopee.co.id/product/59380628/24529004769" },
      question: "mending yang mana?",
    });
    const second = first.compared_product!.title;
    expect(second).toContain("celana pendek");

    const reply = await send({ session_id: first.session_id, question: "yang kedua bahannya apa?" });
    expect(reply.product.title).toBe(first.product.title);
    expect(reply.compared_product!.title).toBe(second);
    expect(llm.prompts.followUp).toContain("PRODUK KEDUA");
    expect(llm.prompts.followUp).toContain("Bahan : Lotto");
  });

  it("persists clarification -> answer -> follow-ups with locked product and survives store restart", async () => {
    const config = makeMockConfig(STUB_LLM_ENV);
    const llm = stubLlm({
      understanding: understandingJson({
        budget_idr: 350000,
        clarification: {
          question: "Laptop sama HP kamu tipe apa? Biar aku bisa cek dayanya cukup atau nggak.",
          missing_fields: ["laptop_model", "phone_model"],
        },
      }),
      followUp: replyJson({
        answer: "Garansinya tidak tercantum di data produk, coba tanya ke penjual ya.",
      }),
    });
    const app1 = createApp({ config, sessionStore: store });

    // /health confirms PostgreSQL ok
    const healthRes = await app1.request("/health");
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({
      ok: true,
      database_configured: true,
      database_ok: true,
    });

    // Turn 1: raw_text charger -> needs_clarification with session_id
    const turn1Res = await app1.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw_text:
          "Charger GaN 65W 3 Port Fast Charging, Putih Rp189.000. 2x USB-C, 1x USB-A. 65W saat 1 port, 45W saat 2 port atau lebih. PD 3.0, QC 4+",
        question: "Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu.",
      }),
    });
    expect(turn1Res.status).toBe(200);
    const turn1 = AnalyzeResponseSchema.parse(await turn1Res.json());
    expect(turn1.status).toBe("needs_clarification");
    expect(turn1.missing_fields).toEqual(["laptop_model", "phone_model"]);
    expect(turn1.session_id).toMatch(/^ses_[A-Za-z0-9_-]{20,}$/);

    const sessionId = turn1.session_id!;

    // Turn 2: answer clarification using only session_id + question
    const turn2Res = await app1.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: sessionId,
        question: "Lenovo IdeaPad 3, HP Samsung A54",
      }),
    });
    expect(turn2Res.status).toBe(200);
    const turn2 = AnalyzeResponseSchema.parse(await turn2Res.json());
    expect(turn2.session_id).toBe(sessionId);
    // The stub asks again, but the user already answered once: no clarification loop.
    expect(turn2.status).toBe("complete");
    expect(turn2.is_follow_up).toBe(false);
    expect(llm.calls.understanding).toBe(2);
    expect(turn2.product.title).toBe("Charger GaN 65W 3 Port Fast Charging, Putih");
    expect(turn2.product.price_idr).toBe(189000);
    expect(turn2.product.image_url).toBeNull();
    expect(turn2.reviews_checked).toBe(false);

    // Simulate service restart: brand-new PostgresSessionStore + Hono app
    const restartedStore = new PostgresSessionStore(TEST_DB_URL!);
    await restartedStore.init();
    const app2 = createApp({ config, sessionStore: restartedStore });

    try {
      // Turn 3: follow-up "Garansinya gimana?" on restarted app
      const turn3Res = await app2.request("/api/v1/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          question: "Garansinya gimana?",
        }),
      });
      expect(turn3Res.status).toBe(200);
      const turn3 = AnalyzeResponseSchema.parse(await turn3Res.json());
      expect(turn3.session_id).toBe(sessionId);
      expect(turn3.is_follow_up).toBe(true);
      expect(turn3.answer).toBeTruthy();
      expect(turn3.answer!.toLowerCase()).toContain("tidak tercantum");
      // Locked product MUST remain identical across follow-ups
      expect(turn3.product).toEqual(turn2.product);

      // Turn 4: SSE follow-up "Ada yang lebih murah?"
      const turn4Res = await app2.request("/api/v1/analyze/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          question: "Ada yang lebih murah?",
        }),
      });
      expect(turn4Res.status).toBe(200);
      expect(turn4Res.headers.get("content-type")).toContain("text/event-stream");
      const sseText = await turn4Res.text();
      expect(sseText).toContain("event: result");
      const resultBlock = sseText.split("\n\n").find((b) => b.includes("event: result"))!;
      const dataLine = resultBlock.split("\n").find((l) => l.startsWith("data:"))!;
      const turn4 = AnalyzeResponseSchema.parse(JSON.parse(dataLine.replace(/^data:\s*/, "")));
      expect(turn4.is_follow_up).toBe(true);
      expect(turn4.product).toEqual(turn2.product);
      // Every alternative must be strictly cheaper than 189.000 (or empty if none qualifies)
      for (const alt of turn4.alternatives) {
        expect(alt.price_idr).not.toBeNull();
        expect(alt.price_idr!).toBeLessThan(189000);
      }
      // Follow-ups after a result do not run the understanding call again.
      expect(llm.calls.understanding).toBe(2);
    } finally {
      await restartedStore.close();
    }
  });

  it("asks for the title on a blocked page, then may ask about the user once, then completes", async () => {
    const config = makeMockConfig(STUB_LLM_ENV);
    const app = createApp({ config, sessionStore: store });
    stubLlm({
      understanding: understandingJson({
        clarification: {
          question: "Tinggi dan berat badan kamu berapa? Biar ukurannya pas.",
          missing_fields: ["tinggi_badan", "product_name_or_screenshot"],
        },
      }),
    });
    const send = async (body: Record<string, unknown>) => {
      const res = await app.request("/api/v1/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(200);
      return AnalyzeResponseSchema.parse(await res.json());
    };

    const blocked = await send({
      url: "https://shopee.co.id/product/171064051/25935268986",
      question: "cocok gak buat gue?",
    });
    expect(blocked.missing_fields).toEqual(["product_name_or_screenshot"]);

    const titled = await send({
      session_id: blocked.session_id,
      question: "Celana Baggy Pria Rp149.000",
    });
    expect(titled.status).toBe("needs_clarification");
    expect(titled.missing_fields).toEqual(["tinggi_badan"]);
    expect(titled.product.title).toBe("Celana Baggy Pria");

    const done = await send({ session_id: blocked.session_id, question: "166 cm 44 kg" });
    expect(done.status).toBe("complete");
    expect(done.product.title).toBe("Celana Baggy Pria");
    // The product's own price must not be stored as the user's budget.
    expect((await store.getSession(blocked.session_id!))!.profile.budget_idr).toBeNull();
  });

  it("handles two simultaneous requests on the same session without losing any messages", async () => {
    const config = makeMockConfig();
    const app = createApp({ config, sessionStore: store });

    const initRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw_text: "Charger GaN 65W 3 Port Fast Charging Rp189.000",
        profile: { devices: ["Lenovo IdeaPad 3", "Samsung A54"], budget_idr: 350000 },
        question: "Cocok gak?",
      }),
    });
    const init = AnalyzeResponseSchema.parse(await initRes.json());
    const sessionId = init.session_id!;

    const [resA, resB] = await Promise.all([
      app.request("/api/v1/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, question: "Garansinya gimana?" }),
      }),
      app.request("/api/v1/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, question: "Aman buat kerja berat?" }),
      }),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const saved = await store.getSession(sessionId);
    expect(saved).not.toBeNull();
    const userContents = saved!.messages.filter((m) => m.role === "user").map((m) => m.content);
    expect(userContents).toContain("Garansinya gimana?");
    expect(userContents).toContain("Aman buat kerja berat?");
    // Initial (2) + Follow-up A (2) + Follow-up B (2) = 6 messages, none lost!
    expect(saved!.messages).toHaveLength(6);
  });

  it("keeps two different product sessions isolated and starts a new session on a different product URL", async () => {
    const config = makeMockConfig();
    const app = createApp({ config, sessionStore: store });

    const chargerRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw_text: "Charger GaN 65W 3 Port Rp189.000",
        profile: { devices: ["Lenovo IdeaPad 3"], budget_idr: 350000 },
      }),
    });
    const charger = AnalyzeResponseSchema.parse(await chargerRes.json());

    const jacketRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://www.tokopedia.com/officialstore/jaket-bomber-oversize-canvas-unisex",
        profile: { height_cm: 173, weight_kg: 68, budget_idr: 300000 },
      }),
    });
    const jacket = AnalyzeResponseSchema.parse(await jacketRes.json());

    expect(charger.session_id).not.toBe(jacket.session_id);

    // Follow-up on jacket stays about jacket; follow-up on charger stays about charger
    const jacketFollow = AnalyzeResponseSchema.parse(
      await (
        await app.request("/api/v1/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: jacket.session_id, question: "Garansinya gimana?" }),
        })
      ).json(),
    );
    expect(jacketFollow.product.title).toBe(jacket.product.title);

    // Passing a different product URL alongside charger's session_id starts a brand-new session
    const switchedRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: charger.session_id,
        url: "https://www.tokopedia.com/officialstore/daily-commuter-backpack-20l",
        profile: { devices: ["MacBook Pro 14"], budget_idr: 400000 },
      }),
    });
    const switched = AnalyzeResponseSchema.parse(await switchedRes.json());
    expect(switched.session_id).not.toBe(charger.session_id);
    expect(switched.product.title.toLowerCase()).toContain("backpack");
  });

  it("returns 404 for unknown and expired session_ids and deletes expired rows", async () => {
    const config = makeMockConfig();
    const app = createApp({ config, sessionStore: store });

    // Unknown session_id -> 404 on both REST and SSE
    const unknownRest = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "ses_nonexistent_id", question: "Halo?" }),
    });
    expect(unknownRest.status).toBe(404);
    expect(await unknownRest.json()).toMatchObject({ code: "SESSION_NOT_FOUND" });

    const unknownStream = await app.request("/api/v1/analyze/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "ses_nonexistent_id", question: "Halo?" }),
    });
    expect(unknownStream.status).toBe(404);

    // Create a session, force expires_at in the past -> 404 + row deleted
    const created = AnalyzeResponseSchema.parse(
      await (
        await app.request("/api/v1/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            raw_text: "Charger GaN 65W Rp189.000",
            profile: { devices: ["MacBook Pro 14"] },
          }),
        })
      ).json(),
    );
    await adminPool.query(
      "UPDATE analysis_sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE session_id = $1",
      [created.session_id],
    );

    const expiredRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: created.session_id, question: "Garansinya?" }),
    });
    expect(expiredRes.status).toBe(404);

    const checkRow = await adminPool.query(
      "SELECT 1 FROM analysis_sessions WHERE session_id = $1",
      [created.session_id],
    );
    expect(checkRow.rowCount).toBe(0);
  });

  it("degrades gracefully when DB is down: /health shows database_ok=false, initial analysis returns 200 without session_id, follow-up returns 503", async () => {
    const brokenStore: SessionStore = {
      configured: true,
      async init() {
        return false;
      },
      async ping() {
        return false;
      },
      async createSession() {
        return null;
      },
      async getSession() {
        throw new DatabaseUnavailableError("Simulated DB outage");
      },
      async appendMessages() {
        throw new DatabaseUnavailableError("Simulated DB outage");
      },
      async updateSession() {
        throw new DatabaseUnavailableError("Simulated DB outage");
      },
      async withSessionLock(_id, fn) {
        return fn();
      },
      async deleteExpired() {
        return 0;
      },
      async close() {
        return undefined;
      },
    };

    const config = makeMockConfig();
    const app = createApp({ config, sessionStore: brokenStore });

    const health = await (await app.request("/health")).json();
    expect(health).toMatchObject({
      ok: true,
      database_configured: true,
      database_ok: false,
    });

    // First analysis WITHOUT session_id still succeeds (200) with session_id=null
    const firstRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw_text: "Charger GaN 65W Rp189.000",
        profile: { devices: ["Lenovo IdeaPad 3"] },
      }),
    });
    expect(firstRes.status).toBe(200);
    const first = AnalyzeResponseSchema.parse(await firstRes.json());
    expect(first.session_id).toBeNull();

    // Follow-up WITH session_id returns 503 cleanly on both REST & SSE
    const followRest = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "ses_any", question: "Garansinya?" }),
    });
    expect(followRest.status).toBe(503);
    expect(await followRest.json()).toMatchObject({ code: "DATABASE_UNAVAILABLE" });

    const followStream = await app.request("/api/v1/analyze/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "ses_any", question: "Garansinya?" }),
    });
    expect(followStream.status).toBe(503);
  });
});
