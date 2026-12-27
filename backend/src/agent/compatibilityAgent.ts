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
  detectCategory,
  detectMarketplace,
  extractPriceIdr,
  extractRawTextTitle,
  filterMarketplaceAlternatives,
  isShortlinkUrl,
  resolveProductUrl,
  scrapeProduct,
  searchAlternatives,
  searchSpecs,
  slugToTitle,
  type ScrapedProductData,
} from "../services/webData.js";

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

export function stripThinkingTags(rawText: string): string {
  return rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

export function extractJsonObject(rawText: string): unknown {
  const withoutThink = stripThinkingTags(rawText);
  const fenceMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenceMatch?.[1]?.trim() ?? withoutThink;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Model output did not contain a valid JSON object.");
  }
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

function isAutomotiveProduct(text: string): boolean {
  const lowered = text.toLowerCase();
  return [
    "kampas rem",
    "oli mesin",
    "oli motor",
    "ban motor",
    "aki motor",
    "busi",
    "shockbreaker",
    "knalpot",
    "v-belt",
    "cvt",
    "filter udara",
    "sparepart",
    "spare part",
    "velg",
    "rantai motor",
    "cakram",
    "spion motor",
  ].some((kw) => lowered.includes(kw));
}

function hasSpecificDeviceModel(text: string): boolean {
  const lowered = text.toLowerCase();
  return [
    "macbook",
    "thinkpad",
    "zenbook",
    "vivobook",
    "ideapad",
    "rog",
    "legion",
    "tuf",
    "xps",
    "latitude",
    "inspiron",
    "nitro",
    "swift",
    "pavilion",
    "omen",
    "elitebook",
    "probook",
    "surface",
    "asus",
    "lenovo",
    "acer",
    "dell",
    "msi",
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
    "infinix",
    "oneplus",
    "ipad",
    "steam deck",
    "nintendo switch",
    "20v",
    "3.25a",
    "45w",
    "65w",
    "96w",
    "100w",
  ].some((kw) => lowered.includes(kw));
}

function hasBodySizeInfo(text: string, profile?: UserProfile | null): boolean {
  if (profile?.height_cm != null || profile?.weight_kg != null) return true;
  return (
    /\b1[4-9]\d\s?cm\b/i.test(text) ||
    /\b[4-9]\d\s?kg\b/i.test(text) ||
    /\b1[0-4]\d\s?kg\b/i.test(text) ||
    /\b(?:size|ukuran)\s+(?:xs|s|m|l|xl|xxl|2xl|3xl|\d{2})\b/i.test(text)
  );
}

function hasVehicleInfo(text: string): boolean {
  const lowered = text.toLowerCase();
  return [
    "vario",
    "beat",
    "scoopy",
    "pcx",
    "adv",
    "nmax",
    "aerox",
    "lexi",
    "mio",
    "fazzio",
    "filano",
    "supra",
    "revo",
    "cb150",
    "cbr",
    "r15",
    "r25",
    "vixion",
    "vespa",
    "avanza",
    "xenia",
    "brio",
    "innova",
    "xpander",
    "rush",
    "terios",
    "jazz",
    "hr-v",
    "civic",
    "calya",
    "sigra",
  ].some((kw) => lowered.includes(kw));
}

function hasLaptopSizeOrModel(text: string, profile?: UserProfile | null): boolean {
  const combined = `${text} ${(profile?.devices ?? []).join(" ")}`.toLowerCase();
  return (
    hasSpecificDeviceModel(combined) ||
    /\b(?:11|12|13|13\.3|14|15|15\.6|16|17)\s*(?:inch|inci|"|'')\b/i.test(combined)
  );
}

function conversationHasUserFollowUp(conversation: ConversationMessage[]): boolean {
  const firstAssistantIdx = conversation.findIndex((m) => m.role === "assistant");
  if (firstAssistantIdx === -1) return false;
  return conversation
    .slice(firstAssistantIdx + 1)
    .some((m) => m.role === "user" && m.content.trim().length > 0);
}

export function detectMissingContext(
  request: AnalyzeRequest,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
): AnalyzeResponse | null {
  const conversation = request.conversation ?? [];
  if (conversationHasUserFollowUp(conversation)) {
    return null;
  }

  const profile = request.profile;
  const userConversationText = conversation
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join(" ");
  const productHintText = [request.url, request.raw_text].filter(Boolean).join(" ");
  const userContextText = [
    request.question ?? "",
    userConversationText,
    profile?.notes ?? "",
    (profile?.devices ?? []).join(" "),
    visionContext?.summary ?? "",
    visionContext?.device_name ?? "",
    Object.values(visionContext?.specs ?? {}).join(" "),
  ]
    .filter(Boolean)
    .join(" ");

  const marketplace = detectMarketplace(request.url);
  const category = detectCategory(`${productHintText} ${userContextText}`, marketplace);
  const quickTitle =
    slugToTitle(request.url) ||
    (request.raw_text ? extractRawTextTitle(request.raw_text) : null) ||
    "Produk Marketplace";
  const detectedBudget =
    profile?.budget_idr ?? extractPriceIdr(`${request.question ?? ""} ${userConversationText}`);

  const buildClarification = (
    clarificationQuestion: string,
    missingFields: string[],
  ): AnalyzeResponse => {
    const evidence: string[] = [`Produk terdeteksi: ${quickTitle} (${marketplace}).`];
    if (detectedBudget != null) {
      evidence.push(`Budget yang disebut: ${formatIdr(detectedBudget)}.`);
    }
    return AnalyzeResponseSchema.parse({
      session_id: null,
      status: "needs_clarification",
      is_follow_up: false,
      answer: null,
      clarification_question: clarificationQuestion,
      missing_fields: missingFields,
      verdict: "yellow",
      headline: "Butuh info tambahan biar kecocokannya akurat",
      summary: clarificationQuestion,
      reasons: [
        `Informasi berikut belum tersedia untuk verifikasi akurat: ${missingFields.join(", ")}.`,
      ],
      evidence,
      product: {
        title: quickTitle,
        price_idr: extractPriceIdr(request.raw_text ?? ""),
        marketplace,
        rating: null,
        review_count: null,
        url: request.url?.trim() || null,
        image_url: null,
      },
      alternatives: [],
      reviews_checked: false,
      analysis_mode: config.analysisMode,
    });
  };

  if (isAutomotiveProduct(`${productHintText} ${request.question ?? ""}`)) {
    if (!hasVehicleInfo(userContextText)) {
      return buildClarification(
        "Ini mau dipasang di motor atau mobil tipe apa dan tahun berapa? Biar aku pastikan kode part dan ukurannya cocok.",
        ["vehicle_model", "vehicle_year"],
      );
    }
  }

  if (category === "charger") {
    const hasDevicesInProfile = (profile?.devices ?? []).some((d) => d.trim().length > 0);
    const hasConcreteModel = hasDevicesInProfile || hasSpecificDeviceModel(userContextText);
    if (!hasConcreteModel) {
      const mentionsLaptop = /\blaptop\b|\bnotebook\b/i.test(userContextText);
      const mentionsPhone = /\bhp\b|\bhandphone\b|\bsmartphone\b|\bphone\b/i.test(userContextText);
      const missing =
        mentionsLaptop && mentionsPhone
          ? ["laptop_model", "phone_model"]
          : mentionsLaptop
            ? ["laptop_model"]
            : ["devices"];
      const question =
        mentionsLaptop && mentionsPhone
          ? "Biar aku bisa cek pembagian watt-nya secara akurat, laptop dan HP kamu tipe apa? Kalau ragu soal watt laptopnya, kamu juga bisa foto label/stiker di bagian bawah laptop ya."
          : "Perangkat apa saja yang mau kamu cas dengan charger ini (tipe laptop/HP)? Kalau nggak yakin watt laptopnya, kamu bisa foto label di bagian bawah laptop.";
      return buildClarification(question, missing);
    }
  }

  if (category === "fashion") {
    if (!hasBodySizeInfo(userContextText, profile)) {
      return buildClarification(
        "Biar rekomendasi ukurannya pas, tinggi dan berat badan kamu berapa (atau biasanya pakai ukuran baju apa, misalnya M/L/XL)? Kamu juga bisa unggah foto size chart kalau ada.",
        ["height_cm", "weight_kg"],
      );
    }
  }

  if (category === "bag") {
    const asksAboutLaptop = /\blaptop\b|\bmuat\b|\bcocok\b/i.test(userContextText);
    if (asksAboutLaptop && !hasLaptopSizeOrModel(userContextText, profile)) {
      return buildClarification(
        "Laptop yang mau dibawa tipe apa atau ukuran layarnya berapa inci (misalnya 13, 14, atau 15.6 inci)?",
        ["laptop_size_or_model"],
      );
    }
  }

  return null;
}

function enrichProfileFromText(
  request: AnalyzeRequest,
  visionContext: VisionExtractionResult | null,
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

  const userMessages = (request.conversation ?? [])
    .filter((m) => m.role === "user")
    .map((m) => m.content);
  const allUserText = [request.question ?? "", ...userMessages].join(" ");

  if (base.budget_idr == null) {
    base.budget_idr = extractPriceIdr(allUserText);
  }

  if (visionContext?.device_name && !base.devices.includes(visionContext.device_name)) {
    base.devices.push(visionContext.device_name);
  }

  // Extract device mention from latest user follow-up/question if profile.devices is still empty
  if (base.devices.length === 0) {
    const latestSpecific = [...userMessages].reverse().find((m) => hasSpecificDeviceModel(m));
    if (latestSpecific) {
      base.devices.push(latestSpecific.trim().slice(0, 120));
    } else if (request.question && hasSpecificDeviceModel(request.question)) {
      base.devices.push(request.question.trim().slice(0, 120));
    }
  }

  return base;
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
        "Look up technical specifications of the USER'S DEVICES (e.g. Lenovo IdeaPad 3 USB-C charging wattage, Samsung A54 fast charging) or a known branded product model. NEVER use this to invent specs for an unbranded manual-input listing.",
      inputSchema: z.object({
        query: z.string().describe("Device or branded product specification search query"),
        category: z.string().optional().describe("Product category (charger, fashion, bag, game, generic)"),
      }),
      execute: async ({ query, category }) => {
        await onProgress?.({
          step: "search_specs",
          tool: "search_specs",
          message: `Mengecek referensi spesifikasi untuk "${query}"...`,
        });
        const result = await searchSpecs({ query, category }, config);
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
        category: z.string().optional().describe("Product category"),
      }),
      execute: async ({ query, max_price_idr, marketplace, category }) => {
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
            category,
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
    message: `Memverifikasi spesifikasi (${scraped.category}) terhadap profil kamu...`,
  });
  const specRes = await searchSpecs({ query: scraped.preview.title, category: scraped.category }, config);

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

async function buildDeterministicVerdict(
  scraped: ScrapedProductData,
  profile: UserProfile,
  question: string | null,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<AnalyzeResponse> {
  const { preview, specs, category } = scraped;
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
          category: "charger",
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
          category: "charger",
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
          category: "fashion",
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
          category: "bag",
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
          category: "bag",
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

  const effectiveProfile = enrichProfileFromText(effectiveRequest, visionContext, baseProfile);

  // Step 1: Fast clarification check BEFORE running full scraping & LLM verdict
  const clarification = detectMissingContext(
    { ...effectiveRequest, profile: effectiveProfile },
    visionContext,
    config,
  );
  if (clarification) {
    await onProgress?.({
      step: "needs_clarification",
      message: "Membutuhkan informasi tambahan dari pengguna...",
    });
    return {
      response: clarification,
      scraped: null,
      profile: effectiveProfile,
      specLookups: [],
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl,
    };
  }

  // Step 2: Scrape & lock product deterministically BEFORE LLM runs
  await onProgress?.({
    step: "scrape_product",
    tool: "scrape_product",
    message: "Mengambil detail & spesifikasi produk...",
  });
  const initialScrape = await scrapeProduct(
    { url: effectiveRequest.url, rawText: effectiveRequest.raw_text },
    config,
  );

  // Guard unresolved numeric-only marketplace links (e.g. blocked Shopee /product/shop/item)
  if (
    initialScrape.unresolved_product &&
    !visionContext?.device_name &&
    !conversationHasUserFollowUp(effectiveRequest.conversation ?? [])
  ) {
    const mp = initialScrape.preview.marketplace;
    const targetUrl = initialScrape.preview.url ?? effectiveRequest.url ?? "";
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
        missing_fields: ["product_name_or_screenshot"],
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
        product: initialScrape.preview,
        alternatives: [],
        reviews_checked: false,
        analysis_mode: config.analysisMode,
      }),
      scraped: initialScrape,
      profile: effectiveProfile,
      specLookups: [],
      visionSummary: visionContext?.summary ?? null,
      resolvedUrl: targetUrl || resolvedUrl,
    };
  }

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

    const conversationText = (effectiveRequest.conversation ?? [])
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");

    const researchPrompt = [
      "Kumpulkan informasi referensi teknis yang dibutuhkan untuk mengevaluasi kecocokan produk berikut bagi pembeli di Indonesia.",
      "ATURAN KERAS ANTI-HALUSINASI:",
      "- Produk yang sedang dianalisis SUDAH TERKUNCI (LOCKED PRODUCT). JANGAN mengubah judul, harga, marketplace, URL, atau merek produk ini.",
      isManualRawText
        ? "- Produk ini adalah teks manual tanpa merek spesifik. Panggil `search_specs` HANYA untuk perangkat milik pengguna (mis. spesifikasi daya laptop/HP pengguna), JANGAN mencari merek charger/produk lain dan mengklaimnya sebagai spesifikasi produk ini!"
        : "- Panggil `search_specs` untuk memverifikasi spesifikasi teknis produk ini dan perangkat milik pengguna.",
      "- Panggil `search_alternatives` dengan `max_price_idr` sesuai budget pengguna jika relevan.",
      "",
      `LOCKED PRODUCT: ${JSON.stringify(initialScrape.preview)}`,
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
          "You are SiPasti, an Indonesian pre-purchase compatibility research agent. Use the tools to verify user device specs and search real Indonesian marketplace alternatives within budget without inventing facts about the locked product.",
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
      const specLookup = await searchSpecs(
        { query: specQuery, category: initialScrape.category },
        config,
      );
      captured.specs.push({
        query: specLookup.query,
        specs: specLookup.specs,
        notes: specLookup.notes,
      });
    }

    // Backfill alternatives strictly within budget if not yet searched
    if (captured.alternatives.length === 0) {
      captured.alternatives = await searchAlternatives(
        {
          query: initialScrape.preview.title,
          maxPriceIdr: effectiveProfile.budget_idr,
          marketplace: initialScrape.preview.marketplace,
          category: initialScrape.category,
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
      "1. DILARANG mengarang atau mengklaim spesifikasi yang TIDAK tertulis di LOCKED PRODUCT DESCRIPTION (contoh: jangan sebut '15W 3 port', 'tanpa kabel', garansi, atau merek lain jika tidak tertulis di data produk!). Jika info tertentu tidak tercantum, katakan terus terang belum tercantum.",
      `2. reviews_checked = ${String(initialScrape.reviews_checked)}. ${initialScrape.reviews_checked ? "" : "Ulasan pembeli TIDAK tersedia dan TIDAK dibaca — DILARANG mengklaim telah membaca ulasan/review pembeli."}`,
      "3. Untuk `alternatives`, HANYA boleh memilih URL yang persis ada di daftar VERIFIED ALTERNATIVES di bawah (dengan reason bahasa Indonesia yang singkat). Jika VERIFIED ALTERNATIVES kosong `[]` atau verdict 'green', kembalikan `alternatives: []`.",
      "4. DILARANG mengembalikan teks placeholder seperti 'Memuat...' atau field kosong.",
      "5. Format wajib: `verdict` ('green'|'yellow'|'red'), `headline` (1 kalimat ringkas), `summary` (2-3 kalimat), `reasons` (WAJIB 2-4 poin array string), `evidence` (WAJIB 2-4 fakta array string dari data produk/referensi), `alternatives` (hanya URL dari VERIFIED ALTERNATIVES atau []).",
      "",
      `LOCKED PRODUCT: ${JSON.stringify(initialScrape.preview)}`,
      `LOCKED PRODUCT DESCRIPTION: ${initialScrape.description.slice(0, 1500)}`,
      `LOCKED PRODUCT SPECS: ${JSON.stringify(initialScrape.specs)}`,
      `REFERENCE SPECS (perangkat pengguna / referensi web terpisah): ${JSON.stringify(captured.specs)}`,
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
      message: "Mode live gagal, beralih ke analisis cadangan (mock)...",
    });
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
        category: session.product_specs.category,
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
    "Jawab pertanyaan lanjutan user dalam bahasa Indonesia yang natural, singkat (2-4 kalimat), jelas, dan HANYA membahas LOCKED PRODUCT berikut.",
    "ATURAN KETAT:",
    "1. JANGAN membahas atau mengganti ke produk/merek lain sebagai produk utama — produk yang sedang dibahas TETAP LOCKED PRODUCT di bawah.",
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
      "You are SiPasti, a grounded Indonesian shopping assistant answering a follow-up question strictly about the locked product in this chat session. Never hallucinate missing specs or switch products.",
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
        const wasUnresolvedProduct = existing.missing_fields.includes("product_name_or_screenshot");

        const updatedConversation: ConversationMessage[] = [
          ...existing.messages,
          ...(userReply ? [{ role: "user" as const, content: userReply }] : []),
        ];

        // If user was answering an unresolved Shopee/marketplace product link with a title,
        // pass that title as raw_text alongside the resolved marketplace URL!
        const nextRawText = wasUnresolvedProduct
          ? request.raw_text?.trim() || request.question?.trim() || existing.raw_text
          : existing.raw_text ?? request.raw_text ?? null;

        const nextQuestion = wasUnresolvedProduct
          ? existing.messages.find((m) => m.role === "user")?.content ?? request.question ?? null
          : existing.messages.find((m) => m.role === "user")?.content ?? request.question ?? null;

        const mergedRequest: AnalyzeRequest = {
          url: existing.product_url,
          raw_text: nextRawText,
          profile: request.profile ?? existing.profile,
          question: nextQuestion,
          image_base64: request.image_base64 ?? null,
          conversation: updatedConversation,
        };

        const bundle = await runCoreAnalysis(mergedRequest, config, existing.profile, onProgress);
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
                category: bundle.scraped.category,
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
            category: bundle.scraped.category,
            scrape_mode: bundle.scraped.scrape_mode,
            unresolved_product: bundle.scraped.unresolved_product,
          }
        : {
            description: request.raw_text?.trim() || bundle.response.product.title,
            specs: {},
            category: detectCategory(
              `${bundle.resolvedUrl ?? ""} ${request.raw_text ?? ""}`,
              bundle.response.product.marketplace,
            ),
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
