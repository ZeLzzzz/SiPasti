import "dotenv/config";
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import {
  PostgresDailyLimitStore,
  hashNetwork,
  jakartaDay,
  normalizeNetwork,
  secondsUntilJakartaMidnight,
  type DailyLimitStore,
} from "../src/db/dailyLimitStore.js";
import { DatabaseUnavailableError, PostgresSessionStore, type SessionStore } from "../src/db/sessionStore.js";
import { PostgresWatchStore } from "../src/db/watchStore.js";
import { HealthResponseSchema } from "../src/schemas.js";
import type { WatchClock } from "../src/services/priceWatch.js";
import { STUB_LLM_ENV, stubLlm } from "./stubLlm.js";

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;
const KEY = "sipasti_0123456789abcdef0123456789abcdef";

function makeClock(initialIso: string) {
  let current = new Date(initialIso);
  const clock: WatchClock = { now: () => new Date(current.getTime()) };
  return {
    clock,
    now: () => new Date(current.getTime()),
    set(iso: string) {
      current = new Date(iso);
    },
  };
}

function makeImageForm(name = "laptop.png") {
  const form = new FormData();
  form.append(
    "file",
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type: "image/png" }),
  );
  return form;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("daily limit helpers (timezone, network normalization, HMAC)", () => {
  it("computes Jakarta calendar day and seconds until 00:00 WIB at day boundaries", () => {
    // 2027-01-01 23:59:59 WIB = 2027-01-01T16:59:59.000Z
    const lastSecond = new Date("2027-01-01T16:59:59.000Z");
    expect(jakartaDay(lastSecond)).toBe("2027-01-01");
    expect(secondsUntilJakartaMidnight(lastSecond)).toBe(1);

    // 2027-01-02 00:00:00 WIB = 2027-01-01T17:00:00.000Z
    const firstSecond = new Date("2027-01-01T17:00:00.000Z");
    expect(jakartaDay(firstSecond)).toBe("2027-01-02");
    expect(secondsUntilJakartaMidnight(firstSecond)).toBe(86_400);

    // 2027-01-01 12:00:00 WIB = 2027-01-01T05:00:00.000Z
    const noon = new Date("2027-01-01T05:00:00.000Z");
    expect(jakartaDay(noon)).toBe("2027-01-01");
    expect(secondsUntilJakartaMidnight(noon)).toBe(43_200);
  });

  it("normalizes IPv4, IPv4-mapped IPv6 (::ffff:), and IPv6 /64 prefixes", () => {
    expect(normalizeNetwork("203.0.113.10")).toBe("203.0.113.10");
    expect(normalizeNetwork("203.0.113.10:54321")).toBe("203.0.113.10");
    expect(normalizeNetwork("::ffff:203.0.113.10")).toBe("203.0.113.10");
    expect(normalizeNetwork("::FFFF:203.0.113.10")).toBe("203.0.113.10");
    expect(normalizeNetwork("0:0:0:0:0:ffff:cb00:710a")).toBe("203.0.113.10");

    // Two IPv6 addresses in the same /64 collapse to the same prefix.
    expect(normalizeNetwork("2001:db8:abcd:0012::1")).toBe("2001:0db8:abcd:0012::/64");
    expect(normalizeNetwork("2001:0DB8:ABCD:12:ffff:1234:5678:9abc")).toBe("2001:0db8:abcd:0012::/64");
    expect(normalizeNetwork("[2001:db8:abcd:12::42]:443")).toBe("2001:0db8:abcd:0012::/64");
    // Different /64 prefix produces a different bucket.
    expect(normalizeNetwork("2001:db8:abcd:13::1")).toBe("2001:0db8:abcd:0013::/64");
    expect(normalizeNetwork("unknown")).toBe("unknown");
  });

  it("hashes day + network with HMAC using the server secret, never raw IP or API key", () => {
    const secret = "postgresql://user:server-only-password@localhost:5432/sipasti";
    const h1 = hashNetwork("2027-01-01", "203.0.113.10", secret);
    const h2 = hashNetwork("2027-01-01", "::ffff:203.0.113.10", secret);
    const hNextDay = hashNetwork("2027-01-02", "203.0.113.10", secret);
    const hWithApiKey = hashNetwork("2027-01-01", "203.0.113.10", KEY);

    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(hNextDay);
    expect(h1).not.toBe(hWithApiKey);
    expect(h1).not.toContain("203.0.113.10");
  });
});

describe("without a database or when the database fails while counting", () => {
  it("disables daily limits without a database and reports daily_questions: null in /health", async () => {
    const llm = stubLlm({});
    const config = loadConfig({
      ...STUB_LLM_ENV,
      DATABASE_URL: "",
      SIPASTI_API_KEY: KEY,
      RATE_LIMIT_MAX_REQUESTS: "100",
      DAILY_LIMIT_TOTAL: "1",
      DAILY_LIMIT_PER_NETWORK: "1",
    });
    const app = createApp({ config, sessionStore: null });

    const health = HealthResponseSchema.parse(await (await app.request("/health")).json());
    expect(health.daily_questions).toBeNull();

    for (let i = 0; i < 3; i++) {
      const res = await app.request("/api/v1/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": KEY,
          "CF-Connecting-IP": "203.0.113.10",
        },
        body: JSON.stringify({ message: `halo ${i}` }),
      });
      expect(res.status).toBe(200);
    }
    expect(llm.requests).toHaveLength(3);
  });

  it("allows the question and logs one line without IP or hash when the database fails while counting", async () => {
    stubLlm({});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ip = "198.51.100.77";
    const fakeSecret = "postgresql://user:supersecret@localhost:5432/sipasti";
    const expectedHash = hashNetwork("2027-01-01", ip, fakeSecret);

    const brokenStore: SessionStore = {
      configured: true,
      init: async () => false,
      ping: async () => false,
      get: async () => {
        throw new DatabaseUnavailableError("db down");
      },
      save: async () => {
        throw new DatabaseUnavailableError("db down");
      },
      saveFeedback: async () => {
        throw new DatabaseUnavailableError("db down");
      },
      withSessionLock: (_id, fn) => fn(),
      deleteExpired: async () => 0,
      close: async () => {},
    };
    const brokenDailyLimit: DailyLimitStore = {
      configured: true,
      consume: async () => {
        throw new DatabaseUnavailableError(`connection failed for ${ip} ${expectedHash}`);
      },
      usedOnDay: async () => {
        throw new DatabaseUnavailableError("db down");
      },
    };

    const config = loadConfig({
      ...STUB_LLM_ENV,
      DATABASE_URL: fakeSecret,
      SIPASTI_API_KEY: KEY,
      RATE_LIMIT_MAX_REQUESTS: "100",
    });
    const { clock } = makeClock("2027-01-01T05:00:00.000Z");
    const app = createApp({
      config,
      sessionStore: brokenStore,
      dailyLimitStore: brokenDailyLimit,
      dailyLimitClock: clock,
    });

    const res = await app.request("/api/v1/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": KEY,
        "CF-Connecting-IP": ip,
      },
      body: JSON.stringify({ message: "halo" }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ session_id: null, answer: "Oke." });

    const limitLogs = warnSpy.mock.calls
      .map((args) => args.map(String).join(" "))
      .filter((line) => line.includes("Daily question limit"));
    expect(limitLogs).toHaveLength(1);
    for (const call of warnSpy.mock.calls) {
      const line = call.map(String).join(" ");
      expect(line).not.toContain(ip);
      expect(line).not.toContain(expectedHash);
    }

    const health = HealthResponseSchema.parse(await (await app.request("/health")).json());
    expect(health.daily_questions).toBeNull();
  });
});

describe.skipIf(!testDbUrl)("daily question limits end-to-end (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let watchStore: PostgresWatchStore;
  let pool: pg.Pool;

  function buildApp(options: {
    clock?: WatchClock;
    totalLimit?: number;
    perNetworkLimit?: number;
    rateLimit?: number;
    llmConfigured?: boolean;
    sessionStore?: PostgresSessionStore;
    tavilyKey?: string;
  } = {}) {
    const activeStore = options.sessionStore ?? store;
    const config = loadConfig({
      ...(options.llmConfigured === false
        ? { LLM_PROVIDER: "gemini", GEMINI_API_KEY: "", OPENROUTER_API_KEY: "", OPENAI_API_KEY: "", ARNICT_API_KEY: "" }
        : STUB_LLM_ENV),
      DATABASE_URL: testDbUrl!,
      SIPASTI_API_KEY: KEY,
      RATE_LIMIT_MAX_REQUESTS: String(options.rateLimit ?? 1000),
      DAILY_LIMIT_TOTAL: String(options.totalLimit ?? 300),
      DAILY_LIMIT_PER_NETWORK: String(options.perNetworkLimit ?? 40),
      TAVILY_API_KEY: options.tavilyKey ?? "",
    });
    const app = createApp({
      config,
      sessionStore: activeStore,
      watchStore: activeStore === store ? watchStore : new PostgresWatchStore(activeStore),
      dailyLimitStore: new PostgresDailyLimitStore(activeStore, config.databaseUrl),
      dailyLimitClock: options.clock,
    });
    return { app, config };
  }

  function postChat(app: ReturnType<typeof createApp>, ip: string, body: Record<string, unknown>, path = "/api/v1/chat") {
    return app.request(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": KEY,
        "CF-Connecting-IP": ip,
      },
      body: JSON.stringify(body),
    });
  }

  beforeAll(async () => {
    store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    watchStore = new PostgresWatchStore(store);
    pool = new pg.Pool({ connectionString: testDbUrl! });
  });

  beforeEach(async () => {
    await pool.query("TRUNCATE TABLE daily_questions, chat_sessions, feedback, price_watches");
  });

  afterAll(async () => {
    try {
      await pool.query("TRUNCATE TABLE daily_questions, chat_sessions, feedback, price_watches");
    } finally {
      await store.close();
      await pool.end();
    }
  });

  it("AC-1 & AC-5: enforces per-network and total daily limits across /chat, /chat/stream, and /identify-device without calling the model or search, and reports usage in /health", async () => {
    const tc = makeClock("2027-01-01T05:00:00.000Z"); // 12:00:00 WIB -> 43200s until 00:00 WIB
    const webCalls: string[] = [];
    const llm = stubLlm({
      web: (url) => {
        webCalls.push(url);
        return new Response("{}");
      },
    });
    const { app } = buildApp({
      clock: tc.clock,
      totalLimit: 4,
      perNetworkLimit: 2,
      tavilyKey: "dummy-tavily-key",
    });

    const healthBefore = HealthResponseSchema.parse(await (await app.request("/health")).json());
    expect(healthBefore.daily_questions).toEqual({ used: 0, limit: 4, limit_per_network: 2 });

    // Network A uses 1 via /chat and 1 via /chat/stream -> reaches per-network limit of 2.
    expect((await postChat(app, "203.0.113.1", { message: "satu" }, "/api/v1/chat")).status).toBe(200);
    const streamOk = await postChat(app, "203.0.113.1", { message: "dua" }, "/api/v1/chat/stream");
    expect(streamOk.status).toBe(200);
    expect(streamOk.headers.get("content-type")).toContain("text/event-stream");
    await streamOk.text();

    const callsBeforeRefusal = llm.requests.length;

    // 3rd from Network A on /chat -> 429 DAILY_LIMIT with Retry-After until 00:00 WIB.
    const refChat = await postChat(app, "203.0.113.1", { message: "tiga" }, "/api/v1/chat");
    expect(refChat.status).toBe(429);
    expect(refChat.headers.get("retry-after")).toBe("43200");
    expect(await refChat.json()).toMatchObject({ code: "DAILY_LIMIT", error: expect.any(String) });

    // 3rd from Network A on /chat/stream -> plain JSON 429 DAILY_LIMIT before anything streams.
    const refStream = await postChat(app, "203.0.113.1", { message: "empat" }, "/api/v1/chat/stream");
    expect(refStream.status).toBe(429);
    expect(refStream.headers.get("content-type")).toContain("application/json");
    expect(refStream.headers.get("retry-after")).toBe("43200");
    expect(await refStream.json()).toMatchObject({ code: "DAILY_LIMIT", error: expect.any(String) });

    // 3rd from Network A on /identify-device -> 429 DAILY_LIMIT.
    const refIdentify = await app.request("/api/v1/identify-device", {
      method: "POST",
      headers: { "X-API-Key": KEY, "CF-Connecting-IP": "203.0.113.1" },
      body: makeImageForm(),
    });
    expect(refIdentify.status).toBe(429);
    expect(refIdentify.headers.get("retry-after")).toBe("43200");
    expect(await refIdentify.json()).toMatchObject({ code: "DAILY_LIMIT" });

    // Refused questions never called the model or Tavily, and never bumped the DB count.
    expect(llm.requests.length).toBe(callsBeforeRefusal);
    expect(webCalls).toEqual([]);
    expect(HealthResponseSchema.parse(await (await app.request("/health")).json()).daily_questions).toEqual({
      used: 2,
      limit: 4,
      limit_per_network: 2,
    });

    // Network B can still send 2 (1 /identify-device + 1 /chat), bringing total to 4.
    const idOk = await app.request("/api/v1/identify-device", {
      method: "POST",
      headers: { "X-API-Key": KEY, "CF-Connecting-IP": "203.0.113.2" },
      body: makeImageForm(),
    });
    expect(idOk.status).toBe(200);
    expect((await postChat(app, "203.0.113.2", { message: "dari B" })).status).toBe(200);

    // Total limit (4) is now reached: Network C with 0 questions is also refused and adds no row.
    const refTotal = await postChat(app, "203.0.113.3", { message: "dari C" });
    expect(refTotal.status).toBe(429);
    expect(refTotal.headers.get("retry-after")).toBe("43200");
    expect(await refTotal.json()).toMatchObject({ code: "DAILY_LIMIT" });

    const { rows } = await pool.query<{ day: string; network: string; count: number }>(
      "SELECT day, network, count FROM daily_questions",
    );
    expect(rows).toHaveLength(2);
    expect(rows.reduce((sum, r) => sum + r.count, 0)).toBe(4);
    expect(HealthResponseSchema.parse(await (await app.request("/health")).json()).daily_questions).toEqual({
      used: 4,
      limit: 4,
      limit_per_network: 2,
    });
  });

  it("AC-2: never counts refused requests before the model, keeps per-minute 429 without code, and keeps /preview, /watches, and /feedback working after the daily limit", async () => {
    const tc = makeClock("2027-01-01T05:00:00.000Z");
    stubLlm({});
    const { app } = buildApp({ clock: tc.clock, totalLimit: 1, perNetworkLimit: 1, rateLimit: 100 });
    const ip = "203.0.113.50";
    const deviceId = randomUUID();

    // 1. Bad API key -> 401 (not counted)
    const badKey = await app.request("/api/v1/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": "wrong", "CF-Connecting-IP": ip },
      body: JSON.stringify({ message: "halo" }),
    });
    expect(badKey.status).toBe(401);

    // 2. Invalid JSON -> 400 and validation error -> 422 (not counted)
    const badJson = await app.request("/api/v1/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": KEY, "CF-Connecting-IP": ip },
      body: "{broken",
    });
    expect(badJson.status).toBe(400);
    expect((await postChat(app, ip, { message: "   " })).status).toBe(422);

    // 3. Unknown session -> 404 SESSION_NOT_FOUND (not counted)
    const missingSession = await postChat(app, ip, { session_id: "ses_tidak_ada", message: "halo" });
    expect(missingSession.status).toBe(404);
    expect(await missingSession.json()).toMatchObject({ code: "SESSION_NOT_FOUND" });

    // 4. Invalid /identify-device upload -> 400 (not counted)
    const emptyForm = new FormData();
    const badUpload = await app.request("/api/v1/identify-device", {
      method: "POST",
      headers: { "X-API-Key": KEY, "CF-Connecting-IP": ip },
      body: emptyForm,
    });
    expect(badUpload.status).toBe(400);

    // 5. LLM not configured -> 503 LLM_UNAVAILABLE (not counted)
    const { app: noLlmApp } = buildApp({ clock: tc.clock, totalLimit: 1, perNetworkLimit: 1, llmConfigured: false });
    const noLlm = await postChat(noLlmApp, ip, { message: "halo" });
    expect(noLlm.status).toBe(503);
    expect(await noLlm.json()).toMatchObject({ code: "LLM_UNAVAILABLE" });

    // 6. Per-minute 429 stays without `code` and is NOT counted in daily_questions.
    const { app: tightRateApp } = buildApp({ clock: tc.clock, totalLimit: 10, perNetworkLimit: 10, rateLimit: 1 });
    expect(
      (
        await tightRateApp.request("/api/v1/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-API-Key": KEY, "CF-Connecting-IP": ip },
          body: JSON.stringify({ raw_text: "tanpa link" }),
        })
      ).status,
    ).toBe(200);
    const rateLimited = await postChat(tightRateApp, ip, { message: "terlalu cepat" });
    expect(rateLimited.status).toBe(429);
    const rateBody = (await rateLimited.json()) as Record<string, unknown>;
    expect(rateBody.code).toBeUndefined();

    // Still 0 daily questions used after all of the above!
    expect(HealthResponseSchema.parse(await (await app.request("/health")).json()).daily_questions?.used).toBe(0);

    // Use up the single daily question.
    expect((await postChat(app, ip, { message: "pertanyaan satu" })).status).toBe(200);
    expect((await postChat(app, ip, { message: "pertanyaan dua" })).status).toBe(429);

    // After the daily limit is exhausted, /preview, /watches, and /feedback still work and do not change the count.
    const previewRes = await app.request("/api/v1/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": KEY, "CF-Connecting-IP": ip },
      body: JSON.stringify({ raw_text: "tanpa link" }),
    });
    expect(previewRes.status).toBe(200);

    const watchesRes = await app.request("/api/v1/watches", {
      method: "GET",
      headers: { "X-API-Key": KEY, "X-Device-Id": deviceId, "CF-Connecting-IP": ip },
    });
    expect(watchesRes.status).toBe(200);

    const feedbackRes = await app.request("/api/v1/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": KEY, "CF-Connecting-IP": ip },
      body: JSON.stringify({ id: randomUUID(), kind: "general", comment: "bagus" }),
    });
    expect(feedbackRes.status).toBe(204);

    expect(HealthResponseSchema.parse(await (await app.request("/health")).json()).daily_questions?.used).toBe(1);
  });

  it("concurrency: 40+ questions sent at the same moment never exceed the per-network or total limit", async () => {
    const tc = makeClock("2027-01-01T05:00:00.000Z");
    stubLlm({});

    // 45 concurrent requests from one network with per-network limit 40 -> exactly 40 succeed, 5 get 429 DAILY_LIMIT.
    const { app } = buildApp({ clock: tc.clock, totalLimit: 300, perNetworkLimit: 40, rateLimit: 1000 });
    const responses = await Promise.all(
      Array.from({ length: 45 }, (_, i) => postChat(app, "203.0.113.88", { message: `q ${i}` })),
    );
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(40);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);

    const { rows } = await pool.query<{ count: number }>("SELECT count FROM daily_questions");
    expect(rows).toEqual([{ count: 40 }]);

    // Also test concurrent requests across many networks hitting the total limit.
    await pool.query("TRUNCATE TABLE daily_questions");
    const { app: totalApp } = buildApp({ clock: tc.clock, totalLimit: 10, perNetworkLimit: 40, rateLimit: 1000 });
    const multiResponses = await Promise.all(
      Array.from({ length: 18 }, (_, i) => postChat(totalApp, `203.0.113.${i + 1}`, { message: `m ${i}` })),
    );
    expect(multiResponses.filter((r) => r.status === 200)).toHaveLength(10);
    expect(multiResponses.filter((r) => r.status === 429)).toHaveLength(8);
    const totalSum = await pool.query<{ sum: number }>("SELECT COALESCE(SUM(count), 0)::int AS sum FROM daily_questions");
    expect(totalSum.rows[0].sum).toBe(10);
  }, 20_000);

  it("AC-3 & AC-6: resets at 00:00 WIB (last second vs first second), persists across restart, stores only HMAC, and cleans up old days", async () => {
    const tc = makeClock("2027-01-01T16:59:59.000Z"); // 2027-01-01 23:59:59 WIB
    stubLlm({});
    const ip = "203.0.113.77";

    const { app } = buildApp({ clock: tc.clock, totalLimit: 10, perNetworkLimit: 2 });
    expect((await postChat(app, ip, { message: "satu" })).status).toBe(200);
    expect((await postChat(app, ip, { message: "dua" })).status).toBe(200);

    // At 23:59:59 WIB: refused with Retry-After: 1.
    const atLastSecond = await postChat(app, ip, { message: "tiga" });
    expect(atLastSecond.status).toBe(429);
    expect(atLastSecond.headers.get("retry-after")).toBe("1");
    expect(await atLastSecond.json()).toMatchObject({ code: "DAILY_LIMIT" });

    // AC-6: verify DB row stores HMAC of day+network keyed by DATABASE_URL, never the raw IP or API-key HMAC.
    const stored = await pool.query<{ day: string; network: string; count: number }>(
      "SELECT day, network, count FROM daily_questions",
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0].day).toBe("2027-01-01");
    expect(stored.rows[0].count).toBe(2);
    expect(stored.rows[0].network).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.rows[0].network).not.toContain(ip);
    const apiKeyHmac = createHmac("sha256", KEY).update(`daily_questions:v1:2027-01-01:${ip}`).digest("hex");
    expect(stored.rows[0].network).not.toBe(apiKeyHmac);

    // Restart: a second store & app instance on the same DB still sees the count and still refuses!
    const restartedStore = new PostgresSessionStore(testDbUrl!);
    try {
      const { app: restartedApp } = buildApp({
        clock: tc.clock,
        totalLimit: 10,
        perNetworkLimit: 2,
        sessionStore: restartedStore,
      });
      const afterRestartRefused = await postChat(restartedApp, ip, { message: "setelah restart" });
      expect(afterRestartRefused.status).toBe(429);
      expect(afterRestartRefused.headers.get("retry-after")).toBe("1");
      expect(
        HealthResponseSchema.parse(await (await restartedApp.request("/health")).json()).daily_questions,
      ).toEqual({ used: 2, limit: 10, limit_per_network: 2 });

      // Advance 1 second to 2027-01-02 00:00:00 WIB: count starts from 0 again!
      tc.set("2027-01-01T17:00:00.000Z");
      expect(
        HealthResponseSchema.parse(await (await restartedApp.request("/health")).json()).daily_questions,
      ).toEqual({ used: 0, limit: 10, limit_per_network: 2 });

      // Earlier day's row is removed by periodic cleanup even before anyone asks on the new day.
      await restartedStore.deleteExpired(tc.now());
      const afterCleanup = await pool.query("SELECT * FROM daily_questions");
      expect(afterCleanup.rowCount).toBe(0);

      // Asking on the first second of the new day succeeds.
      expect((await postChat(restartedApp, ip, { message: "hari baru" })).status).toBe(200);
      expect(
        HealthResponseSchema.parse(await (await restartedApp.request("/health")).json()).daily_questions,
      ).toEqual({ used: 1, limit: 10, limit_per_network: 2 });
    } finally {
      await restartedStore.close();
    }
  });

  it("groups IPv6 addresses in the same /64 together, separates different /64s, and merges ::ffff: with IPv4", async () => {
    const tc = makeClock("2027-01-01T05:00:00.000Z");
    stubLlm({});
    const { app } = buildApp({ clock: tc.clock, totalLimit: 20, perNetworkLimit: 2 });

    // Same IPv6 /64 shares the limit of 2.
    expect((await postChat(app, "2001:db8:abcd:0012::1", { message: "v6 a" })).status).toBe(200);
    expect((await postChat(app, "2001:db8:abcd:12:9999:aaaa:bbbb:cccc", { message: "v6 b" })).status).toBe(200);
    const sameSubnetRefused = await postChat(app, "2001:db8:abcd:12::ffff", { message: "v6 c" });
    expect(sameSubnetRefused.status).toBe(429);
    expect(await sameSubnetRefused.json()).toMatchObject({ code: "DAILY_LIMIT" });

    // Different IPv6 /64 gets its own limit.
    expect((await postChat(app, "2001:db8:abcd:13::1", { message: "v6 other /64" })).status).toBe(200);

    // ::ffff:1.2.3.4 shares the exact same bucket as 1.2.3.4.
    expect((await postChat(app, "1.2.3.4", { message: "v4 1" })).status).toBe(200);
    expect((await postChat(app, "::ffff:1.2.3.4", { message: "v4 mapped 2" })).status).toBe(200);
    const mappedRefused = await postChat(app, "::ffff:0102:0304", { message: "v4 mapped hex 3" });
    expect(mappedRefused.status).toBe(429);
    expect(await mappedRefused.json()).toMatchObject({ code: "DAILY_LIMIT" });
  });
});
