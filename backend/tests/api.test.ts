import { describe, expect, it } from "vitest";
import {
  normalizeAndValidateAnalysis,
  normalizeDeviceSpecs,
  resolveLanguageModel,
  resolveVisionModel,
} from "../src/agent/compatibilityAgent.js";
import { extractJsonObject } from "../src/agent/modelOutput.js";
import { createApp } from "../src/app.js";
import { isLlmConfigured, loadConfig } from "../src/config.js";
import { AnalyzeResponseSchema, IdentifyDeviceResponseSchema } from "../src/schemas.js";
import {
  cleanTrackingParams,
  extractRatingAndReviews,
  filterMarketplaceAlternatives,
  isBlockedContent,
  isRealMarketplaceProductPageUrl,
  isTrustedMarketplaceImageUrl,
  resolveProductUrl,
  slugToTitle,
} from "../src/services/webData.js";

function makeTestApp(envOverrides: Record<string, string | undefined> = {}) {
  const config = loadConfig({
    PORT: "8000",
    DATABASE_URL: "",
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
  return createApp({ config, sessionStore: null });
}

describe("SiPasti Hono API", () => {
  it("GET /health reports mock mode with provider, llm_model, vision_model, and DB status when keys are unset", async () => {
    const app = makeTestApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      database_configured: false,
      database_ok: false,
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
      search_usage: null,
      search_paused: false,
    });
  });

  it("serves OpenAPI 3.0.3 spec, Swagger UI at /docs, and 302 redirect at / without requiring X-API-Key", async () => {
    const app = makeTestApp({
      SIPASTI_API_KEY: "sipasti_0123456789abcdef0123456789abcdef",
    });

    const rootRes = await app.request("/", { redirect: "manual" });
    expect(rootRes.status).toBe(302);
    expect(rootRes.headers.get("location")).toBe("/docs");

    const specRes = await app.request("/openapi.json");
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as {
      openapi: string;
      info: { title: string; version: string };
      servers: Array<{ url: string }>;
      components: { securitySchemes: { ApiKeyAuth: { type: string; in: string; name: string } } };
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe("3.0.3");
    expect(spec.info.title).toBe("SiPasti API");
    expect(spec.servers[0]?.url).toBe("/");
    expect(spec.components.securitySchemes.ApiKeyAuth).toMatchObject({
      type: "apiKey",
      in: "header",
      name: "X-API-Key",
    });
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        "/health",
        "/api/v1/analyze",
        "/api/v1/analyze/stream",
        "/api/v1/preview",
        "/api/v1/identify-device",
      ]),
    );

    const docsRes = await app.request("/docs");
    expect(docsRes.status).toBe(200);
    expect(docsRes.headers.get("content-type")).toContain("text/html");
    const html = await docsRes.text();
    expect(html).toContain("swagger-ui-dist@5");
    expect(html).toContain('url: "/openapi.json"');
    expect(html).toContain("persistAuthorization: true");
    expect(html).toContain("tryItOutEnabled: true");
  });

  it("enforces X-API-Key on /api/v1/* while keeping /health open and never leaking the key", async () => {
    const secretKey = "sipasti_0123456789abcdef0123456789abcdef";
    const app = makeTestApp({
      SIPASTI_API_KEY: secretKey,
      RATE_LIMIT_MAX_REQUESTS: "20",
    });

    const healthRes = await app.request("/health");
    expect(healthRes.status).toBe(200);
    const healthText = await healthRes.text();
    expect(healthText).not.toContain(secretKey);
    expect(JSON.parse(healthText)).toMatchObject({
      ok: true,
      api_key_required: true,
      rate_limit_max_requests: 20,
    });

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

    const otherIp = await makeReq("203.0.113.99");
    expect(otherIp.status).toBe(200);
    expect(otherIp.headers.get("x-ratelimit-remaining")).toBe("1");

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

  it("recognizes OpenRouter and Arnict configs independently and never leaks keys", async () => {
    const openrouterCfg = loadConfig({
      DATABASE_URL: "",
      LLM_PROVIDER: "openrouter",
      OPENROUTER_API_KEY: "dummy-openrouter-key-for-test",
      OPENROUTER_MODEL: "nvidia/nemotron-3.5-lightning:free",
    });
    expect(isLlmConfigured(openrouterCfg)).toBe(true);
    expect(openrouterCfg.visionModel).toBe("google/gemini-2.5-flash");
    expect(resolveLanguageModel(openrouterCfg)).toBeDefined();
    expect(resolveVisionModel(openrouterCfg)).toBeDefined();

    const arnictCfg = loadConfig({
      DATABASE_URL: "",
      LLM_PROVIDER: "arnict",
      OPENROUTER_API_KEY: "dummy-openrouter-also-present",
      ARNICT_API_KEY: "dummy-arnict-key-for-test",
    });
    expect(isLlmConfigured(arnictCfg)).toBe(true);
    expect(arnictCfg.activeLlmProvider).toBe("arnict");
    expect(arnictCfg.visionModel).toBe("deepseek/deepseek-v4.1-flash-1214-abliterated");
    expect(resolveLanguageModel(arnictCfg)).toBeDefined();
    expect(resolveVisionModel(arnictCfg)).toBeDefined();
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
  });

  it("normalizeDeviceSpecs cleans corrupted wattage_w ('، ') and derives 65W from 20V x 3.25A", () => {
    const normalized = normalizeDeviceSpecs({
      input_voltage: "20V",
      input_current: "3.25A",
      wattage_w: "، ",
      garbage_field: "  -  ",
    });
    expect(normalized.wattage_w).toBe("65W");
    expect(normalized.input_voltage).toBe("20V");
    expect(normalized.input_current).toBe("3.25A");
    expect(normalized.garbage_field).toBeUndefined();
  });

  it("extractRatingAndReviews does NOT count 'terjual' as reviews", () => {
    const soldOnly = extractRatingAndReviews("Rating 4.9/5 • 1.250 terjual");
    expect(soldOnly.rating).toBe(4.9);
    expect(soldOnly.reviewCount).toBeNull();

    const withReviews = extractRatingAndReviews("Rating 4.8/5 • 320 ulasan • 1.500 terjual");
    expect(withReviews.rating).toBe(4.8);
    expect(withReviews.reviewCount).toBe(320);
  });

  it("normalizeAndValidateAnalysis locks product in code and rejects placeholder 'Memuat...' outputs", () => {
    const lockedProduct = {
      title: "Charger GaN 65W 3 Port Fast Charging, Putih",
      price_idr: 189000,
      marketplace: "Manual Input",
      rating: null,
      review_count: null,
      url: null,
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
          alternatives: [],
        },
        lockedProduct,
        [],
      ),
    ).toThrow(/placeholder|incomplete/i);

    // Even if the model tries to overwrite product with Oraimo HyperGan Rp383.900, lockedProduct wins!
    const normalized = normalizeAndValidateAnalysis(
      {
        verdict: "yellow",
        headline: "Cukup untuk satu perangkat, daya turun ke 45W saat dua port dipakai",
        summary: "Charger 65W ini turun ke 45W saat 2 port atau lebih aktif secara bersamaan.",
        reasons: ["Output multi-port turun ke 45W."],
        evidence: ["Harga Rp 189.000 pada teks yang diberikan."],
        product: {
          title: "Oraimo HyperGan 65W",
          price_idr: 383900,
          marketplace: "Tokopedia",
          url: "https://www.tokopedia.com/oraimo/hypergan",
          image_url: "https://m.media-amazon.com/images/fake.jpg",
        },
        alternatives: [
          {
            url: "https://www.tokopedia.com/find/charger-gan-65w",
            reason: "Search page should be rejected",
          },
          {
            url: "https://www.tokopedia.com/baseusofficial/baseus-gan5-pro-65w-fast-charger-1730000001",
            reason: "Alternatif resmi di bawah Rp350.000",
          },
        ],
      },
      lockedProduct,
      [
        {
          title: "Baseus GaN5 Pro 65W Fast Charger",
          price_idr: 229000,
          reason: "Default reason",
          url: "https://www.tokopedia.com/baseusofficial/baseus-gan5-pro-65w-fast-charger-1730000001",
          marketplace: "Tokopedia",
          image_url: "https://images.tokopedia.net/img/cache/700/baseus.jpg",
        },
      ],
      { maxPriceIdr: 350000, reviewsChecked: false },
    );

    expect(normalized.product).toEqual(lockedProduct);
    expect(normalized.reviews_checked).toBe(false);
    expect(normalized.alternatives).toHaveLength(1);
    expect(normalized.alternatives[0]).toMatchObject({
      title: "Baseus GaN5 Pro 65W Fast Charger",
      price_idr: 229000,
      marketplace: "Tokopedia",
      image_url: "https://images.tokopedia.net/img/cache/700/baseus.jpg",
    });
  });

  it("enforces real PDP URLs, known price, budget, non-duplicate, and trusted image on alternatives", () => {
    expect(isRealMarketplaceProductPageUrl("https://www.tokopedia.com/find/charger-gan-65w")).toBe(false);
    expect(isRealMarketplaceProductPageUrl("https://www.tokopedia.com/search?q=charger")).toBe(false);
    expect(isRealMarketplaceProductPageUrl("https://www.blibli.com/inspirasi/hp/poco-x8-pro")).toBe(false);
    expect(isRealMarketplaceProductPageUrl("https://www.tokopedia.com/ugreenofficial/ugreen-nexode-65w-173111")).toBe(true);
    expect(isRealMarketplaceProductPageUrl("https://shopee.co.id/product/171064051/25935268986")).toBe(true);
    expect(isRealMarketplaceProductPageUrl("https://www.blibli.com/p/anker-gan-65w/ps--ANK-001")).toBe(true);

    expect(isTrustedMarketplaceImageUrl("https://m.media-amazon.com/images/I/123.jpg", "Tokopedia")).toBe(false);
    expect(isTrustedMarketplaceImageUrl("https://images.tokopedia.net/img/cache/700/abc.jpg", "Tokopedia")).toBe(true);

    const filtered = filterMarketplaceAlternatives(
      [
        {
          title: "Tokopedia Find Page",
          price_idr: 200000,
          reason: "Not a PDP",
          url: "https://www.tokopedia.com/find/charger-gan-65w",
          marketplace: "Tokopedia",
          image_url: null,
        },
        {
          title: "Over Budget Charger",
          price_idr: 354000,
          reason: "Exceeds 350k budget",
          url: "https://www.tokopedia.com/oraimo/oraimo-hypergan-65w-173111",
          marketplace: "Tokopedia",
          image_url: "https://images.tokopedia.net/img/cache/700/oraimo.jpg",
        },
        {
          title: "Unknown Price Charger",
          price_idr: null,
          reason: "Price missing",
          url: "https://www.tokopedia.com/anker/anker-65w-gan-173222",
          marketplace: "Tokopedia",
          image_url: null,
        },
        {
          title: "Same Locked Product",
          price_idr: 189000,
          reason: "Duplicate URL",
          url: "https://www.tokopedia.com/seller/charger-gan-65w-putih-173333",
          marketplace: "Tokopedia",
          image_url: null,
        },
        {
          title: "Valid Under-Budget Charger",
          price_idr: 229000,
          reason: "Good alternative",
          url: "https://www.tokopedia.com/baseusofficial/baseus-gan5-pro-65w-173444?utm_source=x",
          marketplace: "Tokopedia",
          image_url: "https://m.media-amazon.com/images/wrong.jpg", // should be stripped to null
        },
      ],
      {
        maxPriceIdr: 350000,
        excludeProduct: {
          url: "https://www.tokopedia.com/seller/charger-gan-65w-putih-173333",
          title: "Charger GaN 65W Putih",
        },
      },
    );

    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toEqual({
      title: "Valid Under-Budget Charger",
      price_idr: 229000,
      reason: "Good alternative",
      url: "https://www.tokopedia.com/baseusofficial/baseus-gan5-pro-65w-173444",
      marketplace: "Tokopedia",
      image_url: null,
    });
  });

  it("resolves Tokopedia & Shopee shortlinks, strips tracking params, and catches Shopee block pages", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://tk.tokopedia.com/ZSGKopVuJ/") {
        return new Response(null, {
          status: 302,
          headers: {
            location:
              "https://www.tokopedia.com/xiaomi/poco-x8-pro-series-poco-x8-pro-max-poco-x8-pro-dimensity-9500s-xiaomi-official-store-1734929141663630873-1735422132575438361?utm_campaign=PDP&utm_source=salinlink",
          },
        });
      }
      if (url === "https://id.shp.ee/fFseuwPn") {
        return new Response(null, {
          status: 301,
          headers: {
            location:
              "https://shopee.co.id/product/171064051/25935268986?d_id=ca077&uls_trackid=57emulbm0329",
          },
        });
      }
      return new Response("ok", { status: 200 });
    };

    const tokped = await resolveProductUrl("https://tk.tokopedia.com/ZSGKopVuJ/", fakeFetch);
    expect(tokped.wasRedirected).toBe(true);
    expect(tokped.marketplace).toBe("Tokopedia");
    expect(tokped.titleHint).toContain("Poco X8 Pro");

    const shopee = await resolveProductUrl("https://id.shp.ee/fFseuwPn", fakeFetch);
    expect(shopee.resolvedUrl).toBe("https://shopee.co.id/product/171064051/25935268986");
    expect(shopee.titleHint).toBeNull();

    expect(slugToTitle("https://tk.tokopedia.com/ZSGKopVuJ/")).toBeNull();
    expect(cleanTrackingParams("https://shopee.co.id/UGREEN-65W-i.1.2?sp_atk=abc&utm_source=ig")).toBe(
      "https://shopee.co.id/UGREEN-65W-i.1.2",
    );
    expect(
      isBlockedContent("Shopee tidak bisa dibuka lagi di browser ini. Download dan instal browser pendukung. ".repeat(4)),
    ).toBe(true);
  });

  it("mock mode completes without asking and SSE progress/result works without session_id", async () => {
    const app = makeTestApp();
    const url = "https://www.tokopedia.com/ugreenofficialstore/ugreen-nexode-65w-gan-charger-3-port";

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
    expect(turn1.status).toBe("complete");
    expect(turn1.analysis_mode).toBe("mock");
    expect(turn1.session_id).toBeNull();

    const streamRes = await app.request("/api/v1/analyze/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        profile: { budget_idr: 350000, devices: ["MacBook Pro 14 M3", "iPhone 15 Pro"] },
      }),
    });
    expect(streamRes.status).toBe(200);
    const sseText = await streamRes.text();
    expect(sseText).toContain("event: progress");
    expect(sseText).toContain("event: result");
  });

  it("POST /api/v1/analyze rejects empty payload with 422 and identify-device works", async () => {
    const app = makeTestApp();
    const badRes = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Cocok gak?" }),
    });
    expect(badRes.status).toBe(422);

    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "macbook_pro_14.png", {
        type: "image/png",
      }),
    );
    const idRes = await app.request("/api/v1/identify-device", { method: "POST", body: form });
    expect(idRes.status).toBe(200);
    const parsed = IdentifyDeviceResponseSchema.parse(await idRes.json());
    expect(parsed.device_name).toContain("MacBook");
  });
});
