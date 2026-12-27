import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { Output, generateText, stepCountIs, tool, type LanguageModel } from "ai";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import {
  DatabaseUnavailableError,
  type SessionRecord,
  type SessionStore,
  type StoredVerdict,
} from "../db/sessionStore.js";
import {
  AnalyzeResponseSchema,
  IdentifyDeviceResponseSchema,
  type AlternativeProduct,
  type AnalyzeRequest,
  type AnalyzeResponse,
  type ConversationMessage,
  type IdentifyDeviceResponse,
  type ProductPreview,
  type UserProfile,
} from "../schemas.js";
import {
  cleanTrackingParams,
  detectMarketplace,
  extractPriceIdr,
  extractRawTextTitle,
  filterMarketplaceAlternatives,
  guessMockCategory,
  isShortlinkUrl,
  resolveProductUrl,
  scrapeProduct,
  searchAlternatives,
  searchSpecs,
  slugToTitle,
  type ScrapedProductData,
} from "../services/webData.js";
import { extractJsonObject, stripThinkingTags } from "./modelOutput.js";
import {
  PRODUCT_NAME_FIELD,
  understandRequest,
  type RequestUnderstanding,
} from "./understanding.js";

export interface ProgressEvent {
  step: string;
  message: string;
  tool?: string;
}

export type ProgressCallback = (event: ProgressEvent) => void | Promise<void>;

export class SessionNotFoundError extends Error {
  constructor(sessionId: string) {
    super(`Session '${sessionId}' was not found or has expired.`);
    this.name = "SessionNotFoundError";
  }
}

interface VisionExtractionResult {
  summary: string;
  device_name: string | null;
  category: string | null;
  specs: Record<string, string>;
  analysis_mode: "live" | "mock";
  error?: string;
}

const VisionContextSchema = z.object({
  summary: z.string(),
  device_name: z.string().nullable().optional().default(null),
  category: z.string().nullable().optional().default(null),
  specs: z.record(z.string(), z.string()).optional().default({}),
});

/** Low, so the same product and question do not flip verdicts between runs. */
const SYNTHESIS_TEMPERATURE = 0.2;

const VerdictSynthesisSchema = z.object({
  verdict: z.enum(["green", "yellow", "red"]),
  headline: z.string(),
  summary: z.string(),
  reasons: z.array(z.string()).min(1),
  evidence: z.array(z.string()).min(1),
  alternatives: z
    .array(
      z.object({
        url: z.string(),
        reason: z.string(),
      }),
    )
    .optional()
    .default([]),
});

function formatIdr(amount?: number | null): string {
  if (amount == null) return "tidak diketahui";
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function hasLaptop(devices: string[]): boolean {
  const joined = devices.join(" ").toLowerCase();
  return [
    "macbook",
    "laptop",
    "thinkpad",
    "zenbook",
    "ideapad",
    "vivobook",
    "rog",
    "legion",
    "xps",
    "surface",
    "notebook",
    "acer",
    "asus",
    "lenovo",
    "hp ",
    "dell",
  ].some((kw) => joined.includes(kw));
}

function hasGamingLaptop(devices: string[]): boolean {
  const joined = devices.join(" ").toLowerCase();
  return ["rog", "legion", "tuf", "nitro", "omen", "predator", "rtx", "gaming"].some((kw) =>
    joined.includes(kw),
  );
}

function hasPhoneOrTablet(devices: string[]): boolean {
  const joined = devices.join(" ").toLowerCase();
  return [
    "iphone",
    "galaxy",
    "samsung",
    "pixel",
    "xiaomi",
    "redmi",
    "poco",
    "oppo",
    "vivo",
    "realme",
    "ipad",
    "tab",
    "phone",
    "hp",
    "android",
  ].some((kw) => joined.includes(kw));
}

function estimateClothingSize(heightCm?: number | null, weightKg?: number | null): {
  size: string;
  basis: string;
} {
  if (heightCm == null && weightKg == null) {
    return {
      size: "L",
      basis: "Estimasi standar (tinggi & berat badan belum diisi di profil)",
    };
  }
  const h = heightCm ?? 170;
  const w = weightKg ?? 65;
  const score = (h - 150) * 0.45 + (w - 45) * 0.85;
  let size = "XXL";
  if (score < 16) size = "S";
  else if (score < 28) size = "M";
  else if (score < 41) size = "L";
  else if (score < 55) size = "XL";
  return {
    size,
    basis: `Berdasarkan profil tinggi ${Math.round(h)} cm dan berat ${Math.round(w)} kg`,
  };
}

/**
 * Cleans corrupted/punctuation-only Vision spec fields (e.g. wattage_w: "، ")
 * and derives wattage_w from input_voltage * input_current when unusable.
 */
export function normalizeDeviceSpecs(specs: Record<string, string>): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, rawVal] of Object.entries(specs)) {
    const val = String(rawVal ?? "").trim();
    if (!val) continue;
    // Drop pure punctuation / garbage values like "، " or "-"
    if (!/[a-z0-9]/i.test(val)) continue;
    cleaned[key] = val;
  }

  const allValuesText = Object.values(cleaned).join(" ");

  const parseNumberWithUnit = (text: string | undefined, unitRegex: RegExp): number | null => {
    if (!text) return null;
    const m = text.match(unitRegex);
    if (!m?.[1]) return null;
    const n = Number.parseFloat(m[1].replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const volts =
    parseNumberWithUnit(cleaned.input_voltage ?? cleaned.voltage, /(\d+(?:[.,]\d+)?)\s*v?\b/i) ??
    parseNumberWithUnit(allValuesText, /(\d+(?:[.,]\d+)?)\s*V\b/);

  const amps =
    parseNumberWithUnit(cleaned.input_current ?? cleaned.current, /(\d+(?:[.,]\d+)?)\s*a?\b/i) ??
    parseNumberWithUnit(allValuesText, /(\d+(?:[.,]\d+)?)\s*A\b/);

  const existingWattVal = parseNumberWithUnit(cleaned.wattage_w, /(\d+(?:[.,]\d+)?)\s*w?\b/i);

  if (existingWattVal != null && existingWattVal > 0 && existingWattVal <= 500) {
    cleaned.wattage_w = `${Number.isInteger(existingWattVal) ? existingWattVal : Math.round(existingWattVal * 10) / 10}W`;
  } else if (volts != null && amps != null) {
    const derived = Math.round(volts * amps * 10) / 10;
    if (derived > 0 && derived <= 500) {
      cleaned.wattage_w = `${Number.isInteger(derived) ? derived : derived}W`;
    }
  } else {
    const parenWatt = parseNumberWithUnit(allValuesText, /\(?(\d+(?:[.,]\d+)?)\s*W\)?/i);
    if (parenWatt != null && parenWatt > 0 && parenWatt <= 500) {
      cleaned.wattage_w = `${Number.isInteger(parenWatt) ? parenWatt : Math.round(parenWatt * 10) / 10}W`;
    }
  }

  if (volts != null && !cleaned.input_voltage) {
    cleaned.input_voltage = `${volts}V`;
  }
  if (amps != null && !cleaned.input_current) {
    cleaned.input_current = `${amps}A`;
  }

  return cleaned;
}

const PLACEHOLDER_HEADLINE_RE =
  /^(?:memuat|loading|invoking\s+tool|processing|sedang\s+memproses|menganalisis|please\s+wait)\b/i;

export interface ValidateAnalysisOptions {
  maxPriceIdr?: number | null;
  reviewsChecked?: boolean;
  sessionId?: string | null;
}

/**
 * Enforces product lock and alternative rules in code (never trusting LLM output to
 * mutate locked product title/price/marketplace/url/image or invent invalid alternatives).
 */
export function normalizeAndValidateAnalysis(
  raw: Record<string, unknown>,
  lockedProduct: ProductPreview,
  verifiedAlternatives: AlternativeProduct[],
  options: ValidateAnalysisOptions = {},
): AnalyzeResponse {
  const verifiedByUrl = new Map<string, AlternativeProduct>();
  for (const alt of filterMarketplaceAlternatives(verifiedAlternatives, {
    maxPriceIdr: options.maxPriceIdr,
    excludeProduct: lockedProduct,
  })) {
    if (alt.url) {
      verifiedByUrl.set(cleanTrackingParams(alt.url), alt);
    }
  }

  const rawAlts = Array.isArray(raw.alternatives) ? raw.alternatives : [];
  const resolvedAlternatives: AlternativeProduct[] = [];
  const seenUrls = new Set<string>();

  for (const item of rawAlts) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawUrl = typeof obj.url === "string" ? cleanTrackingParams(obj.url.trim()) : "";
    if (!rawUrl || seenUrls.has(rawUrl)) continue;

    const matchedVerified = verifiedByUrl.get(rawUrl);
    if (matchedVerified) {
      const llmReason = typeof obj.reason === "string" && obj.reason.trim().length >= 8
        ? obj.reason.trim()
        : matchedVerified.reason;
      resolvedAlternatives.push({
        ...matchedVerified,
        reason: llmReason,
      });
      seenUrls.add(rawUrl);
    } else if (verifiedByUrl.size === 0) {
      // Allow direct unit-test inputs when verifiedAlternatives wasn't pre-populated, still strictly filtered
      const candidate: AlternativeProduct = {
        title: typeof obj.title === "string" ? obj.title : "",
        price_idr: typeof obj.price_idr === "number" ? obj.price_idr : null,
        reason: typeof obj.reason === "string" ? obj.reason : "",
        url: rawUrl,
        marketplace: typeof obj.marketplace === "string" ? obj.marketplace : detectMarketplace(rawUrl),
        image_url: typeof obj.image_url === "string" ? obj.image_url : null,
      };
      const valid = filterMarketplaceAlternatives([candidate], {
        maxPriceIdr: options.maxPriceIdr,
        excludeProduct: lockedProduct,
      });
      if (valid[0]) {
        resolvedAlternatives.push(valid[0]);
        seenUrls.add(rawUrl);
      }
    }
  }

  const finalAlternatives =
    resolvedAlternatives.length > 0
      ? resolvedAlternatives
      : raw.verdict === "green"
        ? []
        : Array.from(verifiedByUrl.values()).slice(0, 3);

  const parsed = AnalyzeResponseSchema.parse({
    session_id: options.sessionId ?? null,
    status: "complete",
    is_follow_up: false,
    answer: null,
    clarification_question: null,
    missing_fields: [],
    verdict: raw.verdict,
    headline: raw.headline,
    summary: raw.summary,
    reasons: raw.reasons,
    evidence: raw.evidence,
    // LOCKED IN CODE: model and web search results can NEVER mutate lockedProduct
    product: lockedProduct,
    alternatives: finalAlternatives,
    reviews_checked: Boolean(options.reviewsChecked),
    analysis_mode: "live",
  });

  const headline = parsed.headline.trim();
  const summary = parsed.summary.trim();
  let reasons = parsed.reasons.map((r) => r.trim()).filter(Boolean);
  let evidence = parsed.evidence.map((e) => e.trim()).filter(Boolean);

  // If the model produced a genuinely substantive live summary + headline but omitted bullet arrays,
  // derive non-empty bullets from the summary/locked product instead of discarding the live response.
  if (
    headline.length >= 8 &&
    !PLACEHOLDER_HEADLINE_RE.test(headline) &&
    summary.length >= 60
  ) {
    if (reasons.length === 0) {
      reasons = summary
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 15)
        .slice(0, 3);
    }
    if (evidence.length === 0) {
      const autoEvidence = [`Produk terkunci: ${lockedProduct.title} (${lockedProduct.marketplace}).`];
      if (lockedProduct.price_idr != null) {
        autoEvidence.push(`Harga tercantum: ${formatIdr(lockedProduct.price_idr)}.`);
      }
      evidence = autoEvidence;
    }
  }

  if (
    headline.length < 5 ||
    PLACEHOLDER_HEADLINE_RE.test(headline) ||
    summary.length < 15 ||
    reasons.length === 0 ||
    evidence.length === 0 ||
    parsed.product.title.trim().length < 2
  ) {
    throw new Error(
      `Model returned incomplete or placeholder analysis (headline="${headline.slice(0, 60)}", summaryLen=${summary.length}, reasons=${reasons.length}, evidence=${evidence.length}).`,
    );
  }

  return {
    ...parsed,
    headline,
    summary,
    reasons,
    evidence,
  };
}

export function resolveLanguageModel(config: AppConfig): LanguageModel {
  if (config.activeLlmProvider === "gemini") {
    const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey });
    return google(config.geminiModel);
  }
  if (config.activeLlmProvider === "openai") {
    const openai = createOpenAI({ apiKey: config.openaiApiKey });
    return openai(config.openaiModel);
  }
  if (config.activeLlmProvider === "openrouter") {
    const openrouter = createOpenAI({
      name: "openrouter",
      apiKey: config.openrouterApiKey,
      baseURL: config.openrouterBaseUrl,
      headers: {
        "HTTP-Referer": "https://sipasti.zelzz.dev",
        "X-Title": "SiPasti",
      },
    });
    return openrouter.chat(config.openrouterModel);
  }
  if (config.activeLlmProvider === "arnict") {
    const arnict = createOpenAI({
      name: "arnict",
      apiKey: config.arnictApiKey,
      baseURL: config.arnictBaseUrl,
    });
    return arnict.chat(config.arnictModel);
  }
  throw new Error("No LLM provider configured.");
}

export function resolveVisionModel(config: AppConfig): LanguageModel {
  if (config.activeVisionProvider === "gemini") {
    const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey });
    return google(config.visionModel);
  }
  if (config.activeVisionProvider === "openai") {
    const openai = createOpenAI({ apiKey: config.openaiApiKey });
    return openai.chat(config.visionModel);
  }
  if (config.activeVisionProvider === "openrouter") {
    const openrouter = createOpenAI({
      name: "openrouter",
      apiKey: config.openrouterApiKey,
      baseURL: config.openrouterBaseUrl,
      headers: {
        "HTTP-Referer": "https://sipasti.zelzz.dev",
        "X-Title": "SiPasti",
      },
    });
    return openrouter.chat(config.visionModel);
  }
  if (config.activeVisionProvider === "arnict") {
    const arnict = createOpenAI({
      name: "arnict",
      apiKey: config.arnictApiKey,
      baseURL: config.arnictBaseUrl,
    });
    return arnict.chat(config.visionModel);
  }
  throw new Error("No Vision provider configured.");
}

function toImageDataUrl(input: string | { data: Uint8Array; contentType?: string }): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("data:image/")) return trimmed;
    const cleanB64 = trimmed.replace(/\s+/g, "");
    const mime = cleanB64.startsWith("iVBORw0KGgo")
      ? "image/png"
      : cleanB64.startsWith("UklGR")
        ? "image/webp"
        : "image/jpeg";
    return `data:${mime};base64,${cleanB64}`;
  }
  const mime =
    input.contentType && input.contentType.startsWith("image/")
      ? input.contentType
      : "image/jpeg";
  const b64 = Buffer.from(input.data).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function conversationHasUserFollowUp(conversation: ConversationMessage[]): boolean {
  const firstAssistantIdx = conversation.findIndex((m) => m.role === "assistant");
  if (firstAssistantIdx === -1) return false;
  return conversation
    .slice(firstAssistantIdx + 1)
    .some((m) => m.role === "user" && m.content.trim().length > 0);
}

function buildClarificationResponse(
  understanding: RequestUnderstanding,
  clarification: NonNullable<RequestUnderstanding["clarification"]>,
  product: ProductPreview,
  profile: UserProfile,
  config: AppConfig,
): AnalyzeResponse {
  const evidence = [`Produk terdeteksi: ${product.title} (${product.marketplace}).`];
  if (profile.budget_idr != null) {
    evidence.push(`Budget yang disebut: ${formatIdr(profile.budget_idr)}.`);
  }
  return AnalyzeResponseSchema.parse({
    status: "needs_clarification",
    clarification_question: clarification.question,
    missing_fields: clarification.missing_fields,
    verdict: "yellow",
    headline: "Butuh info tambahan biar kecocokannya akurat",
    summary: clarification.question,
    reasons: [
      `Hasilnya bisa berubah tergantung ini: ${understanding.user_side
        .filter((s) => !s.detail)
        .map((s) => s.thing)
        .join(", ")}.`,
    ],
    evidence,
    product,
    alternatives: [],
    analysis_mode: config.analysisMode,
  });
}

function mergeRequestProfile(
  request: AnalyzeRequest,
  userDeviceFromPhoto: string | null,
  baseProfile?: UserProfile | null,
): UserProfile {
  const mergedDevices = new Set<string>([
    ...(baseProfile?.devices ?? []),
    ...(request.profile?.devices ?? []),
  ]);

  const base: UserProfile = {
    height_cm: request.profile?.height_cm ?? baseProfile?.height_cm ?? null,
    weight_kg: request.profile?.weight_kg ?? baseProfile?.weight_kg ?? null,
    budget_idr: request.profile?.budget_idr ?? baseProfile?.budget_idr ?? null,
    devices: Array.from(mergedDevices),
    notes: request.profile?.notes ?? baseProfile?.notes ?? null,
  };

  if (userDeviceFromPhoto && !base.devices.includes(userDeviceFromPhoto)) {
    base.devices.push(userDeviceFromPhoto);
  }
  return base;
}

/** Adds what the user stated in their own words (budget, items they own) to the profile. */
function addStatedFacts(
  profile: UserProfile,
  understanding: RequestUnderstanding | null,
  request: AnalyzeRequest,
  isSessionReply: boolean,
): UserProfile {
  const devices = [...profile.devices];
  for (const { kind, thing, detail } of understanding?.user_side ?? []) {
    if (kind !== "item" || !detail) continue;
    const lowered = detail.toLowerCase();
    if (!devices.some((d) => d.toLowerCase().includes(lowered))) {
      devices.push(lowered.includes(thing.toLowerCase()) ? detail : `${thing} ${detail}`);
    }
  }

  let budget = profile.budget_idr ?? null;
  if (budget == null && understanding) {
    budget = understanding.budget_idr;
  } else if (budget == null) {
    // A session's stored first message also holds the product text, whose price is not a budget.
    const userMessages = (request.conversation ?? [])
      .filter((m) => m.role === "user")
      .map((m) => m.content);
    budget = extractPriceIdr(
      isSessionReply
        ? (userMessages.at(-1) ?? "")
        : [request.question ?? "", ...userMessages].join(" "),
    );
  }

  return { ...profile, devices, budget_idr: budget };
}

export async function extractContextFromImage(
  imageBase64: string,
  config: AppConfig,
): Promise<VisionExtractionResult> {
  if (!config.visionConfigured) {
    return {
      summary: "Gambar terlampir (mode mock: aktifkan VISION_PROVIDER/LLM key untuk ekstraksi visi live).",
      device_name: null,
      category: null,
      specs: {},
      analysis_mode: "mock",
    };
  }

  const dataUrl = toImageDataUrl(imageBase64);
  const model = resolveVisionModel(config);
  const system =
    "You are SiPasti Vision. Carefully read all visible text from the photo (such as laptop bottom labels, model numbers, input voltage/current/wattage ratings, or clothing size charts) and return structured JSON.";
  const promptText =
    'Read this image carefully (device label, wattage/voltage input, product specs, or clothing size chart) and return JSON: {"summary":"concise Indonesian summary of everything visible","device_name":"string or null","category":"Laptop|Smartphone|Charger|Apparel|SizeChart|Other|null","specs":{"key":"value"}}.';

  try {
    try {
      const structured = await generateText({
        model,
        system,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: promptText },
              { type: "image", image: dataUrl },
            ],
          },
        ],
        output: Output.object({ schema: VisionContextSchema }),
      });
      return {
        ...structured.output,
        specs: normalizeDeviceSpecs(structured.output.specs ?? {}),
        analysis_mode: "live",
      };
    } catch {
      const plain = await generateText({
        model,
        system,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: `${promptText} Return ONLY raw JSON without markdown fences.` },
              { type: "image", image: dataUrl },
            ],
          },
        ],
      });
      const parsed = VisionContextSchema.parse(extractJsonObject(plain.text));
      return {
        ...parsed,
        specs: normalizeDeviceSpecs(parsed.specs ?? {}),
        analysis_mode: "live",
      };
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(
      `[SiPasti] Live vision extract failed (provider=${config.activeVisionProvider}, model=${config.visionModel}): ${msg}`,
    );
    if (!config.allowMockFallback) {
      throw new Error(`Vision extraction failed (${config.visionModel}): ${msg}`);
    }
    return {
      summary: `Ekstraksi gambar live gagal (${msg}).`,
      device_name: null,
      category: null,
      specs: { vision_error: msg },
      analysis_mode: "mock",
      error: msg,
    };
  }
}

interface CapturedToolData {
  scraped: ScrapedProductData;
  specs: Array<{ query: string; specs: Record<string, string>; notes: string[] }>;
  alternatives: AlternativeProduct[];
}

function buildAgentTools(
  config: AppConfig,
  captured: CapturedToolData,
  budgetIdr: number | null | undefined,
  onProgress?: ProgressCallback,
) {
  return {
    search_specs: tool({
      description:
        "Look up facts about a specific branded product, an item the user owns, or what the user's intended use requires. NEVER use this to invent specs for an unbranded manual-input listing.",
      inputSchema: z.object({
        query: z
          .string()
          .describe("Specific search query: full product name plus the property that matters"),
      }),
      execute: async ({ query }) => {
        await onProgress?.({
          step: "search_specs",
          tool: "search_specs",
          message: `Mengecek referensi spesifikasi untuk "${query}"...`,
        });
        const result = await searchSpecs({ query }, config);
        captured.specs.push({ query: result.query, specs: result.specs, notes: result.notes });
        return result;
      },
    }),
    search_alternatives: tool({
      description:
        "Find real alternative product detail pages on Indonesian marketplaces (Tokopedia, Shopee, Blibli) within the user's budget.",
      inputSchema: z.object({
        query: z.string().describe("Alternative product search query"),
        max_price_idr: z.number().int().positive().optional().describe("Max budget in IDR"),
        marketplace: z.string().optional().describe("Preferred marketplace (Shopee, Tokopedia, Blibli)"),
      }),
      execute: async ({ query, max_price_idr, marketplace }) => {
        await onProgress?.({
          step: "search_alternatives",
          tool: "search_alternatives",
          message: "Mencari alternatif produk resmi di marketplace Indonesia...",
        });
        const effectiveMax =
          budgetIdr != null && max_price_idr != null
            ? Math.min(budgetIdr, max_price_idr)
            : (budgetIdr ?? max_price_idr ?? null);
        const alts = await searchAlternatives(
          {
            query,
            maxPriceIdr: effectiveMax,
            marketplace,
            excludeProduct: captured.scraped.preview,
          },
          config,
        );
        if (alts.length > 0) captured.alternatives = alts;
        return alts;
      },
    }),
  };
}

async function runMockCompatibilityAnalysis(
  request: AnalyzeRequest,
  scraped: ScrapedProductData,
  effectiveProfile: UserProfile,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<{
  response: AnalyzeResponse;
  specLookups: Array<{ query: string; specs: Record<string, string>; notes: string[] }>;
}> {
  await onProgress?.({
    step: "search_specs",
    tool: "search_specs",
    message: "Memverifikasi spesifikasi terhadap profil kamu...",
  });
  const specRes = await searchSpecs({ query: scraped.preview.title }, config);

  await onProgress?.({
    step: "evaluate_compatibility",
    message: "Menyusun kesimpulan kecocokan dan bukti...",
  });

  const combinedQuestion = [
    request.question ?? "",
    ...(request.conversation ?? []).filter((m) => m.role === "user").map((m) => m.content),
  ]
    .filter(Boolean)
    .join(" | ");

  const response = await buildDeterministicVerdict(
    scraped,
    effectiveProfile,
    combinedQuestion || null,
    visionContext,
    config,
    onProgress,
  );
  return {
    response: AnalyzeResponseSchema.parse(response),
    specLookups: [{ query: specRes.query, specs: specRes.specs, notes: specRes.notes }],
  };
}

/** Used when a live analysis breaks midway: states the known facts and claims no compatibility. */
function buildUnfinishedVerdict(scraped: ScrapedProductData): AnalyzeResponse {
  const { preview } = scraped;
  return AnalyzeResponseSchema.parse({
    verdict: "yellow",
    headline: "Belum bisa dipastikan, analisisnya terputus",
    summary: `Aku belum sempat menilai ${preview.title} sampai selesai karena layanan analisis sedang bermasalah. Coba kirim lagi sebentar lagi ya.`,
    reasons: ["Analisis terputus sebelum ada kesimpulan, jadi kecocokannya belum dinilai."],
    evidence: [
      `Produk: ${preview.title} (${preview.marketplace}).`,
      `Harga terdeteksi: ${formatIdr(preview.price_idr)}.`,
    ],
    product: preview,
    alternatives: [],
    reviews_checked: scraped.reviews_checked,
    analysis_mode: "mock",
  });
}

/** Mock mode only (no LLM key). */
async function buildDeterministicVerdict(
  scraped: ScrapedProductData,
  profile: UserProfile,
  question: string | null,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<AnalyzeResponse> {
  const { preview, specs } = scraped;
  const category = guessMockCategory(
    `${preview.url ?? ""} ${preview.title} ${scraped.description.slice(0, 800)}`,
    preview.marketplace,
  );
  const overBudget = Boolean(
    profile.budget_idr != null &&
      preview.price_idr != null &&
      preview.price_idr > profile.budget_idr,
  );

  const visionEvidence =
    visionContext && visionContext.summary
      ? [`Hasil analisis foto: ${visionContext.summary}`]
      : [];

  if (category === "charger") {
    const wattMatch = (specs.max_output_watt ?? specs.stated_max_watt ?? "65W").match(/(\d+)/);
    const watt = wattMatch?.[1] ? Number.parseInt(wattMatch[1], 10) : 65;
    const laptop = hasLaptop(profile.devices);
    const gaming = hasGamingLaptop(profile.devices);
    const phone = hasPhoneOrTablet(profile.devices);
    const wantsMulti =
      profile.devices.length >= 2 ||
      (laptop && phone) ||
      Boolean(
        question &&
          ["bareng", "bersamaan", "simultaneous", "2 device", "dua", "laptop"].some((kw) =>
            question.toLowerCase().includes(kw),
          ),
      );

    const evidence = [
      `Spesifikasi yang tertulis pada produk: output maksimum ${watt}W.`,
      ...(specs.dual_port_split ? [`Pembagian daya dual-port: ${specs.dual_port_split}.`] : []),
      ...visionEvidence,
    ];
    if (profile.devices.length > 0) {
      evidence.push(`Perangkat di profil: ${profile.devices.join(", ")}.`);
    }
    if (preview.price_idr != null) {
      evidence.push(`Harga produk: ${formatIdr(preview.price_idr)}.`);
    }
    if (profile.budget_idr != null) {
      evidence.push(`Budget profil: ${formatIdr(profile.budget_idr)}.`);
    }

    const reasons: string[] = [];
    let verdict: "green" | "yellow" | "red" = "green";
    let headline = `Cocok! Charger ${watt}W pas untuk kebutuhan perangkatmu`;
    let summary = `${preview.title} memiliki kapasitas ${watt}W yang memadai untuk profil perangkat serta budget kamu.`;
    let alternatives: AlternativeProduct[] = [];

    if (gaming && watt < 100) {
      verdict = "red";
      headline = `Daya ${watt}W kurang kuat untuk laptop gaming di profilmu`;
      summary = `${preview.title} hanya menyalurkan maksimal ${watt}W (dan turun jadi 45W saat multi-port aktif), tidak memadai untuk laptop gaming yang umumnya butuh minimal 100W PD.`;
      reasons.push("Laptop gaming umumnya butuh minimal 100W USB-C PD agar baterai tidak drop saat dipakai.");
      reasons.push("Saat dipakai bersamaan dengan HP, output USB-C1 turun ke 45W.");
      await onProgress?.({
        step: "search_alternatives",
        tool: "search_alternatives",
        message: "Mencari alternatif charger...",
      });
      alternatives = await searchAlternatives(
        {
          query: "charger 100w gan",
          maxPriceIdr: profile.budget_idr,
          marketplace: preview.marketplace,
          excludeProduct: preview,
        },
        config,
      );
    } else if ((laptop && wantsMulti && watt <= 65) || overBudget) {
      verdict = "yellow";
      if (laptop && wantsMulti && watt <= 65) {
        headline = "Aman untuk 1 device, tapi daya terbagi saat cas laptop + HP bareng";
        summary = `${preview.title} mendukung ${watt}W di satu port, tetapi ketika 2 port atau lebih dipakai bersamaan dayanya turun menjadi 45W. Cukup untuk kerja ringan, namun pengisian laptop bisa melambat saat beban berat.`;
        reasons.push(`Single port ${watt}W cocok untuk laptop ultrabook, tapi saat multi-port turun ke 45W.`);
        reasons.push("Jika sering charge laptop dan HP bersamaan sambil kerja berat, pastikan daya 45W cukup atau pertimbangkan charger berdaya lebih besar.");
      } else {
        headline = "Spesifikasi cocok, tapi harga melebihi budget profilmu";
        summary = `${preview.title} sesuai untuk perangkatmu, namun harganya (${formatIdr(preview.price_idr)}) di atas budget (${formatIdr(profile.budget_idr)}).`;
      }
      await onProgress?.({
        step: "search_alternatives",
        tool: "search_alternatives",
        message: "Mencari alternatif charger yang lebih sesuai...",
      });
      alternatives = await searchAlternatives(
        {
          query: "charger 65w gan",
          maxPriceIdr: profile.budget_idr,
          marketplace: preview.marketplace,
          excludeProduct: preview,
        },
        config,
      );
    } else {
      reasons.push(`Output ${watt}W PD/PPS cukup untuk fast charging perangkat harian.`);
      reasons.push("Teknologi GaN membuat bodi lebih ringkas dan efisien panas.");
    }

    if (overBudget) {
      reasons.push(`Harga ${formatIdr(preview.price_idr)} melebihi budget ${formatIdr(profile.budget_idr)}.`);
    }

    return {
      session_id: null,
      status: "complete",
      is_follow_up: false,
      answer: null,
      clarification_question: null,
      missing_fields: [],
      verdict,
      headline,
      summary,
      reasons,
      evidence,
      product: preview,
      alternatives,
      reviews_checked: scraped.reviews_checked,
      analysis_mode: "mock",
    };
  }

  if (category === "fashion") {
    const { size, basis } = estimateClothingSize(profile.height_cm, profile.weight_kg);
    const hasMetrics = profile.height_cm != null && profile.weight_kg != null;
    const reasons = [
      `Rekomendasi ukuran: ${size} (${basis}).`,
      `Cutting produk: ${specs.fit ?? "Regular Fit"}.`,
    ];
    const evidence = [
      `Size chart estimasi: ${specs[`size_${size.toLowerCase()}`] ?? specs.size_l ?? "Cek tabel ukuran penjual"}.`,
      ...visionEvidence,
    ];
    if (preview.price_idr != null) evidence.push(`Harga produk: ${formatIdr(preview.price_idr)}.`);
    if (question) evidence.push(`Pertanyaan user: ${question}`);

    let verdict: "green" | "yellow" | "red" = "green";
    let headline = `Pas dipakai harian — ambil ukuran ${size}`;
    let summary = `${preview.title} cocok dengan proporsi tubuhmu (${profile.height_cm ?? "-"} cm / ${profile.weight_kg ?? "-"} kg) pada ukuran ${size} dan masuk dalam budget.`;
    let alternatives: AlternativeProduct[] = [];

    if (overBudget) {
      verdict = "yellow";
      headline = `Ukuran ${size} pas, tapi harga di atas budget`;
      summary = `Secara ukuran ${preview.title} cocok diambil di size ${size}, namun harganya ${formatIdr(preview.price_idr)} melebihi budget ${formatIdr(profile.budget_idr)}.`;
      reasons.push("Pertimbangkan alternatif bahan serupa di rentang budget kamu.");
      alternatives = await searchAlternatives(
        {
          query: preview.title,
          maxPriceIdr: profile.budget_idr,
          marketplace: preview.marketplace,
          excludeProduct: preview,
        },
        config,
      );
    } else if (!hasMetrics) {
      verdict = "yellow";
      headline = `Lengkapi tinggi & berat untuk kepastian size ${size}`;
      summary = `${preview.title} terlihat sesuai secara umum, tapi tinggi/berat badan belum lengkap sehingga risiko salah ukuran masih ada.`;
      reasons.push("Data tinggi dan berat badan belum lengkap di UserProfile.");
    }

    return {
      session_id: null,
      status: "complete",
      is_follow_up: false,
      answer: null,
      clarification_question: null,
      missing_fields: [],
      verdict,
      headline,
      summary,
      reasons,
      evidence,
      product: preview,
      alternatives,
      reviews_checked: scraped.reviews_checked,
      analysis_mode: "mock",
    };
  }

  if (category === "bag") {
    const maxLaptopStr = specs.laptop_compartment ?? "Hingga 15.6 inch";
    const devicesText = profile.devices.join(" ").toLowerCase();
    const hasBigLaptop = ["16", "15.6", "17"].some((sz) => devicesText.includes(sz));
    const bagMax14 = maxLaptopStr.includes("14") && !maxLaptopStr.includes("15");

    const evidence = [
      `Kompartemen laptop: ${maxLaptopStr}, kapasitas ${specs.capacity ?? "20L"}.`,
      `Ketahanan air: ${specs.water_resistance ?? "Water-repellent"}.`,
      ...visionEvidence,
    ];
    if (profile.devices.length > 0) {
      evidence.push(`Perangkat bawaan: ${profile.devices.join(", ")}.`);
    }

    if (hasBigLaptop && bagMax14) {
      const alternatives = await searchAlternatives(
        {
          query: "backpack laptop 16 inch",
          maxPriceIdr: profile.budget_idr,
          marketplace: preview.marketplace,
          excludeProduct: preview,
        },
        config,
      );
      return {
        session_id: null,
        status: "complete",
        is_follow_up: false,
        answer: null,
        clarification_question: null,
        missing_fields: [],
        verdict: "red",
        headline: "Slot laptop terlalu kecil untuk laptop 15-16 inch milikmu",
        summary: `${preview.title} hanya muat ${maxLaptopStr}, sehingga laptop besarmu berisiko tidak muat atau menekan resleting.`,
        reasons: [
          `Slot laptop terbatas pada ${maxLaptopStr}.`,
          "Pilih backpack minimal 20L dengan sleeve khusus 16 inch.",
        ],
        evidence,
        product: preview,
        alternatives,
        reviews_checked: scraped.reviews_checked,
        analysis_mode: "mock",
      };
    }

    if (overBudget) {
      const alternatives = await searchAlternatives(
        {
          query: "tas ransel laptop",
          maxPriceIdr: profile.budget_idr,
          marketplace: preview.marketplace,
          excludeProduct: preview,
        },
        config,
      );
      return {
        session_id: null,
        status: "complete",
        is_follow_up: false,
        answer: null,
        clarification_question: null,
        missing_fields: [],
        verdict: "yellow",
        headline: "Kompartemen sesuai, tapi sedikit melebihi budget",
        summary: `${preview.title} muat untuk bawaan harianmu, tetapi harga ${formatIdr(preview.price_idr)} di atas target ${formatIdr(profile.budget_idr)}.`,
        reasons: [
          `Kapasitas ${specs.capacity ?? "20L"} cukup untuk daily carry.`,
          `Harga melewati budget sebesar ${formatIdr((preview.price_idr ?? 0) - (profile.budget_idr ?? 0))}.`,
        ],
        evidence,
        product: preview,
        alternatives,
        reviews_checked: scraped.reviews_checked,
        analysis_mode: "mock",
      };
    }

    return {
      session_id: null,
      status: "complete",
      is_follow_up: false,
      answer: null,
      clarification_question: null,
      missing_fields: [],
      verdict: "green",
      headline: "Cocok untuk daily carry dan perangkatmu",
      summary: `${preview.title} memiliki kompartemen ${maxLaptopStr}, bobot ringan, dan sesuai budget harian.`,
      reasons: [
        `Slot laptop (${maxLaptopStr}) kompatibel dengan perangkat di profil.`,
        "Bahan water-repellent aman untuk aktivitas komuter.",
      ],
      evidence,
      product: preview,
      alternatives: [],
      reviews_checked: scraped.reviews_checked,
      analysis_mode: "mock",
    };
  }

  // Generic / game fallback
  const lowRating = preview.rating != null && preview.rating < 4.3;
  const evidence = [
    `Marketplace: ${preview.marketplace}.`,
    `Harga terdeteksi: ${formatIdr(preview.price_idr)}.`,
    ...visionEvidence,
  ];
  if (preview.rating != null) {
    evidence.push(`Rating ${preview.rating}/5${preview.review_count != null ? ` (${preview.review_count} ulasan)` : ""}.`);
  }
  if (profile.notes) evidence.push(`Catatan profil: ${profile.notes}`);
  if (question) evidence.push(`Pertanyaan: ${question}`);

  if (lowRating) {
    return {
      session_id: null,
      status: "complete",
      is_follow_up: false,
      answer: null,
      clarification_question: null,
      missing_fields: [],
      verdict: "red",
      headline: "Rating produk tergolong rendah, sebaiknya cari alternatif",
      summary: `${preview.title} memiliki rating ${preview.rating}/5 yang menandakan risiko kualitas.`,
      reasons: ["Rating berada di bawah standar aman 4.5."],
      evidence,
      product: preview,
      alternatives: [],
      reviews_checked: scraped.reviews_checked,
      analysis_mode: "mock",
    };
  }

  if (overBudget) {
    const alternatives = await searchAlternatives(
      {
        query: preview.title,
        maxPriceIdr: profile.budget_idr,
        marketplace: preview.marketplace,
        excludeProduct: preview,
      },
      config,
    );
    return {
      session_id: null,
      status: "complete",
      is_follow_up: false,
      answer: null,
      clarification_question: null,
      missing_fields: [],
      verdict: "yellow",
      headline: "Produk layak dipertimbangkan, tapi melebihi budget",
      summary: `${preview.title} terlihat menarik, namun harganya ${formatIdr(preview.price_idr)} di atas budget ${formatIdr(profile.budget_idr)}.`,
      reasons: [
        `Harga di atas budget profil (${formatIdr(profile.budget_idr)}).`,
        "Bandingkan dengan official store atau varian promo sebelum membeli.",
      ],
      evidence,
      product: preview,
      alternatives,
      reviews_checked: scraped.reviews_checked,
      analysis_mode: "mock",
    };
  }

  return {
    session_id: null,
    status: "complete",
    is_follow_up: false,
    answer: null,
    clarification_question: null,
    missing_fields: [],
    verdict: "green",
    headline: "Layak dipertimbangkan sesuai profil dan budget kamu",
    summary: `${preview.title} dari ${preview.marketplace} sesuai dengan data profil dan batas budget yang ditetapkan.`,
    reasons: [
      "Spesifikasi produk cocok dengan kebutuhan yang disampaikan.",
      "Harga berada dalam batas budget profil.",
    ],
    evidence,
    product: preview,
    alternatives: [],
    reviews_checked: scraped.reviews_checked,
    analysis_mode: "mock",
  };
}

interface InitialAnalysisBundle {
  response: AnalyzeResponse;
  scraped: ScrapedProductData | null;
  profile: UserProfile;
  specLookups: Array<{ query: string; specs: Record<string, string>; notes: string[] }>;
  agentNotes?: string;
  visionSummary?: string | null;
  resolvedUrl: string | null;
}

async function runCoreAnalysis(
  request: AnalyzeRequest,
  config: AppConfig,
  baseProfile?: UserProfile | null,
  onProgress?: ProgressCallback,
  allowClarification = !conversationHasUserFollowUp(request.conversation ?? []),
): Promise<InitialAnalysisBundle> {
  // Step 0a: Resolve marketplace shortlinks up front
  let effectiveRequest: AnalyzeRequest = request;
  let resolvedUrl: string | null = request.url?.trim() || null;
  if (request.url && isShortlinkUrl(request.url)) {
    await onProgress?.({
      step: "resolve_url",
      message: "Membuka tautan pendek marketplace...",
    });
    const resolved = await resolveProductUrl(request.url);
    resolvedUrl = resolved.resolvedUrl;
    effectiveRequest = {
      ...request,
      url: resolved.resolvedUrl,
    };
  } else if (resolvedUrl) {
    resolvedUrl = cleanTrackingParams(resolvedUrl);
    effectiveRequest = { ...request, url: resolvedUrl };
  }

  // Step 0b: Extract vision context if image attached
  let visionContext: VisionExtractionResult | null = null;
  if (effectiveRequest.image_base64 && effectiveRequest.image_base64.trim().length > 0) {
    await onProgress?.({
      step: "vision_extract",
      message: "Mengidentifikasi perangkat/gambar dari foto...",
    });
    visionContext = await extractContextFromImage(effectiveRequest.image_base64, config);
  }

  // Without a link or text, the photo is the product itself, not something the user owns.
  const photoProduct =
    !effectiveRequest.url && !effectiveRequest.raw_text?.trim() && visionContext?.device_name
      ? `${visionContext.device_name}\n${visionContext.summary}`
      : null;
  const productText = effectiveRequest.raw_text?.trim() || photoProduct;
  const statedProfile = mergeRequestProfile(
    effectiveRequest,
    photoProduct ? null : (visionContext?.device_name ?? null),
    baseProfile,
  );
  const understand = (productTitle: string | null) =>
    config.llmConfigured
      ? understandRequest(
          {
            productTitle,
            productText,
            question: effectiveRequest.question ?? null,
            profile: statedProfile,
            conversation: effectiveRequest.conversation ?? [],
            image: visionContext,
            allowClarification,
          },
          resolveLanguageModel(config),
        )
      : null;

  // Step 1: Read the page & lock the product deterministically. When the title is already known,
  // the understanding call runs alongside so it adds no wait to a full analysis.
  await onProgress?.({
    step: "scrape_product",
    tool: "scrape_product",
    message: "Mengambil detail & spesifikasi produk...",
  });
  const scrapePromise = scrapeProduct({ url: effectiveRequest.url, rawText: productText }, config);
  // A clarification returns without awaiting the scrape, so its failure must not go unhandled.
  scrapePromise.catch(() => undefined);

  const knownTitle =
    (productText ? extractRawTextTitle(productText) : null) || slugToTitle(effectiveRequest.url);
  let understanding = knownTitle ? await understand(knownTitle) : null;
  // Skip waiting for the page when the user has to answer something first.
  const scraped = understanding?.clarification ? null : await scrapePromise;

  // Guard unresolved numeric-only marketplace links (e.g. blocked Shopee /product/shop/item)
  if (
    scraped?.unresolved_product &&
    !visionContext?.device_name &&
    !conversationHasUserFollowUp(effectiveRequest.conversation ?? [])
  ) {
    const mp = scraped.preview.marketplace;
    const targetUrl = scraped.preview.url ?? effectiveRequest.url ?? "";
    const clarificationQuestion = `Link ${mp} ini mengarah ke URL ID produk (${targetUrl}) tanpa nama produk di tautannya, dan halaman ${mp} memblokir pembacaan otomatis. Boleh paste judul produknya atau unggah screenshot halaman produknya supaya aku bisa analisis secara akurat?`;
    await onProgress?.({
      step: "needs_clarification",
      message: "Judul produk tidak bisa dibaca otomatis dari tautan marketplace ini...",
    });
    return {
      response: AnalyzeResponseSchema.parse({
        session_id: null,
        status: "needs_clarification",
        is_follow_up: false,
        answer: null,
        clarification_question: clarificationQuestion,
        missing_fields: [PRODUCT_NAME_FIELD],
        verdict: "yellow",
        headline: `Butuh judul atau screenshot produk ${mp} ini`,
        summary: clarificationQuestion,
        reasons: [
          `URL ${mp} yang sudah di-resolve tidak memuat nama produk di path-nya dan halaman memblokir pembacaan otomatis.`,
        ],
        evidence: [
          `URL hasil redirect: ${targetUrl}`,
          `Marketplace terdeteksi: ${mp}`,
        ],
        product: scraped.preview,
        alternatives: [],
        reviews_checked: false,
        analysis_mode: config.analysisMode,
      }),
      scraped,
      profile: addStatedFacts(statedProfile, null, effectiveRequest, baseProfile != null),
      specLookups: [],
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl: targetUrl || resolvedUrl,
    };
  }

  // The title only became known by reading the page.
  if (!knownTitle && scraped) understanding = await understand(scraped.preview.title);
  const effectiveProfile = addStatedFacts(
    statedProfile,
    understanding,
    effectiveRequest,
    baseProfile != null,
  );
  if (understanding?.clarification) {
    await onProgress?.({
      step: "needs_clarification",
      message: "Membutuhkan informasi tambahan dari pengguna...",
    });
    const product: ProductPreview = scraped?.preview ?? {
      title: knownTitle ?? understanding.product,
      price_idr: extractPriceIdr(productText ?? ""),
      marketplace: detectMarketplace(effectiveRequest.url),
      rating: null,
      review_count: null,
      url: effectiveRequest.url?.trim() || null,
      image_url: null,
    };
    return {
      response: buildClarificationResponse(
        understanding,
        understanding.clarification,
        product,
        effectiveProfile,
        config,
      ),
      scraped,
      profile: effectiveProfile,
      specLookups: [],
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl,
    };
  }
  const initialScrape = scraped ?? (await scrapePromise);

  if (!config.llmConfigured) {
    const mockRes = await runMockCompatibilityAnalysis(
      effectiveRequest,
      initialScrape,
      effectiveProfile,
      visionContext,
      config,
      onProgress,
    );
    return {
      response: mockRes.response,
      scraped: initialScrape,
      profile: effectiveProfile,
      specLookups: mockRes.specLookups,
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl,
    };
  }

  const captured: CapturedToolData = {
    scraped: initialScrape,
    specs: [],
    alternatives: [],
  };
  const isManualRawText = initialScrape.specs.data_source === "user_raw_text";

  try {
    await onProgress?.({
      step: "agent_start",
      message: `Memulai agen SiPasti (${config.activeLlmProvider})...`,
    });

    const model = resolveLanguageModel(config);
    const tools = buildAgentTools(config, captured, effectiveProfile.budget_idr, onProgress);

    const otherProducts = understanding?.other_products ?? [];
    if (understanding && otherProducts.length > 0) {
      await onProgress?.({
        step: "search_specs",
        tool: "search_specs",
        message: "Mengecek spesifikasi kedua produk...",
      });
      // A guessed name can be wrong, so the user's own spelling is searched too: the search engine
      // corrects typos, and the results decide which product was meant.
      const names = [
        understanding.product,
        ...otherProducts.flatMap((p) => (p.is_guess ? [p.mentioned, p.likely_name] : [p.likely_name])),
      ];
      const queries = new Set(names.map((name) => `${name} ${understanding.product_kind}`));
      const lookups = await Promise.all([...queries].map((query) => searchSpecs({ query }, config)));
      captured.specs.push(...lookups.map(({ query, specs, notes }) => ({ query, specs, notes })));
    }
    const comparisonText = otherProducts
      .map((p) =>
        p.is_guess
          ? `"${p.mentioned}" (ejaan user, kemungkinan salah ketik; DUGAAN awal: ${p.likely_name})`
          : p.likely_name,
      )
      .join("; ");

    const conversationText = (effectiveRequest.conversation ?? [])
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");

    const researchPrompt = [
      "Kumpulkan informasi referensi teknis yang dibutuhkan untuk mengevaluasi kecocokan produk berikut bagi pembeli di Indonesia.",
      "ATURAN KERAS ANTI-HALUSINASI:",
      "- Produk yang sedang dianalisis SUDAH TERKUNCI (LOCKED PRODUCT). JANGAN mengubah judul, harga, marketplace, URL, atau merek produk ini.",
      isManualRawText
        ? "- Produk ini berasal dari teks manual. Panggil `search_specs` untuk produk ini hanya kalau teksnya menyebut merek atau model yang jelas, dan untuk barang milik pengguna atau kebutuhan pemakaiannya. JANGAN mengklaim spesifikasi produk lain sebagai spesifikasi produk ini!"
        : "- Panggil `search_specs` untuk memverifikasi spesifikasi produk ini serta barang milik pengguna atau kebutuhan pemakaiannya, sesuai pertanyaannya.",
      comparisonText
        ? "- REFERENSI YANG SUDAH ADA memuat kedua produk yang dibandingkan; jangan mencarinya lagi kecuali ada fakta penting yang belum ada. Untuk `search_alternatives`, cari produk pembandingnya. Kalau nama pembandingnya masih DUGAAN, pakai produk di referensi yang ejaannya paling dekat dengan tulisan user."
        : "",
      "- Panggil `search_alternatives` dengan `max_price_idr` sesuai budget pengguna jika relevan.",
      "",
      `LOCKED PRODUCT: ${JSON.stringify(initialScrape.preview)}`,
      comparisonText ? `PRODUK PEMBANDING DARI USER: ${comparisonText}` : "",
      comparisonText ? `REFERENSI YANG SUDAH ADA: ${JSON.stringify(captured.specs)}` : "",
      `LOCKED PRODUCT DESCRIPTION: ${initialScrape.description.slice(0, 1200)}`,
      `LOCKED PRODUCT SPECS: ${JSON.stringify(initialScrape.specs)}`,
      `USER PROFILE: ${JSON.stringify(effectiveProfile)}`,
      `USER QUESTION: ${effectiveRequest.question ?? "(tidak ada)"}`,
      conversationText ? `CONVERSATION HISTORY:\n${conversationText}` : "",
      visionContext ? `VISION EXTRACTION: ${JSON.stringify(visionContext)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    let agentNotes = "";
    try {
      const researchResult = await generateText({
        model,
        system:
          "You are SiPasti, an Indonesian pre-purchase research agent. Use the tools to verify the facts the user's question depends on and to search real Indonesian marketplace alternatives within budget, without inventing facts about the locked product.",
        messages: [{ role: "user", content: researchPrompt }],
        tools,
        stopWhen: stepCountIs(4),
        onStepFinish: async (stepResult) => {
          if (stepResult.toolCalls.length > 0) {
            const names = stepResult.toolCalls.map((c) => c.toolName).join(", ");
            await onProgress?.({
              step: "agent_step",
              message: `Agen menyelesaikan langkah tool: ${names}`,
            });
          }
        },
      });
      agentNotes = stripThinkingTags(researchResult.text);
    } catch (toolError) {
      const msg = toolError instanceof Error ? toolError.message : String(toolError);
      console.warn(`[SiPasti] Tool-calling phase failed (${msg}); continuing with deterministic helpers.`);
    }

    // Backfill device spec lookup if agent skipped tools
    if (captured.specs.length === 0) {
      const specQuery = isManualRawText && effectiveProfile.devices.length > 0
        ? effectiveProfile.devices.join(" ")
        : initialScrape.preview.title;
      const specLookup = await searchSpecs({ query: specQuery }, config);
      captured.specs.push({
        query: specLookup.query,
        specs: specLookup.specs,
        notes: specLookup.notes,
      });
    }

    // Backfill alternatives strictly within budget if not yet searched
    if (captured.alternatives.length === 0) {
      const compared = otherProducts[0];
      captured.alternatives = await searchAlternatives(
        {
          query:
            understanding && compared
              ? `${compared.is_guess ? compared.mentioned : compared.likely_name} ${understanding.product_kind}`
              : initialScrape.preview.title,
          maxPriceIdr: effectiveProfile.budget_idr,
          marketplace: initialScrape.preview.marketplace,
          excludeProduct: initialScrape.preview,
        },
        config,
      );
    }

    const verifiedAlternatives = filterMarketplaceAlternatives(captured.alternatives, {
      maxPriceIdr: effectiveProfile.budget_idr,
      excludeProduct: initialScrape.preview,
    });

    await onProgress?.({
      step: "synthesize",
      message: `Menyusun verdict akhir (${config.activeLlmProvider})...`,
    });

    const synthesisPrompt = [
      "Susun verdict kecocokan pembelian dalam bahasa Indonesia yang jujur, ringkas, dan berbasis fakta.",
      "ATURAN KETAT:",
      "1. DILARANG mengarang spesifikasi. Klaim tentang LOCKED PRODUCT harus tertulis di LOCKED PRODUCT DESCRIPTION atau di REFERENCE SPECS yang jelas membahas produk yang sama persis. Jika info tertentu tidak tercantum, katakan terus terang belum tercantum.",
      `2. reviews_checked = ${String(initialScrape.reviews_checked)}. ${initialScrape.reviews_checked ? "" : "Ulasan pembeli TIDAK tersedia dan TIDAK dibaca — DILARANG mengklaim telah membaca ulasan/review pembeli."}`,
      "3. Untuk `alternatives`, HANYA boleh memilih URL yang persis ada di daftar VERIFIED ALTERNATIVES di bawah (dengan reason bahasa Indonesia yang singkat). Jika VERIFIED ALTERNATIVES kosong `[]` atau verdict 'green', kembalikan `alternatives: []`.",
      "4. DILARANG mengembalikan teks placeholder seperti 'Memuat...' atau field kosong.",
      "5. Format wajib: `verdict` ('green'|'yellow'|'red'), `headline` (1 kalimat, maksimal 15 kata, langsung menjawab USER QUESTION), `summary` (2-3 kalimat pendek), `reasons` (WAJIB 2-4 poin array string), `evidence` (WAJIB 2-4 fakta array string dari data produk/referensi), `alternatives` (hanya URL dari VERIFIED ALTERNATIVES atau []).",
      "6. Pakai bahasa Indonesia santai dengan 'aku' dan 'kamu', bukan 'saya' dan 'Anda'. Jangan menyebut nama internal seperti LOCKED PRODUCT atau REFERENCE SPECS.",
      comparisonText
        ? `7. User membandingkan LOCKED PRODUCT dengan: ${comparisonText}. Bandingkan keduanya memakai REFERENCE SPECS dan sebut pilihanmu di headline. Verdict: 'green' atau 'red' (LOCKED PRODUCT atau pembandingnya jelas lebih pas) hanya kalau referensinya mendukung untuk kebutuhan yang disebut user; selain itu 'yellow' (setara, tergantung kebutuhan, atau datanya kurang). Headline harus searah dengan verdict: kalau 'yellow', sebut siapa cocok untuk kebutuhan apa, bukan satu pemenang mutlak. Kalau data salah satu tidak ditemukan, katakan.`
        : "",
      otherProducts.some((p) => p.is_guess)
        ? "8. Nama pembanding yang bertanda DUGAAN belum pasti dan dugaan awalnya bisa salah. Pilih satu produk yang benar-benar muncul di REFERENCE SPECS, sejenis, dan ejaannya (termasuk nomor serinya) paling dekat dengan tulisan user; jangan bahas kandidat lain. Buka `summary` dengan menyebut tulisan asli user dan produk yang kamu kira dimaksud, misalnya: 'Aku anggap \"<tulisan user>\" itu <produk>, koreksi ya kalau salah.'"
        : "",
      "",
      `LOCKED PRODUCT: ${JSON.stringify(initialScrape.preview)}`,
      `LOCKED PRODUCT DESCRIPTION: ${initialScrape.description.slice(0, 1500)}`,
      `LOCKED PRODUCT SPECS: ${JSON.stringify(initialScrape.specs)}`,
      `REFERENCE SPECS (referensi web terpisah, lihat query-nya untuk tahu produk mana): ${JSON.stringify(captured.specs)}`,
      `VERIFIED ALTERNATIVES (sudah difilter PDP marketplace ID + harga + budget): ${JSON.stringify(verifiedAlternatives)}`,
      `USER PROFILE: ${JSON.stringify(effectiveProfile)}`,
      `USER QUESTION: ${effectiveRequest.question ?? "(tidak ada)"}`,
      conversationText ? `CONVERSATION HISTORY:\n${conversationText}` : "",
      visionContext ? `VISION EXTRACTION: ${JSON.stringify(visionContext)}` : "",
      agentNotes ? `AGENT RESEARCH NOTES: ${agentNotes.slice(0, 1400)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    let synthesized: Record<string, unknown>;
    try {
      const structured = await generateText({
        model,
        system:
          "You are SiPasti, an honest Indonesian pre-purchase compatibility assistant. Never fabricate specs not in the locked product text, never claim reviews were read when reviews_checked is false, and only pick alternatives from VERIFIED ALTERNATIVES.",
        messages: [{ role: "user", content: synthesisPrompt }],
        temperature: SYNTHESIS_TEMPERATURE,
        output: Output.object({ schema: VerdictSynthesisSchema }),
      });
      synthesized = structured.output as unknown as Record<string, unknown>;
    } catch (structuredError) {
      const msg = structuredError instanceof Error ? structuredError.message : String(structuredError);
      console.warn(`[SiPasti] Structured synthesis failed (${msg}); retrying plain JSON.`);

      const plainResult = await generateText({
        model,
        system:
          "You are SiPasti, an honest Indonesian pre-purchase compatibility assistant. Return ONLY raw JSON without markdown fences or <think> tags.",
        messages: [
          {
            role: "user",
            content: `${synthesisPrompt}\n\nReturn ONLY a valid JSON object: {"verdict":"green"|"yellow"|"red","headline":"string","summary":"string","reasons":["string"],"evidence":["string"],"alternatives":[{"url":"string","reason":"string"}]}`,
          },
        ],
        temperature: SYNTHESIS_TEMPERATURE,
      });
      const extracted = extractJsonObject(plainResult.text);
      if (typeof extracted !== "object" || extracted === null) {
        throw new Error("Plain-text JSON synthesis response is not an object.");
      }
      synthesized = extracted as Record<string, unknown>;
    }

    await onProgress?.({
      step: "finalize",
      message: "Menyusun hasil akhir analisis...",
    });

    const response = normalizeAndValidateAnalysis(
      synthesized,
      initialScrape.preview,
      verifiedAlternatives,
      {
        maxPriceIdr: effectiveProfile.budget_idr,
        reviewsChecked: initialScrape.reviews_checked,
      },
    );

    return {
      response,
      scraped: initialScrape,
      profile: effectiveProfile,
      specLookups: captured.specs,
      agentNotes,
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[SiPasti] Live compatibility analysis failed: ${msg}`);
    if (!config.allowMockFallback) {
      throw error;
    }
    await onProgress?.({
      step: "fallback",
      message: "Analisis terputus, menyiapkan hasil sementara...",
    });
    return {
      response: buildUnfinishedVerdict(initialScrape),
      scraped: initialScrape,
      profile: effectiveProfile,
      specLookups: captured.specs,
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl,
    };
  }
}

function followUpNeedsAlternatives(question: string): boolean {
  const lowered = question.toLowerCase();
  return [
    "lebih murah",
    "alternatif",
    "opsi lain",
    "rekomendasi lain",
    "pengganti",
    "cheaper",
    "yang lain",
    "dibawah",
    "di bawah",
    "under ",
    "budget lain",
    "bandingin sama yang lain",
  ].some((kw) => lowered.includes(kw));
}

async function runFollowUpOnSession(
  session: SessionRecord,
  question: string,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<{ answer: string; alternatives: AlternativeProduct[] }> {
  const locked = session.locked_product;
  let alternatives = filterMarketplaceAlternatives(session.alternatives, {
    maxPriceIdr: session.profile.budget_idr,
    excludeProduct: locked,
  });

  const askedForAlternatives = followUpNeedsAlternatives(question);
  if (askedForAlternatives) {
    await onProgress?.({
      step: "search_alternatives",
      tool: "search_alternatives",
      message: "Mencari alternatif produk marketplace Indonesia...",
    });
    const mentionedPrice = extractPriceIdr(question);
    const wantsCheaper = /lebih murah|cheaper/i.test(question);
    let maxPrice = mentionedPrice ?? session.profile.budget_idr ?? null;
    if (wantsCheaper && locked.price_idr != null && locked.price_idr > 1_000) {
      const strictlyCheaper = locked.price_idr - 1;
      maxPrice = maxPrice != null ? Math.min(maxPrice, strictlyCheaper) : strictlyCheaper;
    }

    alternatives = await searchAlternatives(
      {
        query: locked.title,
        maxPriceIdr: maxPrice,
        marketplace: locked.marketplace,
        excludeProduct: locked,
      },
      config,
    );
  }

  await onProgress?.({
    step: "follow_up",
    message: "Menjawab pertanyaan lanjutan dari konteks produk tersimpan...",
  });

  if (!config.llmConfigured) {
    const q = question.toLowerCase();
    if (askedForAlternatives) {
      const answer =
        alternatives.length > 0
          ? `Untuk alternatif yang lebih sesuai dari ${locked.title}, opsi terverifikasi yang tersedia: ${alternatives.map((a) => `${a.title} (${formatIdr(a.price_idr)} di ${a.marketplace})`).join("; ")}.`
          : `Saat ini belum ditemukan alternatif produk dengan halaman resmi dan harga terverifikasi di bawah batas tersebut untuk ${locked.title}.`;
      return { answer, alternatives };
    }
    if (q.includes("garansi")) {
      const hasWarrantyText = /garansi|warranty/i.test(session.product_specs.description);
      const answer = hasWarrantyText
        ? `Berdasarkan data produk ${locked.title}, informasi garansi yang tercantum ada pada deskripsi produk tersimpan.`
        : `Informasi garansi tidak tercantum pada deskripsi produk "${locked.title}" yang tersimpan. Sebaiknya tanyakan langsung ke penjual mengenai durasi dan syarat klaim garansinya sebelum checkout.`;
      return { answer, alternatives };
    }
    const answer = `Mengacu pada produk terkunci "${locked.title}" (${formatIdr(locked.price_idr)}), ${session.verdict?.summary ?? "produk ini sudah dianalisis terhadap profil kamu."}`;
    return { answer, alternatives };
  }

  const historyText = session.messages
    .slice(-10)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  const prompt = [
    "Jawab pertanyaan lanjutan user dalam bahasa Indonesia yang natural, singkat (2-4 kalimat), dan jelas tentang LOCKED PRODUCT berikut.",
    "ATURAN KETAT:",
    "1. JANGAN mengganti ke produk/merek lain sebagai produk utama — produk yang sedang dibahas TETAP LOCKED PRODUCT di bawah. Produk pembanding yang sudah disebut user di RECENT CHAT boleh dibahas, hanya dengan fakta dari STORED VERDICT atau STORED RESEARCH NOTES.",
    "2. Jika informasi yang ditanyakan (misalnya garansi, isi kabel dalam paket, fitur tertentu) TIDAK tertulis di LOCKED PRODUCT DESCRIPTION atau STORED CONTEXT, katakan TERUS TERANG bahwa informasi tersebut tidak tercantum di data produk dan sarankan menanyakan langsung ke penjual. DILARANG mengarang!",
    `3. reviews_checked = ${String(session.research_notes.reviews_checked)}. ${session.research_notes.reviews_checked ? "" : "Jangan pernah mengklaim telah membaca ulasan pembeli."}`,
    askedForAlternatives
      ? alternatives.length > 0
        ? `4. User menanyakan alternatif/lebih murah. Sebutkan HANYA alternatif dari VERIFIED ALTERNATIVES di bawah beserta harga persisnya.`
        : "4. User menanyakan alternatif/lebih murah, tetapi VERIFIED ALTERNATIVES kosong karena tidak ditemukan halaman produk marketplace Indonesia dengan harga terverifikasi yang memenuhi syarat. Katakan hal ini secara jujur."
      : "",
    "",
    `LOCKED PRODUCT: ${JSON.stringify(locked)}`,
    `LOCKED PRODUCT DESCRIPTION: ${session.product_specs.description.slice(0, 1500)}`,
    `LOCKED PRODUCT SPECS: ${JSON.stringify(session.product_specs.specs)}`,
    `STORED VERDICT: ${JSON.stringify(session.verdict)}`,
    `STORED RESEARCH NOTES: ${JSON.stringify(session.research_notes)}`,
    `USER PROFILE: ${JSON.stringify(session.profile)}`,
    `VERIFIED ALTERNATIVES: ${JSON.stringify(alternatives)}`,
    visionContext ? `NEW PHOTO EXTRACTED: ${JSON.stringify(visionContext)}` : "",
    historyText ? `RECENT CHAT:\n${historyText}` : "",
    `FOLLOW-UP QUESTION: ${question}`,
  ]
    .filter(Boolean)
    .join("\n");

  const model = resolveLanguageModel(config);
  const res = await generateText({
    model,
    system:
      "You are SiPasti, a grounded Indonesian shopping assistant answering a follow-up question about the locked product in this chat session. Never hallucinate missing specs or switch the locked product.",
    messages: [{ role: "user", content: prompt }],
  });

  const answer = stripThinkingTags(res.text).trim();
  if (answer.length < 5) {
    throw new Error("Follow-up LLM returned empty answer.");
  }

  return { answer, alternatives };
}

async function isDifferentProductRequest(
  request: AnalyzeRequest,
  session: SessionRecord,
): Promise<boolean> {
  if (request.url && request.url.trim().length > 0) {
    let incomingUrl = request.url.trim();
    if (isShortlinkUrl(incomingUrl)) {
      const resolved = await resolveProductUrl(incomingUrl);
      incomingUrl = resolved.resolvedUrl;
    } else {
      incomingUrl = cleanTrackingParams(incomingUrl);
    }
    if (!session.product_url) return true;
    return cleanTrackingParams(incomingUrl) !== cleanTrackingParams(session.product_url);
  }

  // On an already-complete session, a brand-new pasted raw_text (different from stored raw_text) means a new product
  if (
    session.status === "complete" &&
    request.raw_text &&
    request.raw_text.trim().length > 0 &&
    request.raw_text.trim() !== (session.raw_text ?? "").trim()
  ) {
    return true;
  }

  return false;
}

function buildInitialUserMessage(request: AnalyzeRequest): string {
  const parts: string[] = [];
  if (request.url) parts.push(`URL: ${request.url.trim()}`);
  if (request.raw_text) parts.push(`Produk: ${request.raw_text.trim()}`);
  if (request.question) parts.push(`Pertanyaan: ${request.question.trim()}`);
  if (request.image_base64) parts.push("(melampirkan foto)");
  return parts.join("\n") || "Analisis produk";
}

function toStoredVerdict(response: AnalyzeResponse): StoredVerdict {
  return {
    verdict: response.verdict,
    headline: response.headline,
    summary: response.summary,
    reasons: response.reasons,
    evidence: response.evidence,
    analysis_mode: response.analysis_mode,
    reviews_checked: response.reviews_checked,
  };
}

/**
 * Main entrypoint for /api/v1/analyze and /api/v1/analyze/stream.
 * Supports stateful PostgreSQL sessions (when sessionStore is available) and
 * stateless fallback on initial requests when DB is unavailable.
 */
export async function runCompatibilityAgent(
  request: AnalyzeRequest,
  config: AppConfig,
  onProgress?: ProgressCallback,
  sessionStore?: SessionStore | null,
): Promise<AnalyzeResponse> {
  const requestedSessionId = request.session_id?.trim() || null;

  // Case A: Client passed session_id -> require DB and continue (or start new session if different product)
  if (requestedSessionId) {
    if (!sessionStore || !sessionStore.configured) {
      throw new DatabaseUnavailableError("Session storage is not configured.");
    }

    // Serialize concurrent requests on the same session_id so ZERO messages are lost!
    return sessionStore.withSessionLock(requestedSessionId, async () => {
      const existing = await sessionStore.getSession(requestedSessionId);
      if (!existing) {
        throw new SessionNotFoundError(requestedSessionId);
      }

      // If the user submitted a different product URL/raw_text, start a new session cleanly
      if (await isDifferentProductRequest(request, existing)) {
        return startNewSession(request, config, sessionStore, onProgress);
      }

      const userReply =
        request.question?.trim() ||
        request.raw_text?.trim() ||
        (request.image_base64 ? "(mengunggah foto)" : "");

      // Subcase A1: Answering a clarification on this session
      if (existing.status === "needs_clarification") {
        const wasUnresolvedProduct = existing.missing_fields.includes(PRODUCT_NAME_FIELD);

        const updatedConversation: ConversationMessage[] = [
          ...existing.messages,
          ...(userReply ? [{ role: "user" as const, content: userReply }] : []),
        ];

        // If user was answering an unresolved Shopee/marketplace product link with a title,
        // pass that title as raw_text alongside the resolved marketplace URL!
        const nextRawText = wasUnresolvedProduct
          ? request.raw_text?.trim() || request.question?.trim() || existing.raw_text
          : existing.raw_text ?? request.raw_text ?? null;

        const nextQuestion =
          existing.messages.find((m) => m.role === "user")?.content ?? request.question ?? null;

        const mergedRequest: AnalyzeRequest = {
          url: existing.product_url,
          raw_text: nextRawText,
          profile: request.profile ?? existing.profile,
          question: nextQuestion,
          image_base64: request.image_base64 ?? null,
          conversation: updatedConversation,
        };

        // Asked at most once per product: only a reply that first told us what the product is
        // may still get a question about the user.
        const bundle = await runCoreAnalysis(
          mergedRequest,
          config,
          existing.profile,
          onProgress,
          wasUnresolvedProduct,
        );
        const assistantContent =
          bundle.response.status === "needs_clarification"
            ? (bundle.response.clarification_question ?? bundle.response.summary)
            : bundle.response.summary;

        await sessionStore.updateSession(requestedSessionId, {
          status: bundle.response.status,
          product_url: bundle.resolvedUrl ?? existing.product_url,
          raw_text: nextRawText,
          locked_product: bundle.response.product,
          product_specs: bundle.scraped
            ? {
                description: bundle.scraped.description,
                specs: bundle.scraped.specs,
                scrape_mode: bundle.scraped.scrape_mode,
                unresolved_product: bundle.scraped.unresolved_product,
              }
            : existing.product_specs,
          research_notes: {
            spec_lookups: bundle.specLookups,
            agent_notes: bundle.agentNotes,
            vision_summary: bundle.visionSummary ?? existing.research_notes.vision_summary ?? null,
            reviews_checked: bundle.response.reviews_checked,
          },
          verdict: bundle.response.status === "complete" ? toStoredVerdict(bundle.response) : null,
          alternatives: bundle.response.alternatives,
          profile: bundle.profile,
          clarification_question: bundle.response.clarification_question,
          missing_fields: bundle.response.missing_fields,
          append_messages: [
            ...(userReply ? [{ role: "user" as const, content: userReply }] : []),
            { role: "assistant" as const, content: assistantContent },
          ],
        });

        return {
          ...bundle.response,
          session_id: requestedSessionId,
        };
      }

      // Subcase A2: Fast follow-up on an already-complete session (locked product!)
      let visionContext: VisionExtractionResult | null = null;
      if (request.image_base64 && request.image_base64.trim().length > 0) {
        await onProgress?.({
          step: "vision_extract",
          message: "Mengidentifikasi perangkat/gambar dari foto...",
        });
        visionContext = await extractContextFromImage(request.image_base64, config);
      }

      const { answer, alternatives } = await runFollowUpOnSession(
        existing,
        userReply || "Bisa jelaskan lebih lanjut soal produk ini?",
        visionContext,
        config,
        onProgress,
      );

      await sessionStore.updateSession(requestedSessionId, {
        status: "complete",
        alternatives,
        append_messages: [
          ...(userReply ? [{ role: "user" as const, content: userReply }] : []),
          { role: "assistant" as const, content: answer },
        ],
      });

      const storedVerdict = existing.verdict;
      return AnalyzeResponseSchema.parse({
        session_id: requestedSessionId,
        status: "complete",
        is_follow_up: true,
        answer,
        clarification_question: null,
        missing_fields: [],
        verdict: storedVerdict?.verdict ?? "yellow",
        headline: storedVerdict?.headline ?? existing.locked_product.title,
        summary: answer,
        reasons: storedVerdict?.reasons ?? [],
        evidence: storedVerdict?.evidence ?? [],
        // 100% locked product from DB!
        product: existing.locked_product,
        alternatives,
        reviews_checked: existing.research_notes.reviews_checked,
        analysis_mode: config.analysisMode,
      });
    });
  }

  // Case B: New analysis without session_id (backward compatible + persists new session when DB is up)
  return startNewSession(request, config, sessionStore ?? null, onProgress);
}

async function startNewSession(
  request: AnalyzeRequest,
  config: AppConfig,
  sessionStore: SessionStore | null,
  onProgress?: ProgressCallback,
): Promise<AnalyzeResponse> {
  const bundle = await runCoreAnalysis(request, config, null, onProgress);

  let sessionId: string | null = null;
  if (sessionStore && sessionStore.configured) {
    const initialMessages: ConversationMessage[] = [
      ...(request.conversation ?? []),
      { role: "user", content: buildInitialUserMessage(request) },
      {
        role: "assistant",
        content:
          bundle.response.status === "needs_clarification"
            ? (bundle.response.clarification_question ?? bundle.response.summary)
            : bundle.response.summary,
      },
    ];

    sessionId = await sessionStore.createSession({
      status: bundle.response.status,
      product_url: bundle.resolvedUrl,
      raw_text: request.raw_text?.trim() || null,
      locked_product: bundle.response.product,
      product_specs: bundle.scraped
        ? {
            description: bundle.scraped.description,
            specs: bundle.scraped.specs,
            scrape_mode: bundle.scraped.scrape_mode,
            unresolved_product: bundle.scraped.unresolved_product,
          }
        : {
            description: request.raw_text?.trim() || bundle.response.product.title,
            specs: {},
            scrape_mode: config.tavilyConfigured ? "live" : "mock",
          },
      research_notes: {
        spec_lookups: bundle.specLookups,
        agent_notes: bundle.agentNotes,
        vision_summary: bundle.visionSummary ?? null,
        reviews_checked: bundle.response.reviews_checked,
      },
      verdict: bundle.response.status === "complete" ? toStoredVerdict(bundle.response) : null,
      alternatives: bundle.response.alternatives,
      profile: bundle.profile,
      clarification_question: bundle.response.clarification_question,
      missing_fields: bundle.response.missing_fields,
      initial_messages: initialMessages,
    });
  }

  return {
    ...bundle.response,
    session_id: sessionId,
  };
}

function mockIdentifyDevice(
  file: { filename: string; contentType: string; data: Uint8Array },
  visionError?: string,
): IdentifyDeviceResponse {
  const lowered = file.filename.toLowerCase();
  const sizeKb = Math.max(1, Math.round(file.data.byteLength / 1024));
  const extraSpecs: Record<string, string> = visionError ? { vision_error: visionError } : {};

  if (lowered.includes("macbook") || lowered.includes("mac")) {
    return {
      device_name: "Apple MacBook Pro 14-inch (M3)",
      category: "Laptop",
      specs: {
        charging_input: "USB-C PD 67W–96W / MagSafe 3",
        screen_size: "14.2 inch",
        recommended_charger: "65W (single) / 100W (multi-device)",
        file_info: `${file.filename} (${sizeKb} KB)`,
        ...extraSpecs,
      },
      analysis_mode: "mock",
    };
  }

  if (lowered.includes("iphone")) {
    return {
      device_name: "Apple iPhone 15 Pro",
      category: "Smartphone",
      specs: {
        charging_input: "USB-C PD up to 27W",
        port: "USB-C",
        recommended_charger: "30W USB-C PD",
        file_info: `${file.filename} (${sizeKb} KB)`,
        ...extraSpecs,
      },
      analysis_mode: "mock",
    };
  }

  if (lowered.includes("thinkpad") || lowered.includes("laptop")) {
    return {
      device_name: "Lenovo ThinkPad X1 Carbon Gen 11",
      category: "Laptop",
      specs: {
        charging_input: "USB-C PD 65W",
        screen_size: "14 inch",
        recommended_charger: "65W USB-C PD",
        file_info: `${file.filename} (${sizeKb} KB)`,
        ...extraSpecs,
      },
      analysis_mode: "mock",
    };
  }

  if (lowered.includes("galaxy") || lowered.includes("samsung") || lowered.includes("s24")) {
    return {
      device_name: "Samsung Galaxy S24 Ultra",
      category: "Smartphone",
      specs: {
        charging_input: "USB-C PD PPS 45W Super Fast Charging 2.0",
        port: "USB-C",
        recommended_charger: "45W PPS USB-C",
        file_info: `${file.filename} (${sizeKb} KB)`,
        ...extraSpecs,
      },
      analysis_mode: "mock",
    };
  }

  return {
    device_name: "Portable USB-C Device (Mock Vision)",
    category: "Electronics",
    specs: {
      charging_input: "USB-C PD 20W–65W",
      content_type: file.contentType || "application/octet-stream",
      file_info: `${file.filename} (${sizeKb} KB)`,
      note: "Set VISION_PROVIDER/LLM API key in .env for live device identification.",
      ...extraSpecs,
    },
    analysis_mode: "mock",
  };
}

export async function identifyDeviceFromUpload(
  file: { filename: string; contentType: string; data: Uint8Array },
  config: AppConfig,
): Promise<IdentifyDeviceResponse> {
  if (!config.visionConfigured) {
    return mockIdentifyDevice(file);
  }

  const dataUrl = toImageDataUrl({ data: file.data, contentType: file.contentType });
  const model = resolveVisionModel(config);
  const system =
    "You are SiPasti Vision. Read the uploaded device photo or label carefully (model name, brand, input voltage, amperage, wattage, ports, or size specs) and extract accurate structured JSON using ASCII characters for numbers and units.";
  const promptText =
    "Identify the device from this image. Read any visible text such as model name, generation, and electrical input rating (voltage, current, wattage). Return device_name, category (e.g. Laptop, Smartphone, Charger, Tablet, Automotive, Other), specs (include input_voltage like '20V', input_current like '3.25A', wattage_w like '65W', recommended_charger if visible), and analysis_mode='live'.";

  try {
    try {
      const result = await generateText({
        model,
        system,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: promptText },
              { type: "image", image: dataUrl },
            ],
          },
        ],
        output: Output.object({
          schema: IdentifyDeviceResponseSchema,
        }),
      });
      const validated = IdentifyDeviceResponseSchema.parse({
        ...result.output,
        specs: normalizeDeviceSpecs(result.output.specs ?? {}),
        analysis_mode: "live",
      });
      if (!validated.device_name.trim() || Object.keys(validated.specs).length === 0) {
        throw new Error("Vision model returned empty device_name or empty specs.");
      }
      return validated;
    } catch {
      const textResult = await generateText({
        model,
        system,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `${promptText} Return ONLY a raw JSON object matching {"device_name":"string","category":"string","specs":{"key":"value"},"analysis_mode":"live"}.`,
              },
              { type: "image", image: dataUrl },
            ],
          },
        ],
      });
      const extracted = extractJsonObject(textResult.text);
      if (typeof extracted !== "object" || extracted === null) {
        throw new Error("Parsed device JSON response is not an object.");
      }
      const obj = extracted as Record<string, unknown>;
      const rawSpecs =
        obj.specs && typeof obj.specs === "object"
          ? (obj.specs as Record<string, string>)
          : {};
      const validated = IdentifyDeviceResponseSchema.parse({
        ...obj,
        specs: normalizeDeviceSpecs(rawSpecs),
        analysis_mode: "live",
      });
      if (!validated.device_name.trim()) {
        throw new Error("Vision model returned empty device_name.");
      }
      return validated;
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(
      `[SiPasti] Live identify-device vision failed (provider=${config.activeVisionProvider}, model=${config.visionModel}): ${msg}`,
    );
    if (!config.allowMockFallback) {
      throw new Error(`Vision identification failed (${config.visionModel}): ${msg}`);
    }
    return mockIdentifyDevice(file, msg);
  }
}
