import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import type { z } from "zod";
import { runChat, type ChatEvent } from "./agent/chat.js";
import { resolveLanguageModel } from "./agent/models.js";
import { identifyDeviceFromUpload } from "./agent/vision.js";
import { loadConfig, type AppConfig } from "./config.js";
import {
  DatabaseUnavailableError,
  PostgresSessionStore,
  generateSessionId,
  type SessionStore,
} from "./db/sessionStore.js";
import { apiKeyAuth, rateLimiter } from "./middleware/security.js";
import { buildOpenApiSpec, renderSwaggerUiHtml } from "./openapi.js";
import {
  ChatRequestSchema,
  FeedbackRequestSchema,
  HealthResponseSchema,
  PreviewRequestSchema,
  type ChatRequest,
  type ChatResponse,
} from "./schemas.js";
import { previewProduct } from "./services/pages.js";
import { creditsUsed, isSearchPaused, monthlySearchUsage } from "./services/tavily.js";

/** Reads and checks a JSON body; a Response means it was refused. */
async function parseBody<T extends z.ZodTypeAny>(
  c: Context,
  schema: T,
  invalidStatus: 400 | 422 = 422,
): Promise<z.output<T> | Response> {
  const body: unknown = await c.req.json().catch(() => undefined);
  if (body === undefined) return c.json({ detail: "Invalid JSON request body." }, 400);
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  return c.json(
    {
      detail: "Validation error",
      errors: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    },
    invalidStatus,
  );
}

class ChatError extends Error {
  constructor(
    readonly status: 404 | 502 | 503,
    readonly code: "SESSION_NOT_FOUND" | "DATABASE_UNAVAILABLE" | "LLM_UNAVAILABLE" | "CHAT_FAILED",
    message: string,
  ) {
    super(message);
  }
}

function toChatError(error: unknown): ChatError {
  if (error instanceof ChatError) return error;
  if (error instanceof DatabaseUnavailableError) {
    return new ChatError(503, "DATABASE_UNAVAILABLE", "Session storage is temporarily unavailable. Please try again shortly.");
  }
  console.error(`[SiPasti] Chat failed: ${error instanceof Error ? error.stack : String(error)}`);
  return new ChatError(502, "CHAT_FAILED", "Jawabannya gagal dibuat. Coba kirim lagi, ya.");
}

const FEEDBACK_PATH = "/api/v1/feedback";
/** Per window and IP, apart from the limit on questions: a whole team often shares one IP. */
const FEEDBACK_MAX_REQUESTS = 60;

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

  const limitQuestions = rateLimiter(resolveConfig);
  const limitFeedback = rateLimiter(resolveConfig, FEEDBACK_MAX_REQUESTS);
  app.use("/api/v1/*", (c, next) => (c.req.path === FEEDBACK_PATH ? limitFeedback : limitQuestions)(c, next));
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
    const request = await parseBody(c, PreviewRequestSchema);
    return request instanceof Response ? request : c.json(await previewProduct(request, resolveConfig()));
  });

  /** Loads the chat a message belongs to, so that a bad session is refused before anything streams. */
  async function openChat(request: ChatRequest) {
    const config = resolveConfig();
    const store = resolveSessionStore();
    if (!config.llmConfigured) {
      throw new ChatError(503, "LLM_UNAVAILABLE", "No language model is configured on this server.");
    }
    if (request.session_id && !store) throw new DatabaseUnavailableError();
    const sessionId = request.session_id ?? generateSessionId();
    const load = async () => {
      if (!request.session_id) return { messages: [], products: {} };
      const state = await store!.get(sessionId);
      if (!state) throw new ChatError(404, "SESSION_NOT_FOUND", "Session not found or expired. Please start a new chat.");
      return state;
    };
    await load();

    const run = async (signal: AbortSignal, onEvent?: (event: ChatEvent) => void): Promise<ChatResponse> => {
      signal.throwIfAborted();
      // Loaded again under the lock: another message may have been answered meanwhile.
      const state = await load();
      const { response, turn } = await runChat(
        { request, state, model: resolveLanguageModel(config), config, signal },
        onEvent,
      );
      try {
        if (!store) return { session_id: null, ...response };
        await store.save(sessionId, turn);
        return { session_id: sessionId, ...response };
      } catch (error) {
        console.warn(`[SiPasti] Chat not stored: ${String(error).slice(0, 200)}`);
        return { session_id: null, ...response };
      }
    };
    return (signal: AbortSignal, onEvent?: (event: ChatEvent) => void) =>
      store ? store.withSessionLock(sessionId, () => run(signal, onEvent)) : run(signal, onEvent);
  }

  app.post("/api/v1/chat", async (c) => {
    const request = await parseBody(c, ChatRequestSchema);
    if (request instanceof Response) return request;
    try {
      const chat = await openChat(request);
      return c.json(await chat(c.req.raw.signal));
    } catch (error) {
      if (c.req.raw.signal.aborted) return c.body(null);
      const { status, code, message } = toChatError(error);
      return c.json({ error: message, code }, status);
    }
  });

  app.post("/api/v1/chat/stream", async (c) => {
    const request = await parseBody(c, ChatRequestSchema);
    if (request instanceof Response) return request;
    let chat: Awaited<ReturnType<typeof openChat>>;
    try {
      chat = await openChat(request);
    } catch (error) {
      const { status, code, message } = toChatError(error);
      return c.json({ error: message, code }, status);
    }
    return streamSSE(c, async (stream) => {
      const send = (event: string, data: unknown) => stream.writeSSE({ event, data: JSON.stringify(data) });
      const gone = new AbortController();
      stream.onAbort(() => gone.abort());
      try {
        // Writes are queued by the stream, so events keep their order without waiting here.
        const response = await chat(gone.signal, ({ type, ...data }) => void send(type, data));
        await send("done", response);
      } catch (error) {
        if (gone.signal.aborted) return;
        const { code, message } = toChatError(error);
        await send("error", { error: message, code });
      }
    });
  });

  app.post(FEEDBACK_PATH, async (c) => {
    const feedback = await parseBody(c, FeedbackRequestSchema, 400);
    if (feedback instanceof Response) return feedback;
    try {
      const store = resolveSessionStore();
      if (!store) throw new DatabaseUnavailableError();
      await store.saveFeedback(feedback);
      return c.body(null, 204);
    } catch (error) {
      if (!(error instanceof DatabaseUnavailableError)) throw error;
      // Without the reason: a database message could quote what the user wrote.
      console.warn("[SiPasti] Feedback not stored: database unavailable");
      return c.json(
        { error: "Feedback storage is temporarily unavailable. Please try again shortly.", code: "DATABASE_UNAVAILABLE" },
        503,
      );
    }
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
