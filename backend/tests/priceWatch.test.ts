import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { describeSessionWatches } from "../src/agent/chat.js";
import { claimsMissingProposal } from "../src/agent/chat.js";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { PostgresSessionStore } from "../src/db/sessionStore.js";
import { PostgresWatchStore, type WatchRow } from "../src/db/watchStore.js";
import {
  ChatResponseSchema,
  WatchListResponseSchema,
  WatchSchema,
  type ProductCard,
} from "../src/schemas.js";
import {
  PriceWatchService,
  WatchScheduler,
  computeCheckUpdate,
  extractWatchedPrice,
  type WatchClock,
} from "../src/services/priceWatch.js";
import { parseTokopediaPage, type ShopPage, type ShopPageResult } from "../src/services/shopPage.js";
import { STUB_LLM_ENV, stubLlm } from "./stubLlm.js";

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;
const KEY = "sipasti_0123456789abcdef0123456789abcdef";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const TOKOPEDIA_HTML = fixture("tokopedia-variants.html");
const SHOPEE_HTML = fixture("shopee-product.html");
const TOKOPEDIA_URL = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp";
const TOKOPEDIA_URL_2 = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-second";
const SHOPEE_URL = "https://shopee.co.id/product/171064051/25935268986";

function makeClock(initial = "2027-01-01T10:00:00.000Z") {
  let current = new Date(initial);
  const clock: WatchClock = { now: () => new Date(current.getTime()) };
  return {
    clock,
    now: () => new Date(current.getTime()),
    advanceMs(ms: number) {
      current = new Date(current.getTime() + ms);
    },
    set(iso: string) {
      current = new Date(iso);
    },
  };
}

function makeTokopediaPage(overrides: Partial<ShopPage> = {}): ShopPage {
  return {
    title: "Moondrop CHU 2 DSP - DSP",
    image_url: null,
    shop: "URBAN GEEKS",
    price_idr: 565_000,
    in_stock: true,
    variant: "DSP",
    variants: [
      { name: "DSP", price_idr: 565_000, title: "Moondrop CHU 2 DSP - DSP", url: TOKOPEDIA_URL, image_url: null, in_stock: true },
      { name: "NON DSP", price_idr: 449_000, title: "Moondrop CHU 2 - NON DSP", url: TOKOPEDIA_URL, image_url: null, in_stock: true },
    ],
    description: "",
    attributes: {},
    condition: "baru",
    rating: 4.9,
    rating_count: 583,
    stars: null,
    ...overrides,
  };
}

function makeCard(overrides: Partial<ProductCard> = {}): ProductCard {
  return {
    title: "Moondrop CHU 2 DSP - DSP",
    price_idr: 565_000,
    price_min_idr: 449_000,
    price_max_idr: 565_000,
    variant: "DSP",
    marketplace: "Tokopedia",
    shop: "URBAN GEEKS",
    rating: 4.9,
    rating_count: 583,
    url: TOKOPEDIA_URL,
    image_url: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("extractWatchedPrice and computeCheckUpdate", () => {
  it("matches only the exact watched variant and fails when missing", () => {
    const page = makeTokopediaPage();
    expect(extractWatchedPrice(page, " dsp ")).toEqual({ priceIdr: 565_000, inStock: true });
    expect(extractWatchedPrice(page, "NON DSP")).toEqual({ priceIdr: 449_000, inStock: true });
    expect(extractWatchedPrice(page, "White")).toBeNull();
    // Product with variants cannot match a null watched variant.
    expect(extractWatchedPrice(page, null)).toBeNull();

    // Product without variants reads page price and stock directly.
    const plain = makeTokopediaPage({ variant: null, variants: [], price_idr: 300_000, in_stock: false });
    expect(extractWatchedPrice(plain, null)).toEqual({ priceIdr: 300_000, inStock: false });
  });

  it("parses stock on Tokopedia HTML for both variant and plain products", () => {
    const parsed = parseTokopediaPage(TOKOPEDIA_HTML);
    expect(parsed.status).toBe("read");
    if (parsed.status !== "read") return;
    expect(parsed.page.in_stock).toBe(true);

    const outOfStockHtml = TOKOPEDIA_HTML.replace('"value": "25"', '"value": "0"');
    const oos = parseTokopediaPage(outOfStockHtml);
    expect(oos.status).toBe("read");
    if (oos.status !== "read") return;
    expect(oos.page.variants.find((v) => v.name === "DSP")?.in_stock).toBe(false);
    expect(oos.page.in_stock).toBe(false);

    // Also verify variant-level child.stock.stock === "0" as sent on live Tokopedia pages.
    const childOosHtml = TOKOPEDIA_HTML.replace(
      '"optionName": ["DSP"]',
      '"optionName": ["DSP"], "stock": {"stock": "0"}',
    );
    const childOos = parseTokopediaPage(childOosHtml);
    expect(childOos.status).toBe("read");
    if (childOos.status !== "read") return;
    expect(childOos.page.variants.find((v) => v.name === "DSP")?.in_stock).toBe(false);
    expect(childOos.page.in_stock).toBe(false);
  });

  it("handles reached only when in stock, retries failures after 1h, and stops at 8 failures or gone", () => {
    const now = new Date("2027-01-01T10:00:00.000Z");
    const baseRow: WatchRow = {
      id: randomUUID(),
      status: "active",
      device_id: randomUUID(),
      session_id: null,
      product: makeCard(),
      start_price_idr: 565_000,
      target_price_idr: 500_000,
      last_price_idr: null,
      check_every_hours: 6,
      days: 14,
      consecutive_failures: 0,
      created_at: now,
      expires_at: new Date(now.getTime() + 24 * 3600_000),
      approved_at: now,
      last_checked_at: null,
      next_check_at: now,
      ends_at: new Date(now.getTime() + 14 * 24 * 3600_000),
      reached_at: null,
      finished_at: null,
      claim_until: null,
      updated_at: now,
    };

    // Price at target and in stock -> reached.
    expect(computeCheckUpdate(baseRow, { kind: "ok", priceIdr: 500_000, inStock: true }, now)).toMatchObject({
      status: "reached",
      lastPriceIdr: 500_000,
      lastCheckedAt: now,
      nextCheckAt: null,
      reachedAt: now,
      finishedAt: now,
      consecutiveFailures: 0,
    });

    // Price below target but out of stock -> stays active, scheduled +6h.
    expect(computeCheckUpdate(baseRow, { kind: "ok", priceIdr: 450_000, inStock: false }, now)).toMatchObject({
      status: "active",
      lastPriceIdr: 450_000,
      lastCheckedAt: now,
      nextCheckAt: new Date(now.getTime() + 6 * 3600_000),
      reachedAt: null,
      finishedAt: null,
      consecutiveFailures: 0,
    });

    // Failed first check -> active, last_price_idr & last_checked_at stay null, retry +1h.
    expect(computeCheckUpdate(baseRow, { kind: "failed" }, now)).toMatchObject({
      status: "active",
      lastPriceIdr: null,
      lastCheckedAt: null,
      nextCheckAt: new Date(now.getTime() + 3600_000),
      consecutiveFailures: 1,
    });

    // 8th consecutive failure -> unavailable.
    expect(computeCheckUpdate({ ...baseRow, consecutive_failures: 7 }, { kind: "failed" }, now)).toMatchObject({
      status: "unavailable",
      nextCheckAt: null,
      finishedAt: now,
      consecutiveFailures: 8,
    });

    // Gone -> immediately unavailable.
    expect(computeCheckUpdate(baseRow, { kind: "gone" }, now)).toMatchObject({
      status: "unavailable",
      nextCheckAt: null,
      finishedAt: now,
    });
  });
});

describe.skipIf(!testDbUrl)("price watches end-to-end (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let watchStore: PostgresWatchStore;
  let pool: pg.Pool;

  const deviceA = randomUUID();
  const deviceB = randomUUID();

  function buildApp(options: {
    clock?: WatchClock;
    reader?: (url: string) => Promise<ShopPageResult>;
    firstCheckTimeoutMs?: number;
    rateLimit?: number;
    apiKey?: string;
    tavilyKey?: string;
  } = {}) {
    const config = loadConfig({
      ...STUB_LLM_ENV,
      DATABASE_URL: testDbUrl!,
      SIPASTI_API_KEY: options.apiKey ?? KEY,
      RATE_LIMIT_MAX_REQUESTS: String(options.rateLimit ?? 100),
      TAVILY_API_KEY: options.tavilyKey ?? "",
    });
    const service = new PriceWatchService({
      store: watchStore,
      resolveConfig: () => config,
      clock: options.clock,
      reader: options.reader,
      firstCheckTimeoutMs: options.firstCheckTimeoutMs,
    });
    const app = createApp({
      config,
      sessionStore: store,
      watchStore,
      watchService: service,
      watchClock: options.clock,
    });
    const key = options.apiKey ?? KEY;
    const req = (
      method: string,
      path: string,
      opts: { body?: unknown; deviceId?: string | null; key?: string | null; signal?: AbortSignal } = {},
    ) => {
      const headers: Record<string, string> = {};
      const sentKey = opts.key === undefined ? key : opts.key;
      if (sentKey) headers["X-API-Key"] = sentKey;
      if (opts.deviceId) headers["X-Device-Id"] = opts.deviceId;
      if (opts.body !== undefined) headers["Content-Type"] = "application/json";
      return app.request(path, {
        method,
        headers,
        body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
        signal: opts.signal,
      });
    };
    return { app, service, req, config };
  }

  const webPages: Record<string, string> = {
    [TOKOPEDIA_URL]: TOKOPEDIA_HTML,
    [TOKOPEDIA_URL_2]: TOKOPEDIA_HTML,
    [SHOPEE_URL]: SHOPEE_HTML,
  };
  const web = (url: string) =>
    webPages[url] ? new Response(webPages[url], { headers: { "Content-Type": "text/html" } }) : new Response("", { status: 404 });

  beforeAll(async () => {
    store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    watchStore = new PostgresWatchStore(store);
    pool = new pg.Pool({ connectionString: testDbUrl! });
  });

  beforeEach(async () => {
    await pool.query("TRUNCATE TABLE price_watches, chat_sessions, search_cache");
  });

  afterAll(async () => {
    try {
      await pool.query("TRUNCATE TABLE price_watches, chat_sessions, search_cache");
    } finally {
      await store.close();
      await pool.end();
    }
  });

  it("AC-1: proposes a price watch via /chat and /chat/stream, last proposal wins, and stays inactive", async () => {
    const { clock } = makeClock();
    const { req, service } = buildApp({ clock, reader: async () => ({ status: "read", page: makeTokopediaPage() }) });

    // Two tool calls in one turn: the last one wins.
    const llm = stubLlm({
      web,
      steps: [
        {
          tools: [
            { name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 520_000 } },
            { name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } },
          ],
        },
        "Siap, aku sudah siapkan pengajuan pantau harga Rp500.000 di bawah. Tekan Setujui di kartu supaya mulai dipantau.\n@KARTU: BRG1\n@SARAN:",
      ],
    });

    const chatRes = await req("POST", "/api/v1/chat", {
      body: { message: "kemahalan, kabarin kalau di bawah 500 ribu", links: [{ url: TOKOPEDIA_URL }] },
    });
    expect(chatRes.status).toBe(200);
    const parsed = ChatResponseSchema.parse(await chatRes.json());
    expect(parsed.proposal).toMatchObject({
      type: "price_watch",
      target_price_idr: 500_000,
      check_every_hours: 6,
      days: 14,
      product: { price_idr: 565_000, variant: "DSP", marketplace: "Tokopedia", url: TOKOPEDIA_URL },
    });
    // Tool result warns model not to claim watching has started.
    expect(llm.toolResults()[1]).toContain("belum ada pemantauan yang berjalan sebelum user menekan tombol Setujui");

    // Only one row in DB, status proposed, never visible in GET /watches, never checked by scheduler.
    const { rows } = await pool.query("SELECT status, target_price_idr, device_id, next_check_at FROM price_watches");
    expect(rows).toEqual([{ status: "proposed", target_price_idr: 500_000, device_id: null, next_check_at: null }]);
    expect(WatchListResponseSchema.parse(await (await req("GET", "/api/v1/watches", { deviceId: deviceA })).json()).watches).toEqual([]);
    expect(await service.runScheduledTick()).toBe(0);

    // Also verify /chat/stream emits step + proposal in done event, and opens page when not opened yet.
    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: TOKOPEDIA_URL_2, batas_harga: 490_000 } }] },
        "Pengajuannya sudah siap di kartu bawah.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const sseRes = await req("POST", "/api/v1/chat/stream", {
      body: { message: "kabarin kalau di bawah 490 ribu" },
    });
    expect(sseRes.status).toBe(200);
    const sseText = await sseRes.text();
    expect(sseText).toContain("Menyiapkan pengajuan pantau harga");
    const blocks = sseText.trim().split("\n\n").map((block) => ({
      event: block.match(/^event: (.*)$/m)![1],
      data: JSON.parse(block.match(/^data: (.*)$/m)![1]),
    }));
    const done = blocks.at(-1)!;
    expect(done.event).toBe("done");
    expect(ChatResponseSchema.parse(done.data).proposal).toMatchObject({
      target_price_idr: 490_000,
      product: { url: TOKOPEDIA_URL_2, price_idr: 565_000 },
    });
  });

  it("keeps the proposal across a PriceGate rewrite, and leaves nothing when the request aborts", async () => {
    const { clock } = makeClock();
    const { req } = buildApp({ clock });

    // Trigger PriceGate rewrite after ajukan_pantauan.
    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Moondrop CHU 2 DSP itu Rp565.000, lebih murah Rp14.000 dari yang Rp549.000. Tekan Setujui di kartu.\n@KARTU: BRG1",
        "Harganya Rp565.000. Pengajuan pantau di Rp500.000 ada di kartu bawah.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const rewritten = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "pantau 500rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    expect(rewritten.proposal?.target_price_idr).toBe(500_000);
    expect((await pool.query("SELECT id FROM price_watches")).rowCount).toBe(1);

    // Abort mid-stream before answer finishes: nothing left behind in price_watches.
    await pool.query("TRUNCATE TABLE price_watches");
    const abortController = new AbortController();
    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Sebentar...",
      ],
    });
    abortController.abort();
    await req("POST", "/api/v1/chat", {
      body: { message: "pantau 500rb", links: [{ url: TOKOPEDIA_URL }] },
      signal: abortController.signal,
    }).catch(() => undefined);
    expect((await pool.query("SELECT id FROM price_watches")).rowCount).toBe(0);
  });

  it("AC-2 & approval boundary: typing 'ya, setujui' in chat never starts a watch; reject and 24h expiry prevent checking", async () => {
    const tc = makeClock();
    const reader = vi.fn(async () => ({ status: "read" as const, page: makeTokopediaPage() }));
    const { req, service } = buildApp({ clock: tc.clock, reader });

    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Pengajuan siap di kartu.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const first = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "pantau 500rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    const proposalId = first.proposal!.id;

    // User types "ya, setujui" in chat: no tool or message may activate it.
    stubLlm({
      web,
      steps: ["Untuk mulai memantau, tekan tombol Setujui di kartu pengajuannya ya.\n@KARTU:\n@SARAN:"],
    });
    const second = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { session_id: first.session_id, message: `ya, setujui ${proposalId}` } })).json(),
    );
    expect(second.proposal).toBeNull();
    expect((await pool.query("SELECT * FROM price_watches WHERE status = 'active'")).rowCount).toBe(0);
    expect(await service.runScheduledTick()).toBe(0);
    expect(reader).not.toHaveBeenCalled();

    // Rejecting returns 204, blocks approval, and is idempotent.
    expect((await req("POST", `/api/v1/watches/${proposalId}/reject`, { deviceId: deviceA })).status).toBe(204);
    expect((await req("POST", `/api/v1/watches/${proposalId}/reject`, { deviceId: deviceA })).status).toBe(204);
    const approveAfterReject = await req("POST", `/api/v1/watches/${proposalId}/approve`, { deviceId: deviceA });
    expect(approveAfterReject.status).toBe(404);
    expect(await approveAfterReject.json()).toMatchObject({ code: "WATCH_NOT_FOUND" });

    // Expired after 24 hours: cannot be approved, never checked, deleted by server cleanup (sessionStore.deleteExpired).
    const expiring = await watchStore.createProposal({
      sessionId: null,
      product: makeCard(),
      targetPriceIdr: 500_000,
      now: tc.now(),
    });
    tc.advanceMs(24 * 60 * 60 * 1000 + 1000);
    const approveExpired = await req("POST", `/api/v1/watches/${expiring.id}/approve`, { deviceId: deviceA });
    expect(approveExpired.status).toBe(404);
    expect(await approveExpired.json()).toMatchObject({ code: "WATCH_NOT_FOUND" });
    expect(await service.runScheduledTick()).toBe(0);
    expect(reader).not.toHaveBeenCalled();
    await store.deleteExpired(tc.now());
    expect((await pool.query("SELECT id FROM price_watches")).rowCount).toBe(0);
  });

  it("AC-7: refuses Shopee, unknown price, target >= current price, and no database", async () => {
    const { clock } = makeClock();
    const { req } = buildApp({ clock });

    // Shopee product
    const llmShopee = stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 300_000 } }] },
        "Pantau harga cuma bisa untuk Tokopedia, karena harga Shopee tidak terbaca.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const shopeeRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "kabarin kalau turun", links: [{ url: SHOPEE_URL }] } })).json(),
    );
    expect(shopeeRes.proposal).toBeNull();
    expect(llmShopee.toolResults().at(-1)).toContain("Tokopedia");

    // Target >= current price (565_000)
    const llmHigh = stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 600_000 } }] },
        "Harganya sekarang Rp565.000, sudah di bawah Rp600.000.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const highRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "kabarin di bawah 600rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    expect(highRes.proposal).toBeNull();
    expect(llmHigh.toolResults().at(-1)).toContain("di bawah harga sekarang");

    // No database configured
    const noDbConfig = loadConfig({ ...STUB_LLM_ENV, DATABASE_URL: "", SIPASTI_API_KEY: "" });
    const noDbApp = createApp({ config: noDbConfig, sessionStore: null, watchStore: null });
    const llmNoDb = stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Penyimpanan server belum aktif.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const noDbRes = ChatResponseSchema.parse(
      await (await noDbApp.request("/api/v1/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "pantau 500rb", links: [{ url: TOKOPEDIA_URL }] }),
      })).json(),
    );
    expect(noDbRes.proposal).toBeNull();
    expect(llmNoDb.toolResults().at(-1)).toContain("penyimpanan server belum diatur");
  });

  it("AC-3: approve runs first check with optional overrides, is idempotent, enforces limit 5, and survives slow shop timeout", async () => {
    const tc = makeClock();
    const reader = vi.fn(async () => ({ status: "read" as const, page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader, firstCheckTimeoutMs: 60 });

    const p1 = await watchStore.createProposal({ sessionId: "ses_1", product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    // Validation errors -> 422
    expect((await req("POST", `/api/v1/watches/${p1.id}/approve`, { deviceId: deviceA, body: { target_price_idr: 0 } })).status).toBe(422);
    expect((await req("POST", `/api/v1/watches/${p1.id}/approve`, { deviceId: deviceA, body: { days: 10 } })).status).toBe(422);

    // Approve with overrides
    const approvedRes = await req("POST", `/api/v1/watches/${p1.id}/approve`, {
      deviceId: deviceA,
      body: { target_price_idr: 480_000, days: 30 },
    });
    expect(approvedRes.status).toBe(200);
    const w1 = WatchSchema.parse(await approvedRes.json());
    expect(w1).toMatchObject({
      id: p1.id,
      status: "active",
      start_price_idr: 565_000,
      target_price_idr: 480_000,
      last_price_idr: 565_000,
      check_every_hours: 6,
      reached_at: null,
    });
    expect(w1.last_checked_at).toBe(tc.now().toISOString());
    expect(w1.next_check_at).toBe(new Date(tc.now().getTime() + 6 * 3600_000).toISOString());
    expect(w1.ends_at).toBe(new Date(tc.now().getTime() + 30 * 24 * 3600_000).toISOString());
    expect(reader).toHaveBeenCalledTimes(1);

    // Re-approving from the same device returns the same watch without creating a second one or re-checking.
    const again = await req("POST", `/api/v1/watches/${p1.id}/approve`, { deviceId: deviceA });
    expect(again.status).toBe(200);
    expect(WatchSchema.parse(await again.json())).toEqual(w1);
    expect(reader).toHaveBeenCalledTimes(1);

    // Slow shop timeout still yields an active watch with null last_price_idr / last_checked_at.
    reader.mockImplementationOnce(() => new Promise(() => {}));
    const pSlow = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const slowRes = await req("POST", `/api/v1/watches/${pSlow.id}/approve`, { deviceId: deviceA });
    expect(slowRes.status).toBe(200);
    const wSlow = WatchSchema.parse(await slowRes.json());
    expect(wSlow).toMatchObject({
      status: "active",
      last_price_idr: null,
      last_checked_at: null,
      next_check_at: new Date(tc.now().getTime() + 3600_000).toISOString(),
    });

    // Fill up to 5 active watches, then 6th gets 409 WATCH_LIMIT.
    for (let i = 0; i < 3; i++) {
      const p = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
      expect((await req("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA })).status).toBe(200);
    }
    const p6 = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const limitRes = await req("POST", `/api/v1/watches/${p6.id}/approve`, { deviceId: deviceA });
    expect(limitRes.status).toBe(409);
    expect(await limitRes.json()).toMatchObject({ code: "WATCH_LIMIT" });
  });

  it("AC-4 & AC-5: checks exact variant and stock, never calls Tavily, handles 8 failures, gone, and expiry", async () => {
    const tc = makeClock();
    const fetchedUrls: string[] = [];
    let currentHtml = TOKOPEDIA_HTML;
    let currentStatus = 200;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      fetchedUrls.push(url);
      return new Response(currentStatus === 200 ? currentHtml : "", { status: currentStatus });
    });

    // Even with TAVILY_API_KEY configured, watch checks NEVER call Tavily.
    const { req, service } = buildApp({ clock: tc.clock, tavilyKey: "dummy-tavily-key" });

    // Proposal for DSP variant (565k) with target 500k. Note NON DSP is 449k (< 500k) on the same page!
    const p1 = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const approved = WatchSchema.parse(await (await req("POST", `/api/v1/watches/${p1.id}/approve`, { deviceId: deviceA })).json());
    // Must stay active because DSP is still 565k (did NOT match cheaper NON DSP variant).
    expect(approved).toMatchObject({ status: "active", last_price_idr: 565_000 });

    // Now DSP drops to 495k, but stock is 0 -> stays active!
    currentHtml = TOKOPEDIA_HTML
      .replaceAll("565000", "495000")
      .replace('"optionName": ["DSP"]', '"optionName": ["DSP"], "stock": {"stock": "0"}');
    tc.advanceMs(6 * 3600_000);
    expect(await service.runScheduledTick()).toBe(1);
    let [listed] = WatchListResponseSchema.parse(await (await req("GET", "/api/v1/watches", { deviceId: deviceA })).json()).watches;
    expect(listed).toMatchObject({ status: "active", last_price_idr: 495_000, reached_at: null });

    // Missing variant counts as a failed check (does NOT fall back to NON DSP's 449k!).
    currentHtml = TOKOPEDIA_HTML.replace('"optionName": ["DSP"]', '"optionName": ["Other Variant"]');
    tc.advanceMs(6 * 3600_000);
    expect(await service.runScheduledTick()).toBe(1);
    expect((await watchStore.getById(p1.id))!).toMatchObject({
      status: "active",
      last_price_idr: 495_000,
      consecutive_failures: 1,
    });
    // Retried 1 hour later when DSP returns in stock at 495k -> reached, consecutive_failures resets, checking stops!
    currentHtml = TOKOPEDIA_HTML.replaceAll("565000", "495000");
    tc.advanceMs(3600_000);
    expect(await service.runScheduledTick()).toBe(1);
    [listed] = WatchListResponseSchema.parse(await (await req("GET", "/api/v1/watches", { deviceId: deviceA })).json()).watches;
    expect(listed).toMatchObject({ status: "reached", last_price_idr: 495_000, next_check_at: null });
    expect(listed.reached_at).toBe(tc.now().toISOString());
    tc.advanceMs(6 * 3600_000);
    expect(await service.runScheduledTick()).toBe(0);

    // AC-5: unreadable 7 times retries +1h, 8th time becomes unavailable. Also never calls Tavily!
    currentStatus = 500;
    const pFail = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const wFail = WatchSchema.parse(await (await req("POST", `/api/v1/watches/${pFail.id}/approve`, { deviceId: deviceA })).json());
    expect(wFail).toMatchObject({ status: "active", last_price_idr: null, last_checked_at: null });
    for (let attempt = 2; attempt <= 7; attempt++) {
      tc.advanceMs(3600_000);
      expect(await service.runScheduledTick()).toBe(1);
      const w = (await watchStore.getById(pFail.id))!;
      expect(w.status).toBe("active");
      expect(w.consecutive_failures).toBe(attempt);
      expect(w.next_check_at?.toISOString()).toBe(new Date(tc.now().getTime() + 3600_000).toISOString());
    }
    tc.advanceMs(3600_000);
    expect(await service.runScheduledTick()).toBe(1);
    expect((await watchStore.getById(pFail.id))!).toMatchObject({ status: "unavailable", next_check_at: null, consecutive_failures: 8 });
    expect(fetchedUrls.some((url) => url.includes("tavily"))).toBe(false);

    // AC-5: deleted product (404 -> gone) becomes unavailable immediately.
    currentStatus = 404;
    const pGone = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const wGone = WatchSchema.parse(await (await req("POST", `/api/v1/watches/${pGone.id}/approve`, { deviceId: deviceA })).json());
    expect(wGone).toMatchObject({ status: "unavailable", next_check_at: null });

    // Ended when duration expires.
    currentStatus = 200;
    currentHtml = TOKOPEDIA_HTML;
    const pEnd = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    await req("POST", `/api/v1/watches/${pEnd.id}/approve`, { deviceId: deviceA, body: { days: 7 } });
    tc.advanceMs(7 * 24 * 3600_000 + 1000);
    expect(await service.runScheduledTick()).toBe(1);
    expect((await watchStore.getById(pEnd.id))!).toMatchObject({ status: "ended", next_check_at: null });
  }, 20_000);

  it("AC-6: isolates devices, keeps DELETE/reject 204 idempotent, orders list active-first, enforces 1-min manual check cooldown", async () => {
    const tc = makeClock();
    const reader = vi.fn(async () => ({ status: "read" as const, page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader });

    // Missing or invalid X-Device-Id -> 400 DEVICE_ID_REQUIRED on all endpoints.
    for (const [method, path] of [
      ["GET", "/api/v1/watches"],
      ["POST", `/api/v1/watches/${randomUUID()}/approve`],
      ["POST", `/api/v1/watches/${randomUUID()}/reject`],
      ["POST", `/api/v1/watches/${randomUUID()}/check`],
      ["DELETE", `/api/v1/watches/${randomUUID()}`],
    ]) {
      for (const bad of [null, "not-a-uuid"]) {
        const res = await req(method, path, { deviceId: bad });
        expect(res.status, `${method} ${path}`).toBe(400);
        expect(await res.json()).toMatchObject({ code: "DEVICE_ID_REQUIRED" });
      }
    }

    // Device A approves two watches: first becomes reached, second stays active.
    reader.mockResolvedValueOnce({ status: "read", page: makeTokopediaPage({ variants: [{ name: "DSP", price_idr: 490_000, title: "Moondrop", url: TOKOPEDIA_URL, image_url: null, in_stock: true }] }) });
    const pReached = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    await req("POST", `/api/v1/watches/${pReached.id}/approve`, { deviceId: deviceA });
    tc.advanceMs(5_000);
    const pActive = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    await req("POST", `/api/v1/watches/${pActive.id}/approve`, { deviceId: deviceA });

    // GET /watches lists active first, then finished.
    const listA = WatchListResponseSchema.parse(await (await req("GET", "/api/v1/watches", { deviceId: deviceA })).json()).watches;
    expect(listA.map((w) => [w.id, w.status])).toEqual([
      [pActive.id, "active"],
      [pReached.id, "reached"],
    ]);

    // Device B sees nothing, gets 404 on approve/check, gets 204 on DELETE/reject without affecting Device A!
    expect(WatchListResponseSchema.parse(await (await req("GET", "/api/v1/watches", { deviceId: deviceB })).json()).watches).toEqual([]);
    expect((await req("POST", `/api/v1/watches/${pActive.id}/approve`, { deviceId: deviceB })).status).toBe(404);
    expect((await req("POST", `/api/v1/watches/${pActive.id}/check`, { deviceId: deviceB })).status).toBe(404);
    expect((await req("DELETE", `/api/v1/watches/${pActive.id}`, { deviceId: deviceB })).status).toBe(204);
    expect((await req("POST", `/api/v1/watches/${pActive.id}/reject`, { deviceId: deviceB })).status).toBe(204);
    expect((await watchStore.getForDevice(pActive.id, deviceA))?.status).toBe("active");

    // Manual check within 1 minute returns cached state without opening shop; after 1 minute opens shop again.
    const callsBefore = reader.mock.calls.length;
    expect((await req("POST", `/api/v1/watches/${pActive.id}/check`, { deviceId: deviceA })).status).toBe(200);
    expect(reader.mock.calls.length).toBe(callsBefore);
    tc.advanceMs(61_000);
    expect((await req("POST", `/api/v1/watches/${pActive.id}/check`, { deviceId: deviceA })).status).toBe(200);
    expect(reader.mock.calls.length).toBe(callsBefore + 1);

    // Same device rejecting an already-active watch stops it (latest user choice wins).
    expect((await req("POST", `/api/v1/watches/${pActive.id}/reject`, { deviceId: deviceA })).status).toBe(204);
    expect((await watchStore.getForDevice(pActive.id, deviceA))).toBeNull();

    // DELETE own watch and deleting again -> both 204.
    expect((await req("DELETE", `/api/v1/watches/${pReached.id}`, { deviceId: deviceA })).status).toBe(204);
    expect((await req("DELETE", `/api/v1/watches/${pReached.id}`, { deviceId: deviceA })).status).toBe(204);
    expect(WatchListResponseSchema.parse(await (await req("GET", "/api/v1/watches", { deviceId: deviceA })).json()).watches).toEqual([]);
  });

  it("AC-8: keeps checking on schedule after a server restart, and one failing watch never stops others", async () => {
    const tc = makeClock();
    const store1 = new PostgresSessionStore(testDbUrl!);
    const watchStore1 = new PostgresWatchStore(store1);
    const config = loadConfig({ ...STUB_LLM_ENV, DATABASE_URL: testDbUrl!, SIPASTI_API_KEY: KEY });
    const service1 = new PriceWatchService({
      store: watchStore1,
      resolveConfig: () => config,
      clock: tc.clock,
      reader: async () => ({ status: "read", page: makeTokopediaPage() }),
    });

    const pBad = await watchStore1.createProposal({ sessionId: null, product: makeCard({ url: TOKOPEDIA_URL }), targetPriceIdr: 500_000, now: tc.now() });
    const pGood = await watchStore1.createProposal({ sessionId: null, product: makeCard({ url: TOKOPEDIA_URL_2 }), targetPriceIdr: 500_000, now: tc.now() });
    await service1.approve(pBad.id, deviceA, {});
    await service1.approve(pGood.id, deviceA, {});
    await store1.close();

    // Simulate full process restart with fresh pool, store, service, and scheduler.
    const store2 = new PostgresSessionStore(testDbUrl!);
    const watchStore2 = new PostgresWatchStore(store2);
    try {
      const checkedUrls: string[] = [];
      const service2 = new PriceWatchService({
        store: watchStore2,
        resolveConfig: () => config,
        clock: tc.clock,
        reader: async (url) => {
          checkedUrls.push(url);
          if (url === TOKOPEDIA_URL) throw new Error("boom");
          return {
            status: "read",
            page: makeTokopediaPage({
              variants: [{ name: "DSP", price_idr: 480_000, title: "Moondrop", url: TOKOPEDIA_URL_2, image_url: null, in_stock: true }],
            }),
          };
        },
      });
      const scheduler = new WatchScheduler(service2, 60_000);
      tc.advanceMs(6 * 3600_000);
      await scheduler.tick();
      await scheduler.stop();

      expect(checkedUrls).toEqual([TOKOPEDIA_URL, TOKOPEDIA_URL_2]);
      expect((await watchStore2.getById(pBad.id))!).toMatchObject({ status: "active", consecutive_failures: 1 });
      expect((await watchStore2.getById(pGood.id))!).toMatchObject({ status: "reached", last_price_idr: 480_000 });
    } finally {
      await store2.close();
    }
  });

  it("races: concurrent approvals from two devices, double-tap from same device, watch limit race, and manual check during scheduled check", async () => {
    const tc = makeClock();

    // 1. Two devices approve the same proposal at once -> exactly one 200, one 404.
    const gate1 = Promise.withResolvers<ShopPageResult>();
    const reader1 = vi.fn(() => gate1.promise);
    const { req: req1 } = buildApp({ clock: tc.clock, reader: reader1 });
    const pTwoDev = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const bothDevices = [
      req1("POST", `/api/v1/watches/${pTwoDev.id}/approve`, { deviceId: deviceA }),
      req1("POST", `/api/v1/watches/${pTwoDev.id}/approve`, { deviceId: deviceB }),
    ];
    gate1.resolve({ status: "read", page: makeTokopediaPage() });
    const [resA, resB] = await Promise.all(bothDevices);
    expect([resA.status, resB.status].sort()).toEqual([200, 404]);
    expect(reader1).toHaveBeenCalledTimes(1);

    // 2. Same device double-taps approve -> both 200 with identical watch, only 1 shop fetch!
    const gate2 = Promise.withResolvers<ShopPageResult>();
    const reader2 = vi.fn(() => gate2.promise);
    const { req: req2 } = buildApp({ clock: tc.clock, reader: reader2 });
    const pDouble = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const tap1 = req2("POST", `/api/v1/watches/${pDouble.id}/approve`, { deviceId: deviceA });
    const tap2 = req2("POST", `/api/v1/watches/${pDouble.id}/approve`, { deviceId: deviceA });
    gate2.resolve({ status: "read", page: makeTokopediaPage() });
    const [d1, d2] = await Promise.all([tap1, tap2]);
    expect([d1.status, d2.status]).toEqual([200, 200]);
    expect(await d1.json()).toEqual(await d2.json());
    expect(reader2).toHaveBeenCalledTimes(1);

    // 3. Same device races two approvals at the 5-watch limit -> one 200, one 409!
    await pool.query("TRUNCATE TABLE price_watches");
    const fastReader = async () => ({ status: "read" as const, page: makeTokopediaPage() });
    const { req: req3 } = buildApp({ clock: tc.clock, reader: fastReader });
    for (let i = 0; i < 4; i++) {
      const p = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
      expect((await req3("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA })).status).toBe(200);
    }
    const p5a = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const p5b = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const [r5a, r5b] = await Promise.all([
      req3("POST", `/api/v1/watches/${p5a.id}/approve`, { deviceId: deviceA }),
      req3("POST", `/api/v1/watches/${p5b.id}/approve`, { deviceId: deviceA }),
    ]);
    expect([r5a.status, r5b.status].sort()).toEqual([200, 409]);

    // 4. Manual check during an in-flight scheduled check -> serialized, single fetch, result kept!
    await pool.query("TRUNCATE TABLE price_watches");
    const scheduledGate = Promise.withResolvers<ShopPageResult>();
    const reader4 = vi.fn()
      .mockResolvedValueOnce({ status: "read", page: makeTokopediaPage() })
      .mockImplementationOnce(() => scheduledGate.promise);
    const { req: req4, service: service4 } = buildApp({ clock: tc.clock, reader: reader4 });
    const pRace = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    await req4("POST", `/api/v1/watches/${pRace.id}/approve`, { deviceId: deviceA });
    tc.advanceMs(6 * 3600_000);

    const scheduledPromise = service4.runScheduledTick();
    await vi.waitFor(() => expect(reader4).toHaveBeenCalledTimes(2));
    const manualPromise = req4("POST", `/api/v1/watches/${pRace.id}/check`, { deviceId: deviceA });
    scheduledGate.resolve({
      status: "read",
      page: makeTokopediaPage({
        variants: [{ name: "DSP", price_idr: 470_000, title: "Moondrop", url: TOKOPEDIA_URL, image_url: null, in_stock: true }],
      }),
    });
    const [processed, manualRes] = await Promise.all([scheduledPromise, manualPromise]);
    expect(processed).toBe(1);
    expect(manualRes.status).toBe(200);
    expect(WatchSchema.parse(await manualRes.json())).toMatchObject({ status: "reached", last_price_idr: 470_000 });
    expect(reader4).toHaveBeenCalledTimes(2);
  });

  it("supports CORS for X-Device-Id and DELETE, has separate 60/min rate limit, and never logs device ids", async () => {
    const { clock } = makeClock();
    const { app, req } = buildApp({ clock, rateLimit: 2 });

    // OpenAPI spec documents all watch endpoints and proposal on ChatResponse.
    const spec = (await (await app.request("/openapi.json")).json()) as {
      paths: Record<string, unknown>;
      components: { schemas: { ChatResponse: { required: string[] } } };
    };
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        "/api/v1/watches",
        "/api/v1/watches/{id}/approve",
        "/api/v1/watches/{id}/reject",
        "/api/v1/watches/{id}/check",
        "/api/v1/watches/{id}",
      ]),
    );
    expect(spec.components.schemas.ChatResponse.required).toContain("proposal");

    // CORS preflight
    const preflight = await app.request(`/api/v1/watches/${randomUUID()}`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.com",
        "Access-Control-Request-Method": "DELETE",
        "Access-Control-Request-Headers": "X-API-Key, X-Device-Id",
      },
    });
    expect(preflight.headers.get("access-control-allow-methods")).toContain("DELETE");
    expect(preflight.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("x-device-id");

    // Separate rate limit: 60 requests/min on watches, does not consume question quota.
    for (let i = 0; i < 60; i++) {
      expect((await req("GET", "/api/v1/watches", { deviceId: deviceA })).status).toBe(200);
    }
    expect((await req("GET", "/api/v1/watches", { deviceId: deviceA })).status).toBe(429);
    // Question endpoint still has its own quota!
    expect((await req("POST", "/api/v1/preview", { body: { raw_text: "tanpa link" } })).status).toBe(200);

    // 503 when DB is down, and device id never appears in console output.
    const logged = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
    const downStore = new PostgresSessionStore("postgresql://x:x@127.0.0.1:1/x");
    const secretDevice = randomUUID();
    try {
      const downApp = createApp({
        config: loadConfig({ DATABASE_URL: "", SIPASTI_API_KEY: KEY }),
        sessionStore: downStore,
        watchStore: new PostgresWatchStore(downStore),
      });
      const res = await downApp.request("/api/v1/watches", {
        headers: { "X-API-Key": KEY, "X-Device-Id": secretDevice },
      });
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ code: "DATABASE_UNAVAILABLE" });
    } finally {
      await downStore.close();
    }
    expect(JSON.stringify(logged.map((spy) => spy.mock.calls))).not.toContain(secretDevice);
  });

  it("review #1: injects fresh watch status (with WIB time) into model notes without storing it in chat history", async () => {
    const tc = makeClock("2027-01-01T03:00:00.000Z"); // 10:00 WIB
    const reader = vi.fn(async () => ({ status: "read" as const, page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader });

    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Pengajuan siap di kartu.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const first = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "pantau 500rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    const proposalId = first.proposal!.id;
    tc.advanceMs(5 * 60_000); // 10:05 WIB
    expect((await req("POST", `/api/v1/watches/${proposalId}/approve`, { deviceId: deviceA })).status).toBe(200);

    const llmAfterApprove = stubLlm({ web, steps: ["Sudah aktif dipantau.\n@KARTU:\n@SARAN:"] });
    await req("POST", "/api/v1/chat", { body: { session_id: first.session_id, message: "udah dipantau belum?" } });
    const sentPrompt = JSON.stringify(llmAfterApprove.requests[0].messages);
    expect(sentPrompt).toContain("Status pantauan harga di chat ini");
    expect(sentPrompt).toContain("varian DSP");
    expect(sentPrompt).toContain("batas Rp500.000");
    expect(sentPrompt).toContain("sedang dipantau");
    expect(sentPrompt).toContain("harga terakhir Rp565.000");
    expect(sentPrompt).toContain("WIB");

    // Note must NOT be persisted in chat_sessions history.
    const saved = (await store.get(first.session_id!))!;
    expect(JSON.stringify(saved.messages)).not.toContain("Status pantauan harga di chat ini");

    // After rejecting, the note updates on the next message to show "ditolak user".
    expect((await req("POST", `/api/v1/watches/${proposalId}/reject`, { deviceId: deviceA })).status).toBe(204);
    const llmAfterReject = stubLlm({ web, steps: ["Sudah ditolak.\n@KARTU:\n@SARAN:"] });
    await req("POST", "/api/v1/chat", { body: { session_id: first.session_id, message: "statusnya sekarang?" } });
    expect(JSON.stringify(llmAfterReject.requests[0].messages)).toContain("ditolak user");

    // Helper formats every watch state clearly.
    const base = (await watchStore.getById(proposalId))!;
    for (const [status, expected] of [
      ["proposed", "menunggu persetujuan user"],
      ["rejected", "ditolak user"],
      ["active", "sedang dipantau"],
      ["reached", "target harga tercapai"],
      ["unavailable", "tidak tersedia"],
      ["ended", "selesai"],
    ] as const) {
      const note = describeSessionWatches(
        [{ ...base, status, expires_at: new Date(tc.now().getTime() + 3600_000) }],
        tc.now(),
      );
      expect(note).toContain(expected);
    }
  });

  it("review #2: picks the requested variant for proposal and lists available variants when missing", async () => {
    const tc = makeClock();
    const { req } = buildApp({ clock: tc.clock });

    // Requested variant "NON DSP" resolves to NON DSP's price (449k), url, title, and variant.
    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 400_000, varian: "NON DSP" } }] },
        "Siap, pengajuan untuk varian NON DSP di Rp400.000.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const okRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "yang NON DSP aja, kabarin di bawah 400rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    expect(okRes.proposal).toMatchObject({
      target_price_idr: 400_000,
      product: {
        variant: "NON DSP",
        price_idr: 449_000,
        url: "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-non-dsp",
        title: expect.stringContaining("NON DSP"),
      },
    });

    // Non-existent variant: no proposal, and available variant names go back to the model.
    const llmMissing = stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 400_000, varian: "Merah" } }] },
        "Varian Merah nggak ada, adanya DSP, NON DSP, atau CHU 3 Black Jack 3.5.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const badRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "yang warna merah dong, di bawah 400rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    expect(badRes.proposal).toBeNull();
    const refusal = llmMissing.toolResults().at(-1)!;
    expect(refusal).toContain("Varian yang tersedia:");
    expect(refusal).toContain("DSP");
    expect(refusal).toContain("NON DSP");
    expect(refusal).toContain("CHU 3 Black Jack 3.5");
  });

  it("review #3: re-reads a product opened in an earlier message instead of reusing its stale price", async () => {
    const tc = makeClock();
    const { req } = buildApp({ clock: tc.clock });
    let currentHtml = TOKOPEDIA_HTML;
    const dynamicWeb = (url: string) =>
      url === TOKOPEDIA_URL
        ? new Response(currentHtml, { headers: { "Content-Type": "text/html" } })
        : new Response("", { status: 404 });

    // Message 1 opens TOKOPEDIA_URL at 565_000.
    stubLlm({ web: dynamicWeb, steps: ["Harganya Rp565.000.\n@KARTU: BRG1\n@SARAN:"] });
    const first = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "berapa harganya?", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );

    // Later the shop price drops to 420_000; Message 2 proposes a watch on BRG1 without sending the link again.
    currentHtml = TOKOPEDIA_HTML.replaceAll("565000", "420000");
    stubLlm({
      web: dynamicWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 400_000 } }] },
        "Pengajuan di Rp400.000 siap.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const second = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { session_id: first.session_id, message: "pantau di bawah 400rb dong" } })).json(),
    );
    expect(second.proposal?.product.price_idr).toBe(420_000);
    expect(second.proposal?.target_price_idr).toBe(400_000);
  });

  it("review #4: failed manual checks never count towards 8 failures or move the schedule, while gone still marks unavailable", async () => {
    const tc = makeClock();
    const reader = vi.fn<() => Promise<ShopPageResult>>(async () => ({ status: "read", page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader });

    const p = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const approved = WatchSchema.parse(await (await req("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA })).json());
    const originalNextCheck = approved.next_check_at;

    // 10 failed manual checks while the shop is unreadable must leave status, consecutive_failures, and next_check_at untouched.
    reader.mockResolvedValue({ status: "unreadable" });
    for (let i = 0; i < 10; i++) {
      tc.advanceMs(2 * 60_000);
      const res = await req("POST", `/api/v1/watches/${p.id}/check`, { deviceId: deviceA });
      expect(res.status).toBe(200);
      const w = WatchSchema.parse(await res.json());
      expect(w.status).toBe("active");
      expect(w.next_check_at).toBe(originalNextCheck);
    }
    expect((await watchStore.getById(p.id))!).toMatchObject({
      status: "active",
      consecutive_failures: 0,
      last_price_idr: 565_000,
    });

    // A gone product on manual check still transitions to unavailable.
    reader.mockResolvedValueOnce({ status: "gone" });
    tc.advanceMs(2 * 60_000);
    const gone = WatchSchema.parse(await (await req("POST", `/api/v1/watches/${p.id}/check`, { deviceId: deviceA })).json());
    expect(gone).toMatchObject({ status: "unavailable", next_check_at: null });
  });

  it("review #5: approving again with a new limit or days saves the new values and re-runs the first check", async () => {
    const tc = makeClock();
    const reader = vi.fn<() => Promise<ShopPageResult>>(async () => ({ status: "read", page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader });

    const p = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const first = WatchSchema.parse(
      await (await req("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA, body: { target_price_idr: 500_000, days: 14 } })).json(),
    );
    expect(reader).toHaveBeenCalledTimes(1);

    // Same values or empty body: returns existing watch without re-checking.
    expect(WatchSchema.parse(await (await req("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA, body: { target_price_idr: 500_000, days: 14 } })).json())).toEqual(first);
    expect(WatchSchema.parse(await (await req("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA })).json())).toEqual(first);
    expect(reader).toHaveBeenCalledTimes(1);

    // Different days (30) and higher target (570_000 >= current 565_000): updates row and re-runs first check -> reached!
    tc.advanceMs(30_000);
    const updated = WatchSchema.parse(
      await (await req("POST", `/api/v1/watches/${p.id}/approve`, { deviceId: deviceA, body: { target_price_idr: 570_000, days: 30 } })).json(),
    );
    expect(reader).toHaveBeenCalledTimes(2);
    expect(updated).toMatchObject({
      id: p.id,
      status: "reached",
      target_price_idr: 570_000,
      last_price_idr: 565_000,
      ends_at: new Date(new Date(first.approved_at).getTime() + 30 * 24 * 3600_000).toISOString(),
    });
  });

  it("review #6: PostgresSessionStore.deleteExpired cleans up both 24h proposals and 30d finished watches while keeping active and recent ones", async () => {
    const tc = makeClock();
    const reader = vi.fn<() => Promise<ShopPageResult>>(async () => ({ status: "read", page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader });

    const pExpiredProposal = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    const pFinishedOld = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    reader.mockResolvedValueOnce({ status: "gone" });
    await req("POST", `/api/v1/watches/${pFinishedOld.id}/approve`, { deviceId: deviceA });

    const pActive = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    await req("POST", `/api/v1/watches/${pActive.id}/approve`, { deviceId: deviceA, body: { days: 30 } });

    // Advance 25 days: proposal (>24h) is removed, finished (<30d) and active stay.
    tc.advanceMs(25 * 24 * 3600_000);
    const pFinishedRecent = await watchStore.createProposal({ sessionId: null, product: makeCard(), targetPriceIdr: 500_000, now: tc.now() });
    reader.mockResolvedValueOnce({ status: "gone" });
    await req("POST", `/api/v1/watches/${pFinishedRecent.id}/approve`, { deviceId: deviceA });

    await store.deleteExpired(tc.now());
    expect(await watchStore.getById(pExpiredProposal.id)).toBeNull();
    expect(await watchStore.getById(pFinishedOld.id)).not.toBeNull();
    expect(await watchStore.getById(pFinishedRecent.id)).not.toBeNull();
    expect(await watchStore.getById(pActive.id)).not.toBeNull();

    // Advance 6 more days (31 days total for pFinishedOld, 6 days for pFinishedRecent).
    tc.advanceMs(6 * 24 * 3600_000);
    await store.deleteExpired(tc.now());
    expect(await watchStore.getById(pFinishedOld.id)).toBeNull();
    expect(await watchStore.getById(pFinishedRecent.id)).not.toBeNull();
    expect(await watchStore.getById(pActive.id)).not.toBeNull();
  });

  it("review #7: scheduler claims one row at a time and stops right after the current check on shutdown", async () => {
    const tc = makeClock();
    const checked: string[] = [];
    let firstGate: ReturnType<typeof Promise.withResolvers<ShopPageResult>> | null = null;
    const config = loadConfig({ ...STUB_LLM_ENV, DATABASE_URL: testDbUrl!, SIPASTI_API_KEY: KEY });
    const service = new PriceWatchService({
      store: watchStore,
      resolveConfig: () => config,
      clock: tc.clock,
      reader: async (url) => {
        checked.push(url);
        if (firstGate) {
          const gate = firstGate;
          firstGate = null;
          return gate.promise;
        }
        return { status: "read", page: makeTokopediaPage() };
      },
    });

    const urls = [
      "https://www.tokopedia.com/urbangeeks/item-one",
      "https://www.tokopedia.com/urbangeeks/item-two",
      "https://www.tokopedia.com/urbangeeks/item-three",
    ];
    const ids: string[] = [];
    for (const url of urls) {
      const p = await watchStore.createProposal({ sessionId: null, product: makeCard({ url }), targetPriceIdr: 500_000, now: tc.now() });
      await service.approve(p.id, deviceA, {});
      ids.push(p.id);
    }
    checked.length = 0;

    // Make all 3 due, block check #1, then trigger stop() while #1 is in flight.
    tc.advanceMs(6 * 3600_000);
    const gate = Promise.withResolvers<ShopPageResult>();
    firstGate = gate;
    const scheduler = new WatchScheduler(service, 60_000);
    const tickPromise = scheduler.tick();
    await vi.waitFor(() => expect(checked).toHaveLength(1));

    // Only the first row was claimed; the other two remain unclaimed.
    const claimedRows = await pool.query("SELECT id FROM price_watches WHERE claim_until IS NOT NULL");
    expect(claimedRows.rowCount).toBe(1);

    const stopPromise = scheduler.stop();
    gate.resolve({ status: "read", page: makeTokopediaPage() });
    await Promise.all([tickPromise, stopPromise]);

    // Stopped immediately after row #1; rows #2 and #3 were not checked or claimed.
    expect(checked).toEqual([urls[0]]);
    const remainingUnchecked = await pool.query(
      "SELECT id FROM price_watches WHERE id = ANY($1::uuid[]) AND next_check_at <= $2 AND claim_until IS NULL",
      [ids.slice(1), tc.now()],
    );
    expect(remainingUnchecked.rowCount).toBe(2);
  });

  it("leftovers: limits Beranda guidance to approved watches and reports empty watch status after DELETE", async () => {
    const tc = makeClock();
    const reader = vi.fn(async () => ({ status: "read" as const, page: makeTokopediaPage() }));
    const { req } = buildApp({ clock: tc.clock, reader });

    stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Pengajuan siap di kartu.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const first = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "pantau 500rb", links: [{ url: TOKOPEDIA_URL }] } })).json(),
    );
    const proposalId = first.proposal!.id;
    expect((await req("POST", `/api/v1/watches/${proposalId}/approve`, { deviceId: deviceA })).status).toBe(200);
    // User stops and deletes the watch in Beranda.
    expect((await req("DELETE", `/api/v1/watches/${proposalId}`, { deviceId: deviceA })).status).toBe(204);

    // Next message in the same chat gets a fresh note saying nothing is being watched now.
    const llmAfterDelete = stubLlm({ web, steps: ["Sudah tidak ada pantauan yang berjalan.\n@KARTU:\n@SARAN:"] });
    await req("POST", "/api/v1/chat", { body: { session_id: first.session_id, message: "udah dipantau belum?" } });
    const systemText = String(llmAfterDelete.requests[0].messages[0].content);
    expect(systemText).toContain("jangan sebut Beranda SiPasti sama sekali");
    expect(systemText).toContain('Tidak ada tombol untuk membuat pantauan baru atau mengubah batas harga di Beranda');
    expect(systemText).toContain('ajukan pantauan baru lewat ajukan_pantauan dengan batas barunya');
    const sentPrompt = JSON.stringify(llmAfterDelete.requests[0].messages);
    expect(sentPrompt).toContain("saat ini tidak ada pantauan harga yang aktif atau menunggu persetujuan di chat ini");
    // Ephemeral note must not be stored in chat_sessions.
    const saved = (await store.get(first.session_id!))!;
    expect(JSON.stringify(saved.messages)).not.toContain("saat ini tidak ada pantauan harga yang aktif");
  });

  it("phone-watch #1: refuses multi-variant page when link chose no variant, auto-picks single variant, and prefers exact DSP over NON DSP", async () => {
    const tc = makeClock();
    const { req } = buildApp({ clock: tc.clock });
    // Simulate a Tokopedia URL whose productID is the parent (not matching any child -> page.variant === null).
    const noDefaultVariantHtml = TOKOPEDIA_HTML.replace('"productID": "14997237371"', '"productID": "14997237370"');
    const singleVariantHtml = TOKOPEDIA_HTML
      .replace('"productID": "14997237371"', '"productID": "14997237370"')
      .replace(
        /,\s*\{"productID": "14997237372"[\s\S]*?"CHU 3 Black Jack 3\.5"\][\s\S]*?\}/,
        "",
      );
    const parentUrl = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-parent";
    const singleUrl = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-single";
    const variantWeb = (url: string) => {
      if (url === parentUrl) return new Response(noDefaultVariantHtml, { headers: { "Content-Type": "text/html" } });
      if (url === singleUrl) return new Response(singleVariantHtml, { headers: { "Content-Type": "text/html" } });
      return new Response("", { status: 404 });
    };

    // 1. Multi-variant link with no chosen variant and no `varian` arg -> no proposal; lists variants with price & stock.
    const llmAsk = stubLlm({
      web: variantWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 400_000 } }] },
        "Mau pantau varian yang mana?\n@KARTU: BRG1\n@SARAN: DSP | NON DSP | CHU 3 Black Jack 3.5",
      ],
    });
    const askRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "kemahalan, kabarin kalau di bawah 400000", links: [{ url: parentUrl }] } })).json(),
    );
    expect(askRes.proposal).toBeNull();
    const askTool = llmAsk.toolResults().at(-1)!;
    expect(askTool).toContain("DSP (Rp565.000, stok ada)");
    expect(askTool).toContain("NON DSP (Rp449.000, stok ada)");
    expect(askTool).toContain("@SARAN");

    // 2. Follow-up choosing "DSP" (even if temporarily out of stock) picks exact DSP (565k), NOT cheaper NON DSP (449k),
    // and still recognizes the bare 400000 limit named in the first message as the user's own limit!
    const oosDspHtml = noDefaultVariantHtml.replace(
      '"optionName": ["DSP"]',
      '"optionName": ["DSP"], "stock": {"stock": "0"}',
    );
    const llmDsp = stubLlm({
      web: (url) => (url === parentUrl ? new Response(oosDspHtml, { headers: { "Content-Type": "text/html" } }) : variantWeb(url)),
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 400_000, varian: "DSP" } }] },
        "Siap, pengajuan varian DSP Rp400.000.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const dspRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { session_id: askRes.session_id, message: "yang DSP" } })).json(),
    );
    expect(dspRes.proposal).toMatchObject({
      target_price_idr: 400_000,
      product: { variant: "DSP", price_idr: 565_000 },
    });
    expect(llmDsp.toolResults().at(-1)!).toContain("Stok varian ini sedang habis");
    expect(llmDsp.toolResults().at(-1)!).not.toContain("adalah usulanmu sendiri");

    // 3. Page with exactly one variant and no default selection auto-picks that one variant.
    stubLlm({
      web: variantWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Siap.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const oneRes = ChatResponseSchema.parse(
      await (await req("POST", "/api/v1/chat", { body: { message: "kabarin di bawah 500rb", links: [{ url: singleUrl }] } })).json(),
    );
    expect(oneRes.proposal).toMatchObject({
      target_price_idr: 500_000,
      product: { variant: "DSP", price_idr: 565_000 },
    });
  });

  it("phone-watch #3 & #4: marks model-chosen limit as suggestion, and expresses watch gap as above-limit instead of budget shortfall", async () => {
    const tc = makeClock();
    const { req } = buildApp({ clock: tc.clock });

    // User never named a price -> tool tells model the limit is its own suggestion; prepareStep gives "di atas batas pantauan", never "kurang Rp...".
    const llmSuggested = stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 508_000 } }] },
        "Usulanku Rp508.000, bisa kamu ubah di kartu.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    await req("POST", "/api/v1/chat", { body: { message: "kabarin kalau turun", links: [{ url: TOKOPEDIA_URL }] } });
    const toolSuggested = llmSuggested.toolResults().at(-1)!;
    expect(toolSuggested).toContain("adalah usulanmu sendiri, bukan angka yang disebut user");
    expect(toolSuggested).toContain("Rp57.000 di atas batas pantauan");
    const lastSentSuggested = JSON.stringify(llmSuggested.requests.at(-1)!.messages.at(-1));
    expect(lastSentSuggested).toContain("Rp57.000 di atas batas pantauan Rp508.000");
    expect(lastSentSuggested).not.toContain("kurang Rp57.000");

    // User explicitly named 500rb -> tool does NOT say it's model's suggestion, AND prepareStep excludes 500rb from budget "kurang"!
    const llmNamed = stubLlm({
      web,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Harganya Rp65.000 di atas batas Rp500.000.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    await req("POST", "/api/v1/chat", { body: { message: "kabarin kalau di bawah 500 ribu", links: [{ url: TOKOPEDIA_URL }] } });
    expect(llmNamed.toolResults().at(-1)!).not.toContain("adalah usulanmu sendiri");
    const lastSentNamed = JSON.stringify(llmNamed.requests.at(-1)!.messages.at(-1));
    expect(lastSentNamed).toContain("Rp65.000 di atas batas pantauan Rp500.000");
    expect(lastSentNamed).not.toContain("kurang Rp65.000");
  });

  it("Tokopedia app share price: shows both prices to model, keeps public card/watch, persists across turns, and guards watch proposals", async () => {
    const tc = makeClock();
    const { req } = buildApp({ clock: tc.clock });
    const shortUrl = "https://tk.tokopedia.com/YSJ9XLed4s/";
    const parentUrl = "https://www.tokopedia.com/logitech-indonesia/logitech-pebble-2-m350s-1729688092530870512";
    const samePriceVariantsHtml = TOKOPEDIA_HTML
      .replace('"name": "Moondrop CHU 2 DSP In Ear Monitor Earphone"', '"name": "Logitech Pebble 2 M350s"')
      .replace('"productID": "1730999001"', '"productID": "9999999999"')
      .replace('"value": 565000', '"value": 373000')
      .replaceAll('"price": 565000', '"price": 373000')
      .replaceAll('"price": 449000', '"price": 373000')
      .replaceAll('"price": 499000', '"price": 373000')
      .replace('"optionName": ["DSP"]', '"optionName": ["White"]')
      .replace('"optionName": ["NON DSP"]', '"optionName": ["Rose"]')
      .replace('"optionName": ["CHU 3 Black Jack 3.5"]', '"optionName": ["Graphite"]');

    const promoShare = `Ada diskon 30% jadi Rp348.000, nih. Cek di Tokopedia sebelum diskonnya habis! ${shortUrl}`;
    const sameShare = `Ada diskon 25% jadi Rp373.000, nih. Cek di Tokopedia! ${shortUrl}`;

    const pebbleWeb = (url: string) => {
      if (url === shortUrl) return new Response(null, { status: 302, headers: { location: parentUrl } });
      if (url === parentUrl) return new Response(samePriceVariantsHtml, { headers: { "Content-Type": "text/html" } });
      if (url === TOKOPEDIA_URL) return new Response(TOKOPEDIA_HTML, { headers: { "Content-Type": "text/html" } });
      return new Response("", { status: 404 });
    };

    // 1. Promo share (Rp348.000 vs public Rp373.000): card stays Rp373.000, model sees one line right after Harga with Rp25.000 diff.
    const llmTurn1 = stubLlm({
      web: pebbleWeb,
      steps: ["Cocok buat laptopmu. Di aplikasimu Rp348.000, di halaman publik Rp373.000.\n@KARTU: BRG1\n@SARAN:"],
    });
    const turn1 = ChatResponseSchema.parse(
      await (
        await req("POST", "/api/v1/chat", {
          body: { message: "ini cocok gak?", links: [{ url: shortUrl, text: promoShare }] },
        })
      ).json(),
    );
    expect(turn1.cards[0]).toMatchObject({ price_idr: 373_000 });
    const openedText = String(llmTurn1.requests[0].messages.find((m) => m.role === "tool")?.content ?? "");
    expect(openedText).toMatch(/Harga[^\n]*Rp373\.000\nHarga di teks Share aplikasi user: Rp348\.000 \(Rp25\.000 lebih murah dari harga publik Rp373\.000/);

    // 2. Turn 2 in same chat (no links/share text sent): app price is remembered, limit 320rb proposes watch on public price 373rb with promo disclaimer.
    const llmTurn2 = stubLlm({
      web: pebbleWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 320_000, varian: "White" } }] },
        "Siap, pengajuan untuk White Rp320.000 (pantauan cuma cek harga publik Rp373.000 tanpa promo akunmu).\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const turn2 = ChatResponseSchema.parse(
      await (
        await req("POST", "/api/v1/chat", {
          body: { session_id: turn1.session_id, message: "kemahalan, kabarin kalau yang White di bawah 320 ribu" },
        })
      ).json(),
    );
    expect(turn2.proposal).toMatchObject({
      target_price_idr: 320_000,
      product: { variant: "White", price_idr: 373_000 },
    });
    expect(JSON.stringify(llmTurn2.requests[0].messages)).toContain("Rp348.000");
    const watchToolText = llmTurn2.toolResults().at(-1)!;
    expect(watchToolText).toContain("Rp348.000");
    expect(watchToolText).toContain("promo");

    // 3. New chat with promo (Rp348.000) and limit Rp350.000: app price already meets limit -> ajukan_pantauan refuses unless user asks anyway.
    const llmLimitMet = stubLlm({
      web: pebbleWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 350_000, varian: "White" } }] },
        "Di aplikasimu harganya sudah Rp348.000, sudah di bawah Rp350.000.\n@KARTU: BRG1\n@SARAN: tetap pantau harga publiknya",
      ],
    });
    const limitMet = ChatResponseSchema.parse(
      await (
        await req("POST", "/api/v1/chat", {
          body: { message: "kemahalan, kabarin kalau yang White di bawah 350 ribu", links: [{ url: shortUrl, text: promoShare }] },
        })
      ).json(),
    );
    expect(limitMet.proposal).toBeNull();
    expect(llmLimitMet.toolResults().at(-1)!).toContain("Rp348.000");

    // 3b. User asks to watch the public price anyway -> allowed with tetap_pantau_publik: true.
    stubLlm({
      web: pebbleWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 350_000, varian: "White", tetap_pantau_publik: true } }] },
        "Siap, pantau harga publik White di bawah Rp350.000.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const forced = ChatResponseSchema.parse(
      await (
        await req("POST", "/api/v1/chat", {
          body: { session_id: limitMet.session_id, message: "tetap pantau harga publiknya aja" },
        })
      ).json(),
    );
    expect(forced.proposal).toMatchObject({
      target_price_idr: 350_000,
      product: { variant: "White", price_idr: 373_000 },
    });

    // 4. Share text equals another variant's price on that page (Rp449.000 = NON DSP variant on Moondrop): NOT a promo!
    const llmVariantMatch = stubLlm({
      web: pebbleWeb,
      steps: ["Oke.\n@KARTU: BRG1\n@SARAN:"],
    });
    await req("POST", "/api/v1/chat", {
      body: {
        message: "bagus gak?",
        links: [{ url: TOKOPEDIA_URL, text: `Ada diskon jadi Rp449.000, nih! ${TOKOPEDIA_URL}` }],
      },
    });
    const variantOpened = String(llmVariantMatch.requests[0].messages.find((m) => m.role === "tool")?.content ?? "");
    expect(variantOpened).not.toContain("Harga di teks Share aplikasi user");

    // 5. Share text equals public price (Rp373.000): nothing changes, no app-price line, proposal at Rp350.000 works directly.
    const llmSame = stubLlm({
      web: pebbleWeb,
      steps: [
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 350_000, varian: "White" } }] },
        "Siap, pengajuan White Rp350.000.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const sameRes = ChatResponseSchema.parse(
      await (
        await req("POST", "/api/v1/chat", {
          body: { message: "kemahalan, kabarin kalau yang White di bawah 350 ribu", links: [{ url: shortUrl, text: sameShare }] },
        })
      ).json(),
    );
    expect(sameRes.proposal).toMatchObject({ target_price_idr: 350_000, product: { variant: "White", price_idr: 373_000 } });
    expect(String(llmSame.requests[0].messages.find((m) => m.role === "tool")?.content ?? "")).not.toContain("Harga di teks Share aplikasi user");
    expect(llmSame.toolResults().at(-1)!).not.toContain("promo");

    // 6. Old chat stored in DB without shared_price_idr keeps working.
    const oldSessionId = "ses_old_without_shared_price";
    await pool.query(
      `INSERT INTO chat_sessions (session_id, messages, products, expires_at) VALUES ($1, $2::jsonb, $3::jsonb, NOW() + INTERVAL '1 day')`,
      [
        oldSessionId,
        JSON.stringify([{ role: "user", content: "ini cocok gak?" }, { role: "assistant", content: "Cocok." }]),
        JSON.stringify({
          BRG1: {
            opened: true,
            card: {
              title: "Logitech Pebble 2 M350s",
              price_idr: 373_000,
              price_min_idr: null,
              price_max_idr: null,
              variant: null,
              marketplace: "Tokopedia",
              shop: "Logitech Indonesia",
              rating: 4.8,
              rating_count: 205,
              url: parentUrl,
              image_url: null,
            },
          },
        }),
      ],
    );
    stubLlm({ web: pebbleWeb, steps: ["Masih aman.\n@KARTU: BRG1\n@SARAN:"] });
    const oldRes = await req("POST", "/api/v1/chat", { body: { session_id: oldSessionId, message: "aman gak?" } });
    expect(oldRes.status).toBe(200);
  });

  it("missing proposal guard: rewrites with ajukan_pantauan on claim without call, falls back on second claim, and leaves waiting/harmless answers alone", async () => {
    const tc = makeClock();
    const { req } = buildApp({ clock: tc.clock });

    // 1. Claim without calling ajukan_pantauan -> rewritten with ajukan_pantauan allowed -> calls tool and returns proposal.
    const llmRecovered = stubLlm({
      web,
      steps: [
        "Harga sekarang Rp565.000, jadi aku ajukan pantauan di bawah Rp500.000. Pantauannya baru jalan setelah kamu tekan Setujui di kartu.\n@KARTU: BRG1\n@SARAN:",
        { tools: [{ name: "ajukan_pantauan", input: { barang: "BRG1", batas_harga: 500_000 } }] },
        "Pengajuan pantauan sudah siap di batas Rp500.000. Tekan Setujui di kartu di bawah ya.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const streamRes = await req("POST", "/api/v1/chat/stream", {
      body: { message: "kemahalan, kabarin kalau di bawah 500 ribu", links: [{ url: TOKOPEDIA_URL }] },
    });
    const streamText = await streamRes.text();
    expect(streamText).toContain("event: reset");
    const recovered = ChatResponseSchema.parse(JSON.parse(streamText.trim().split("\ndata: ").at(-1)!));
    expect(recovered.proposal).toMatchObject({ target_price_idr: 500_000, product: { price_idr: 565_000 } });
    expect(recovered.answer).toContain("Tekan Setujui di kartu di bawah ya.");
    expect(llmRecovered.requests).toHaveLength(3);
    expect(JSON.stringify(llmRecovered.requests[1].messages)).toContain("ajukan_pantauan");

    // 2. Claim twice (still no tool call on rewrite) -> must NOT point to a card; short fallback says card could not be made.
    const llmTwice = stubLlm({
      web,
      steps: [
        "Harga sekarang Rp565.000. Aku ajukan pantauan di bawah Rp500.000. Tekan Setujui di kartu.\n@KARTU: BRG1\n@SARAN:",
        "Aku sudah siapkan pengajuan pantauan di bawah Rp500.000. Tekan Setujui di kartu di bawah.\n@KARTU: BRG1\n@SARAN:",
      ],
    });
    const twiceStream = await req("POST", "/api/v1/chat/stream", {
      body: { message: "kabarin di bawah 500rb", links: [{ url: TOKOPEDIA_URL }] },
    });
    const twiceText = await twiceStream.text();
    expect(twiceText).toContain("event: reset");
    const twice = ChatResponseSchema.parse(JSON.parse(twiceText.trim().split("\ndata: ").at(-1)!));
    expect(twice.proposal).toBeNull();
    expect(twice.answer).not.toMatch(/\bSetujui\b/i);
    expect(twice.answer).not.toContain("siapkan pengajuan");
    expect(twice.answer).toContain("Kartu pengajuan pantau harga belum berhasil dibuat");
    expect(twice.answer).toContain("coba minta lagi");
    expect(llmTwice.requests).toHaveLength(2);

    // 3. Claim while an older unexpired proposal is still waiting in this chat -> card IS there, so no rewrite!
    const llmWaiting = stubLlm({
      web,
      steps: ["Pengajuannya masih menunggu. Tekan Setujui di kartu di bawah dulu ya.\n@KARTU: BRG1\n@SARAN:"],
    });
    const waiting = ChatResponseSchema.parse(
      await (
        await req("POST", "/api/v1/chat", {
          body: { session_id: recovered.session_id, message: "udah dipantau belum?" },
        })
      ).json(),
    );
    expect(waiting.proposal).toBeNull();
    expect(waiting.answer).toBe("Pengajuannya masih menunggu. Tekan Setujui di kartu di bawah dulu ya.");
    expect(llmWaiting.requests).toHaveLength(1);

    // 4. Harmless mentions (how it works, offer/question, active watch, refusal) -> left alone without rewrite!
    for (const harmless of [
      "Cara kerja pantau harga: kamu sebut batasnya, nanti aku siapkan kartu pengajuan lalu kamu tekan Setujui.",
      "Harganya Rp565.000. Mau kupantau harganya di bawah Rp500.000?",
      "Pantauanmu sedang aktif di batas Rp500.000. Kalau mau berhenti, tekan Berhenti di Beranda SiPasti.",
      "Aku nggak ajukan pantauan karena harganya sudah masuk batasmu.",
    ]) {
      const llmHarmless = stubLlm({ web, steps: [`${harmless}\n@KARTU: BRG1\n@SARAN:`] });
      const res = ChatResponseSchema.parse(
        await (
          await req("POST", "/api/v1/chat", {
            body: { message: "gimana caranya?", links: [{ url: TOKOPEDIA_URL }] },
          })
        ).json(),
      );
      expect(res.answer).toBe(harmless);
      expect(llmHarmless.requests).toHaveLength(1);
    }
  });
});

describe("claimsMissingProposal", () => {
  const now = new Date("2026-06-01T10:00:00Z");
  const future = new Date("2026-06-02T10:00:00Z");

  it.each([
    "Tekan Setujui di kartu di bawah, nanti harganya dicek tiap 6 jam.",
    "Tinggal setujui kartunya, nanti aku kabari kalau turun.",
    "Udah kusiapin pantauannya, tinggal kamu setujui.",
    "Oke, kupantau ya. Setujui dulu di kartu.",
    "Aku udah siapin pantauan buat White di Rp350.000.",
    "Pantauannya udah kubuat, cek kartunya di bawah.",
    "Kartunya sudah ada di bawah, tekan tombol Setujui biar mulai.",
    "Aku siapkan pengajuan pantauan buat varian White dengan batas Rp320.000.",
    "Siap, pengajuan pantauan untuk varian White sudah kubuat dengan batas Rp350.000.",
    "Siap, nanti kukabarin kalau sudah di bawah Rp350.000.",
    "Oke, aku kabarin kalau harganya turun ke Rp350.000.",
    "Aku bakal kabarin kamu kalau turun di bawah 350 ribu.",
    "Aku udah ajuin pantauan White di Rp350.000.",
    "Sip, pantauannya jalan begitu kamu setujui.",
    "Pengajuannya sudah di bawah ya, batasnya Rp350.000.",
  ])("catches claim without proposal: %s", (sentence) => {
    expect(claimsMissingProposal(sentence, false, [], now)).toBe(true);
  });

  it.each([
    "Nanti setelah kamu sebut batasnya, aku siapkan kartu dan kamu tinggal tekan Setujui.",
    "Aku nggak bisa menyetujui sendiri, cuma kamu yang bisa tekan Setujui.",
    "Kemarin pengajuannya kamu tolak, jadi sekarang nggak ada yang dipantau.",
    "Kalau mau dipantau harga publiknya, bilang aja.",
    "Pantauanmu masih aktif, terakhir dicek jam 10.",
    "Kalau kamu setuju, aku bisa pantau harganya.",
    "Harganya sudah masuk batasmu, jadi nggak perlu dipantau.",
    "Tokonya setuju tukar barang dalam 7 hari.",
    "Mau kukabarin kalau turun?",
    "Pantau harga cuma bisa buat barang Tokopedia, jadi yang Shopee ini nggak bisa kupantau.",
    "Setahuku klaim garansinya harus disetujui toko dulu.",
    "Pengajuan garansinya lewat toko, biasanya 7 hari.",
    "Penjualnya bakal kabari kalau stok White ada lagi.",
    "Dua-duanya pakai kartu grafis RTX 4050.",
  ])("leaves harmless sentence alone: %s", (sentence) => {
    expect(claimsMissingProposal(sentence, false, [], now)).toBe(false);
  });

  it("allows notification promises when an active watch exists, while still catching nonexistent card pointers", () => {
    const active = [{ status: "active" as const, expires_at: future }];
    expect(claimsMissingProposal("Siap, nanti kukabarin kalau sudah di bawah Rp350.000.", false, active, now)).toBe(false);
    expect(claimsMissingProposal("Oke, aku kabarin kalau harganya turun ke Rp350.000.", false, active, now)).toBe(false);
    expect(claimsMissingProposal("Tekan Setujui di kartu di bawah, nanti harganya dicek tiap 6 jam.", false, active, now)).toBe(true);
  });
});
