import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import {
  SessionNotFoundError,
  identifyDeviceFromUpload,
  runCompatibilityAgent,
} from "./agent/compatibilityAgent.js";
import { loadConfig, type AppConfig } from "./config.js";
import {
  DatabaseUnavailableError,
  PostgresSessionStore,
  type SessionStore,
} from "./db/sessionStore.js";
import { apiKeyAuth, rateLimiter } from "./middleware/security.js";
import { buildOpenApiSpec, renderSwaggerUiHtml } from "./openapi.js";
import { AnalyzeRequestSchema, HealthResponseSchema, PreviewRequestSchema } from "./schemas.js";
import { previewProduct } from "./services/webData.js";
import { creditsUsed, isSearchPaused, monthlySearchUsage } from "./services/tavily.js";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export interface CreateAppOptions {
  config?: AppConfig;
  sessionStore?: SessionStore | null;
}

export function createApp(configOrOptions?: AppConfig | CreateAppOptions): Hono {
  let configOverride: AppConfig | undefined;
  let sessionStoreOverride: SessionStore | null | undefined;

  if (configOrOptions && "port" in configOrOptions) {
    configOverride = configOrOptions;
  } else if (configOrOptions) {
    configOverride = configOrOptions.config;
    sessionStoreOverride = configOrOptions.sessionStore;
  }

  const app = new Hono();
  const resolveConfig = (): AppConfig => configOverride ?? loadConfig();

  let defaultStore: SessionStore | null = null;
  const resolveSessionStore = (): SessionStore | null => {
    if (sessionStoreOverride !== undefined) return sessionStoreOverride;
    if (!defaultStore) {
      const cfg = resolveConfig();
      if (cfg.databaseConfigured) {
        defaultStore = new PostgresSessionStore(cfg.databaseUrl);
      }
    }
    return defaultStore;
  };

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key"],
    }),
  );

  app.use("/api/v1/*", rateLimiter(resolveConfig));
  app.use("/api/v1/*", apiKeyAuth(resolveConfig));

  app.get("/", (c) => c.redirect("/docs", 302));

  app.get("/openapi.json", (c) => c.json(buildOpenApiSpec()));

  app.get("/docs", (c) => c.html(renderSwaggerUiHtml()));

  app.get("/health", async (c) => {
    const config = resolveConfig();
    const store = resolveSessionStore();
    const databaseConfigured = Boolean(store?.configured);
    const databaseOk = store && databaseConfigured ? await store.ping() : false;
    const usage = databaseOk ? await monthlySearchUsage(config) : null;

    const body = HealthResponseSchema.parse({
      ok: true,
      database_configured: databaseConfigured,
      database_ok: databaseOk,
      api_key_required: config.apiKeyRequired,
      rate_limit_max_requests: config.rateLimitMaxRequests,
      tavily_configured: config.tavilyConfigured,
      apify_configured: config.apifyConfigured,
      brightdata_configured: config.brightdataConfigured,
      llm_configured: config.llmConfigured,
      llm_provider: config.llmProvider,
      llm_model: config.llmModel,
      vision_model: config.visionModel,
      analysis_mode: config.analysisMode,
      search_usage: usage && { ...usage, credits: creditsUsed(usage) },
      search_paused: isSearchPaused(config),
    });
    return c.json(body);
  });

  app.post("/api/v1/preview", async (c) => {
    const body: unknown = await c.req.json().catch(() => undefined);
    if (body === undefined) return c.json({ detail: "Invalid JSON request body." }, 400);
    const parsed = PreviewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          detail: "Validation error",
          errors: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        422,
      );
    }
    return c.json(await previewProduct(parsed.data, resolveConfig()));
  });

  app.post("/api/v1/analyze", async (c) => {
    let rawJson: unknown;
    try {
      rawJson = await c.req.json();
    } catch {
      return c.json({ detail: "Invalid JSON request body." }, 400);
    }

    const parsed = AnalyzeRequestSchema.safeParse(rawJson);
    if (!parsed.success) {
      return c.json(
        {
          detail: "Validation error",
          errors: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        422,
      );
    }

    try {
      const config = resolveConfig();
      const store = resolveSessionStore();
      const result = await runCompatibilityAgent(parsed.data, config, undefined, store);
      return c.json(result);
    } catch (error) {
      if (error instanceof SessionNotFoundError) {
        return c.json(
          {
            error: "Session not found or expired. Please start a new analysis.",
            code: "SESSION_NOT_FOUND",
          },
          404,
        );
      }
      if (error instanceof DatabaseUnavailableError) {
        return c.json(
          {
            error: "Session storage is temporarily unavailable. Please try again shortly.",
            code: "DATABASE_UNAVAILABLE",
          },
          503,
        );
      }
      const message = error instanceof Error ? error.message : String(error);
      return c.json({ detail: `Analysis pipeline failed: ${message}` }, 502);
    }
  });

  app.post("/api/v1/analyze/stream", async (c) => {
    let rawJson: unknown;
    try {
      rawJson = await c.req.json();
    } catch {
      return c.json({ detail: "Invalid JSON request body." }, 400);
    }

    const parsed = AnalyzeRequestSchema.safeParse(rawJson);
    if (!parsed.success) {
      return c.json(
        {
          detail: "Validation error",
          errors: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        422,
      );
    }

    const config = resolveConfig();
    const store = resolveSessionStore();

    // Validate session existence & DB health BEFORE opening the SSE stream so 404 / 503 return clean HTTP codes!
    if (parsed.data.session_id) {
      if (!store || !store.configured) {
        return c.json(
          {
            error: "Session storage is temporarily unavailable. Please try again shortly.",
            code: "DATABASE_UNAVAILABLE",
          },
          503,
        );
      }
      try {
        const existing = await store.getSession(parsed.data.session_id);
        if (!existing) {
          return c.json(
            {
              error: "Session not found or expired. Please start a new analysis.",
              code: "SESSION_NOT_FOUND",
            },
            404,
          );
        }
      } catch (error) {
        if (error instanceof DatabaseUnavailableError) {
          return c.json(
            {
              error: "Session storage is temporarily unavailable. Please try again shortly.",
              code: "DATABASE_UNAVAILABLE",
            },
            503,
          );
        }
        throw error;
      }
    }

    return streamSSE(c, async (stream) => {
      let eventId = 1;
      try {
        await stream.writeSSE({
          id: String(eventId++),
          event: "progress",
          data: JSON.stringify({
            step: "started",
            message: "Permintaan diterima, memulai analisis SiPasti...",
          }),
        });

        const result = await runCompatibilityAgent(
          parsed.data,
          config,
          async (evt) => {
            await stream.writeSSE({
              id: String(eventId++),
              event: "progress",
              data: JSON.stringify(evt),
            });
          },
          store,
        );

        await stream.writeSSE({
          id: String(eventId++),
          event: result.status === "needs_clarification" ? "clarification" : "result",
          data: JSON.stringify(result),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const code =
          error instanceof SessionNotFoundError
            ? "SESSION_NOT_FOUND"
            : error instanceof DatabaseUnavailableError
              ? "DATABASE_UNAVAILABLE"
              : "ANALYSIS_ERROR";
        await stream.writeSSE({
          id: String(eventId++),
          event: "error",
          data: JSON.stringify({ detail: message, code }),
        });
      }
    });
  });

  app.post("/api/v1/identify-device", async (c) => {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      return c.json({ detail: "Expected multipart/form-data with a 'file' field." }, 400);
    }

    const uploaded = formData.get("file");
    if (!uploaded || typeof uploaded === "string") {
      return c.json({ detail: "Missing multipart file field 'file'." }, 400);
    }

    const bytes = new Uint8Array(await uploaded.arrayBuffer());
    if (bytes.byteLength === 0) {
      return c.json({ detail: "Uploaded file is empty." }, 400);
    }
    if (bytes.byteLength > MAX_UPLOAD_BYTES) {
      return c.json({ detail: "Uploaded file exceeds the 10 MB limit." }, 413);
    }

    try {
      const config = resolveConfig();
      const result = await identifyDeviceFromUpload(
        {
          filename: uploaded.name || "device.jpg",
          contentType: uploaded.type || "application/octet-stream",
          data: bytes,
        },
        config,
      );
      return c.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return c.json({ detail: `Device identification failed: ${message}` }, 502);
    }
  });

  return app;
}

export const app = createApp();
