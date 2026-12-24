import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { Output, generateText, stepCountIs, tool, type LanguageModel } from "ai";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import {
  AnalyzeResponseSchema,
  IdentifyDeviceResponseSchema,
  type AlternativeProduct,
  type AnalyzeRequest,
  type AnalyzeResponse,
  type ConversationMessage,
  type IdentifyDeviceResponse,
  type UserProfile,
} from "../schemas.js";
import {
  detectCategory,
  detectMarketplace,
  extractPriceIdr,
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

const PLACEHOLDER_HEADLINE_RE =
  /^(?:memuat|loading|invoking\s+tool|processing|sedang\s+memproses|menganalisis|please\s+wait)\b/i;

export function normalizeAndValidateAnalysis(
  raw: Record<string, unknown>,
  fallbackProduct: ScrapedProductData["preview"] | null,
  fallbackAlternatives: AlternativeProduct[],
): AnalyzeResponse {
  const rawProduct =
    raw.product && typeof raw.product === "object"
      ? (raw.product as Record<string, unknown>)
      : {};

  const mergedProduct = {
    title:
      typeof rawProduct.title === "string" && rawProduct.title.trim().length > 0
        ? rawProduct.title.trim()
        : (fallbackProduct?.title ?? "Produk Marketplace"),
    price_idr:
      typeof rawProduct.price_idr === "number" && rawProduct.price_idr > 0
        ? Math.round(rawProduct.price_idr)
        : (fallbackProduct?.price_idr ?? null),
    marketplace:
      typeof rawProduct.marketplace === "string" && rawProduct.marketplace.trim().length > 0
        ? rawProduct.marketplace.trim()
        : (fallbackProduct?.marketplace ?? "Unknown"),
    rating:
      typeof rawProduct.rating === "number" && rawProduct.rating > 0
        ? rawProduct.rating
        : (fallbackProduct?.rating ?? null),
    review_count:
      typeof rawProduct.review_count === "number" && rawProduct.review_count > 0
        ? Math.round(rawProduct.review_count)
        : (fallbackProduct?.review_count ?? null),
    url:
      typeof rawProduct.url === "string" && rawProduct.url.trim().length > 0
        ? rawProduct.url.trim()
        : (fallbackProduct?.url ?? null),
    image_url:
      typeof rawProduct.image_url === "string" && rawProduct.image_url.trim().length > 0
        ? rawProduct.image_url.trim()
        : (fallbackProduct?.image_url ?? null),
  };

  const rawAlternatives = Array.isArray(raw.alternatives)
    ? (raw.alternatives as AlternativeProduct[])
    : [];
  const filteredRawAlternatives = filterMarketplaceAlternatives(rawAlternatives);
  const filteredFallbackAlternatives = filterMarketplaceAlternatives(fallbackAlternatives);

  const parsed = AnalyzeResponseSchema.parse({
    ...raw,
    status: "complete",
    clarification_question: null,
    missing_fields: [],
    product: mergedProduct,
    alternatives:
      filteredRawAlternatives.length > 0
        ? filteredRawAlternatives
        : raw.verdict === "green"
          ? []
          : filteredFallbackAlternatives,
    analysis_mode: "live",
  });

  const headline = parsed.headline.trim();
  const summary = parsed.summary.trim();
  const reasons = parsed.reasons.map((r) => r.trim()).filter(Boolean);
  const evidence = parsed.evidence.map((e) => e.trim()).filter(Boolean);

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
  return conversation.slice(firstAssistantIdx + 1).some((m) => m.role === "user" && m.content.trim().length > 0);
}

export function detectMissingContext(
  request: AnalyzeRequest,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
): AnalyzeResponse | null {
  const conversation = request.conversation ?? [];
  // Never trap the user in a clarification loop if they already answered a previous assistant question.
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
    (request.raw_text ? request.raw_text.split(/\r?\n/)[0]?.trim().slice(0, 120) : null) ||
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
      status: "needs_clarification",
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
      analysis_mode: config.analysisMode,
    });
  };

  // 1. Automotive sparepart compatibility
  if (isAutomotiveProduct(`${productHintText} ${request.question ?? ""}`)) {
    if (!hasVehicleInfo(userContextText)) {
      return buildClarification(
        "Ini mau dipasang di motor atau mobil tipe apa dan tahun berapa? Biar aku pastikan kode part dan ukurannya cocok.",
        ["vehicle_model", "vehicle_year"],
      );
    }
  }

  // 2. Charger / electronics compatibility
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

  // 3. Fashion sizing compatibility
  if (category === "fashion") {
    if (!hasBodySizeInfo(userContextText, profile)) {
      return buildClarification(
        "Biar rekomendasi ukurannya pas, tinggi dan berat badan kamu berapa (atau biasanya pakai ukuran baju apa, misalnya M/L/XL)? Kamu juga bisa unggah foto size chart kalau ada.",
        ["height_cm", "weight_kg"],
      );
    }
  }

  // 4. Daily bag / laptop sleeve compatibility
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

function enrichProfileFromText(request: AnalyzeRequest, visionContext: VisionExtractionResult | null): UserProfile {
  const base: UserProfile = {
    height_cm: request.profile?.height_cm ?? null,
    weight_kg: request.profile?.weight_kg ?? null,
    budget_idr: request.profile?.budget_idr ?? null,
    devices: [...(request.profile?.devices ?? [])],
    notes: request.profile?.notes ?? null,
  };

  const userText = [
    request.question ?? "",
    ...(request.conversation ?? []).filter((m) => m.role === "user").map((m) => m.content),
  ].join(" ");

  if (base.budget_idr == null) {
    base.budget_idr = extractPriceIdr(userText);
  }

  if (visionContext?.device_name && !base.devices.includes(visionContext.device_name)) {
    base.devices.push(visionContext.device_name);
  }

  if (base.devices.length === 0 && userText.trim().length > 0 && hasSpecificDeviceModel(userText)) {
    base.devices.push(userText.trim().slice(0, 120));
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
  scraped: ScrapedProductData | null;
  specs: Array<{ query: string; specs: Record<string, string>; notes: string[] }>;
  alternatives: AlternativeProduct[];
}

function buildAgentTools(
  config: AppConfig,
  captured: CapturedToolData,
  onProgress?: ProgressCallback,
) {
  return {
    scrape_product: tool({
      description:
        "Scrape structured product title, price in IDR, marketplace, rating, specs, and description from a marketplace URL or pasted product text.",
      inputSchema: z.object({
        url: z.string().optional().describe("Marketplace product URL (Shopee, Tokopedia, Steam, etc.)"),
        raw_text: z.string().optional().describe("Optional pasted product title or description"),
      }),
      execute: async ({ url, raw_text }) => {
        await onProgress?.({
          step: "scrape_product",
          tool: "scrape_product",
          message: "Mengambil detail & spesifikasi produk...",
        });
        const data = await scrapeProduct({ url, rawText: raw_text }, config);
        captured.scraped = data;
        return data;
      },
    }),
    search_specs: tool({
      description:
        "Look up technical specifications, charging wattage splits, sizing guidelines, or compatibility benchmarks.",
      inputSchema: z.object({
        query: z.string().describe("Product or device specification search query"),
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
        "Find better-fitting or budget-friendly alternative products on Indonesian marketplaces.",
      inputSchema: z.object({
        query: z.string().describe("Alternative product search query"),
        max_price_idr: z.number().int().positive().optional().describe("Optional max budget in IDR"),
        marketplace: z.string().optional().describe("Preferred marketplace (Shopee, Tokopedia, Steam)"),
        category: z.string().optional().describe("Product category"),
      }),
      execute: async ({ query, max_price_idr, marketplace, category }) => {
        await onProgress?.({
          step: "search_alternatives",
          tool: "search_alternatives",
          message: "Mencari alternatif produk yang lebih cocok...",
        });
        const alts = await searchAlternatives(
          { query, maxPriceIdr: max_price_idr, marketplace, category },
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
  effectiveProfile: UserProfile,
  visionContext: VisionExtractionResult | null,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<AnalyzeResponse> {
  await onProgress?.({
    step: "scrape_product",
    tool: "scrape_product",
    message: "Mengambil data produk dari tautan / teks...",
  });
  const scraped = await scrapeProduct(
    { url: request.url, rawText: request.raw_text },
    config,
  );

  await onProgress?.({
    step: "search_specs",
    tool: "search_specs",
    message: `Memverifikasi spesifikasi (${scraped.category}) terhadap profil kamu...`,
  });
  await searchSpecs({ query: scraped.preview.title, category: scraped.category }, config);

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

  const result = await buildDeterministicVerdict(
    scraped,
    effectiveProfile,
    combinedQuestion || null,
    visionContext,
    config,
    onProgress,
  );
  return AnalyzeResponseSchema.parse(result);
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
    const wattMatch = (specs.max_output_watt ?? "65W").match(/(\d+)/);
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
      `Spesifikasi produk: output maksimum ${watt}W (${specs.ports ?? "multi-port"}).`,
      `Pembagian daya dual-port: ${specs.dual_port_split ?? "USB-C1 45W + USB-C2 20W"}.`,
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
    let summary = `${preview.title} memiliki rating tinggi (${preview.rating ?? 4.8}/5) dan kapasitas ${watt}W yang memadai untuk profil perangkat serta budget kamu.`;
    let alternatives: AlternativeProduct[] = [];

    if (gaming && watt < 100) {
      verdict = "red";
      headline = `Daya ${watt}W kurang kuat untuk laptop gaming di profilmu`;
      summary = `${preview.title} hanya menyalurkan maksimal ${watt}W (dan turun jadi 45W saat 2 port aktif), tidak memadai untuk laptop gaming yang umumnya butuh minimal 100W PD.`;
      reasons.push("Laptop gaming umumnya butuh minimal 100W USB-C PD agar baterai tidak drop saat dipakai.");
      reasons.push("Saat dipakai bersamaan dengan HP, output USB-C1 turun ke 45W.");
      await onProgress?.({
        step: "search_alternatives",
        tool: "search_alternatives",
        message: "Mencari alternatif charger 100W GaN...",
      });
      alternatives = await searchAlternatives(
        { query: "charger 100w gan", marketplace: preview.marketplace, category: "charger" },
        config,
      );
    } else if ((laptop && wantsMulti && watt <= 65) || overBudget) {
      verdict = "yellow";
      if (laptop && wantsMulti && watt <= 65) {
        headline = "Aman untuk 1 device, tapi daya terbagi saat cas laptop + HP bareng";
        summary = `${preview.title} mendukung ${watt}W di satu port, tetapi ketika 2 port dipakai bersamaan daya USB-C1 turun menjadi 45W + 20W. Cukup untuk kerja ringan, namun pengisian laptop bisa melambat saat beban berat.`;
        reasons.push(`Single port ${watt}W cocok untuk laptop ultrabook, tapi split dual-port turun ke 45W + 20W.`);
        reasons.push("Jika sering charge laptop dan HP bersamaan sambil dipakai kerja, charger 100W lebih ideal.");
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
          query: laptop && wantsMulti ? "charger 100w gan" : "charger 65w gan",
          maxPriceIdr: profile.budget_idr,
          marketplace: preview.marketplace,
          category: "charger",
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
      status: "complete",
      clarification_question: null,
      missing_fields: [],
      verdict,
      headline,
      summary,
      reasons,
      evidence,
      product: preview,
      alternatives,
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
      `Rating toko/produk: ${preview.rating ?? 4.8}/5 (${preview.review_count ?? 0} ulasan).`,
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
      await onProgress?.({
        step: "search_alternatives",
        tool: "search_alternatives",
        message: "Mencari alternatif fashion sesuai budget...",
      });
      alternatives = await searchAlternatives(
        { query: preview.title, maxPriceIdr: profile.budget_idr, marketplace: preview.marketplace, category: "fashion" },
        config,
      );
    } else if (!hasMetrics) {
      verdict = "yellow";
      headline = `Kualitas oke, lengkapi tinggi & berat untuk kepastian size ${size}`;
      summary = `${preview.title} punya ulasan bagus, tapi tinggi/berat badan belum lengkap sehingga risiko salah ukuran masih ada.`;
      reasons.push("Data tinggi dan berat badan belum lengkap di UserProfile.");
    }

    return {
      status: "complete",
      clarification_question: null,
      missing_fields: [],
      verdict,
      headline,
      summary,
      reasons,
      evidence,
      product: preview,
      alternatives,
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
      await onProgress?.({
        step: "search_alternatives",
        tool: "search_alternatives",
        message: "Mencari backpack dengan slot laptop 16 inch...",
      });
      const alternatives = await searchAlternatives(
        { query: "backpack laptop 16 inch", maxPriceIdr: profile.budget_idr, marketplace: preview.marketplace, category: "bag" },
        config,
      );
      return {
        status: "complete",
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
        analysis_mode: "mock",
      };
    }

    if (overBudget) {
      await onProgress?.({
        step: "search_alternatives",
        tool: "search_alternatives",
        message: "Mencari alternatif tas harian sesuai budget...",
      });
      const alternatives = await searchAlternatives(
        { query: "tas ransel laptop", maxPriceIdr: profile.budget_idr, marketplace: preview.marketplace, category: "bag" },
        config,
      );
      return {
        status: "complete",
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
        analysis_mode: "mock",
      };
    }

    return {
      status: "complete",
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
      analysis_mode: "mock",
    };
  }

  if (category === "game") {
    const devicesText = profile.devices.join(" ").toLowerCase();
    const hasMacOnly = devicesText.includes("macbook") && !hasGamingLaptop(profile.devices);
    const hasGaming = hasGamingLaptop(profile.devices) || devicesText.includes("steam deck");
    const evidence = [
      `Platform: ${specs.platform ?? "Windows PC (Steam)"}.`,
      `Minimum GPU: ${specs.min_gpu ?? "GTX 1060"}, RAM: ${specs.min_ram ?? "12 GB"}.`,
      ...visionEvidence,
    ];
    if (profile.devices.length > 0) {
      evidence.push(`Perangkat di profil: ${profile.devices.join(", ")}.`);
    }

    if (hasMacOnly) {
      const alternatives = await searchAlternatives(
        { query: "macOS native Steam game", marketplace: "Steam", category: "game" },
        config,
      );
      return {
        status: "complete",
        clarification_question: null,
        missing_fields: [],
        verdict: "red",
        headline: "Tidak kompatibel langsung di MacBook tanpa translation layer",
        summary: `${preview.title} menargetkan Windows PC dengan GPU diskrit. Menjalankannya di MacBook membutuhkan CrossOver/Whisky dan performanya tidak dijamin stabil.`,
        reasons: [
          "Rilis utama di Steam menargetkan Windows 64-bit.",
          "Perangkat di profil hanya mencantumkan MacBook.",
        ],
        evidence,
        product: preview,
        alternatives,
        analysis_mode: "mock",
      };
    }

    return {
      status: "complete",
      clarification_question: null,
      missing_fields: [],
      verdict: hasGaming ? "green" : "yellow",
      headline: hasGaming
        ? "Siap dimainkan di perangkat gaming-mu"
        : "Pastikan GPU & RAM PC kamu memenuhi syarat minimum",
      summary: hasGaming
        ? `${preview.title} cocok dengan perangkatmu dan tersedia di Steam seharga ${formatIdr(preview.price_idr)}.`
        : `${preview.title} membutuhkan GPU diskrit (${specs.min_gpu}); lengkapi spek PC di profil untuk kepastian FPS.`,
      reasons: [
        `Kebutuhan minimum: ${specs.min_gpu} & ${specs.min_ram}.`,
        `Harga saat ini sekitar ${formatIdr(preview.price_idr)}.`,
      ],
      evidence,
      product: preview,
      alternatives: [],
      analysis_mode: "mock",
    };
  }

  // Generic product fallback
  const lowRating = preview.rating != null && preview.rating < 4.3;
  const evidence = [
    `Marketplace: ${preview.marketplace}.`,
    `Harga terdeteksi: ${formatIdr(preview.price_idr)}.`,
    ...visionEvidence,
  ];
  if (preview.rating != null) {
    evidence.push(`Rating ${preview.rating}/5 dari ${preview.review_count ?? 0} ulasan.`);
  }
  if (profile.notes) evidence.push(`Catatan profil: ${profile.notes}`);
  if (question) evidence.push(`Pertanyaan: ${question}`);

  if (lowRating) {
    return {
      status: "complete",
      clarification_question: null,
      missing_fields: [],
      verdict: "red",
      headline: "Rating produk tergolong rendah, sebaiknya cari alternatif",
      summary: `${preview.title} memiliki rating ${preview.rating}/5 yang menandakan risiko kualitas.`,
      reasons: ["Rating berada di bawah standar aman 4.5."],
      evidence,
      product: preview,
      alternatives: [],
      analysis_mode: "mock",
    };
  }

  if (overBudget) {
    const alternatives = await searchAlternatives(
      { query: preview.title, maxPriceIdr: profile.budget_idr, marketplace: preview.marketplace },
      config,
    );
    return {
      status: "complete",
      clarification_question: null,
      missing_fields: [],
      verdict: "yellow",
      headline: "Produk layak dipertimbangkan, tapi melebihi budget",
      summary: `${preview.title} terlihat solid dari sisi ulasan, namun harganya ${formatIdr(preview.price_idr)} di atas budget ${formatIdr(profile.budget_idr)}.`,
      reasons: [
        `Harga di atas budget profil (${formatIdr(profile.budget_idr)}).`,
        "Bandingkan dengan official store atau varian promo sebelum membeli.",
      ],
      evidence,
      product: preview,
      alternatives,
      analysis_mode: "mock",
    };
  }

  return {
    status: "complete",
    clarification_question: null,
    missing_fields: [],
    verdict: "green",
    headline: "Layak dibeli sesuai profil dan budget kamu",
    summary: `${preview.title} dari ${preview.marketplace} memiliki reputasi baik dan tidak melampaui budget yang ditetapkan.`,
    reasons: [
      "Rating dan jumlah ulasan produk tergolong baik.",
      "Harga berada dalam batas budget profil.",
    ],
    evidence,
    product: preview,
    alternatives: [],
    analysis_mode: "mock",
  };
}

export async function runCompatibilityAgent(
  request: AnalyzeRequest,
  config: AppConfig,
  onProgress?: ProgressCallback,
): Promise<AnalyzeResponse> {
  // Step 0a: Resolve marketplace shortlinks (tk.tokopedia.com, id.shp.ee, etc.) up front so
  // both clarification checks and scraping/LLM prompts always see the canonical product URL & title hint.
  let effectiveRequest: AnalyzeRequest = request;
  let resolvedHint: string | null = null;
  if (request.url && isShortlinkUrl(request.url)) {
    await onProgress?.({
      step: "resolve_url",
      message: "Membuka tautan pendek marketplace...",
    });
    const resolved = await resolveProductUrl(request.url);
    effectiveRequest = {
      ...request,
      url: resolved.resolvedUrl,
    };
    resolvedHint = resolved.titleHint;
  } else if (request.url) {
    resolvedHint = slugToTitle(request.url);
  }

  // Step 0b: If an image was attached, extract vision context first so it feeds both clarification check & verdict!
  let visionContext: VisionExtractionResult | null = null;
  if (effectiveRequest.image_base64 && effectiveRequest.image_base64.trim().length > 0) {
    await onProgress?.({
      step: "vision_extract",
      message: "Mengidentifikasi perangkat/gambar dari foto...",
    });
    visionContext = await extractContextFromImage(effectiveRequest.image_base64, config);
  }

  // Step 1: Fast multi-turn clarification check BEFORE running full web scraping & LLM verdict.
  const clarification = detectMissingContext(effectiveRequest, visionContext, config);
  if (clarification) {
    await onProgress?.({
      step: "needs_clarification",
      message: "Membutuhkan informasi tambahan dari pengguna...",
    });
    return clarification;
  }

  const effectiveProfile = enrichProfileFromText(effectiveRequest, visionContext);

  if (!config.llmConfigured) {
    return runMockCompatibilityAnalysis(
      effectiveRequest,
      effectiveProfile,
      visionContext,
      config,
      onProgress,
    );
  }

  // Step 1b: Pre-scrape product up front when live web keys are enabled so we immediately catch
  // unresolved numeric-only links (e.g. Shopee /product/<shop>/<item> blocked by anti-bot) without hallucinating!
  const initialScrape = await (async () => {
    await onProgress?.({
      step: "scrape_product",
      tool: "scrape_product",
      message: "Mengambil detail & spesifikasi produk dari tautan...",
    });
    return scrapeProduct(
      { url: effectiveRequest.url, rawText: effectiveRequest.raw_text },
      config,
    );
  })();

  if (
    initialScrape.unresolved_product &&
    !visionContext?.device_name &&
    !conversationHasUserFollowUp(effectiveRequest.conversation ?? [])
  ) {
    const resolvedUrl = initialScrape.preview.url ?? effectiveRequest.url ?? "";
    const mp = initialScrape.preview.marketplace;
    const clarificationQuestion = `Link ${mp} ini mengarah ke URL ID produk (${resolvedUrl}) tanpa nama produk di tautannya, dan halaman ${mp} memblokir pembacaan otomatis. Boleh paste judul produknya atau unggah screenshot halaman produknya supaya aku bisa analisis secara akurat?`;
    await onProgress?.({
      step: "needs_clarification",
      message: "Judul produk tidak bisa dibaca otomatis dari tautan marketplace ini...",
    });
    return AnalyzeResponseSchema.parse({
      status: "needs_clarification",
      clarification_question: clarificationQuestion,
      missing_fields: ["product_name_or_screenshot"],
      verdict: "yellow",
      headline: `Butuh judul atau screenshot produk ${mp} ini`,
      summary: clarificationQuestion,
      reasons: [
        `URL ${mp} yang sudah di-resolve tidak memuat nama produk di path-nya dan halaman memblokir pembacaan otomatis.`,
      ],
      evidence: [
        `URL hasil redirect: ${resolvedUrl}`,
        `Marketplace terdeteksi: ${mp}`,
      ],
      product: initialScrape.preview,
      alternatives: [],
      analysis_mode: config.analysisMode,
    });
  }

  const captured: CapturedToolData = {
    scraped: initialScrape,
    specs: [],
    alternatives: [],
  };

  try {
    await onProgress?.({
      step: "agent_start",
      message: `Memulai agen SiPasti (${config.activeLlmProvider})...`,
    });

    const model = resolveLanguageModel(config);
    const tools = buildAgentTools(config, captured, onProgress);

    const conversationText = (effectiveRequest.conversation ?? [])
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n");

    const researchPrompt = [
      "Kumpulkan informasi produk dan kecocokannya untuk pembeli di Indonesia menggunakan tools yang tersedia.",
      "PENTING: Analisis HARUS membahas produk aktual berikut (jangan menebak produk lain):",
      `Resolved URL produk: ${effectiveRequest.url ?? "(tidak ada)"}`,
      resolvedHint ? `Product Title Hint dari URL: ${resolvedHint}` : "",
      `Hasil scrape awal produk: ${JSON.stringify(initialScrape.preview)}`,
      `Deskripsi/Specs awal: ${initialScrape.description.slice(0, 900)}`,
      `Teks produk dari user: ${effectiveRequest.raw_text ?? "(tidak ada)"}`,
      `Profil pengguna: ${JSON.stringify(effectiveProfile)}`,
      `Pertanyaan pengguna: ${effectiveRequest.question ?? "(tidak ada)"}`,
      conversationText ? `Riwayat percakapan:\n${conversationText}` : "",
      visionContext ? `Hasil ekstraksi foto (Vision): ${JSON.stringify(visionContext)}` : "",
      "Langkah wajib:",
      "1. Gunakan judul produk aktual di atas untuk memanggil search_specs dan memverifikasi spesifikasi teknis/perbandingan terhadap profil & perangkat pengguna.",
      "2. Panggil search_alternatives dengan query produk pembanding di marketplace Indonesia (Tokopedia/Shopee/Blibli) bila relevan.",
      "3. Setelah tools selesai, tulis ringkasan analisis singkat dalam bahasa Indonesia.",
    ]
      .filter(Boolean)
      .join("\n");

    // Phase 1: Tool-calling loop WITHOUT response_format/json_schema so OpenAI-compatible
    // inference servers (e.g. Arnict/vLLM/OpenRouter) never override tool calls with dummy JSON.
    let agentNotes = "";
    try {
      const researchResult = await generateText({
        model,
        system:
          "You are SiPasti, an Indonesian pre-purchase compatibility research agent. Call the provided tools to inspect the product, verify specs, and gather alternatives before summarizing your findings.",
        messages: [{ role: "user", content: researchPrompt }],
        tools,
        stopWhen: stepCountIs(5),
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
      console.warn(`[SiPasti] Tool-calling phase failed (${msg}); continuing with deterministic scrape.`);
    }

    if (!captured.scraped) {
      await onProgress?.({
        step: "scrape_product",
        tool: "scrape_product",
        message: "Mengambil detail & spesifikasi produk secara langsung...",
      });
      captured.scraped = await scrapeProduct(
        { url: request.url, rawText: request.raw_text },
        config,
      );
    }
    if (captured.specs.length === 0) {
      const specLookup = await searchSpecs(
        { query: captured.scraped.preview.title, category: captured.scraped.category },
        config,
      );
      captured.specs.push({
        query: specLookup.query,
        specs: specLookup.specs,
        notes: specLookup.notes,
      });
    }
    if (captured.alternatives.length === 0) {
      captured.alternatives = await searchAlternatives(
        {
          query: captured.scraped.preview.title,
          maxPriceIdr: effectiveProfile.budget_idr,
          marketplace: captured.scraped.preview.marketplace,
          category: captured.scraped.category,
        },
        config,
      );
    }

    await onProgress?.({
      step: "synthesize",
      message: `Menyusun verdict akhir dari data produk (${config.activeLlmProvider})...`,
    });

    const synthesisPrompt = [
      "Berdasarkan data produk, spesifikasi, hasil foto (jika ada), riwayat percakapan, dan profil pengguna berikut, berikan keputusan kecocokan pembelian dalam bahasa Indonesia yang jujur, konkret, dan langsung dapat dipahami.",
      "DILARANG mengembalikan teks placeholder seperti 'Memuat...' atau field kosong.",
      `Product Preview: ${JSON.stringify(captured.scraped.preview)}`,
      `Product Description: ${captured.scraped.description.slice(0, 1500)}`,
      `Product Specs: ${JSON.stringify(captured.scraped.specs)}`,
      `Reference Specs: ${JSON.stringify(captured.specs)}`,
      `Candidate Alternatives: ${JSON.stringify(captured.alternatives)}`,
      `User Profile: ${JSON.stringify(effectiveProfile)}`,
      `User Question: ${request.question ?? "(tidak ada)"}`,
      conversationText ? `Conversation History:\n${conversationText}` : "",
      visionContext ? `Extracted Image Info: ${JSON.stringify(visionContext)}` : "",
      agentNotes ? `Agent Research Notes: ${agentNotes.slice(0, 1500)}` : "",
      "Aturan output:",
      "- status: 'complete', clarification_question: null, missing_fields: [].",
      "- verdict: 'green' (cocok), 'yellow' (ada catatan/kompromi), atau 'red' (tidak cocok).",
      "- headline: 1 kalimat ringkas & jelas dalam bahasa Indonesia.",
      "- summary: 2-3 kalimat ringkas menjelaskan alasan utama kecocokan terhadap profil/perangkat/budget.",
      "- reasons: minimal 2 poin alasan konkret.",
      "- evidence: minimal 2 fakta dari spesifikasi produk, harga, rating, foto, atau profil pengguna.",
      "- product: salin data Product Preview di atas secara lengkap (title, price_idr, marketplace, rating, review_count, url, image_url).",
      "- alternatives: HANYA gunakan URL marketplace Indonesia (tokopedia.com, shopee.co.id, atau blibli.com) dari Candidate Alternatives di atas; jangan sertakan link blog/artikel asing.",
      "- analysis_mode: 'live'.",
    ]
      .filter(Boolean)
      .join("\n");

    // Phase 2A: Structured JSON schema output WITHOUT tools.
    try {
      const structured = await generateText({
        model,
        system:
          "You are SiPasti, an Indonesian pre-purchase compatibility assistant. Produce a complete, concrete, non-empty structured compatibility verdict in Indonesian.",
        messages: [{ role: "user", content: synthesisPrompt }],
        output: Output.object({
          schema: AnalyzeResponseSchema,
        }),
      });

      await onProgress?.({
        step: "finalize",
        message: "Menyusun hasil akhir analisis...",
      });

      return normalizeAndValidateAnalysis(
        structured.output as unknown as Record<string, unknown>,
        captured.scraped.preview,
        captured.alternatives,
      );
    } catch (structuredError) {
      const msg = structuredError instanceof Error ? structuredError.message : String(structuredError);
      console.warn(`[SiPasti] Structured synthesis failed (${msg}); retrying with plain JSON prompt.`);
    }

    // Phase 2B: Plain-text JSON synthesis fallback.
    const plainJsonPrompt = [
      synthesisPrompt,
      "",
      "IMPORTANT: Return ONLY a single valid JSON object (no markdown fences, no <think> tags, no extra prose) matching this exact schema:",
      '{"status":"complete","clarification_question":null,"missing_fields":[],"verdict":"green"|"yellow"|"red","headline":"string","summary":"string","reasons":["string"],"evidence":["string"],"product":{"title":"string","price_idr":number|null,"marketplace":"string","rating":number|null,"review_count":number|null,"url":string|null,"image_url":string|null},"alternatives":[{"title":"string","price_idr":number|null,"reason":"string","url":string|null,"marketplace":"string"}],"analysis_mode":"live"}',
    ].join("\n");

    const plainResult = await generateText({
      model,
      system:
        "You are SiPasti, an Indonesian pre-purchase compatibility assistant. Return ONLY a complete, valid JSON object with populated Indonesian fields.",
      messages: [{ role: "user", content: plainJsonPrompt }],
    });

    const extracted = extractJsonObject(plainResult.text);
    if (typeof extracted !== "object" || extracted === null) {
      throw new Error("Plain-text JSON synthesis response is not an object.");
    }

    await onProgress?.({
      step: "finalize",
      message: "Menyusun hasil akhir analisis...",
    });

    return normalizeAndValidateAnalysis(
      extracted as Record<string, unknown>,
      captured.scraped.preview,
      captured.alternatives,
    );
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
    return runMockCompatibilityAnalysis(request, effectiveProfile, visionContext, config, onProgress);
  }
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
    "You are SiPasti Vision. Read the uploaded device photo or label carefully (model name, brand, input voltage, amperage, wattage, ports, or size specs) and extract accurate structured JSON.";
  const promptText =
    "Identify the device from this image. Read any visible text such as model name, generation, and electrical input rating (voltage, current, wattage). Return device_name, category (e.g. Laptop, Smartphone, Charger, Tablet, Automotive, Other), specs (include input_voltage, input_current, wattage_w, recommended_charger if visible), and analysis_mode='live'.";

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
      const validated = IdentifyDeviceResponseSchema.parse({
        ...(extracted as Record<string, unknown>),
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
