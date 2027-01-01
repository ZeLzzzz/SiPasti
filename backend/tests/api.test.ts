import { describe, expect, it } from "vitest";
import { extractJsonObject } from "../src/agent/modelOutput.js";
import { resolveLanguageModel, resolveVisionModel } from "../src/agent/models.js";
import { normalizeDeviceSpecs } from "../src/agent/vision.js";
import { createApp } from "../src/app.js";
import { isLlmConfigured, loadConfig } from "../src/config.js";
import { IdentifyDeviceResponseSchema } from "../src/schemas.js";

function makeTestApp(envOverrides: Record<string, string | undefined> = {}) {
  const config = loadConfig({
    PORT: "8000",
    DATABASE_URL: "",
    SIPASTI_API_KEY: "",
    RATE_LIMIT_WINDOW_MS: "60000",
    RATE_LIMIT_MAX_REQUESTS: "15",
    TAVILY_API_KEY: "",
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
      llm_configured: false,
      llm_provider: "gemini",
      llm_model: "gemini-2.5-flash",
      vision_model: "gemini-2.5-flash",
      analysis_mode: "mock",
      search_usage: null,
      search_paused: false,
      daily_questions: null,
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
        "/api/v1/chat",
        "/api/v1/chat/stream",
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

    const unauthRes = await app.request("/api/v1/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw_text: "tanpa link" }),
    });
    expect(unauthRes.status).toBe(401);
    expect(await unauthRes.json()).toEqual({
      error: "Unauthorized: missing or invalid X-API-Key",
    });

    const wrongRes = await app.request("/api/v1/preview", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": "sipasti_wrong_key",
      },
      body: JSON.stringify({ raw_text: "tanpa link" }),
    });
    expect(wrongRes.status).toBe(401);

    const okRes = await app.request("/api/v1/preview", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": secretKey,
      },
      body: JSON.stringify({ raw_text: "tanpa link" }),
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
      app.request("/api/v1/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": secretKey,
          "CF-Connecting-IP": ip,
        },
        body: JSON.stringify({ raw_text: "tanpa link" }),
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

  it("reports tavily_configured and custom vision_model in /health without leaking tokens", async () => {
    const fakeTavily = "dummy-tavily-token-for-test";
    const app = makeTestApp({
      TAVILY_API_KEY: fakeTavily,
      VISION_PROVIDER: "openrouter",
      VISION_MODEL: "google/gemini-2.5-flash",
    });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(fakeTavily);
    expect(JSON.parse(text)).toMatchObject({
      ok: true,
      tavily_configured: true,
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

  it("rejects an empty message, answers 503 without a language model, and identify-device works", async () => {
    const app = makeTestApp();
    for (const path of ["/api/v1/chat", "/api/v1/chat/stream"]) {
      const send = (body: unknown) =>
        app.request(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      expect((await send({ message: "  " })).status).toBe(422);
      const four = Array.from({ length: 4 }, (_, i) => ({ url: `https://shopee.co.id/product/1/${i}` }));
      expect((await send({ message: "mending mana?", links: four })).status).toBe(422);
      const res = await send({ message: "halo" });
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ code: "LLM_UNAVAILABLE" });
    }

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
