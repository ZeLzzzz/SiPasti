import "dotenv/config";
import { z } from "zod";

export const LlmProviderSchema = z.enum(["gemini", "openai", "openrouter", "arnict"]);
export type LlmProvider = z.infer<typeof LlmProviderSchema>;

const BooleanEnvSchema = z
  .string()
  .optional()
  .transform((val) => {
    if (val === undefined || val.trim() === "") return true;
    return !["false", "0", "no", "off"].includes(val.trim().toLowerCase());
  });

function parseOptionalProvider(value?: string): LlmProvider | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "gemini" ||
    normalized === "openai" ||
    normalized === "openrouter" ||
    normalized === "arnict"
  ) {
    return normalized;
  }
  return null;
}

const RawEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  DATABASE_URL: z.string().optional().default(""),
  SIPASTI_API_KEY: z.string().optional().default(""),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(10_000).default(15),
  TAVILY_API_KEY: z.string().optional().default(""),
  APIFY_API_TOKEN: z.string().optional().default(""),
  BRIGHTDATA_API_KEY: z.string().optional().default(""),
  BRIGHTDATA_ZONE: z.string().optional().default("web_unlocker1"),
  LLM_PROVIDER: z
    .string()
    .optional()
    .default("gemini")
    .transform((v) => parseOptionalProvider(v) ?? "gemini")
    .pipe(LlmProviderSchema),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().optional().default("gemini-2.5-flash"),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_MODEL: z.string().optional().default("gpt-4o-mini"),
  OPENROUTER_API_KEY: z.string().optional().default(""),
  OPENROUTER_BASE_URL: z.string().optional().default("https://openrouter.ai/api/v1"),
  OPENROUTER_MODEL: z.string().optional().default("nvidia/nemotron-3.5-lightning:free"),
  ARNICT_API_KEY: z.string().optional().default(""),
  ARNICT_BASE_URL: z.string().optional().default("https://api.arnict.com/v1"),
  ARNICT_MODEL: z.string().optional().default("deepseek/deepseek-v4.1-flash-1214-abliterated"),
  VISION_PROVIDER: z.string().optional().default(""),
  VISION_MODEL: z.string().optional().default(""),
  SIPASTI_ALLOW_MOCK_FALLBACK: BooleanEnvSchema,
});

export interface AppConfig {
  port: number;
  databaseUrl: string;
  databaseConfigured: boolean;
  sipastiApiKey: string;
  apiKeyRequired: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  tavilyApiKey: string;
  apifyApiToken: string;
  brightdataApiKey: string;
  brightdataZone: string;
  llmProvider: LlmProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  openrouterApiKey: string;
  openrouterBaseUrl: string;
  openrouterModel: string;
  arnictApiKey: string;
  arnictBaseUrl: string;
  arnictModel: string;
  llmModel: string;
  visionProvider: LlmProvider;
  visionModel: string;
  visionConfigured: boolean;
  activeVisionProvider: LlmProvider | null;
  allowMockFallback: boolean;
  tavilyConfigured: boolean;
  apifyConfigured: boolean;
  brightdataConfigured: boolean;
  activeLlmProvider: LlmProvider | null;
  llmConfigured: boolean;
  analysisMode: "live" | "mock";
}

export function isLlmConfigured(
  config: Pick<
    AppConfig,
    "llmProvider" | "geminiApiKey" | "openaiApiKey" | "openrouterApiKey" | "arnictApiKey"
  >,
): boolean {
  switch (config.llmProvider) {
    case "gemini":
      return config.geminiApiKey.trim().length > 0;
    case "openai":
      return config.openaiApiKey.trim().length > 0;
    case "openrouter":
      return config.openrouterApiKey.trim().length > 0;
    case "arnict":
      return config.arnictApiKey.trim().length > 0;
  }
}

export function resolveConfiguredModel(
  config: Pick<
    AppConfig,
    "llmProvider" | "geminiModel" | "openaiModel" | "openrouterModel" | "arnictModel"
  >,
): string {
  switch (config.llmProvider) {
    case "gemini":
      return config.geminiModel;
    case "openai":
      return config.openaiModel;
    case "openrouter":
      return config.openrouterModel;
    case "arnict":
      return config.arnictModel;
  }
}

export function resolveDefaultVisionModel(
  visionProvider: LlmProvider,
  models: { geminiModel: string; openaiModel: string; arnictModel: string },
): string {
  switch (visionProvider) {
    case "arnict":
      return models.arnictModel;
    case "openrouter":
      return "google/gemini-2.5-flash";
    case "gemini":
      return models.geminiModel || "gemini-2.5-flash";
    case "openai":
      return models.openaiModel || "gpt-4o-mini";
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = RawEnvSchema.parse(env);

  const databaseUrl = parsed.DATABASE_URL.trim();
  const sipastiApiKey = parsed.SIPASTI_API_KEY.trim();
  const tavilyApiKey = parsed.TAVILY_API_KEY.trim();
  const apifyApiToken = parsed.APIFY_API_TOKEN.trim();
  const brightdataApiKey = parsed.BRIGHTDATA_API_KEY.trim();
  const geminiApiKey = parsed.GEMINI_API_KEY.trim();
  const openaiApiKey = parsed.OPENAI_API_KEY.trim();
  const openrouterApiKey = parsed.OPENROUTER_API_KEY.trim();
  const arnictApiKey = parsed.ARNICT_API_KEY.trim();

  const geminiModel = parsed.GEMINI_MODEL.trim() || "gemini-2.5-flash";
  const openaiModel = parsed.OPENAI_MODEL.trim() || "gpt-4o-mini";
  const openrouterBaseUrl = parsed.OPENROUTER_BASE_URL.trim() || "https://openrouter.ai/api/v1";
  const openrouterModel = parsed.OPENROUTER_MODEL.trim() || "nvidia/nemotron-3.5-lightning:free";
  const arnictBaseUrl = parsed.ARNICT_BASE_URL.trim() || "https://api.arnict.com/v1";
  const arnictModel =
    parsed.ARNICT_MODEL.trim() || "deepseek/deepseek-v4.1-flash-1214-abliterated";

  const llmConfigured = isLlmConfigured({
    llmProvider: parsed.LLM_PROVIDER,
    geminiApiKey,
    openaiApiKey,
    openrouterApiKey,
    arnictApiKey,
  });

  const activeLlmProvider: LlmProvider | null = llmConfigured ? parsed.LLM_PROVIDER : null;
  const llmModel = resolveConfiguredModel({
    llmProvider: parsed.LLM_PROVIDER,
    geminiModel,
    openaiModel,
    openrouterModel,
    arnictModel,
  });

  const visionProvider: LlmProvider =
    parseOptionalProvider(parsed.VISION_PROVIDER) ?? parsed.LLM_PROVIDER;
  const visionModel =
    parsed.VISION_MODEL.trim() ||
    resolveDefaultVisionModel(visionProvider, { geminiModel, openaiModel, arnictModel });
  const visionConfigured = isLlmConfigured({
    llmProvider: visionProvider,
    geminiApiKey,
    openaiApiKey,
    openrouterApiKey,
    arnictApiKey,
  });
  const activeVisionProvider: LlmProvider | null = visionConfigured ? visionProvider : null;

  return {
    port: parsed.PORT,
    databaseUrl,
    databaseConfigured: databaseUrl.length > 0,
    sipastiApiKey,
    apiKeyRequired: sipastiApiKey.length > 0,
    rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: parsed.RATE_LIMIT_MAX_REQUESTS,
    tavilyApiKey,
    apifyApiToken,
    brightdataApiKey,
    brightdataZone: parsed.BRIGHTDATA_ZONE.trim() || "web_unlocker1",
    llmProvider: parsed.LLM_PROVIDER,
    geminiApiKey,
    geminiModel,
    openaiApiKey,
    openaiModel,
    openrouterApiKey,
    openrouterBaseUrl,
    openrouterModel,
    arnictApiKey,
    arnictBaseUrl,
    arnictModel,
    llmModel,
    visionProvider,
    visionModel,
    visionConfigured,
    activeVisionProvider,
    allowMockFallback: parsed.SIPASTI_ALLOW_MOCK_FALLBACK,
    tavilyConfigured: tavilyApiKey.length > 0,
    apifyConfigured: apifyApiToken.length > 0,
    brightdataConfigured: brightdataApiKey.length > 0,
    activeLlmProvider,
    llmConfigured,
    analysisMode: llmConfigured ? "live" : "mock",
  };
}
