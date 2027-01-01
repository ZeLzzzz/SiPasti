import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { runChat, type ChatEvent } from "./agent/chat.js";
import { resolveLanguageModel } from "./agent/models.js";
import { identifyDeviceFromUpload } from "./agent/vision.js";
import { loadConfig, type AppConfig } from "./config.js";
import {
  PostgresDailyLimitStore,
  jakartaDay,
  secondsUntilJakartaMidnight,
  type DailyLimitStore,
} from "./db/dailyLimitStore.js";
import {
  DatabaseUnavailableError,
  PostgresSessionStore,
  generateSessionId,
  type SessionStore,
} from "./db/sessionStore.js";
import {
  PostgresWatchStore,
  toProposal,
  toWatch,
  type WatchStore,
} from "./db/watchStore.js";
import { apiKeyAuth, extractClientIp, rateLimiter } from "./middleware/security.js";
import { buildOpenApiSpec, renderSwaggerUiHtml } from "./openapi.js";
import {
  ApproveWatchRequestSchema,
  ChatRequestSchema,
  FeedbackRequestSchema,
  HealthResponseSchema,
  PreviewRequestSchema,
  type ChatRequest,
  type ChatResponse,
  type WatchProposal,
} from "./schemas.js";
import { previewProduct } from "./services/pages.js";
import {
  PriceWatchService,
  systemClock,
  type ShopPageReader,
  type WatchClock,
} from "./services/priceWatch.js";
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

/** Reads and checks an optional JSON body (empty body counts as `{}`). */
async function parseOptionalBody<T extends z.ZodTypeAny>(
  c: Context,
  schema: T,
  invalidStatus: 400 | 422 = 422,
): Promise<z.output<T> | Response> {
  const raw = await c.req.text();
  let body: unknown = {};
  if (raw.trim().length > 0) {
    try {
      body = JSON.parse(raw);
    } catch {
      return c.json({ detail: "Invalid JSON request body." }, 400);
    }
  }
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

const UUID_SCHEMA = z
  .string()
  .trim()
  .uuid()
  .transform((value) => value.toLowerCase());

function parseDeviceId(c: Context): string | Response {
  const parsed = UUID_SCHEMA.safeParse(c.req.header("x-device-id") ?? "");
  if (parsed.success) return parsed.data;
  return c.json(
    { error: "Header X-Device-Id harus berupa UUID.", code: "DEVICE_ID_REQUIRED" },
    400,
  );
}

function parseWatchId(c: Context): string | null {
  const parsed = UUID_SCHEMA.safeParse(c.req.param("id") ?? "");
  return parsed.success ? parsed.data : null;
}

function watchDbError(c: Context, error: unknown): Response {
  if (!(error instanceof DatabaseUnavailableError)) throw error;
  // Without details or device ids: database errors may quote request values.
  console.warn("[SiPasti] Watch storage unavailable");
  return c.json(
    { error: "Watch storage is temporarily unavailable. Please try again shortly.", code: "DATABASE_UNAVAILABLE" },
    503,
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
const WATCHES_PATH = "/api/v1/watches";
/** Per window and IP, apart from the limit on questions: a whole team often shares one IP. */
const FEEDBACK_MAX_REQUESTS = 60;
const WATCHES_MAX_REQUESTS = 60;

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export interface CreateAppOptions {
  config?: AppConfig;
  sessionStore?: SessionStore | null;
  watchStore?: WatchStore | null;
  watchService?: PriceWatchService | null;
  watchClock?: WatchClock;
  watchReader?: ShopPageReader;
  watchFirstCheckTimeoutMs?: number;
  dailyLimitStore?: DailyLimitStore | null;
  dailyLimitClock?: WatchClock;
  previewTimeoutMs?: number;
  previewSlowMs?: number;
}

export function createApp(configOrOptions?: AppConfig | CreateAppOptions): Hono {
  let configOverride: AppConfig | undefined;
  let sessionStoreOverride: SessionStore | null | undefined;
  let watchStoreOverride: WatchStore | null | undefined;
  let watchServiceOverride: PriceWatchService | null | undefined;
  let watchClock: WatchClock = systemClock;
  let watchReader: ShopPageReader | undefined;
  let watchFirstCheckTimeoutMs: number | undefined;
  let dailyLimitStoreOverride: DailyLimitStore | null | undefined;
  let dailyLimitClock: WatchClock = systemClock;
  let previewTimeoutMs: number | undefined;
  let previewSlowMs: number | undefined;

  if (configOrOptions && "port" in configOrOptions) {
    configOverride = configOrOptions;
  } else if (configOrOptions) {
    configOverride = configOrOptions.config;
    sessionStoreOverride = configOrOptions.sessionStore;
    watchStoreOverride = configOrOptions.watchStore;
    watchServiceOverride = configOrOptions.watchService;
    watchClock = configOrOptions.watchClock ?? systemClock;
    watchReader = configOrOptions.watchReader;
    watchFirstCheckTimeoutMs = configOrOptions.watchFirstCheckTimeoutMs;
    dailyLimitStoreOverride = configOrOptions.dailyLimitStore;
    dailyLimitClock = configOrOptions.dailyLimitClock ?? systemClock;
    previewTimeoutMs = configOrOptions.previewTimeoutMs;
    previewSlowMs = configOrOptions.previewSlowMs;
  }

  const app = new Hono();
  const resolveConfig = (): AppConfig => configOverride ?? loadConfig();

  let defaultStore: PostgresSessionStore | null = null;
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

  let defaultWatchStore: WatchStore | null = null;
  const resolveWatchStore = (): WatchStore | null => {
    if (watchStoreOverride !== undefined) return watchStoreOverride;
    if (!defaultWatchStore) {
      const store = resolveSessionStore();
      if (store instanceof PostgresSessionStore && store.configured) {
        defaultWatchStore = new PostgresWatchStore(store);
      }
    }
    return defaultWatchStore;
  };

  let defaultWatchService: PriceWatchService | null = null;
  const resolveWatchService = (): PriceWatchService | null => {
    if (watchServiceOverride !== undefined) return watchServiceOverride;
    if (!defaultWatchService) {
      const watches = resolveWatchStore();
      if (watches?.configured) {
        defaultWatchService = new PriceWatchService({
          store: watches,
          resolveConfig,
          clock: watchClock,
          reader: watchReader,
          firstCheckTimeoutMs: watchFirstCheckTimeoutMs,
        });
      }
    }
    return defaultWatchService;
  };

  let defaultDailyLimitStore: DailyLimitStore | null = null;
  const resolveDailyLimitStore = (): DailyLimitStore | null => {
    if (dailyLimitStoreOverride !== undefined) return dailyLimitStoreOverride;
    if (!defaultDailyLimitStore) {
      const store = resolveSessionStore();
      const cfg = resolveConfig();
      if (store instanceof PostgresSessionStore && store.configured && cfg.databaseConfigured) {
        defaultDailyLimitStore = new PostgresDailyLimitStore(store, cfg.databaseUrl);
      }
    }
    return defaultDailyLimitStore;
  };

  /**
   * Atomically checks and counts a model-backed request right before calling the model.
   * Without a database there is no daily limit; if the database fails while counting,
   * allow the request with one log line and never log an IP or hash.
   */
  async function checkDailyLimit(c: Context): Promise<Response | null> {
    const dailyLimit = resolveDailyLimitStore();
    if (!dailyLimit?.configured) return null;
    const config = resolveConfig();
    const now = dailyLimitClock.now();
    const day = jakartaDay(now);
    const rawIp = extractClientIp({ get: (name) => c.req.header(name) });
    try {
      const result = await dailyLimit.consume({
        day,
        rawIp,
        totalLimit: config.dailyLimitTotal,
        perNetworkLimit: config.dailyLimitPerNetwork,
      });
      if (result.allowed) return null;
      c.header("Retry-After", String(secondsUntilJakartaMidnight(now)));
      return c.json(
        {
          error: "Batas pertanyaan harian sudah tercapai. Coba lagi besok.",
          code: "DAILY_LIMIT",
        },
        429,
      );
    } catch {
      console.warn("[SiPasti] Daily question limit unavailable, allowing request");
      return null;
    }
  }

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-API-Key", "X-Device-Id"],
    }),
  );

  const limitQuestions = rateLimiter(resolveConfig);
  const limitFeedback = rateLimiter(resolveConfig, FEEDBACK_MAX_REQUESTS);
  const limitWatches = rateLimiter(resolveConfig, WATCHES_MAX_REQUESTS);
  app.use("/api/v1/*", (c, next) => {
    if (c.req.path === FEEDBACK_PATH) return limitFeedback(c, next);
    if (c.req.path === WATCHES_PATH || c.req.path.startsWith(`${WATCHES_PATH}/`)) return limitWatches(c, next);
    return limitQuestions(c, next);
  });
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
    const dailyLimit = resolveDailyLimitStore();
    let dailyUsed: number | null = null;
    if (databaseOk && dailyLimit?.configured) {
      try {
        dailyUsed = await dailyLimit.usedOnDay(jakartaDay(dailyLimitClock.now()));
      } catch {
        dailyUsed = null;
      }
    }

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
      daily_questions:
        dailyUsed == null
          ? null
          : {
              used: dailyUsed,
              limit: config.dailyLimitTotal,
              limit_per_network: config.dailyLimitPerNetwork,
            },
    });
    return c.json(body);
  });

  app.post("/api/v1/preview", async (c) => {
    const request = await parseBody(c, PreviewRequestSchema);
    return request instanceof Response
      ? request
      : c.json(
          await previewProduct(request, resolveConfig(), {
            signal: c.req.raw.signal,
            timeoutMs: previewTimeoutMs,
            slowMs: previewSlowMs,
          }),
        );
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
      const watches = resolveWatchStore();
      const now = watchClock.now();
      const sessionWatches =
        request.session_id && watches?.configured
          ? await watches.listBySession(sessionId).catch(() => [])
          : [];
      const { response, turn, proposalDraft } = await runChat(
        {
          request,
          state,
          model: resolveLanguageModel(config),
          config,
          canProposeWatch: Boolean(watches?.configured),
          sessionWatches,
          now,
          signal,
        },
        onEvent,
      );
      let savedSessionId: string | null = null;
      if (store) {
        try {
          await store.save(sessionId, turn);
          savedSessionId = sessionId;
        } catch (error) {
          console.warn(`[SiPasti] Chat not stored: ${String(error).slice(0, 200)}`);
        }
      }
      let proposal: WatchProposal | null = null;
      if (proposalDraft && watches?.configured) {
        try {
          const row = await watches.createProposal({
            sessionId: savedSessionId,
            product: proposalDraft.product,
            targetPriceIdr: proposalDraft.targetPriceIdr,
            now: watchClock.now(),
          });
          proposal = toProposal(row);
        } catch {
          console.warn("[SiPasti] Price watch proposal not stored: database unavailable");
        }
      }
      return { session_id: savedSessionId, ...response, proposal };
    };
    return (signal: AbortSignal, onEvent?: (event: ChatEvent) => void) =>
      store ? store.withSessionLock(sessionId, () => run(signal, onEvent)) : run(signal, onEvent);
  }

  app.post("/api/v1/chat", async (c) => {
    const request = await parseBody(c, ChatRequestSchema);
    if (request instanceof Response) return request;
    try {
      const chat = await openChat(request);
      if (c.req.raw.signal.aborted) return c.body(null);
      const limited = await checkDailyLimit(c);
      if (limited) return limited;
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
    if (c.req.raw.signal.aborted) return c.body(null);
    const limited = await checkDailyLimit(c);
    if (limited) return limited;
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

  app.get(WATCHES_PATH, async (c) => {
    const deviceId = parseDeviceId(c);
    if (deviceId instanceof Response) return deviceId;
    try {
      const watches = resolveWatchStore();
      if (!watches?.configured) throw new DatabaseUnavailableError();
      const list = await watches.listByDevice(deviceId);
      return c.json({ watches: list.map(toWatch) });
    } catch (error) {
      return watchDbError(c, error);
    }
  });

  app.post(`${WATCHES_PATH}/:id/approve`, async (c) => {
    const deviceId = parseDeviceId(c);
    if (deviceId instanceof Response) return deviceId;
    const body = await parseOptionalBody(c, ApproveWatchRequestSchema);
    if (body instanceof Response) return body;
    try {
      const service = resolveWatchService();
      if (!service) throw new DatabaseUnavailableError();
      const id = parseWatchId(c);
      if (!id) return c.json({ error: "Pantauan tidak ditemukan.", code: "WATCH_NOT_FOUND" }, 404);
      const result = await service.approve(id, deviceId, {
        targetPriceIdr: body.target_price_idr,
        days: body.days,
      });
      if (result.kind === "not_found") {
        return c.json({ error: "Pantauan tidak ditemukan.", code: "WATCH_NOT_FOUND" }, 404);
      }
      if (result.kind === "limit") {
        return c.json(
          { error: "Sudah ada 5 pantauan aktif. Hentikan salah satu dulu.", code: "WATCH_LIMIT" },
          409,
        );
      }
      return c.json(result.watch);
    } catch (error) {
      return watchDbError(c, error);
    }
  });

  app.post(`${WATCHES_PATH}/:id/reject`, async (c) => {
    const deviceId = parseDeviceId(c);
    if (deviceId instanceof Response) return deviceId;
    try {
      const watches = resolveWatchStore();
      if (!watches?.configured) throw new DatabaseUnavailableError();
      const id = parseWatchId(c);
      if (id) await watches.reject(id, deviceId, watchClock.now());
      return c.body(null, 204);
    } catch (error) {
      return watchDbError(c, error);
    }
  });

  app.post(`${WATCHES_PATH}/:id/check`, async (c) => {
    const deviceId = parseDeviceId(c);
    if (deviceId instanceof Response) return deviceId;
    try {
      const service = resolveWatchService();
      if (!service) throw new DatabaseUnavailableError();
      const id = parseWatchId(c);
      if (!id) return c.json({ error: "Pantauan tidak ditemukan.", code: "WATCH_NOT_FOUND" }, 404);
      const result = await service.manualCheck(id, deviceId);
      if (result.kind === "not_found") {
        return c.json({ error: "Pantauan tidak ditemukan.", code: "WATCH_NOT_FOUND" }, 404);
      }
      return c.json(result.watch);
    } catch (error) {
      return watchDbError(c, error);
    }
  });

  app.delete(`${WATCHES_PATH}/:id`, async (c) => {
    const deviceId = parseDeviceId(c);
    if (deviceId instanceof Response) return deviceId;
    try {
      const watches = resolveWatchStore();
      if (!watches?.configured) throw new DatabaseUnavailableError();
      const id = parseWatchId(c);
      if (id) await watches.remove(id, deviceId);
      return c.body(null, 204);
    } catch (error) {
      return watchDbError(c, error);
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

    const limited = await checkDailyLimit(c);
    if (limited) return limited;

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
