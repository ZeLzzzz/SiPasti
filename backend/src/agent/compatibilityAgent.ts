import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { Output, generateText, stepCountIs, type LanguageModel } from "ai";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import {
  DatabaseUnavailableError,
  type ResearchLookup,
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
  type PreviewRequest,
  type ProductPreview,
  type UserProfile,
} from "../schemas.js";
import {
  cleanTrackingParams,
  detectMarketplace,
  extractPriceIdr,
  extractRawTextTitle,
  extractUrls,
  findMarketplaceLink,
  lastingImageUrl,
  filterMarketplaceAlternatives,
  guessMockCategory,
  isShortlinkUrl,
  resolveProductUrl,
  scrapeProduct,
  searchAlternatives,
  searchSpecs,
  slugToTitle,
  useSeenPrice,
  type ScrapedProductData,
} from "../services/webData.js";
import {
  isSearchPaused,
  readFindings,
  saveFindings,
  withCreditLog,
} from "../services/tavily.js";
import { runFollowUp } from "./followUp.js";
import { extractJsonObject, stripThinkingTags } from "./modelOutput.js";
import {
  ANSWER_STYLE,
  ALTERNATIVES_SPEC,
  SEARCH_UNAVAILABLE_NOTE,
  SUGGESTIONS_SPEC,
  MAX_DESCRIPTION_CHARS,
  VERDICT_SPEC,
  asData,
  cleanSuggestions,
  createResearchTools,
  pickAlternatives,
  type ProgressCallback,
  type ResearchState,
} from "./research.js";
import {
  PRODUCT_NAME_FIELD,
  UNKNOWN_PRODUCT,
  understandRequest,
  wantsNewCheck,
  type RequestUnderstanding,
} from "./understanding.js";

/** The first analysis may research longer than a follow-up. */
const FIRST_RESEARCH_MS = 20_000;
/** A model call that never answers must not hold the request (and the session lock) open. */
const RESEARCH_CALL_MS = 28_000;
const SYNTHESIS_CALL_MS = 25_000;
const VISION_CALL_MS = 30_000;
/** Older findings are dropped first, to keep follow-up prompts short. */
const MAX_STORED_LOOKUPS = 12;

export class SessionNotFoundError extends Error {
  constructor(sessionId: string) {
    super(`Session '${sessionId}' was not found or has expired.`);
    this.name = "SessionNotFoundError";
  }
}

interface VisionExtractionResult {
  summary: string;
  device_name: string | null;
  /** Name of an item for sale, when the photo shows its shop page or packaging. */
  product_title?: string | null;
  category: string | null;
  specs: Record<string, string>;
  analysis_mode: "live" | "mock";
  error?: string;
}

const VisionContextSchema = z.object({
  summary: z.string(),
  device_name: z.string().nullable().optional().default(null),
  product_title: z.string().trim().min(4).nullable().catch(null).default(null),
  category: z.string().nullable().optional().default(null),
  specs: z.record(z.string(), z.string()).optional().default({}),
});

/** Where a price was read from the product's own page. */
const PAGE_SOURCES = new Set(["shop_page", "tavily_extract", "apify", "brightdata_web_unlocker"]);

/** Low, so the same product and question do not flip verdicts between runs. */
const SYNTHESIS_TEMPERATURE = 0.2;

const VerdictSynthesisSchema = z.object({
  verdict: z.enum(["green", "yellow", "red"]),
  verdict_label: z.string(),
  headline: z.string(),
  summary: z.string(),
  reasons: z.array(z.string()),
  evidence: z.array(z.string()),
  alternatives: z.array(z.object({ url: z.string(), solves: z.boolean(), reason: z.string() })),
  suggestions: z.array(z.string()),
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
  const parsed = AnalyzeResponseSchema.parse({
    session_id: options.sessionId ?? null,
    status: "complete",
    is_follow_up: false,
    answer: null,
    clarification_question: null,
    missing_fields: [],
    verdict: raw.verdict,
    verdict_label:
      typeof raw.verdict_label === "string" ? raw.verdict_label.trim().slice(0, 40) || null : null,
    headline: raw.headline,
    summary: raw.summary,
    reasons: raw.reasons ?? [],
    evidence: raw.evidence ?? [],
    // LOCKED IN CODE: model and web search results can NEVER mutate lockedProduct
    product: lockedProduct,
    alternatives: pickAlternatives(raw.alternatives, verifiedAlternatives, {
      maxPriceIdr: options.maxPriceIdr,
      lockedProduct,
    }),
    suggestions: cleanSuggestions(raw.suggestions),
    reviews_checked: Boolean(options.reviewsChecked),
    analysis_mode: "live",
  });

  const headline = parsed.headline.trim();
  const summary = parsed.summary.trim();
  if (headline.length < 5 || PLACEHOLDER_HEADLINE_RE.test(headline) || summary.length < 5) {
    throw new Error(
      `Model returned incomplete or placeholder analysis (headline="${headline.slice(0, 60)}", summaryLen=${summary.length}).`,
    );
  }

  return {
    ...parsed,
    headline,
    summary,
    reasons: parsed.reasons.map((r) => r.trim()).filter(Boolean),
    evidence: parsed.evidence.map((e) => e.trim()).filter(Boolean),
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

/** Whether every word of a name the model reports really occurs in what the user wrote. */
function isWrittenIn(name: string, texts: string[]): boolean {
  const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const written = new Set(texts.flatMap(wordsOf));
  return wordsOf(name).every((word) => written.has(word));
}

/** Whether the texts contain this amount, however it is written (565.000, 565rb, 1,2 juta). */
function hasPrice(value: number, texts: string[]): boolean {
  const significant = (digits: string) => digits.replace(/\D/g, "").replace(/0+$/, "");
  return texts
    .flatMap((text) => text.match(/\d[\d.,]*/g) ?? [])
    .some((n) => significant(n) === significant(String(value)));
}

/**
 * Keeps the price from the user's text next to the page's own. It goes into the description, so
 * the first answer and every follow-up see both.
 */
function noteSeenPrice(scraped: ScrapedProductData, seenPrice: number | null): void {
  if (seenPrice == null) return;
  const { preview } = scraped;
  useSeenPrice(preview, seenPrice);
  const fromPage = PAGE_SOURCES.has(scraped.specs.data_source ?? "") ? preview.price_idr : null;
  preview.price_idr = fromPage ?? seenPrice;
  if (preview.url) {
    scraped.description = `[Harga di teks dari user: ${formatIdr(seenPrice)}, bisa termasuk diskon khusus akunnya. Harga di halaman toko: ${fromPage == null ? "tidak terbaca" : formatIdr(fromPage)}.]\n${scraped.description}`;
  }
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
    'Read this image carefully (device label, wattage/voltage input, product specs, or clothing size chart) and return JSON: {"summary":"concise Indonesian summary of everything visible","device_name":"string or null","product_title":"string or null","category":"Laptop|Smartphone|Charger|Apparel|SizeChart|Other|null","specs":{"key":"value"}}. product_title: only when the photo is a shop page, listing or packaging of an item for sale, its name copied exactly as written; null for a label on a device someone owns, a size chart, or when no name is readable.';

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
        abortSignal: AbortSignal.timeout(VISION_CALL_MS),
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
        abortSignal: AbortSignal.timeout(VISION_CALL_MS),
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

async function runMockCompatibilityAnalysis(
  request: AnalyzeRequest,
  scraped: ScrapedProductData,
  effectiveProfile: UserProfile,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<{
  response: AnalyzeResponse;
  specLookups: ResearchLookup[];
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
): Promise<z.input<typeof AnalyzeResponseSchema>> {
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
  specLookups: ResearchLookup[];
  agentNotes?: string;
  visionSummary?: string | null;
  resolvedUrl: string | null;
}

/** Reads the second product of a comparison. Its name, too, must come from somewhere real. */
async function readCompared(
  request: PreviewRequest,
  config: AppConfig,
): Promise<ScrapedProductData> {
  const rawText = request.raw_text ?? null;
  const url = request.url ?? findMarketplaceLink(rawText ?? "");
  const nameFromUser = async () => {
    if (!rawText || !config.llmConfigured) return null;
    const read = await understandRequest(
      {
        productTitle: null,
        productText: rawText,
        question: null,
        profile: { devices: [] },
        conversation: [],
        image: null,
        allowClarification: false,
      },
      resolveLanguageModel(config),
    );
    const named = read?.product_in_message;
    return named && isWrittenIn(named, [rawText]) ? extractRawTextTitle(named) : null;
  };
  return scrapeProduct({ url, rawText, nameFromUser }, config);
}

/** Checks the product, next to a second one when the user attached it. */
async function runCoreAnalysis(
  request: AnalyzeRequest,
  ...options: Parameters<typeof analyzeProduct> extends [unknown, unknown, ...infer Rest] ? Rest : never
): Promise<InitialAnalysisBundle> {
  const [config] = options;
  const comparedRead = request.compare_with
    ? readCompared(request.compare_with, config)
        .then((read) => (read.unresolved_product ? null : read))
        .catch((error: unknown) => {
          console.warn(`[SiPasti] Compared product not read: ${String(error).slice(0, 160)}`);
          return null;
        })
    : Promise.resolve(null);
  const [bundle, compared] = await Promise.all([
    analyzeProduct(comparedRead, request, ...options),
    comparedRead,
  ]);
  if (!compared) return bundle;
  const { title, url, price_idr } = compared.preview;
  return {
    ...bundle,
    response: { ...bundle.response, compared_product: compared.preview },
    // Stored with the findings, so follow-ups know the second product too.
    specLookups: [
      {
        query: url ?? title,
        specs: {
          title,
          price_idr: price_idr == null ? "tidak diketahui" : String(price_idr),
          description: compared.description.slice(0, 3000),
        },
        notes: ["Produk pembanding yang dilampirkan user."],
      },
      ...bundle.specLookups,
    ],
  };
}

async function analyzeProduct(
  comparedRead: Promise<ScrapedProductData | null>,
  request: AnalyzeRequest,
  config: AppConfig,
  baseProfile?: UserProfile | null,
  onProgress?: ProgressCallback,
  allowClarification = !conversationHasUserFollowUp(request.conversation ?? []),
  /** Product name settled in an earlier turn of this session. */
  settledName: string | null = null,
): Promise<InitialAnalysisBundle> {
  // Shared text often carries the link itself.
  if (!request.url?.trim()) {
    const link = findMarketplaceLink(request.raw_text?.trim() || request.question || "");
    if (link) request = { ...request, url: link };
  }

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
  const rawText = effectiveRequest.raw_text?.trim() || null;
  const photoIsProduct =
    Boolean(visionContext?.product_title) || (!effectiveRequest.url && !rawText);
  const photoName =
    visionContext?.product_title ?? (photoIsProduct ? (visionContext?.device_name ?? null) : null);
  const productText =
    rawText ||
    (visionContext && !effectiveRequest.url
      ? [photoName, visionContext.summary].filter(Boolean).join("\n")
      : null);
  const statedProfile = mergeRequestProfile(
    effectiveRequest,
    photoIsProduct ? null : (visionContext?.device_name ?? null),
    baseProfile,
  );
  const understand = async (productTitle: string | null) =>
    config.llmConfigured
      ? understandRequest(
          {
            productTitle,
            productText,
            question: effectiveRequest.question ?? null,
            comparedTitle: (await comparedRead)?.preview.title ?? null,
            profile: statedProfile,
            conversation: effectiveRequest.conversation ?? [],
            image: visionContext,
            // A comparison is answered straight away.
            allowClarification: allowClarification && !request.compare_with,
          },
          resolveLanguageModel(config),
        )
      : null;
  const userTexts = [
    rawText ?? "",
    effectiveRequest.question ?? "",
    ...(effectiveRequest.conversation ?? []).filter((m) => m.role === "user").map((m) => m.content),
  ];

  // Step 1: Read the page & lock the product deterministically. When the link names the product,
  // the understanding call runs alongside so it adds no wait to a full analysis.
  await onProgress?.({
    step: "scrape_product",
    tool: "scrape_product",
    message: "Mengambil detail & spesifikasi produk...",
  });
  const linkTitle = slugToTitle(effectiveRequest.url);
  let understanding = null as RequestUnderstanding | null;
  let readWithName = !linkTitle;
  // Asked only when neither the page nor the link names the product: does the user, or a photo?
  const nameFromUser = async (): Promise<string | null> => {
    if (settledName) return settledName;
    if (!config.llmConfigured) return rawText ? extractRawTextTitle(rawText) : photoName;
    understanding = await understand(null);
    readWithName = false;
    const named = [understanding?.product_in_message, understanding?.product].find(
      (name) => name && isWrittenIn(name, userTexts),
    );
    if (named) return extractRawTextTitle(named);
    if (photoName) {
      // Read again below with the name known, so a question about the user can still be asked.
      readWithName = true;
      return photoName;
    }
    // Without the model's judgement, plain product text is still better than no answer at all.
    return !understanding && !effectiveRequest.url && rawText ? extractRawTextTitle(rawText) : null;
  };
  const scrapePromise = scrapeProduct(
    { url: effectiveRequest.url, rawText: productText, nameFromUser },
    config,
  );
  // A clarification returns without awaiting the scrape, so its failure must not go unhandled.
  scrapePromise.catch(() => undefined);

  if (linkTitle) understanding = await understand(linkTitle);
  // Skip waiting for the page when the user has to answer something first.
  const scraped =
    linkTitle && understanding?.clarification ? null : await scrapePromise;

  const seenPrice =
    understanding?.price_seen && hasPrice(understanding.price_seen, userTexts)
      ? understanding.price_seen
      : understanding
        ? null
        : extractPriceIdr(rawText ?? "");
  if (scraped) noteSeenPrice(scraped, seenPrice);

  // Never analyse a guess: when nothing names the product, the user has to.
  const alreadyAsked = conversationHasUserFollowUp(effectiveRequest.conversation ?? []);
  if (
    scraped?.unresolved_product &&
    (config.llmConfigured || (!visionContext?.device_name && !alreadyAsked))
  ) {
    const mp = scraped.preview.marketplace;
    const targetUrl = scraped.preview.url;
    const clarificationQuestion = alreadyAsked
      ? "Aku belum nemu nama barangnya di balasanmu. Boleh ketik nama barangnya, atau kirim link produknya?"
      : !targetUrl
        ? `Dari ${rawText ? "teks" : "foto"} ini aku belum tahu barangnya apa. Boleh kirim link produknya, atau ketik nama barangnya?`
        : scraped.page_gone
          ? `Produk di link ${mp} ini sudah tidak ada di tokonya. Boleh kirim link lain, atau ketik nama barang yang kamu maksud?`
          : `Halaman ${mp} dari link ini lagi tidak bisa kubuka, dan link-nya tidak memuat nama barang. Boleh ketik nama barangnya?`;
    await onProgress?.({
      step: "needs_clarification",
      message: "Nama produknya belum diketahui...",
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
        headline: scraped.page_gone ? "Produk ini sudah tidak ada" : "Nama barangnya belum ketahuan",
        summary: clarificationQuestion,
        reasons: [],
        evidence: [],
        product: scraped.preview,
        alternatives: [],
        reviews_checked: false,
        analysis_mode: config.analysisMode,
      }),
      scraped,
      profile: addStatedFacts(statedProfile, understanding, effectiveRequest, baseProfile != null),
      specLookups: [],
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl: targetUrl || resolvedUrl,
    };
  }

  // The title only became known by reading the page or the photo.
  if (readWithName && scraped) understanding = await understand(scraped.preview.title);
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
      title: linkTitle ?? understanding.product,
      price_idr: seenPrice,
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

  const compared = await comparedRead;
  const research: ResearchState = {
    lockedProduct: initialScrape.preview,
    budgetIdr: effectiveProfile.budget_idr ?? null,
    lookups: [],
    alternatives: [],
    userUrls: (effectiveRequest.conversation ?? [])
      .filter((m) => m.role === "user")
      .flatMap((m) => extractUrls(m.content))
      .filter((u) => u !== request.url && u !== effectiveRequest.url),
    deadline: Date.now() + FIRST_RESEARCH_MS,
    earlierQueries: [],
    // The product page itself could not be read.
    searchUnavailable:
      isSearchPaused(config) &&
      Boolean(effectiveRequest.url) &&
      initialScrape.specs.data_source === "title_only",
    incomplete: false,
  };
  // Everything the research depends on. A photo's reading varies, so those are never shared.
  const findingsKey = visionContext
    ? null
    : [
        // Not the title or photo: they can differ between runs for the same product.
        initialScrape.preview.url,
        initialScrape.preview.price_idr,
        initialScrape.description,
        compared?.description ?? request.compare_with ?? null,
        effectiveRequest.question?.toLowerCase().replace(/\s+/g, " ").trim() ?? null,
        effectiveRequest.conversation ?? [],
        effectiveRequest.profile ?? null,
        research.budgetIdr,
      ];

  try {
    await onProgress?.({
      step: "agent_start",
      message: `Memulai agen SiPasti (${config.activeLlmProvider})...`,
    });

    const model = resolveLanguageModel(config);

    let agentNotes = "";
    const known = findingsKey
      ? ((await readFindings(findingsKey, config)) as Pick<
          ResearchState,
          "lookups" | "alternatives"
        > & { agentNotes: string } | null)
      : null;
    if (known) {
      research.lookups = known.lookups;
      research.alternatives = known.alternatives;
      agentNotes = known.agentNotes;
    }

    // An attached product is known from its own page; the model only shortens its name.
    const otherProducts = compared
      ? [
          {
            mentioned: compared.preview.title,
            likely_name: understanding?.other_products[0]?.likely_name ?? compared.preview.title,
            is_guess: false,
          },
        ]
      : (understanding?.other_products ?? []);
    if (!known && understanding && otherProducts.length > 0) {
      await onProgress?.({
        step: "search_specs",
        tool: "search_specs",
        message: "Mengecek spesifikasi kedua produk...",
      });
      // A guessed name can be wrong, so the user's own spelling is searched: the search engine
      // corrects typos, and the results decide which product was meant. The "vs" query covers
      // both the comparison and PRODUK itself.
      const kind = understanding.product_kind;
      const product =
        understanding.product === UNKNOWN_PRODUCT
          ? initialScrape.preview.title
          : understanding.product;
      const lookups = await Promise.all(
        otherProducts
          .map((p) => (p.is_guess ? p.mentioned : p.likely_name))
          .flatMap((name) => [
            `${name} ${kind} specs review`,
            `${product} vs ${name} ${kind}`,
          ])
          .slice(0, 4)
          .map((query) => searchSpecs({ query }, config)),
      );
      if (lookups.some((l) => l.source === "unavailable")) {
        research.incomplete = true;
        research.searchUnavailable ||= isSearchPaused(config);
      }
      research.lookups.push(
        ...lookups
          .filter((l) => l.source !== "unavailable")
          .map(({ query, specs, notes }) => ({ query, specs, notes })),
      );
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

    const productData = asData("PRODUK", {
      ...initialScrape.preview,
      deskripsi: initialScrape.description.slice(0, MAX_DESCRIPTION_CHARS),
    });
    const comparedData = compared
      ? asData("PRODUK PEMBANDING (dilampirkan user)", {
          ...compared.preview,
          deskripsi: compared.description.slice(0, MAX_DESCRIPTION_CHARS),
        })
      : request.compare_with
        ? "User juga melampirkan produk kedua, tapi halamannya tidak terbaca dan namanya tidak diketahui. Bilang itu, dan minta user menyebut nama barangnya. Jangan menebak barangnya."
        : "";
    const userContext = [
      comparisonText ? `PEMBANDING DARI USER: ${comparisonText}` : "",
      `USER: ${JSON.stringify(effectiveProfile)}`,
      `PERTANYAAN USER: ${effectiveRequest.question ?? "(tidak ada, nilai secara umum)"}`,
      conversationText ? `OBROLAN:\n${conversationText}` : "",
      visionContext ? asData("FOTO DARI USER", visionContext) : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    // Created here so the lookups above count towards the message's search limit.
    const tools = createResearchTools(research, config, onProgress);
    if (!known) {
      try {
        const researchResult = await generateText({
          model,
          system: `${ANSWER_STYLE}

Tugasmu sekarang hanya riset untuk menjawab pertanyaan user soal PRODUK. Tentukan dulu fakta apa yang bisa mengubah jawabannya. Cari hanya yang belum ada di data atau di SUDAH DICARI, satu query per fakta, lalu berhenti begitu cukup; biasanya 1-3 pencarian. Pengetahuan umum yang tidak mengubah jawaban tidak perlu dicari. Panggil beberapa tool sekaligus kalau tidak saling bergantung. Kalau PRODUK tidak bermerek, jangan mencari spesifikasinya.
Kalau ternyata PRODUK tidak menyelesaikan kebutuhan user, cari alternatif yang menyelesaikannya. Kalau tidak ada masalah, tidak perlu mencari alternatif.
Setelah selesai, tulis catatan temuan yang menentukan, maksimal 5 kalimat, dengan sumbernya.`,
          messages: [
            {
              role: "user",
              content: [
                productData,
                comparedData,
                userContext,
                research.lookups.length > 0 ? asData("SUDAH DICARI", research.lookups) : "",
              ]
                .filter(Boolean)
                .join("\n\n"),
            },
          ],
          tools,
          temperature: SYNTHESIS_TEMPERATURE,
          abortSignal: AbortSignal.timeout(RESEARCH_CALL_MS),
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
        const { lookups, alternatives, incomplete } = research;
        if (
          findingsKey &&
          !incomplete &&
          lookups.length > 0 &&
          lookups.every((l) => Object.keys(l.specs).length > 0)
        ) {
          await saveFindings(findingsKey, { lookups, alternatives, agentNotes }, config);
        }
      } catch (toolError) {
        const msg = toolError instanceof Error ? toolError.message : String(toolError);
        console.warn(`[SiPasti] Research phase failed (${msg}); answering with what was found.`);
      }
    }

    await onProgress?.({
      step: "synthesize",
      message: `Menyusun verdict akhir (${config.activeLlmProvider})...`,
    });

    const synthesisPrompt = [
      "Tulis hasil cek untuk user sebagai satu objek JSON:",
      `- "verdict": ${VERDICT_SPEC}`,
      '- "verdict_label": 2-4 kata yang merangkum hasilnya',
      '- "headline": 1 kalimat, maksimal 15 kata, langsung menjawab pertanyaan user dan searah dengan verdict',
      '- "summary": sependek yang cukup. Pertanyaan sederhana cukup 1-2 kalimat, paling banyak 4. Tidak mengulang headline',
      '- "reasons": alasan yang menambah sesuatu di luar summary, biasanya 0-2, paling banyak 3; [] kalau summary sudah cukup',
      '- "evidence": fakta konkret (angka, sumber) yang jadi dasar dan belum disebut, biasanya 1-2, paling banyak 3; [] kalau tidak ada',
      `- "alternatives": ${ALTERNATIVES_SPEC} dari ALTERNATIF DITEMUKAN yang benar-benar kamu rekomendasikan; [] kalau tidak ada yang tepat`,
      `- ${SUGGESTIONS_SPEC}`,
      comparisonText
        ? 'Ini perbandingan. "green" = PRODUK lebih pas, "red" = pembandingnya lebih pas, keduanya hanya kalau temuannya jelas mendukung untuk kebutuhan user; selain itu "yellow". Bilang siapa yang lebih cocok memilih yang mana.'
        : "",
      otherProducts.some((p) => p.is_guess)
        ? "Nama pembanding yang bertanda DUGAAN belum pasti. Pilih satu produk sejenis yang muncul di temuan dan ejaannya (termasuk nomor serinya) paling dekat dengan tulisan user, dan jangan bahas kandidat lain. Buka summary dengan: Aku anggap \"<tulisan user>\" itu <produk>, koreksi ya kalau salah. Kalau tidak ada yang muncul di temuan, bilang barangnya belum ketemu, minta nama persisnya, dan jangan menyebut spesifikasi atau membandingkannya."
        : "",
      "",
      productData,
      comparedData,
      userContext,
      asData("TEMUAN (kunci = sumber)", research.lookups),
      asData(
        "ALTERNATIF DITEMUKAN",
        research.alternatives.map(({ reason, image_url: _image, ...alt }) => ({
          ...alt,
          isi_halaman: reason,
        })),
      ),
      agentNotes ? asData("CATATAN RISET", agentNotes.slice(0, 1800)) : "",
    ]
      .filter(Boolean)
      .join("\n");

    let synthesized: Record<string, unknown>;
    try {
      const structured = await generateText({
        model,
        system: ANSWER_STYLE,
        messages: [{ role: "user", content: synthesisPrompt }],
        temperature: SYNTHESIS_TEMPERATURE,
        abortSignal: AbortSignal.timeout(SYNTHESIS_CALL_MS),
        output: Output.object({ schema: VerdictSynthesisSchema }),
      });
      synthesized = structured.output as unknown as Record<string, unknown>;
    } catch (structuredError) {
      const msg = structuredError instanceof Error ? structuredError.message : String(structuredError);
      console.warn(`[SiPasti] Structured synthesis failed (${msg}); retrying plain JSON.`);

      const plainResult = await generateText({
        model,
        system: ANSWER_STYLE,
        messages: [
          {
            role: "user",
            content: `${synthesisPrompt}\n\nBalas HANYA objek JSON itu, tanpa markdown.`,
          },
        ],
        temperature: SYNTHESIS_TEMPERATURE,
        abortSignal: AbortSignal.timeout(SYNTHESIS_CALL_MS),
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
      research.alternatives,
      {
        maxPriceIdr: effectiveProfile.budget_idr,
        reviewsChecked: initialScrape.reviews_checked,
      },
    );

    return {
      response: research.searchUnavailable
        ? { ...response, summary: `${response.summary} ${SEARCH_UNAVAILABLE_NOTE}` }
        : response,
      scraped: initialScrape,
      profile: effectiveProfile,
      specLookups: research.lookups,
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
      specLookups: research.lookups,
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl,
    };
  }
}

/** Mock mode only. */
function mockAsksForAlternatives(question: string): boolean {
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

/** Mock mode only (no LLM key): canned follow-up answers. */
async function runMockFollowUp(
  session: SessionRecord,
  question: string,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<{ answer: string; alternatives: AlternativeProduct[] }> {
  const locked = session.locked_product;
  let alternatives = filterMarketplaceAlternatives(session.alternatives, {
    maxPriceIdr: session.profile.budget_idr,
    excludeProduct: locked,
  });

  const askedForAlternatives = mockAsksForAlternatives(question);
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

  if (askedForAlternatives) {
    const answer =
      alternatives.length > 0
        ? `Untuk alternatif yang lebih sesuai dari ${locked.title}, opsi terverifikasi yang tersedia: ${alternatives.map((a) => `${a.title} (${formatIdr(a.price_idr)} di ${a.marketplace})`).join("; ")}.`
        : `Saat ini belum ditemukan alternatif produk dengan halaman resmi dan harga terverifikasi di bawah batas tersebut untuk ${locked.title}.`;
    return { answer, alternatives };
  }
  if (question.toLowerCase().includes("garansi")) {
    const hasWarrantyText = /garansi|warranty/i.test(session.product_specs.description);
    const answer = hasWarrantyText
      ? `Berdasarkan data produk ${locked.title}, informasi garansi yang tercantum ada pada deskripsi produk tersimpan.`
      : `Informasi garansi tidak tercantum pada deskripsi produk "${locked.title}" yang tersimpan. Sebaiknya tanyakan langsung ke penjual mengenai durasi dan syarat klaim garansinya sebelum checkout.`;
    return { answer, alternatives };
  }
  const answer = `Mengacu pada produk terkunci "${locked.title}" (${formatIdr(locked.price_idr)}), ${session.verdict?.summary ?? "produk ini sudah dianalisis terhadap profil kamu."}`;
  return { answer, alternatives };
}

async function isOtherProductUrl(rawUrl: string, session: SessionRecord): Promise<boolean> {
  const incoming = isShortlinkUrl(rawUrl) ? (await resolveProductUrl(rawUrl)).resolvedUrl : rawUrl;
  return (
    !session.product_url ||
    cleanTrackingParams(incoming) !== cleanTrackingParams(session.product_url)
  );
}

/** The user's turn as one text, whichever request fields the client used. */
function composeUserMessage(request: AnalyzeRequest, session: SessionRecord): string {
  const question = request.question?.trim() ?? "";
  const url = request.url?.trim() ?? "";
  const rawText = request.raw_text?.trim() ?? "";
  const parts = [question];
  if (url && url !== session.product_url && !question.includes(url)) parts.push(url);
  if (rawText && rawText !== session.raw_text && !question.includes(rawText)) parts.push(rawText);
  return (
    parts.filter(Boolean).join("\n") || (request.image_base64 ? "(mengunggah foto)" : "")
  );
}

function buildInitialUserMessage(request: AnalyzeRequest): string {
  const parts: string[] = [];
  if (request.url) parts.push(`URL: ${request.url.trim()}`);
  if (request.raw_text) parts.push(`Produk: ${request.raw_text.trim()}`);
  const compared = [request.compare_with?.url, request.compare_with?.raw_text].filter(Boolean);
  if (compared.length > 0) parts.push(`Pembanding: ${compared.join(" ")}`);
  if (request.question) parts.push(`Pertanyaan: ${request.question.trim()}`);
  if (request.image_base64) parts.push("(melampirkan foto)");
  return parts.join("\n") || "Analisis produk";
}

function toStoredVerdict(response: AnalyzeResponse): StoredVerdict {
  return {
    verdict: response.verdict,
    label: response.verdict_label,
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
  return withCreditLog(async () => {
    const response = await handleMessage(request, config, onProgress, sessionStore);
    // Stored sessions and cached pages can hold photo links that have expired since.
    const { product, compared_product } = response;
    const [productImage, comparedImage, ...alternativeImages] = await Promise.all(
      [product, compared_product, ...response.alternatives].map((p) =>
        lastingImageUrl(p?.image_url ?? null),
      ),
    );
    return {
      ...response,
      product: { ...product, image_url: productImage },
      compared_product: compared_product && { ...compared_product, image_url: comparedImage },
      alternatives: response.alternatives.map((a, i) => ({ ...a, image_url: alternativeImages[i] })),
    };
  });
}

async function handleMessage(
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

      const userReply = composeUserMessage(request, existing);

      // Mock mode has no model to read the user's intent: another link or text is a new product.
      if (!config.llmConfigured) {
        const otherText =
          existing.status === "complete" &&
          Boolean(request.raw_text?.trim()) &&
          request.raw_text?.trim() !== existing.raw_text?.trim();
        if (request.url ? await isOtherProductUrl(request.url.trim(), existing) : otherText) {
          return startNewSession(request, config, sessionStore, onProgress);
        }
      }

      // Subcase A1: Answering a clarification on this session
      if (existing.status === "needs_clarification") {
        const wasUnresolvedProduct = existing.missing_fields.includes(PRODUCT_NAME_FIELD);

        // A link in the reply can be the product we could not read, a new product, or the user's
        // own item. A blocked page needs a product, so there a new link always is one.
        const replyUrl = extractUrls(userReply)[0];
        if (config.llmConfigured && replyUrl && (await isOtherProductUrl(replyUrl, existing))) {
          const firstMessage = existing.messages.find((m) => m.role === "user")?.content ?? "";
          const isNewCheck =
            wasUnresolvedProduct ||
            (await wantsNewCheck(
              existing.locked_product.title,
              existing.clarification_question ?? "",
              userReply,
              resolveLanguageModel(config),
            ));
          if (isNewCheck) {
            const rest = userReply.replace(replyUrl, "").trim();
            const firstQuestion = firstMessage.match(/^Pertanyaan: ([\s\S]*)$/m)?.[1] ?? null;
            return startNewSession(
              {
                url: replyUrl,
                question: rest || (wasUnresolvedProduct ? firstQuestion : null),
                profile: request.profile ?? existing.profile,
                conversation: [],
              },
              config,
              sessionStore,
              onProgress,
            );
          }
        }

        const updatedConversation: ConversationMessage[] = [
          ...existing.messages,
          ...(userReply ? [{ role: "user" as const, content: userReply }] : []),
        ];

        // The reply to "what is this product?" joins the text we have. Whether it names the
        // product is judged there; it is not a title by itself.
        const nextRawText = wasUnresolvedProduct
          ? [request.raw_text?.trim() || request.question?.trim(), existing.raw_text]
              .filter(Boolean)
              .join("\n") || null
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
          compare_with: existing.research_notes.compare_with,
        };

        // Asked at most once per product: only a reply that first told us what the product is
        // may still get a question about the user.
        const bundle = await runCoreAnalysis(
          mergedRequest,
          config,
          existing.profile,
          onProgress,
          wasUnresolvedProduct,
          wasUnresolvedProduct ? null : existing.locked_product.title,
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
            compare_with: existing.research_notes.compare_with,
            compared_product: bundle.response.compared_product,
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

      const message = userReply || "Bisa jelaskan lebih lanjut soal produk ini?";
      const result = config.llmConfigured
        ? await runFollowUp(
            {
              session: existing,
              profile: mergeRequestProfile(request, null, existing.profile),
              message,
              photo: visionContext,
              model: resolveLanguageModel(config),
              config,
            },
            onProgress,
          )
        : {
            kind: "answer" as const,
            ...(await runMockFollowUp(existing, message, config, onProgress)),
            suggestions: [],
            newVerdict: null,
            profile: existing.profile,
            lookups: [],
          };

      if (result.kind === "new_check") {
        return startNewSession(
          {
            url: result.url,
            raw_text: result.productText,
            question: result.question,
            // The budget was meant for the other product; what the user owns still holds.
            profile: { ...result.profile, budget_idr: null, notes: null },
            conversation: [],
          },
          config,
          sessionStore,
          onProgress,
        );
      }

      const { answer, alternatives, newVerdict } = result;
      const storedVerdict: StoredVerdict | null = newVerdict
        ? {
            verdict: newVerdict.verdict,
            label: newVerdict.label,
            headline: newVerdict.headline,
            summary: answer,
            reasons: newVerdict.reasons,
            evidence: [],
            analysis_mode: config.analysisMode,
            reviews_checked: existing.research_notes.reviews_checked,
          }
        : existing.verdict;
      const newQueries = new Set(result.lookups.map((l) => l.query));
      const recommendedUrls = new Set(alternatives.map((a) => a.url));

      await sessionStore.updateSession(requestedSessionId, {
        status: "complete",
        profile: result.profile,
        verdict: storedVerdict,
        research_notes: {
          ...existing.research_notes,
          vision_summary: visionContext?.summary ?? existing.research_notes.vision_summary ?? null,
          spec_lookups: [
            ...existing.research_notes.spec_lookups.filter((l) => !newQueries.has(l.query)),
            ...result.lookups,
          ].slice(-MAX_STORED_LOOKUPS),
        },
        alternatives: [
          ...alternatives,
          ...existing.alternatives.filter((a) => !recommendedUrls.has(a.url)),
        ].slice(0, 6),
        append_messages: [
          ...(userReply ? [{ role: "user" as const, content: userReply }] : []),
          { role: "assistant" as const, content: answer },
        ],
      });

      return AnalyzeResponseSchema.parse({
        session_id: requestedSessionId,
        status: "complete",
        is_follow_up: true,
        answer,
        clarification_question: null,
        missing_fields: [],
        verdict: storedVerdict?.verdict ?? "yellow",
        verdict_label: storedVerdict?.label ?? null,
        verdict_changed: newVerdict != null,
        headline: storedVerdict?.headline ?? existing.locked_product.title,
        summary: answer,
        reasons: storedVerdict?.reasons ?? [],
        evidence: storedVerdict?.evidence ?? [],
        // 100% locked product from DB!
        product: existing.locked_product,
        compared_product: existing.research_notes.compared_product ?? null,
        alternatives,
        suggestions: result.suggestions,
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
        compare_with: request.compare_with,
        compared_product: bundle.response.compared_product,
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
