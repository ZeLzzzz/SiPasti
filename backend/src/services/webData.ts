import type { AppConfig } from "../config.js";
import type { AlternativeProduct, ProductPreview } from "../schemas.js";

const TAVILY_SEARCH_ENDPOINT = "https://api.tavily.com/search";
const TAVILY_EXTRACT_ENDPOINT = "https://api.tavily.com/extract";
const APIFY_CHEERIO_SYNC_ENDPOINT =
  "https://api.apify.com/v2/acts/apify~cheerio-scraper/run-sync-get-dataset-items?timeout=12&memory=256";
const BRIGHTDATA_ENDPOINT = "https://api.brightdata.com/request";

export type ProductCategory = "charger" | "fashion" | "bag" | "game" | "generic";

export interface ScrapedProductData {
  preview: ProductPreview;
  description: string;
  specs: Record<string, string>;
  category: ProductCategory;
  scrape_mode: "live" | "mock";
}

export interface SpecLookupResult {
  query: string;
  specs: Record<string, string>;
  notes: string[];
  source: "live" | "mock";
}

interface TavilySearchResultItem {
  title?: string;
  url?: string;
  content?: string;
  score?: number;
}

interface TavilySearchResponse {
  answer?: string;
  results?: TavilySearchResultItem[];
  images?: Array<string | { url?: string }>;
}

interface TavilyExtractResponse {
  results?: Array<{
    url?: string;
    raw_content?: string;
    images?: string[];
  }>;
  failed_results?: Array<{
    url?: string;
    error?: string;
  }>;
}

export function detectMarketplace(url?: string | null): string {
  if (!url || !url.trim()) return "Manual Input";
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("shopee")) return "Shopee";
    if (host.includes("tokopedia")) return "Tokopedia";
    if (host.includes("steampowered") || host.includes("steamcommunity")) return "Steam";
    if (host.includes("blibli")) return "Blibli";
    if (host.includes("lazada")) return "Lazada";
    if (host.includes("bukalapak")) return "Bukalapak";
    if (host.includes("amazon")) return "Amazon";
    return host.replace(/^www\./, "") || "Unknown";
  } catch {
    return "Unknown";
  }
}

export function extractPriceIdr(text: string): number | null {
  const rpMatch = text.match(/(?:Rp\.?\s*|IDR\s*)(\d{1,3}(?:[.,]\d{3})+|\d{4,9})/i);
  if (rpMatch?.[1]) {
    const digits = rpMatch[1].replace(/[^\d]/g, "");
    const value = Number.parseInt(digits, 10);
    if (Number.isFinite(value) && value >= 1_000 && value <= 500_000_000) {
      return value;
    }
  }
  const rbMatch = text.match(/(\d{2,4})\s?(?:rb|ribu)\b/i);
  if (rbMatch?.[1]) {
    const value = Number.parseInt(rbMatch[1], 10) * 1000;
    if (Number.isFinite(value)) return value;
  }
  return null;
}

export function detectCategory(text: string, marketplace: string): ProductCategory {
  const lowered = text.toLowerCase();
  if (
    marketplace === "Steam" ||
    ["steam", "game", "dlc", "cyberpunk", "elden ring", "gta", "rpg"].some((kw) =>
      lowered.includes(kw),
    )
  ) {
    return "game";
  }
  if (
    [
      "charger",
      "gan",
      "adapter",
      "adaptor",
      "powerbank",
      "power bank",
      "nexode",
      "65w",
      "100w",
      "usb-c",
      "type-c",
    ].some((kw) => lowered.includes(kw))
  ) {
    return "charger";
  }
  if (
    [
      "jaket",
      "jacket",
      "hoodie",
      "kaos",
      "t-shirt",
      "kemeja",
      "shirt",
      "celana",
      "pants",
      "jeans",
      "sweater",
      "crewneck",
      "sepatu",
      "baju",
      "oversize",
      "uniqlo",
    ].some((kw) => lowered.includes(kw))
  ) {
    return "fashion";
  }
  if (
    [
      "tas",
      "bag",
      "backpack",
      "ransel",
      "sling",
      "tote",
      "messenger",
      "daypack",
      "bodypack",
      "eiger",
    ].some((kw) => lowered.includes(kw))
  ) {
    return "bag";
  }
  return "generic";
}

export function slugToTitle(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    const ignored = new Set(["app", "product", "item", "p", "dp", "shop", "store"]);
    const segments = parsed.pathname
      .split("/")
      .map((s) => decodeURIComponent(s))
      .filter((s) => s.length > 0 && !ignored.has(s.toLowerCase()) && !/^[\d.i]+$/.test(s));

    if (segments.length === 0) return null;
    const longest = segments.reduce((a, b) => (b.length > a.length ? b : a));
    const withoutShopeeId = longest.replace(/-i\.\d+\.\d+$/, "");
    const cleaned = withoutShopeeId.replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned.length < 4) return null;
    return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
  } catch {
    return null;
  }
}

function extractMetaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i",
    ),
  ];
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isBlockedContent(text: string): boolean {
  const lowered = text.toLowerCase();
  if (text.trim().length < 80) return true;
  return [
    "access denied",
    "just a moment",
    "verify you are human",
    "enable javascript and cookies",
    "captcha",
  ].some((marker) => lowered.includes(marker) && text.length < 1200);
}

function extractRatingAndReviews(text: string): { rating: number | null; reviewCount: number | null } {
  const ratingMatch = text.match(/\b([34]\.\d|5\.0)\s*(?:\/\s*5|out of 5|bintang|stars?)/i);
  const reviewMatch = text.match(/(\d{1,3}(?:[.,]\d{3})+|\d{1,5})\s*(?:ulasan|penilaian|terjual|reviews?|ratings?)/i);
  const rating = ratingMatch?.[1] ? Number.parseFloat(ratingMatch[1]) : null;
  const reviewCount = reviewMatch?.[1]
    ? Number.parseInt(reviewMatch[1].replace(/[^\d]/g, ""), 10)
    : null;
  return {
    rating: rating !== null && Number.isFinite(rating) ? rating : null,
    reviewCount: reviewCount !== null && Number.isFinite(reviewCount) ? reviewCount : null,
  };
}

function firstImageUrl(images?: Array<string | { url?: string }>): string | null {
  if (!images || images.length === 0) return null;
  for (const item of images) {
    const url = typeof item === "string" ? item : item?.url;
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  return null;
}

async function tavilySearch(
  query: string,
  config: AppConfig,
  options: { maxResults?: number; includeImages?: boolean; includeDomains?: string[] } = {},
): Promise<TavilySearchResponse> {
  const started = Date.now();
  const response = await fetch(TAVILY_SEARCH_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.tavilyApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",
      max_results: options.maxResults ?? 5,
      include_answer: true,
      include_images: options.includeImages ?? false,
      ...(options.includeDomains && options.includeDomains.length > 0
        ? { include_domains: options.includeDomains }
        : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errText = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`Tavily Search HTTP ${response.status}: ${errText || response.statusText}`);
  }

  const data = (await response.json()) as TavilySearchResponse;
  console.info(
    `[SiPasti] Tavily search ok (results=${data.results?.length ?? 0}, hasAnswer=${Boolean(data.answer)}, ms=${Date.now() - started})`,
  );
  return data;
}

async function tavilyExtract(url: string, config: AppConfig): Promise<TavilyExtractResponse> {
  const started = Date.now();
  const response = await fetch(TAVILY_EXTRACT_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.tavilyApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      urls: [url],
      include_images: true,
    }),
    signal: AbortSignal.timeout(6_500),
  });

  if (!response.ok) {
    const errText = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`Tavily Extract HTTP ${response.status}: ${errText || response.statusText}`);
  }

  const data = (await response.json()) as TavilyExtractResponse;
  console.info(
    `[SiPasti] Tavily extract finished (results=${data.results?.length ?? 0}, failed=${data.failed_results?.length ?? 0}, ms=${Date.now() - started})`,
  );
  return data;
}

async function fetchViaApify(
  url: string,
  config: AppConfig,
): Promise<{ title: string | null; text: string; imageUrl: string | null } | null> {
  const started = Date.now();
  const response = await fetch(APIFY_CHEERIO_SYNC_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apifyApiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      startUrls: [{ url }],
      maxRequestsPerCrawl: 1,
      pageFunction: `async function pageFunction(context) {
        const { $, request } = context;
        const title = $('meta[property="og:title"]').attr('content') || $('title').text().trim();
        const image = $('meta[property="og:image"]').attr('content') || null;
        const desc = $('meta[name="description"]').attr('content') || '';
        const body = $('body').text().replace(/\\s+/g, ' ').trim().slice(0, 3000);
        return { url: request.url, title, image, text: (desc + ' ' + body).trim() };
      }`,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errText = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`Apify scrape HTTP ${response.status}: ${errText || response.statusText}`);
  }

  const items = (await response.json()) as Array<{
    title?: string;
    text?: string;
    image?: string | null;
  }>;
  console.info(`[SiPasti] Apify scrape finished (items=${items.length}, ms=${Date.now() - started})`);
  const first = items[0];
  if (!first?.text || isBlockedContent(first.text)) return null;
  return {
    title: first.title?.trim() || null,
    text: first.text.trim(),
    imageUrl: first.image ?? null,
  };
}

async function fetchViaBrightData(url: string, config: AppConfig): Promise<string> {
  const response = await fetch(BRIGHTDATA_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.brightdataApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      zone: config.brightdataZone,
      url,
      format: "raw",
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const errorBody = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(
      `Bright Data HTTP ${response.status} (zone=${config.brightdataZone}): ${errorBody || response.statusText}`,
    );
  }
  return response.text();
}

function mockScrapeProduct(params: {
  url?: string | null;
  rawText?: string | null;
}): ScrapedProductData {
  const url = params.url?.trim() || null;
  const rawText = params.rawText?.trim() || null;
  const marketplace = detectMarketplace(url);
  const combined = [url, rawText].filter(Boolean).join(" ");
  const category = detectCategory(combined, marketplace);
  const extractedPrice = extractPriceIdr(rawText ?? "");
  const titleFromSlug = slugToTitle(url);
  const firstLine = rawText ? rawText.split(/\r?\n/)[0]?.trim().slice(0, 120) : null;

  if (category === "charger") {
    const wattMatch = combined.match(/(\d{2,3})\s?w\b/i);
    const watt = wattMatch?.[1] ? Number.parseInt(wattMatch[1], 10) : 65;
    const title = titleFromSlug || firstLine || `UGREEN Nexode ${watt}W GaN 3-Port Charger`;
    const priceIdr = extractedPrice ?? (watt <= 65 ? 289_000 : 549_000);
    return {
      preview: {
        title,
        price_idr: priceIdr,
        marketplace,
        rating: 4.9,
        review_count: 2840,
        url,
        image_url: "https://placehold.co/600x600/png?text=GaN+Charger",
      },
      description:
        rawText ??
        `${title}. Mendukung USB-C PD 3.0 / PPS dengan pembagian daya otomatis saat multi-port aktif.`,
      specs: {
        max_output_watt: `${watt}W`,
        ports: "2x USB-C + 1x USB-A",
        single_port_output: `USB-C1 hingga ${watt}W PD 3.0 / PPS`,
        dual_port_split: watt <= 65 ? "USB-C1 45W + USB-C2 20W" : "USB-C1 65W + USB-C2 30W",
        triple_port_split:
          watt <= 65
            ? "USB-C1 45W + USB-C2 7.5W + USB-A 7.5W"
            : "USB-C1 45W + USB-C2 30W + USB-A 18W",
        technology: "GaN II",
      },
      category,
      scrape_mode: "mock",
    };
  }

  if (category === "fashion") {
    const title = titleFromSlug || firstLine || "Jaket Bomber Oversize Canvas Unisex";
    const priceIdr = extractedPrice ?? 249_000;
    return {
      preview: {
        title,
        price_idr: priceIdr,
        marketplace,
        rating: 4.8,
        review_count: 1120,
        url,
        image_url: "https://placehold.co/600x600/png?text=Apparel",
      },
      description:
        rawText ?? `${title}. Bahan katun kanvas nyaman dipakai harian, tersedia size M, L, XL.`,
      specs: {
        fit: combined.toLowerCase().includes("oversize") ? "Oversize / Relaxed" : "Regular Fit",
        material: "Cotton Canvas 100%",
        size_m: "LD 54cm, P 67cm (est. 160-170cm / 52-64kg)",
        size_l: "LD 57cm, P 70cm (est. 168-177cm / 63-76kg)",
        size_xl: "LD 60cm, P 73cm (est. 175-185cm / 75-88kg)",
      },
      category,
      scrape_mode: "mock",
    };
  }

  if (category === "bag") {
    const title = titleFromSlug || firstLine || "Daily Commuter Laptop Backpack 20L Water-Repellent";
    const priceIdr = extractedPrice ?? 325_000;
    const isSmall = combined.includes("14") || combined.toLowerCase().includes("sling");
    const maxLaptop = isSmall ? "14 inch" : "15.6 inch";
    return {
      preview: {
        title,
        price_idr: priceIdr,
        marketplace,
        rating: 4.8,
        review_count: 865,
        url,
        image_url: "https://placehold.co/600x600/png?text=Daily+Bag",
      },
      description:
        rawText ??
        `${title}. Kompartemen laptop empuk hingga ${maxLaptop} dengan bahan tahan percikan air.`,
      specs: {
        capacity: combined.toLowerCase().includes("sling") ? "12L" : "20L",
        laptop_compartment: `Hingga ${maxLaptop}`,
        water_resistance: "Water-repellent polyester + resleting YKK",
        weight: "780g",
      },
      category,
      scrape_mode: "mock",
    };
  }

  if (category === "game") {
    const title = titleFromSlug || firstLine || "Cyberpunk 2077 (PC Steam)";
    const priceIdr = extractedPrice ?? 299_000;
    return {
      preview: {
        title,
        price_idr: priceIdr,
        marketplace,
        rating: 4.7,
        review_count: 15420,
        url,
        image_url: "https://placehold.co/600x600/png?text=Steam+Game",
      },
      description:
        rawText ?? `${title}. Membutuhkan Windows 64-bit, GPU diskrit, dan penyimpanan SSD.`,
      specs: {
        platform: "Windows PC (Steam)",
        min_gpu: "NVIDIA GTX 1060 6GB / Radeon RX 580",
        rec_gpu: "NVIDIA RTX 2060 Super / RX 6700 XT",
        min_ram: "12 GB RAM",
        storage: "70 GB SSD",
      },
      category,
      scrape_mode: "mock",
    };
  }

  const title = titleFromSlug || firstLine || "Produk Marketplace";
  return {
    preview: {
      title,
      price_idr: extractedPrice ?? 199_000,
      marketplace,
      rating: 4.7,
      review_count: 340,
      url,
      image_url: "https://placehold.co/600x600/png?text=Product",
    },
    description: rawText ?? `${title} dari ${marketplace}.`,
    specs: {
      marketplace,
      warranty: "Garansi toko 7 hari",
    },
    category,
    scrape_mode: "mock",
  };
}

export async function scrapeProduct(
  params: { url?: string | null; rawText?: string | null },
  config: AppConfig,
): Promise<ScrapedProductData> {
  const url = params.url?.trim() || null;
  const rawText = params.rawText?.trim() || null;
  const marketplace = detectMarketplace(url);
  const slugTitle = slugToTitle(url);
  const firstLine = rawText ? rawText.split(/\r?\n/)[0]?.trim().slice(0, 120) : null;

  // 1. Primary live path: Tavily Extract -> fallback to Tavily Search enrichment from URL slug / raw text.
  if (config.tavilyConfigured) {
    if (url) {
      try {
        const extracted = await tavilyExtract(url, config);
        const page = extracted.results?.[0];
        if (page?.raw_content && !isBlockedContent(page.raw_content)) {
          const text = page.raw_content.replace(/\s+/g, " ").trim();
          const title = slugTitle || firstLine || text.slice(0, 90);
          const priceIdr = extractPriceIdr(text) ?? extractPriceIdr(rawText ?? "");
          const { rating, reviewCount } = extractRatingAndReviews(text);
          const category = detectCategory(`${url} ${title} ${text.slice(0, 600)}`, marketplace);

          return {
            preview: {
              title: title.slice(0, 180),
              price_idr: priceIdr,
              marketplace,
              rating,
              review_count: reviewCount,
              url,
              image_url: firstImageUrl(page.images),
            },
            description: text.slice(0, 2000),
            specs: {
              data_source: "tavily_extract",
              marketplace,
            },
            category,
            scrape_mode: "live",
          };
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`[SiPasti] Tavily extract skipped (${msg}); enriching via Tavily search.`);
      }
    }

    const searchSubject = slugTitle || firstLine || url || "";
    if (searchSubject.length >= 3) {
      try {
        const query = `${searchSubject} harga Indonesia spesifikasi review ${marketplace !== "Manual Input" ? marketplace : ""}`.trim();
        const searchData = await tavilySearch(query, config, {
          maxResults: 5,
          includeImages: true,
        });
        const results = searchData.results ?? [];
        if (searchData.answer || results.length > 0) {
          const combinedText = [
            searchData.answer ?? "",
            ...results.map((r) => `${r.title ?? ""} ${r.content ?? ""}`),
            rawText ?? "",
          ]
            .join("\n")
            .trim();

          const title = slugTitle || firstLine || results[0]?.title?.slice(0, 160) || "Produk Marketplace";
          const priceIdr = extractPriceIdr(rawText ?? "") ?? extractPriceIdr(combinedText);
          const { rating, reviewCount } = extractRatingAndReviews(combinedText);
          const category = detectCategory(`${url ?? ""} ${title} ${combinedText.slice(0, 800)}`, marketplace);

          const specs: Record<string, string> = {
            data_source: "tavily_search_enrichment",
            marketplace,
          };
          if (searchData.answer) {
            specs.web_summary = searchData.answer.slice(0, 600);
          }
          results.slice(0, 3).forEach((item, idx) => {
            if (item.url) {
              specs[`source_${idx + 1}`] = `${item.title ?? "Web"} (${item.url})`;
            }
          });

          return {
            preview: {
              title: title.slice(0, 180),
              price_idr: priceIdr,
              marketplace,
              rating,
              review_count: reviewCount,
              url,
              image_url: firstImageUrl(searchData.images),
            },
            description: combinedText.slice(0, 2200),
            specs,
            category,
            scrape_mode: "live",
          };
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`[SiPasti] Tavily search enrichment failed: ${msg}`);
      }
    }
  }

  // 2. Secondary live path: Apify lightweight scrape if configured.
  if (config.apifyConfigured && url) {
    try {
      const apifyResult = await fetchViaApify(url, config);
      if (apifyResult) {
        const title = apifyResult.title || slugTitle || firstLine || "Produk Marketplace";
        const fullText = `${title} ${apifyResult.text} ${rawText ?? ""}`;
        const priceIdr = extractPriceIdr(fullText);
        const { rating, reviewCount } = extractRatingAndReviews(fullText);
        const category = detectCategory(`${url} ${fullText.slice(0, 800)}`, marketplace);

        return {
          preview: {
            title: title.slice(0, 180),
            price_idr: priceIdr,
            marketplace,
            rating,
            review_count: reviewCount,
            url,
            image_url: apifyResult.imageUrl,
          },
          description: apifyResult.text.slice(0, 2000),
          specs: {
            data_source: "apify",
            marketplace,
          },
          category,
          scrape_mode: "live",
        };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Apify scrape fallback: ${msg}`);
    }
  }

  // 3. Optional Bright Data fallback if configured.
  if (config.brightdataConfigured && url) {
    try {
      const html = await fetchViaBrightData(url, config);
      const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || null;
      const title =
        extractMetaContent(html, "og:title") ||
        titleTag ||
        slugTitle ||
        "Produk Marketplace";
      const plainText = stripHtml(html);
      const description =
        extractMetaContent(html, "og:description") ||
        extractMetaContent(html, "description") ||
        plainText.slice(0, 1200) ||
        rawText ||
        title;
      const imageUrl = extractMetaContent(html, "og:image");
      const fullText = `${title} ${description} ${plainText.slice(0, 2000)}`;
      const priceIdr = extractPriceIdr(fullText) ?? extractPriceIdr(rawText ?? "");
      const { rating, reviewCount } = extractRatingAndReviews(fullText);
      const category = detectCategory(`${url} ${title} ${description}`, marketplace);

      return {
        preview: {
          title: title.slice(0, 180),
          price_idr: priceIdr,
          marketplace,
          rating,
          review_count: reviewCount,
          url,
          image_url: imageUrl,
        },
        description: description.slice(0, 2000),
        specs: {
          data_source: "brightdata_web_unlocker",
          marketplace,
        },
        category,
        scrape_mode: "live",
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Bright Data scrape fallback: ${msg}`);
      if (!config.allowMockFallback) {
        throw error;
      }
    }
  }

  if (
    !config.allowMockFallback &&
    (config.tavilyConfigured || config.apifyConfigured || config.brightdataConfigured)
  ) {
    throw new Error("Live product scraping failed and mock fallback is disabled.");
  }

  return mockScrapeProduct(params);
}

export async function searchSpecs(
  params: { query: string; category?: string },
  config: AppConfig,
): Promise<SpecLookupResult> {
  const query = params.query.trim();
  const lowered = `${query} ${params.category ?? ""}`.toLowerCase();

  if (config.tavilyConfigured) {
    try {
      const enrichedQuery =
        params.category === "charger"
          ? `${query} specifications port power split wattage review`
          : `${query} specifications dimensions compatibility review`;
      const data = await tavilySearch(enrichedQuery, config, { maxResults: 4 });
      const specs: Record<string, string> = {
        data_source: "tavily_search",
      };
      const notes: string[] = [];

      if (data.answer) {
        specs.summary = data.answer.slice(0, 700);
        notes.push(data.answer.slice(0, 400));
      }

      (data.results ?? []).slice(0, 3).forEach((item, idx) => {
        const snippet = (item.content ?? "").replace(/\s+/g, " ").trim().slice(0, 320);
        if (snippet) {
          specs[`ref_${idx + 1}`] = snippet;
        }
        if (item.url) {
          notes.push(`Sumber: ${item.title ?? "Web"} (${item.url})`);
        }
      });

      if (Object.keys(specs).length > 1) {
        return {
          query,
          specs,
          notes,
          source: "live",
        };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Tavily searchSpecs fallback: ${msg}`);
      if (!config.allowMockFallback) {
        throw error;
      }
    }
  }

  if (config.brightdataConfigured) {
    try {
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${query} specs`)}`;
      const html = await fetchViaBrightData(searchUrl, config);
      const snippet = stripHtml(html).slice(0, 800);
      return {
        query,
        specs: { search_snippet: snippet },
        notes: ["Diambil via Bright Data Web Unlocker."],
        source: "live",
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Bright Data searchSpecs fallback: ${msg}`);
      if (!config.allowMockFallback) {
        throw error;
      }
    }
  }

  if (lowered.includes("charger") || lowered.includes("gan") || lowered.includes("65w") || lowered.includes("macbook")) {
    return {
      query,
      specs: {
        macbook_pd_requirement: "65W–96W optimal (45W hanya cukup untuk kerja ringan)",
        smartphone_fast_charge: "20W–30W USB-C PD / PPS",
        typical_65w_dual_split: "45W (USB-C1) + 20W (USB-C2)",
        typical_100w_dual_split: "65W (USB-C1) + 30W (USB-C2)",
      },
      notes: [
        "Charger 65W multi-port membagi daya menjadi 45W+20W saat 2 port aktif bersamaan.",
        "Untuk cas laptop + HP bersamaan tanpa throttling, rekomendasi minimal 100W GaN.",
      ],
      source: "mock",
    };
  }

  if (lowered.includes("jaket") || lowered.includes("hoodie") || lowered.includes("fashion") || lowered.includes("size")) {
    return {
      query,
      specs: {
        fit_guideline: "Oversize turun 1 ukuran jika ingin pas; regular fit ikuti lingkar dada.",
        size_reference_l: "Tinggi 168-177cm, berat 63-76kg",
      },
      notes: ["Periksa toleransi jahitan 1-2 cm pada size chart brand lokal."],
      source: "mock",
    };
  }

  if (lowered.includes("tas") || lowered.includes("bag") || lowered.includes("backpack")) {
    return {
      query,
      specs: {
        laptop_14_width_cm: "31-33 cm",
        laptop_16_width_cm: "35.5-37 cm",
        recommended_commuter_volume: "18L–24L dengan kompartemen empuk",
      },
      notes: ["Laptop 16 inch membutuhkan kompartemen khusus minimal 15.6-16 inch."],
      source: "mock",
    };
  }

  return {
    query,
    specs: {
      general_check: "Bandingkan spesifikasi utama, garansi resmi, dan ulasan pembeli terverifikasi.",
    },
    notes: ["Tambahkan TAVILY_API_KEY untuk pencarian spesifikasi live dari web."],
    source: "mock",
  };
}

export async function searchAlternatives(
  params: {
    query: string;
    maxPriceIdr?: number | null;
    marketplace?: string;
    category?: string;
  },
  config: AppConfig,
): Promise<AlternativeProduct[]> {
  const lowered = `${params.query} ${params.category ?? ""}`.toLowerCase();
  const preferredMarketplace =
    params.marketplace && params.marketplace !== "Manual Input" ? params.marketplace : "Shopee";

  if (config.tavilyConfigured) {
    try {
      const budgetHint =
        params.maxPriceIdr && params.maxPriceIdr > 0
          ? `harga dibawah Rp ${params.maxPriceIdr.toLocaleString("id-ID")}`
          : "harga Indonesia";
      const searchQuery = `${params.query} ${budgetHint} Tokopedia Shopee Blibli official store`;
      const data = await tavilySearch(searchQuery, config, { maxResults: 5 });
      const seenUrls = new Set<string>();
      const liveAlternatives: AlternativeProduct[] = [];

      for (const item of data.results ?? []) {
        const itemUrl = item.url?.trim();
        const itemTitle = item.title?.trim();
        if (!itemUrl || !itemTitle || seenUrls.has(itemUrl)) continue;
        seenUrls.add(itemUrl);

        const content = (item.content ?? "").replace(/\s+/g, " ").trim();
        const detectedPrice = extractPriceIdr(`${itemTitle} ${content}`);
        const marketplace = detectMarketplace(itemUrl);

        liveAlternatives.push({
          title: itemTitle.slice(0, 140),
          price_idr: detectedPrice,
          reason:
            content.slice(0, 220) ||
            `Alternatif dari ${marketplace} yang relevan dengan pencarian "${params.query}".`,
          url: itemUrl,
          marketplace,
        });

        if (liveAlternatives.length >= 3) break;
      }

      if (liveAlternatives.length > 0) {
        return liveAlternatives;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Tavily searchAlternatives fallback: ${msg}`);
      if (!config.allowMockFallback) {
        throw error;
      }
    }
  }

  if (config.brightdataConfigured) {
    try {
      const searchUrl =
        preferredMarketplace === "Tokopedia"
          ? `https://www.tokopedia.com/search?q=${encodeURIComponent(params.query)}`
          : `https://shopee.co.id/search?keyword=${encodeURIComponent(params.query)}`;
      const html = await fetchViaBrightData(searchUrl, config);
      const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
      if (titleTag) {
        return [
          {
            title: `${params.query} (${preferredMarketplace} Live Search)`,
            price_idr: params.maxPriceIdr ?? null,
            reason: `Hasil pencarian live di ${preferredMarketplace}: ${titleTag.slice(0, 90)}`,
            url: searchUrl,
            marketplace: preferredMarketplace,
          },
        ];
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Bright Data searchAlternatives fallback: ${msg}`);
      if (!config.allowMockFallback) {
        throw error;
      }
    }
  }

  if (lowered.includes("charger") || lowered.includes("gan") || lowered.includes("100w") || lowered.includes("65w")) {
    const candidates: AlternativeProduct[] = [
      {
        title: "UGREEN Nexode 100W GaN 4-Port Charger",
        price_idr: 549_000,
        reason: "Saat 2 port aktif tetap menyalurkan 65W ke laptop + 30W ke HP tanpa throttling.",
        url: "https://shopee.co.id/search?keyword=ugreen+nexode+100w+gan",
        marketplace: preferredMarketplace,
      },
      {
        title: "Anker Prime 100W GaN Wall Charger",
        price_idr: 629_000,
        reason: "Manajemen suhu GaN lebih stabil untuk pemakaian multi-port jangka panjang.",
        url: "https://www.tokopedia.com/search?q=anker+100w+gan",
        marketplace: "Tokopedia",
      },
      {
        title: "Baseus GaN5 Pro 65W Fast Charger",
        price_idr: 229_000,
        reason: "Alternatif 65W PD/PPS dengan harga lebih ramah budget.",
        url: "https://shopee.co.id/search?keyword=baseus+gan5+pro+65w",
        marketplace: preferredMarketplace,
      },
    ];
    if (params.maxPriceIdr && params.maxPriceIdr < 400_000) {
      return [candidates[2], candidates[0]];
    }
    return [candidates[0], candidates[1]];
  }

  if (lowered.includes("jaket") || lowered.includes("fashion") || lowered.includes("hoodie")) {
    return [
      {
        title: "Erigo / Roughneck Everyday Canvas Jacket",
        price_idr: 189_000,
        reason: "Model serupa dengan size chart jelas dan harga lebih ekonomis.",
        url: "https://www.tokopedia.com/search?q=jaket+canvas+unisex",
        marketplace: "Tokopedia",
      },
    ];
  }

  if (lowered.includes("tas") || lowered.includes("bag") || lowered.includes("backpack")) {
    return [
      {
        title: "Bodypack / Eiger Commuter Backpack 16 Inch 22L",
        price_idr: 349_000,
        reason: "Kompartemen laptop empuk hingga 16 inch dan tahan percikan hujan.",
        url: "https://www.tokopedia.com/search?q=backpack+laptop+16+inch+waterproof",
        marketplace: "Tokopedia",
      },
      {
        title: "Torch Daily Laptop Backpack 18L",
        price_idr: 245_000,
        reason: "Ringan, water-repellent, dan lebih masuk ke budget harian.",
        url: "https://shopee.co.id/search?keyword=torch+backpack+laptop+18l",
        marketplace: "Shopee",
      },
    ];
  }

  if (lowered.includes("game") || lowered.includes("steam")) {
    return [
      {
        title: "Baldur's Gate 3 / Hades II (Native macOS & Windows)",
        price_idr: 245_000,
        reason: "Mendukung macOS Apple Silicon dan Windows secara native di Steam.",
        url: "https://store.steampowered.com/",
        marketplace: "Steam",
      },
    ];
  }

  return [
    {
      title: `${params.query} (Official Store / Varian Hemat)`,
      price_idr: params.maxPriceIdr ?? 179_000,
      reason: "Opsi dari Official Store dengan harga lebih sesuai budget.",
      url:
        preferredMarketplace === "Tokopedia"
          ? `https://www.tokopedia.com/search?q=${encodeURIComponent(params.query)}`
          : `https://shopee.co.id/search?keyword=${encodeURIComponent(params.query)}`,
      marketplace: preferredMarketplace,
    },
  ];
}
