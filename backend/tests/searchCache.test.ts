import "dotenv/config";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveLanguageModel } from "../src/agent/compatibilityAgent.js";
import { runFollowUp } from "../src/agent/followUp.js";
import { SEARCH_UNAVAILABLE_NOTE } from "../src/agent/research.js";
import { createApp } from "../src/app.js";
import { loadConfig, type AppConfig } from "../src/config.js";
import { PostgresSessionStore, type SessionRecord } from "../src/db/sessionStore.js";
import { isSearchPaused, tavilyReadPage, tavilySearch, withCreditLog } from "../src/services/tavily.js";
import { STUB_LLM_ENV, replyJson, stubLlm } from "./stubLlm.js";

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;

const FACTS = { maxResults: 5, includeAnswer: false };
const PAGE = "https://www.tokopedia.com/toko-a/adaptor-1730000001";
const isBlocked = (text: string) => text.includes("captcha");
const oneResult = () =>
  Response.json({ results: [{ title: "PSREF", url: "https://psref.test", content: "USB-C" }] });

let keyNumber = 0;
/** A fresh API key each time, because the quota pause is per key. */
function configFor(databaseUrl: string): AppConfig {
  keyNumber += 1;
  return loadConfig({ ...STUB_LLM_ENV, TAVILY_API_KEY: `dummy-${keyNumber}`, DATABASE_URL: databaseUrl });
}

function stubWeb(reply: (body: Record<string, unknown>) => Response | Promise<Response>) {
  const web = vi.fn(async (_url: string, init: RequestInit) => reply(JSON.parse(String(init.body))));
  vi.stubGlobal("fetch", web);
  return web;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.skipIf(!testDbUrl)("search cache (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let pool: pg.Pool;
  let config: AppConfig;

  beforeAll(async () => {
    store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    pool = new pg.Pool({ connectionString: testDbUrl! });
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE TABLE search_cache, search_usage");
    config = configFor(testDbUrl!);
  });
  afterAll(async () => {
    await store.close();
    await pool.end();
  });

  it("answers a repeated lookup from the cache, and pays when anything that changes the result differs", async () => {
    const web = stubWeb(oneResult);
    const first = await tavilySearch("T480  USB-C PD", config, FACTS);
    expect(await tavilySearch(" t480 usb-c pd", config, FACTS)).toEqual(first);
    expect(web).toHaveBeenCalledTimes(1);

    await tavilySearch("T480 USB-C PD", config, { ...FACTS, maxResults: 10 });
    await tavilySearch("T480 USB-C PD", config, { ...FACTS, domains: ["tokopedia.com"] });
    expect(web).toHaveBeenCalledTimes(3);
  });

  it("keeps facts for 7 days and prices for 6 hours, then asks again and drops expired rows", async () => {
    const web = stubWeb((body) =>
      body.urls ? Response.json({ results: [{ raw_content: "Rp150.000", images: [] }] }) : oneResult(),
    );
    await tavilySearch("fakta", config, FACTS);
    await tavilySearch("harga", config, { ...FACTS, forPrices: true });
    await tavilyReadPage(PAGE, config, { waitMs: 2_000, isBlocked });
    const { rows } = await pool.query(
      "SELECT ROUND(EXTRACT(EPOCH FROM expires_at - created_at) / 3600)::int AS hours FROM search_cache ORDER BY 1",
    );
    expect(rows.map((r) => r.hours)).toEqual([6, 6, 168]);

    await pool.query("UPDATE search_cache SET expires_at = NOW() - INTERVAL '1 second'");
    await tavilySearch("fakta", config, FACTS);
    expect(web).toHaveBeenCalledTimes(4);

    // Cleanup runs at most hourly, on a write.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2 * 60 * 60 * 1000 });
    await tavilySearch("fakta lain", config, FACTS);
    expect((await pool.query("SELECT 1 FROM search_cache WHERE expires_at <= NOW()")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM search_cache")).rowCount).toBe(2);
  });

  it("does not cache failures, empty results or blocked pages", async () => {
    const replies = [
      () => new Response("down", { status: 500 }),
      () => Response.json({ results: [] }),
      oneResult,
    ];
    const web = stubWeb((body) =>
      body.urls ? Response.json({ results: [{ raw_content: "captcha" }] }) : replies.shift()!(),
    );
    await expect(tavilySearch("x", config, FACTS)).rejects.toThrow("HTTP 500");
    expect((await tavilySearch("x", config, FACTS)).results).toEqual([]);
    expect((await tavilySearch("x", config, FACTS)).results).toHaveLength(1);
    const read = { waitMs: 2_000, isBlocked };
    expect(await tavilyReadPage(PAGE, config, read)).toBeNull();
    expect(await tavilyReadPage(PAGE, config, read)).toBeNull();
    expect(web).toHaveBeenCalledTimes(5);
  });

  it("makes one provider call for identical lookups at the same time", async () => {
    const reply = Promise.withResolvers<Response>();
    const web = stubWeb(() => reply.promise);
    const pending = ["Sama", "sama", " SAMA "].map((query) => tavilySearch(query, config, FACTS));
    await vi.waitFor(() => expect(web).toHaveBeenCalled());
    reply.resolve(oneResult());
    const results = await Promise.all(pending);
    expect(web).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r.results.length === 1)).toBe(true);
  });

  it("still caches a page that arrives after the caller stopped waiting", async () => {
    const reply = Promise.withResolvers<Response>();
    const web = stubWeb(() => reply.promise);
    expect(await tavilyReadPage(PAGE, config, { waitMs: 20, isBlocked })).toBeNull();
    await vi.waitFor(() => expect(web).toHaveBeenCalled());
    reply.resolve(Response.json({ results: [{ raw_content: "Rp150.000", images: [] }] }));
    await vi.waitFor(async () =>
      expect((await pool.query("SELECT 1 FROM search_cache")).rowCount).toBe(1),
    );
    expect(await tavilyReadPage(PAGE, config, { waitMs: 2_000, isBlocked })).toMatchObject({
      raw_content: "Rp150.000",
    });
    expect(web).toHaveBeenCalledTimes(1);
  });

  it("logs the credits of one message and reports the month in /health without any query", async () => {
    stubWeb((body) =>
      body.urls ? Response.json({ results: [{ raw_content: "Rp150.000", images: [] }] }) : oneResult(),
    );
    const info = vi.spyOn(console, "info");
    await withCreditLog(async () => {
      await tavilySearch("rahasia", config, FACTS);
      await tavilySearch("rahasia", config, FACTS);
      await tavilyReadPage(PAGE, config, { waitMs: 2_000, isBlocked });
    });
    await vi.waitFor(() =>
      expect(info).toHaveBeenCalledWith("[SiPasti] Message credits=1.2 (searches=1, pages=1, cacheHits=1)"),
    );
    await vi.waitFor(async () => {
      const text = await (await createApp({ config, sessionStore: store }).request("/health")).text();
      expect(JSON.parse(text).search_usage).toEqual({
        month: new Date().toISOString().slice(0, 7),
        credits: 1.2,
        searches: 1,
        pages: 1,
        cache_hits: 1,
      });
      expect(text).not.toContain("rahasia");
      expect(text).not.toContain(config.tavilyApiKey);
    });
  });
});

describe("search without its helpers", () => {
  it("still searches when the database is down", async () => {
    const config = configFor("postgresql://nobody:x@127.0.0.1:1/none");
    const web = stubWeb(oneResult);
    expect((await tavilySearch("a", config, FACTS)).results).toHaveLength(1);
    expect((await tavilySearch("a", config, FACTS)).results).toHaveLength(1);
    expect(web).toHaveBeenCalledTimes(2);
  });

  it("stops calling a provider whose quota is used up, then tries again later", async () => {
    const config = configFor("");
    const web = stubWeb(() => new Response("limit", { status: 432 }));
    await expect(tavilySearch("a", config, FACTS)).rejects.toThrow("HTTP 432");
    await expect(tavilySearch("b", config, FACTS)).rejects.toThrow("paused");
    expect(web).toHaveBeenCalledTimes(1);
    expect(isSearchPaused(config)).toBe(true);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31 * 60 * 1000 });
    web.mockImplementation(async () => oneResult());
    expect((await tavilySearch("b", config, FACTS)).results).toHaveLength(1);
  });

  it("tells the user once that live search is unavailable", async () => {
    const config = configFor("");
    let requests = 0;
    stubLlm({
      web: () => {
        requests += 1;
        return new Response("limit", { status: 432 });
      },
      followUp: [
        {
          tools: [
            { name: "search_web", input: { query: "T480 port" } },
            { name: "search_alternatives", input: { query: "adaptor" } },
          ],
        },
        replyJson({ answer: "Setahuku bisa." }),
      ],
    });
    const session = {
      session_id: "ses_test",
      status: "complete",
      locked_product: { title: "Charger GaN 65W", price_idr: 189000, url: null },
      product_specs: { description: "", specs: {}, scrape_mode: "live" },
      research_notes: { spec_lookups: [], reviews_checked: false },
      verdict: { verdict: "yellow", headline: "Tergantung", reasons: [], evidence: [] },
      alternatives: [],
      profile: { devices: [] },
      messages: [],
    } as unknown as SessionRecord;
    const askOnce = () =>
      runFollowUp({
        session,
        profile: session.profile,
        message: "bisa?",
        photo: null,
        model: resolveLanguageModel(config),
        config,
      });
    const expected = { answer: `Setahuku bisa. ${SEARCH_UNAVAILABLE_NOTE}` };
    expect(await askOnce()).toMatchObject(expected);
    const spent = requests;
    expect(spent).toBeLessThanOrEqual(2);
    expect(await askOnce()).toBeDefined();
    expect(requests).toBe(spent);
  });
});
