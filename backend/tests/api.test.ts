import { describe, expect, it } from "vitest";
import {
  extractJsonObject,
  normalizeAndValidateAnalysis,
  resolveLanguageModel,
  resolveVisionModel,
} from "../src/agent/compatibilityAgent.js";
import { createApp } from "../src/app.js";
import { isLlmConfigured, loadConfig } from "../src/config.js";
import { AnalyzeResponseSchema, IdentifyDeviceResponseSchema } from "../src/schemas.js";
import {
  cleanTrackingParams,
  filterMarketplaceAlternatives,
  isBlockedContent,
  resolveProductUrl,
  slugToTitle,
} from "../src/services/webData.js";

function makeTestApp(envOverrides: Record<string, string | undefined> = {}) {
  const config = loadConfig({
    PORT: "8000",
    SIPASTI_API_KEY: "",
    RATE_LIMIT_WINDOW_MS: "60000",
    RATE_LIMIT_MAX_REQUESTS: "15",
    TAVILY_API_KEY: "",
    APIFY_API_TOKEN: "",
    BRIGHTDATA_API_KEY: "",
    BRIGHTDATA_ZONE: "web_unlocker1",
    LLM_PROVIDER: "gemini",
    GEMINI_API_KEY: "",
    OPENAI_API_KEY: "",
    OPENROUTER_API_KEY: "",
    OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
    OPENROUTER_MODEL: "nvidia/nemotron-3.5-lightning:free",
    ARNICT_API_KEY: "",
    VISION_PROVIDER: "",
    VISION_MODEL: "",
    SIPASTI_ALLOW_MOCK_FALLBACK: "true",
    ...envOverrides,
  });
  return createApp(config);
}

describe("SiPasti Hono API", () => {
  it("GET /health reports mock mode with provider, llm_model, and vision_model when keys are unset", async () => {
    const app = makeTestApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      api_key_required: false,
      rate_limit_max_requests: 15,
      tavily_configured: false,
      apify_configured: false,
      brightdata_configured: false,
      llm_configured: false,
      llm_provider: "gemini",
      llm_model: "gemini-2.5-flash",
      vision_model: "gemini-2.5-flash",
      analysis_mode: "mock",
    });
  });

  it("enforces X-API-Key on /api/v1/* while keeping /health open and never leaking the key", async () => {
    const secretKey = "sipasti_0123456789abcdef0123456789abcdef";
    const app = makeTestApp({
      SIPASTI_API_KEY: secretKey,
      RATE_LIMIT_MAX_REQUESTS: "20",
    });

    // /health stays 200 without key and never exposes secretKey
    const healthRes = await app.request("/health");
    expect(healthRes.status).toBe(200);
    const healthText = await healthRes.text();
    expect(healthText).not.toContain(secretKey);
    expect(JSON.parse(healthText)).toMatchObject({
      ok: true,
      api_key_required: true,
      rate_limit_max_requests: 20,
    });

    // Missing X-API-Key -> 401
    const unauthRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
        profile: { devices: ["MacBook Pro 14 M3"] },
      }),
    });
    expect(unauthRes.status).toBe(401);
    expect(await unauthRes.json()).toEqual({
      error: "Unauthorized: missing or invalid X-API-Key",
    });

    // Wrong X-API-Key -> 401
    const wrongRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": "sipasti_wrong_key",
      },
      body: JSON.stringify({
        url: "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
        profile: { devices: ["MacBook Pro 14 M3"] },
      }),
    });
    expect(wrongRes.status).toBe(401);

    // Valid X-API-Key -> 200
    const okRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": secretKey,
      },
      body: JSON.stringify({
        url: "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
        profile: { devices: ["MacBook Pro 14 M3"] },
      }),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("x-ratelimit-limit")).toBe("20");
  });

  it("enforces per-IP rate limiting on /api/v1/* with Retry-After and X-RateLimit headers", async () => {
    const secretKey = "sipasti_fedcba9876543210fedcba9876543210";
    const app = makeTestApp({
      SIPASTI_API_KEY: secretKey,
      RATE_LIMIT_WINDOW_MS: "60000",
      RATE_LIMIT_MAX_REQUESTS: "2",
    });

    const makeReq = (ip: string) =>
      app.request("/api/v1/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": secretKey,
          "CF-Connecting-IP": ip,
        },
        body: JSON.stringify({
          url: "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
          profile: { devices: ["MacBook Pro 14 M3"] },
        }),
      });

    const r1 = await makeReq("203.0.113.10");
    expect(r1.status).toBe(200);
    expect(r1.headers.get("x-ratelimit-limit")).toBe("2");
    expect(r1.headers.get("x-ratelimit-remaining")).toBe("1");

    const r2 = await makeReq("203.0.113.10");
    expect(r2.status).toBe(200);
    expect(r2.headers.get("x-ratelimit-remaining")).toBe("0");

    const r3 = await makeReq("203.0.113.10");
    expect(r3.status).toBe(429);
    expect(r3.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(Number(r3.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(await r3.json()).toEqual({
      error: "Too many requests. Please try again shortly.",
    });

    // Different client IP has its own bucket
    const otherIp = await makeReq("203.0.113.99");
    expect(otherIp.status).toBe(200);
    expect(otherIp.headers.get("x-ratelimit-remaining")).toBe("1");

    // /health is not rate-limited even for the blocked IP
    const health = await app.request("/health", {
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(health.status).toBe(200);
  });

  it("reports tavily_configured, apify_configured, and custom vision_model in /health without leaking tokens", async () => {
    const fakeTavily = "dummy-tavily-token-for-test";
    const fakeApify = "dummy-apify-token-for-test";
    const app = makeTestApp({
      TAVILY_API_KEY: fakeTavily,
      APIFY_API_TOKEN: fakeApify,
      VISION_PROVIDER: "openrouter",
      VISION_MODEL: "google/gemini-2.5-flash",
    });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(fakeTavily);
    expect(text).not.toContain(fakeApify);
    expect(JSON.parse(text)).toMatchObject({
      ok: true,
      tavily_configured: true,
      apify_configured: true,
      brightdata_configured: false,
      vision_model: "google/gemini-2.5-flash",
    });
  });

  it("recognizes OpenRouter config, default model, vision default, and never leaks API keys", async () => {
    const unconfigured = loadConfig({
      LLM_PROVIDER: "openrouter",
      OPENROUTER_API_KEY: "",
    });
    expect(isLlmConfigured(unconfigured)).toBe(false);
    expect(unconfigured.llmProvider).toBe("openrouter");
    expect(unconfigured.openrouterBaseUrl).toBe("https://openrouter.ai/api/v1");
    expect(unconfigured.openrouterModel).toBe("nvidia/nemotron-3.5-lightning:free");
    expect(unconfigured.visionModel).toBe("google/gemini-2.5-flash");
    expect(unconfigured.analysisMode).toBe("mock");

    const fakeKey = "dummy-openrouter-key-for-test";
    const configured = loadConfig({
      LLM_PROVIDER: "openrouter",
      OPENROUTER_API_KEY: fakeKey,
      OPENROUTER_MODEL: "nvidia/nemotron-3.5-lightning:free",
    });
    expect(isLlmConfigured(configured)).toBe(true);
    expect(configured.activeLlmProvider).toBe("openrouter");
    expect(configured.analysisMode).toBe("live");
    expect(resolveLanguageModel(configured)).toBeDefined();
    expect(resolveVisionModel(configured)).toBeDefined();

    const app = createApp(configured);
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(fakeKey);
    expect(JSON.parse(text)).toEqual({
      ok: true,
      api_key_required: false,
      rate_limit_max_requests: 15,
      tavily_configured: false,
      apify_configured: false,
      brightdata_configured: false,
      llm_configured: true,
      llm_provider: "openrouter",
      llm_model: "nvidia/nemotron-3.5-lightning:free",
      vision_model: "google/gemini-2.5-flash",
      analysis_mode: "live",
    });
  });

  it("recognizes Arnict config, defaults, and allows switching independently of OpenRouter", async () => {
    const unconfigured = loadConfig({
      LLM_PROVIDER: "arnict",
      OPENROUTER_API_KEY: "dummy-openrouter-not-selected",
      ARNICT_API_KEY: "",
    });
    expect(isLlmConfigured(unconfigured)).toBe(false);
    expect(unconfigured.llmProvider).toBe("arnict");
    expect(unconfigured.arnictBaseUrl).toBe("https://api.arnict.com/v1");
    expect(unconfigured.arnictModel).toBe("deepseek/deepseek-v4.1-flash-1214-abliterated");
    expect(unconfigured.visionModel).toBe("deepseek/deepseek-v4.1-flash-1214-abliterated");
    expect(unconfigured.analysisMode).toBe("mock");

    const fakeArnictKey = "dummy-arnict-key-for-test";
    const configured = loadConfig({
      LLM_PROVIDER: "arnict",
      OPENROUTER_API_KEY: "dummy-openrouter-also-present",
      ARNICT_API_KEY: fakeArnictKey,
    });
    expect(isLlmConfigured(configured)).toBe(true);
    expect(configured.activeLlmProvider).toBe("arnict");
    expect(configured.analysisMode).toBe("live");
    expect(resolveLanguageModel(configured)).toBeDefined();
    expect(resolveVisionModel(configured)).toBeDefined();

    const app = createApp(configured);
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(fakeArnictKey);
    expect(JSON.parse(text)).toEqual({
      ok: true,
      api_key_required: false,
      rate_limit_max_requests: 15,
      tavily_configured: false,
      apify_configured: false,
      brightdata_configured: false,
      llm_configured: true,
      llm_provider: "arnict",
      llm_model: "deepseek/deepseek-v4.1-flash-1214-abliterated",
      vision_model: "deepseek/deepseek-v4.1-flash-1214-abliterated",
      analysis_mode: "live",
    });
  });

  it("extractJsonObject strips <think> tags, fenced blocks, and prose around JSON", () => {
    expect(extractJsonObject('```json\n{"verdict":"green"}\n```')).toEqual({ verdict: "green" });
    expect(
      extractJsonObject(
        '<think>Let me evaluate this carefully...\n{"ignore":"inside think"}</think>\n```json\n{"verdict":"yellow","ok":true}\n```',
      ),
    ).toEqual({
      verdict: "yellow",
      ok: true,
    });
    expect(extractJsonObject('Here is the result:\n{"verdict":"yellow","ok":true}\nThanks!')).toEqual({
      verdict: "yellow",
      ok: true,
    });
  });

  it("normalizeAndValidateAnalysis rejects placeholder 'Memuat...' outputs and backfills product metadata", () => {
    const fallbackPreview = {
      title: "UGREEN Nexode 65W GaN Charger",
      price_idr: 289000,
      marketplace: "Tokopedia",
      rating: 4.9,
      review_count: 2840,
      url: "https://www.tokopedia.com/ugreen/nexode-65w",
      image_url: null,
    };

    expect(() =>
      normalizeAndValidateAnalysis(
        {
          verdict: "green",
          headline: "Memuat...",
          summary: "",
          reasons: [],
          evidence: [],
          product: { title: "", price_idr: 0, marketplace: "" },
          alternatives: [],
        },
        fallbackPreview,
        [],
      ),
    ).toThrow(/placeholder|incomplete/i);

    const normalized = normalizeAndValidateAnalysis(
      {
        verdict: "yellow",
        headline: "Aman untuk satu perangkat, daya terbagi saat multi-port",
        summary: "Charger 65W ini turun ke 45W + 20W saat digunakan bersamaan untuk laptop dan HP.",
        reasons: ["Output dual-port terbagi 45W + 20W."],
        evidence: ["Harga Rp 289.000 di Tokopedia."],
        product: { title: "", price_idr: 0, marketplace: "" },
        alternatives: [],
      },
      fallbackPreview,
      [
        {
          title: "UGREEN Nexode 100W GaN",
          price_idr: 549000,
          reason: "Dual-port tetap 65W + 30W.",
          url: "https://www.tokopedia.com/ugreen/nexode-100w",
          marketplace: "Tokopedia",
        },
      ],
    );

    expect(normalized.status).toBe("complete");
    expect(normalized.product.title).toBe("UGREEN Nexode 65W GaN Charger");
    expect(normalized.product.price_idr).toBe(289000);
    expect(normalized.product.marketplace).toBe("Tokopedia");
    expect(normalized.alternatives).toHaveLength(1);
    expect(normalized.analysis_mode).toBe("live");
  });

  it("multi-turn clarification: asks for laptop/HP model on turn 1, completes verdict on turn 2", async () => {
    const app = makeTestApp();
    const url = "https://www.tokopedia.com/ugreenofficialstore/ugreen-nexode-65w-gan-charger-3-port";

    // Turn 1: empty profile + generic question mentioning laptop & HP without models
    const turn1Res = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        question: "Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu",
      }),
    });
    expect(turn1Res.status).toBe(200);
    const turn1 = AnalyzeResponseSchema.parse(await turn1Res.json());
    expect(turn1.status).toBe("needs_clarification");
    expect(turn1.clarification_question).toBeTruthy();
    expect(turn1.missing_fields.length).toBeGreaterThanOrEqual(1);

    // Turn 2: user answers via conversation with laptop & phone model
    const turn2Res = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        question: "Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu",
        conversation: [
          { role: "assistant", content: turn1.clarification_question! },
          { role: "user", content: "Laptopku Lenovo ThinkPad X1 Carbon Gen 9 dan HP Samsung Galaxy S23" },
        ],
      }),
    });
    expect(turn2Res.status).toBe(200);
    const turn2 = AnalyzeResponseSchema.parse(await turn2Res.json());
    expect(turn2.status).toBe("complete");
    expect(turn2.clarification_question).toBeNull();
    expect(turn2.missing_fields).toEqual([]);
    expect(turn2.verdict).toBe("yellow");
    expect(turn2.reasons.length).toBeGreaterThanOrEqual(1);
  });

  it("POST /api/v1/analyze/stream emits clarification SSE event when required context is missing", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/v1/analyze/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://www.tokopedia.com/officialstore/jaket-bomber-oversize-canvas-unisex",
        question: "Ini ukurannya pas gak buat gue?",
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const sseText = await res.text();
    expect(sseText).toContain("event: clarification");
    expect(sseText).toContain("needs_clarification");
  });

  it("resolves Tokopedia & Shopee shortlinks, strips tracking params, and extracts clean product title hints", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://tk.tokopedia.com/ZSGKopVuJ/") {
        return new Response(null, {
          status: 302,
          headers: {
            location:
              "https://www.tokopedia.com/xiaomi/poco-x8-pro-series-poco-x8-pro-max-poco-x8-pro-dimensity-9500s-xiaomi-official-store-1734929141663630873-1735422132575438361?utm_campaign=PDP&utm_source=salinlink&utm_medium=share",
          },
        });
      }
      if (url === "https://id.shp.ee/fFseuwPn") {
        return new Response(null, {
          status: 301,
          headers: {
            location:
              "https://shopee.co.id/product/171064051/25935268986?d_id=ca077&uls_trackid=57emulbm0329&utm_content=abc",
          },
        });
      }
      return new Response("ok", { status: 200 });
    };

    const tokped = await resolveProductUrl("https://tk.tokopedia.com/ZSGKopVuJ/", fakeFetch);
    expect(tokped.wasRedirected).toBe(true);
    expect(tokped.marketplace).toBe("Tokopedia");
    expect(tokped.resolvedUrl).toBe(
      "https://www.tokopedia.com/xiaomi/poco-x8-pro-series-poco-x8-pro-max-poco-x8-pro-dimensity-9500s-xiaomi-official-store-1734929141663630873-1735422132575438361",
    );
    expect(tokped.titleHint).toContain("Poco X8 Pro");
    expect(tokped.titleHint).not.toContain("ZSGKopVuJ");
    expect(tokped.titleHint).not.toContain("1734929141663630873");

    const shopee = await resolveProductUrl("https://id.shp.ee/fFseuwPn", fakeFetch);
    expect(shopee.wasRedirected).toBe(true);
    expect(shopee.marketplace).toBe("Shopee");
    expect(shopee.resolvedUrl).toBe("https://shopee.co.id/product/171064051/25935268986");
    // Numeric-only Shopee URL must NOT invent a title from random shortlink or numeric IDs
    expect(shopee.titleHint).toBeNull();

    // Bare shortlink must never become a product title
    expect(slugToTitle("https://tk.tokopedia.com/ZSGKopVuJ/")).toBeNull();
    expect(slugToTitle("https://id.shp.ee/fFseuwPn")).toBeNull();
    expect(
      cleanTrackingParams("https://shopee.co.id/UGREEN-65W-i.1.2?sp_atk=abc&xptdk=xyz&utm_source=ig"),
    ).toBe("https://shopee.co.id/UGREEN-65W-i.1.2");
    expect(
      isBlockedContent(
        "Shopee tidak bisa dibuka lagi di browser ini. Download dan instal browser pendukung. ".repeat(5),
      ),
    ).toBe(true);
  });

  it("filterMarketplaceAlternatives keeps only Indonesian marketplace URLs and drops foreign blogs", () => {
    const filtered = filterMarketplaceAlternatives([
      {
        title: "Foreign Tech Review Blog",
        price_idr: null,
        reason: "Review blog",
        url: "https://www.gsmarena.com/poco_x8_pro-review.php",
        marketplace: "gsmarena.com",
      },
      {
        title: "POCO X8 Pro Official Tokopedia",
        price_idr: 7849000,
        reason: "Resmi Xiaomi",
        url: "https://www.tokopedia.com/xiaomi/poco-x8-pro?utm_source=test",
        marketplace: "Tokopedia",
      },
      {
        title: "Samsung Galaxy A55 5G Blibli",
        price_idr: 5999000,
        reason: "Official Store",
        url: "https://www.blibli.com/p/samsung-galaxy-a55-5g/ps--SAM-123",
        marketplace: "Blibli",
      },
      {
        title: "Login sekarang untuk mulai berbelanja! | Shopee Indonesia",
        price_idr: null,
        reason: "Login page",
        url: "https://shopee.co.id/login",
        marketplace: "Shopee",
      },
    ]);

    expect(filtered).toHaveLength(2);
    expect(filtered.map((a) => a.marketplace)).toEqual(["Tokopedia", "Blibli"]);
    expect(filtered[0].url).toBe("https://www.tokopedia.com/xiaomi/poco-x8-pro");
  });

  it("POST /api/v1/analyze evaluates Shopee 65W charger wattage split for laptop + phone", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-Fast-Charging-i.12345.67890",
        profile: {
          budget_idr: 350000,
          devices: ["MacBook Pro 14 M3", "iPhone 15 Pro"],
          notes: "Sering kerja di kafe sambil cas bareng",
        },
        question: "Aman gak buat cas MacBook dan iPhone barengan?",
      }),
    });

    expect(res.status).toBe(200);
    const parsed = AnalyzeResponseSchema.parse(await res.json());
    expect(parsed.status).toBe("complete");
    expect(parsed.verdict).toBe("yellow");
    expect(parsed.analysis_mode).toBe("mock");
    expect(parsed.product.marketplace).toBe("Shopee");
    expect([...parsed.reasons, ...parsed.evidence].some((s) => s.includes("45W"))).toBe(true);
    expect(parsed.alternatives.length).toBeGreaterThanOrEqual(1);
  });

  it("POST /api/v1/analyze evaluates Tokopedia fashion URL against height/weight profile", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://www.tokopedia.com/officialstore/jaket-bomber-oversize-canvas-unisex",
        profile: {
          height_cm: 173,
          weight_kg: 68,
          budget_idr: 300000,
          devices: ["iPhone 15"],
        },
      }),
    });

    expect(res.status).toBe(200);
    const parsed = AnalyzeResponseSchema.parse(await res.json());
    expect(parsed.status).toBe("complete");
    expect(["green", "yellow", "red"]).toContain(parsed.verdict);
    expect(parsed.product.marketplace).toBe("Tokopedia");
    expect(parsed.analysis_mode).toBe("mock");
    expect(parsed.reasons.length).toBeGreaterThanOrEqual(1);
    expect(parsed.evidence.length).toBeGreaterThanOrEqual(1);
  });

  it("POST /api/v1/analyze rejects missing url/raw_text/image_base64 with 422", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "Cocok gak?",
        profile: { budget_idr: 200000 },
      }),
    });
    expect(res.status).toBe(422);
  });

  it("POST /api/v1/analyze/stream emits SSE progress events and final result event", async () => {
    const app = makeTestApp();
    const res = await app.request("/api/v1/analyze/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
        profile: {
          budget_idr: 350000,
          devices: ["MacBook Pro 14 M3", "iPhone 15 Pro"],
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const sseText = await res.text();
    expect(sseText).toContain("event: progress");
    expect(sseText).toContain("event: result");

    const resultBlock = sseText
      .split("\n\n")
      .find((block) => block.includes("event: result"));
    expect(resultBlock).toBeDefined();
    const dataLine = resultBlock!
      .split("\n")
      .find((line) => line.startsWith("data:"));
    expect(dataLine).toBeDefined();
    const resultJson = JSON.parse(dataLine!.replace(/^data:\s*/, ""));
    const parsed = AnalyzeResponseSchema.parse(resultJson);
    expect(parsed.status).toBe("complete");
    expect(parsed.verdict).toBe("yellow");
    expect(parsed.analysis_mode).toBe("mock");
  });

  it("POST /api/v1/identify-device accepts multipart image upload", async () => {
    const app = makeTestApp();
    const form = new FormData();
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    form.append("file", new File([bytes], "macbook_pro_14.png", { type: "image/png" }));

    const res = await app.request("/api/v1/identify-device", {
      method: "POST",
      body: form,
    });

    expect(res.status).toBe(200);
    const parsed = IdentifyDeviceResponseSchema.parse(await res.json());
    expect(parsed.device_name).toContain("MacBook");
    expect(parsed.category).toBe("Laptop");
    expect(parsed.analysis_mode).toBe("mock");
  });

  it("POST /api/v1/identify-device rejects empty file with 400", async () => {
    const app = makeTestApp();
    const form = new FormData();
    form.append("file", new File([], "empty.png", { type: "image/png" }));

    const res = await app.request("/api/v1/identify-device", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(400);
  });
});
