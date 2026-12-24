import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { identifyDeviceFromUpload, runCompatibilityAgent } from "./agent/compatibilityAgent.js";
import { loadConfig, type AppConfig } from "./config.js";
import { apiKeyAuth, rateLimiter } from "./middleware/security.js";
import { AnalyzeRequestSchema, HealthResponseSchema } from "./schemas.js";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function createApp(configOverride?: AppConfig): Hono {
  const app = new Hono();
  const resolveConfig = (): AppConfig => configOverride ?? loadConfig();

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

  app.get("/health", (c) => {
    const config = resolveConfig();
    const body = HealthResponseSchema.parse({
      ok: true,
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
    });
    return c.json(body);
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
      const result = await runCompatibilityAgent(parsed.data, config);
      return c.json(result);
    } catch (error) {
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

        const result = await runCompatibilityAgent(parsed.data, config, async (evt) => {
          await stream.writeSSE({
            id: String(eventId++),
            event: "progress",
            data: JSON.stringify(evt),
          });
        });

        await stream.writeSSE({
          id: String(eventId++),
          event: result.status === "needs_clarification" ? "clarification" : "result",
          data: JSON.stringify(result),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await stream.writeSSE({
          id: String(eventId++),
          event: "error",
          data: JSON.stringify({ detail: message }),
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
