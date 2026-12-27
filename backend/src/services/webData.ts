import type { AppConfig } from "../config.js";
import type {
  AlternativeProduct,
  PreviewRequest,
  PreviewResponse,
  ProductPreview,
} from "../schemas.js";
import { readShopPage, type ShopPage } from "./shopPage.js";
import {
  tavilyReadPage,
  tavilySearch,
  type TavilySearchResultItem,
} from "./tavily.js";
const APIFY_CHEERIO_SYNC_ENDPOINT =
  "https://api.apify.com/v2/acts/apify~cheerio-scraper/run-sync-get-dataset-items?timeout=12&memory=256";
const BRIGHTDATA_ENDPOINT = "https://api.brightdata.com/request";

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const INDONESIAN_MARKETPLACE_DOMAINS = [
  "tokopedia.com",
  "shopee.co.id",
  "blibli.com",
] as const;

/** Followed when sent as the product link, but they can point anywhere. */
const GENERIC_SHORTLINK_HOSTS = ["bit.ly", "tinyurl.com", "t.co"];

const SHORTLINK_HOSTS = new Set([
  "tk.tokopedia.com",
  "tokopedia.link",
  "id.shp.ee",
  "shp.ee",
  "shope.ee",
  "s.shopee.co.id",
  "blibli.app.link",
  ...GENERIC_SHORTLINK_HOSTS,
]);

const WRAPPER_URL_PARAMS = ["redir", "redirect", "url", "target", "af_web_dp", "deep_link_value"];

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "sp_atk",
  "xptdk",
  "uls_trackid",
  "d_id",
  "extparam",
  "aff_unique_id",
  "src",
  "gclid",
  "fbclid",
  "share_source",
  "smtt",
  "mmp_pid",
  "publish_id",
  "whid",
  "is_from_signup",
]);

const TOKOPEDIA_NON_PRODUCT_FIRST_SEGMENTS = new Set([
  "find",
  "search",
  "p",
  "discovery",
  "promo",
  "blog",
  "help",
  "katalog",
  "tag",
  "hot",
  "recommended",
  "rekomendasi",
  "official-store",
  "cart",
  "login",
  "register",
  "wishlist",
  "tokopedia-care",
  "s",
  "v",
  "mitra",
  "now",
  "play",
  "feed",
  "artikel",
]);

const TOKOPEDIA_NON_PRODUCT_SECOND_SEGMENTS = new Set([
  "product",
  "review",
  "info",
  "etalase",
  "home",
  "page",
]);

const TRUSTED_MARKETPLACE_IMAGE_HOSTS: Record<string, string[]> = {
  Tokopedia: ["images.tokopedia.net", "ecs7.tokopedia.net", "p16-images-sign-sg.tokopedia-static.net", "tokopedia-static.net"],
  Shopee: ["susercontent.com", "cf.shopee.co.id", "down-id.img.susercontent.com"],
  Blibli: ["static-src.com", "blibli.com"],
};

const BLOCKED_IMAGE_HOST_MARKERS = [
  "lookaside.instagram.com",
  "placehold.co",
  "media-amazon.com",
  "images-na.ssl-images-amazon.com",
  "gravatar.com",
  "favicon",
];

export type MockCategory = "charger" | "fashion" | "bag" | "game" | "generic";

export interface ResolvedProductUrl {
  originalUrl: string;
  resolvedUrl: string;
  marketplace: string;
  titleHint: string | null;
  wasRedirected: boolean;
  isShortlinkUnresolved: boolean;
}

export interface ScrapedProductData {
  preview: ProductPreview;
  description: string;
  specs: Record<string, string>;
  scrape_mode: "live" | "mock";
  reviews_checked: boolean;
  unresolved_product?: boolean;
  /** The shop answered that this product does not exist. */
  page_gone?: boolean;
}

/** One product page, as far as it could be read. */
interface ProductPage {
  status: "read" | "unreadable" | "gone";
  source: "shop_page" | "tavily_extract";
  title: string | null;
  details: Omit<ProductPreview, "title" | "marketplace" | "url">;
  description: string;
}

export interface SpecLookupResult {
  query: string;
  specs: Record<string, string>;
  notes: string[];
  source: "live" | "mock" | "unavailable";
}

export function isShortlinkUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    return SHORTLINK_HOSTS.has(parsed.hostname.toLowerCase().replace(/^www\./, ""));
  } catch {
    return false;
  }
}

export function isIndonesianMarketplaceUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();
    return INDONESIAN_MARKETPLACE_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

/** The first marketplace link in a text the user pasted or shared. */
export function findMarketplaceLink(text: string): string | null {
  return (
    extractUrls(text).find(
      (url) =>
        isIndonesianMarketplaceUrl(url) ||
        (isShortlinkUrl(url) && !GENERIC_SHORTLINK_HOSTS.includes(new URL(url).hostname)),
    ) ?? null
  );
}

export function extractUrls(text: string): string[] {
  return (text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) ?? []).map((u) =>
    u.replace(/[.,!?;:)\]]+$/, ""),
  );
}

/**
 * Strictly validates that a URL is an actual product detail page (PDP) on
 * tokopedia.com, shopee.co.id, or blibli.com — rejecting /find/, /search,
 * category, editorial/blog, and shop-home pages.
 */
export function isRealMarketplaceProductPageUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "");
    const segments = path.split("/").filter(Boolean);

    if (host === "tokopedia.com" || host === "www.tokopedia.com" || host === "m.tokopedia.com") {
      if (segments.length < 2) return false;
      const first = segments[0].toLowerCase();
      const second = segments[1].toLowerCase();
      if (TOKOPEDIA_NON_PRODUCT_FIRST_SEGMENTS.has(first)) return false;
      if (TOKOPEDIA_NON_PRODUCT_SECOND_SEGMENTS.has(second)) return false;
      // Product slugs on Tokopedia have multiple words separated by hyphens or trailing numeric ID.
      return second.length >= 6 && (second.includes("-") || /\d{5,}/.test(second));
    }

    if (host === "shopee.co.id" || host === "www.shopee.co.id") {
      if (/^\/product\/\d+\/\d+$/i.test(path)) return true;
      if (segments.length === 1 && /-i\.\d+\.\d+$/i.test(segments[0])) return true;
      return false;
    }

    if (host === "blibli.com" || host === "www.blibli.com") {
      return /^\/p\/[^/]+\/(?:ps|pc)--[A-Za-z0-9-]+$/i.test(path);
    }

    return false;
  } catch {
    return false;
  }
}

export function isTrustedMarketplaceImageUrl(
  imageUrl?: string | null,
  marketplace?: string | null,
): boolean {
  if (!imageUrl || !imageUrl.trim()) return false;
  const trimmed = imageUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  const lowered = trimmed.toLowerCase();
  if (BLOCKED_IMAGE_HOST_MARKERS.some((marker) => lowered.includes(marker))) {
    return false;
  }
  // Skip SVG icons / logos / banners / sprites
  if (/\.(?:svg|ico)(?:\?|$)/i.test(lowered) || /(?:logo|icon|badge|sprite|banner-promo|avatar)/i.test(lowered)) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (marketplace && TRUSTED_MARKETPLACE_IMAGE_HOSTS[marketplace]) {
      return TRUSTED_MARKETPLACE_IMAGE_HOSTS[marketplace].some(
        (allowed) => host === allowed || host.endsWith(`.${allowed}`),
      );
    }
    return Object.values(TRUSTED_MARKETPLACE_IMAGE_HOSTS)
      .flat()
      .some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export function cleanTrackingParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.includes("://") ? rawUrl : `https://${rawUrl}`);
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lowered = key.toLowerCase();
      if (lowered.startsWith("utm_") || TRACKING_PARAMS.has(lowered)) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function unwrapWrapperUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.includes("://") ? rawUrl : `https://${rawUrl}`);
    for (const param of WRAPPER_URL_PARAMS) {
      const candidate = parsed.searchParams.get(param);
      if (candidate && /^https?:\/\//i.test(candidate.trim())) {
        return candidate.trim();
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function detectMarketplace(url?: string | null): string {
  if (!url || !url.trim()) return "Manual Input";
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("shopee") || host.includes("shp.ee")) return "Shopee";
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
  const subtotalMatch = text.match(/Subtotal[\s\r\n:]*Rp\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,9})/i);
  if (subtotalMatch?.[1]) {
    const digits = subtotalMatch[1].replace(/[^\d]/g, "");
    const value = Number.parseInt(digits, 10);
    if (Number.isFinite(value) && value >= 1_000 && value <= 500_000_000) {
      return value;
    }
  }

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

/**
 * Mock mode only (no LLM key): crude keyword guess that picks which canned data to show.
 * Never call this when config.llmConfigured is true.
 */
export function guessMockCategory(text: string, marketplace: string): MockCategory {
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
  if (!url || !url.trim()) return null;
  if (isShortlinkUrl(url)) return null;

  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase();
    const ignored = new Set([
      "app",
      "product",
      "item",
      "p",
      "dp",
      "shop",
      "store",
      "find",
      "search",
      "list",
      "universal-link",
    ]);

    let segments = parsed.pathname
      .split("/")
      .map((s) => decodeURIComponent(s))
      .filter((s) => s.length > 0 && !ignored.has(s.toLowerCase()) && !/^[\d.i]+$/.test(s));

    if (host.endsWith("tokopedia.com") && segments.length >= 2) {
      segments = segments.slice(1);
    }

    if (segments.length === 0) return null;

    const longest = segments.reduce((a, b) => (b.length > a.length ? b : a));
    const slug = longest
      .replace(/-i\.\d+\.\d+$/i, "")
      .replace(/(?:-\d{8,})+$/g, "")
      .replace(/-[0-9a-f]{5,}$/i, "");

    const cleaned = slug.replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned.length < 4 || (!cleaned.includes(" ") && /^[A-Za-z0-9]{5,14}$/.test(cleaned))) {
      return null;
    }

    return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
  } catch {
    return null;
  }
}

export function extractRawTextTitle(rawText: string): string {
  const firstLine = rawText.split(/\r?\n/)[0]?.trim() ?? rawText.trim();
  // Take up to the first sentence / price separator for a clean locked product title.
  const beforePeriod = firstLine.split(/\.\s+/)[0]?.trim() ?? firstLine;
  const cleaned = beforePeriod
    .replace(/\s*(?:Rp\.?\s*|IDR\s*)(\d{1,3}(?:[.,]\d{3})+|\d{4,9})\b.*$/i, "")
    .replace(/[,\s-]+$/, "")
    .trim();
  return (cleaned.length >= 4 ? cleaned : firstLine).slice(0, 140);
}

export async function resolveProductUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedProductUrl> {
  const originalUrl = rawUrl.trim();
  let current = unwrapWrapperUrl(originalUrl.includes("://") ? originalUrl : `https://${originalUrl}`);
  let wasRedirected = current !== originalUrl;

  const shouldFollow = isShortlinkUrl(current) || current !== unwrapWrapperUrl(current);
  const maxHops = 6;
  const deadline = Date.now() + 8_000;

  if (shouldFollow) {
    for (let hop = 0; hop < maxHops; hop++) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 500) break;

      try {
        const response = await fetchImpl(current, {
          method: "GET",
          redirect: "manual",
          headers: {
            "User-Agent": BROWSER_USER_AGENT,
            Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
            "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
          },
          signal: AbortSignal.timeout(Math.min(4_000, remainingMs)),
        });

        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);

        if (location && response.status >= 300 && response.status < 400) {
          const nextUrl = unwrapWrapperUrl(new URL(location, current).toString());
          if (nextUrl === current) break;
          current = nextUrl;
          wasRedirected = true;
          if (isRealMarketplaceProductPageUrl(current)) {
            break;
          }
          continue;
        }
        break;
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`[SiPasti] resolveProductUrl hop ${hop} stopped: ${msg}`);
        break;
      }
    }
  }

  const cleanedUrl = cleanTrackingParams(unwrapWrapperUrl(current));
  const marketplace = detectMarketplace(cleanedUrl);
  const titleHint = slugToTitle(cleanedUrl);
  const isShortlinkUnresolved = isShortlinkUrl(cleanedUrl);

  if (wasRedirected) {
    console.info(
      `[SiPasti] Resolved shortlink -> ${cleanedUrl} (marketplace=${marketplace}, titleHint=${titleHint ?? "none"})`,
    );
  }

  return {
    originalUrl,
    resolvedUrl: cleanedUrl,
    marketplace,
    titleHint,
    wasRedirected,
    isShortlinkUnresolved,
  };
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

export function isBlockedContent(text: string): boolean {
  const lowered = text.toLowerCase();
  if (text.trim().length < 80) return true;
  if (
    [
      "shopee tidak bisa dibuka lagi di browser ini",
      "download dan instal browser pendukung",
      "login sekarang untuk mulai berbelanja",
      "waduh, tujuanmu nggak ada",
    ].some((marker) => lowered.includes(marker))
  ) {
    return true;
  }
  return [
    "access denied",
    "just a moment",
    "verify you are human",
    "enable javascript and cookies",
    "captcha",
  ].some((marker) => lowered.includes(marker) && text.length < 2500);
}

function extractMarkdownHeadingTitle(text: string): string | null {
  const match = text.match(/^#\s+([^\r\n]{6,180})/m);
  if (!match?.[1]) return null;
  return match[1].replace(/[*`\\[\]]+/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Extracts rating (out of 5) and actual review/rating count.
 * Explicitly does NOT count "terjual" (units sold) as reviews.
 */
export function extractRatingAndReviews(text: string): {
  rating: number | null;
  reviewCount: number | null;
} {
  const ratingMatch = text.match(/\b([34]\.\d|5\.0)\s*(?:\/\s*5|out of 5|bintang|stars?)/i);
  const reviewMatch = text.match(
    /(\d{1,3}(?:[.,]\d{3})+|\d{1,5})\s*(?:ulasan|penilaian|reviews?|ratings?)\b/i,
  );
  const rating = ratingMatch?.[1] ? Number.parseFloat(ratingMatch[1]) : null;
  const reviewCount = reviewMatch?.[1]
    ? Number.parseInt(reviewMatch[1].replace(/[^\d]/g, ""), 10)
    : null;
  return {
    rating: rating !== null && Number.isFinite(rating) ? rating : null,
    reviewCount: reviewCount !== null && Number.isFinite(reviewCount) ? reviewCount : null,
  };
}

function firstTrustedMarketplaceImage(
  images: string[] | undefined,
  marketplace: string,
): string | null {
  return images?.find((url) => isTrustedMarketplaceImageUrl(url, marketplace)) ?? null;
}

/** A photo has to stay reachable at least this long to be worth sending. */
const MIN_IMAGE_LIFE_MS = 10 * 60 * 1000;

/**
 * A link to the same photo that will still open for a while, or null. Tokopedia signs its photo
 * links for an hour or two; the same file is public on its older image host, which is free to
 * check. That host answers 200 with an empty body for files it does not have.
 */
export async function lastingImageUrl(imageUrl: string | null): Promise<string | null> {
  if (!imageUrl) return null;
  const expires = imageUrl.match(/[?&](?:x-)?expires=(\d{10})(?:&|$)/i)?.[1];
  if (!expires) return imageUrl;

  const file = imageUrl.match(
    /tokopedia-static\.net\/tos-alisg-i-aphluv4xwc-sg\/(?:img\/([\w/.-]+)|([0-9a-f]{32}))~/,
  );
  if (file) {
    const publicUrl = `https://images.tokopedia.net/img/cache/700/${file[1] ?? `aphluv/1997/1/1/${file[2]}~.jpeg`}`;
    try {
      const response = await fetch(publicUrl, { method: "HEAD", signal: AbortSignal.timeout(2_000) });
      if (response.ok && Number(response.headers.get("content-length")) > 0) return publicUrl;
    } catch {
      // Fall back to the signed link while it lasts.
    }
  }
  return Number(expires) * 1000 - Date.now() > MIN_IMAGE_LIFE_MS ? imageUrl : null;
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

function buildRawTextProduct(
  title: string,
  rawText: string,
  url: string | null,
  marketplace: string,
  mode: "live" | "mock",
): ScrapedProductData {
  const priceIdr = extractPriceIdr(rawText);
  const { rating, reviewCount } = extractRatingAndReviews(rawText);

  const specs: Record<string, string> = {
    data_source: "user_raw_text",
    marketplace,
  };
  const wattMatch = rawText.match(/(\d{2,3})\s?w\b/i);
  if (wattMatch?.[1]) {
    specs.stated_max_watt = `${wattMatch[1]}W`;
  }

  return {
    preview: {
      title,
      price_idr: priceIdr,
      marketplace,
      rating,
      review_count: reviewCount,
      url,
      image_url: null, // Never invent or attach an unrelated image for raw text input
    },
    description: rawText,
    specs,
    scrape_mode: mode,
    reviews_checked: false,
  };
}

function mockScrapeProduct(params: {
  url?: string | null;
  rawText?: string | null;
}): ScrapedProductData {
  const url = params.url?.trim() || null;
  const rawText = params.rawText?.trim() || null;
  const marketplace = detectMarketplace(url);

  if (!url && rawText) {
    return buildRawTextProduct(extractRawTextTitle(rawText), rawText, null, marketplace, "mock");
  }

  const combined = [url, rawText].filter(Boolean).join(" ");
  const category = guessMockCategory(combined, marketplace);
  const extractedPrice = extractPriceIdr(rawText ?? "");
  const titleFromSlug = slugToTitle(url);
  const firstLine = rawText ? extractRawTextTitle(rawText) : null;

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
        image_url: null,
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
      scrape_mode: "mock",
      reviews_checked: false,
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
        image_url: null,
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
      scrape_mode: "mock",
      reviews_checked: false,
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
        image_url: null,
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
      scrape_mode: "mock",
      reviews_checked: false,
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
        image_url: null,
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
      scrape_mode: "mock",
      reviews_checked: false,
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
      image_url: null,
    },
    description: rawText ?? `${title} dari ${marketplace}.`,
    specs: {
      marketplace,
      warranty: "Garansi toko 7 hari",
    },
    scrape_mode: "mock",
    reviews_checked: false,
  };
}

const NO_DETAILS: ProductPage["details"] = {
  price_idr: null,
  rating: null,
  review_count: null,
  image_url: null,
};

/**
 * Reads a product page: from the shop itself where possible, which is free, and otherwise through
 * Tavily. Tavily cannot read Shopee and charges for trying, so Shopee gets no fallback.
 */
async function readProductPage(
  url: string,
  config: AppConfig,
  options: { waitMs: number },
): Promise<ProductPage> {
  const direct = await readShopPage(url, config);
  if (direct.status === "read") {
    const { page } = direct;
    const prices = page.variants.flatMap((v) => v.price_idr ?? []);
    const dependsOnVariant = new Set(prices).size > 1;
    return {
      status: "read",
      source: "shop_page",
      title: page.title,
      details: {
        ...NO_DETAILS,
        price_idr: page.price_idr,
        rating: page.rating,
        image_url: await lastingImageUrl(page.image_url),
        shop: page.shop,
        rating_count: page.rating_count,
        variant: page.variant,
        ...(dependsOnVariant
          ? { price_min_idr: Math.min(...prices), price_max_idr: Math.max(...prices) }
          : {}),
        ...(page.variants.length > 0 ? { variants: page.variants } : {}),
      },
      description: describeShopPage(page),
    };
  }

  const marketplace = detectMarketplace(url);
  const failed = {
    source: "shop_page" as const,
    title: null,
    details: NO_DETAILS,
    description: "",
  };
  if (direct.status === "gone") return { ...failed, status: "gone" };
  if (!config.tavilyConfigured || marketplace === "Shopee") return { ...failed, status: "unreadable" };
  const page = await tavilyReadPage(cleanTrackingParams(url), config, {
    waitMs: options.waitMs,
    isBlocked: isBlockedContent,
  });
  if (!page) return { ...failed, status: "unreadable" };
  const text = page.raw_content.replace(/\s+/g, " ").trim();
  const { rating, reviewCount } = extractRatingAndReviews(text);
  return {
    status: "read",
    source: "tavily_extract",
    title: extractMarkdownHeadingTitle(page.raw_content),
    details: {
      price_idr: extractPriceIdr(page.raw_content),
      rating,
      review_count: reviewCount,
      image_url: await lastingImageUrl(firstTrustedMarketplaceImage(page.images, marketplace)),
    },
    description: text.slice(0, 6_000),
  };
}

/** The page as text for the model: the facts first, because long descriptions get cut. */
function describeShopPage(page: ShopPage): string {
  const number = new Intl.NumberFormat("id-ID");
  const lines: string[] = [];
  if (page.rating != null) {
    const perStar = page.stars
      ?.map((n, i) => `bintang ${i + 1}: ${number.format(n)}`)
      .reverse()
      .join(", ");
    lines.push(
      `Rating ${number.format(page.rating)} dari ${number.format(page.rating_count ?? 0)} penilaian${perStar ? ` (${perStar})` : ""}.`,
    );
  }
  if (page.variants.length > 0) {
    const byPrice = new Map<number | null, string[]>();
    for (const { name, price_idr } of page.variants) {
      byPrice.set(price_idr, [...(byPrice.get(price_idr) ?? []), name]);
    }
    const groups = [...byPrice].map(
      ([price, names]) => `${price == null ? "" : `Rp${number.format(price)} untuk `}${names.join("; ")}`,
    );
    lines.push(`Varian: ${groups.join(" | ")}.`);
    if (page.variant) lines.push(`Link ini membuka varian ${page.variant}.`);
  }
  if (page.price_idr == null) lines.push("Harga tidak ditampilkan di halaman yang terbaca.");
  const attributes = Object.entries(page.attributes).filter(
    ([name, value]) => name && value && value !== "-" && value !== "Lainnya",
  );
  if (attributes.length > 0) {
    lines.push(`Atribut: ${attributes.map(([name, value]) => `${name}: ${value}`).join("; ")}.`);
  }
  return [...lines, `Deskripsi penjual: ${page.description || "(kosong)"}`].join("\n");
}

/** When the user saw the price of another variant than the link opens, that variant is meant. */
export function useSeenPrice(preview: ProductPreview, seenPrice: number): void {
  if (preview.price_idr === seenPrice) return;
  const matches = (preview.variants ?? []).filter((v) => v.price_idr === seenPrice);
  if (matches.length === 0) return;
  preview.price_idr = seenPrice;
  preview.variant = matches.length === 1 ? matches[0].name : null;
}

function pricesIn(text: string): number[] {
  return [...text.matchAll(/Rp\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,9})/gi)].map((m) =>
    Number(m[1].replace(/\D/g, "")),
  );
}

/** What a link or shared text points to, without any model call. */
export async function previewProduct(
  request: PreviewRequest,
  config: AppConfig,
): Promise<PreviewResponse> {
  const link = request.url || findMarketplaceLink(request.raw_text ?? "");
  if (!link) {
    return {
      ...NO_DETAILS,
      title: null,
      name_found: false,
      page_status: "no_link",
      marketplace: detectMarketplace(null),
      url: null,
    };
  }
  const resolved = await resolveProductUrl(link);
  const url = resolved.resolvedUrl;
  const page = await readProductPage(url, config, { waitMs: 10_000 }).catch((error: unknown) => {
    console.warn(`[SiPasti] Preview could not read the page: ${String(error).slice(0, 160)}`);
    return null;
  });
  const title = page?.title ?? (page?.status === "gone" ? null : resolved.titleHint);
  const preview = {
    ...(page?.details ?? NO_DETAILS),
    title,
    marketplace: resolved.marketplace,
    url,
  };
  for (const price of pricesIn(request.raw_text ?? "")) {
    useSeenPrice(preview as ProductPreview, price);
  }
  return { ...preview, name_found: title != null, page_status: page?.status ?? "unreadable" };
}

/**
 * Names the product from its page, then from the link, and only then from `nameFromUser`. Without
 * any of these the result is marked `unresolved_product`.
 */
export async function scrapeProduct(
  params: {
    url?: string | null;
    rawText?: string | null;
    nameFromUser?: () => Promise<string | null>;
  },
  config: AppConfig,
): Promise<ScrapedProductData> {
  const rawUrl = params.url?.trim() || null;
  const rawText = params.rawText?.trim() || null;

  // When the user submits raw_text WITHOUT a URL, lock strictly to the given text.
  // Never overwrite title/price/specs or attach random images from unrelated web listings!
  if (!rawUrl && rawText) {
    const name = await params.nameFromUser?.();
    if (name) {
      return buildRawTextProduct(
        name,
        rawText,
        null,
        "Manual Input",
        config.tavilyConfigured ? "live" : "mock",
      );
    }
  }

  const resolved = rawUrl ? await resolveProductUrl(rawUrl) : null;
  const url = resolved?.resolvedUrl ?? rawUrl;
  const marketplace = resolved?.marketplace ?? detectMarketplace(url);
  const slugTitle = resolved?.titleHint ?? slugToTitle(url);
  let userName: Promise<string | null> | undefined;
  const fallbackName = async () =>
    slugTitle || (await (userName ??= params.nameFromUser?.() ?? Promise.resolve(null)));

  // 1. Primary live path: the product page itself.
  let pageGone = false;
  if ((config.tavilyConfigured || config.llmConfigured) && url) {
    try {
      const page = await readProductPage(url, config, { waitMs: 10_000 });
      pageGone = page.status === "gone";
      const title = page.status === "read" ? page.title || (await fallbackName()) : null;
      if (title) {
        const preview: ProductPreview = {
          ...page.details,
          title: title.slice(0, 180),
          price_idr: page.details.price_idr ?? extractPriceIdr(rawText ?? ""),
          marketplace,
          url,
        };
        for (const price of pricesIn(rawText ?? "")) useSeenPrice(preview, price);
        return {
          preview,
          description: page.description,
          specs: {
            data_source: page.source,
            resolved_url: url,
            marketplace,
            ...(slugTitle ? { url_slug_title: slugTitle } : {}),
          },
          scrape_mode: "live",
          reviews_checked: false,
        };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Product page skipped (${msg}); checking slug/text enrichment.`);
    }
  }

  if (config.tavilyConfigured && url && !pageGone) {

    // If the URL could not be extracted directly, only enrich from a real readable slug or user-supplied product title.
    // Keep image_url = null (never attach an unrelated search image!).
    const title = await fallbackName();
    if (title) {
      try {
        const query = `${title} spesifikasi harga Indonesia`.trim();
        const searchData = await tavilySearch(query, config, {
          maxResults: 4,
          includeAnswer: true,
          forPrices: true,
        });
        const results = searchData.results;
        const webContext = [
          searchData.answer ?? "",
          ...results.map((r) => `${r.title ?? ""}: ${(r.content ?? "").slice(0, 350)}`),
        ]
          .filter(Boolean)
          .join("\n")
          .trim();

        // Prices in the search results belong to other listings.
        const priceIdr = extractPriceIdr(rawText ?? "");

        const specs: Record<string, string> = {
          data_source: "tavily_search_reference",
          resolved_url: url,
          marketplace,
          note: "Halaman marketplace tidak bisa dibaca langsung; referensi spesifikasi diambil dari pencarian web berdasarkan judul produk.",
        };
        if (searchData.answer) {
          specs.web_reference_summary = searchData.answer.slice(0, 600);
        }

        return {
          preview: {
            title: title.slice(0, 180),
            price_idr: priceIdr,
            marketplace,
            rating: null,
            review_count: null,
            url,
            image_url: null, // No verified image from the actual listing -> null is better than wrong
          },
          description: rawText
            ? `${rawText}\n\n[Referensi web untuk "${title}"]: ${webContext.slice(0, 1600)}`
            : `[Referensi web untuk "${title}"]: ${webContext.slice(0, 2000)}`,
          specs,
          scrape_mode: "live",
          reviews_checked: false,
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`[SiPasti] Tavily search enrichment failed: ${msg}`);
      }
    }
  }

  // 2. Secondary live path: Apify lightweight scrape if configured.
  if (config.apifyConfigured && url && !pageGone) {
    try {
      const apifyResult = await fetchViaApify(url, config);
      const title = apifyResult && (apifyResult.title || (await fallbackName()));
      if (apifyResult && title) {
        const fullText = `${title} ${apifyResult.text}`;
        const priceIdr = extractPriceIdr(fullText) ?? extractPriceIdr(rawText ?? "");
        const { rating, reviewCount } = extractRatingAndReviews(fullText);
        const imageUrl = await lastingImageUrl(
          isTrustedMarketplaceImageUrl(apifyResult.imageUrl, marketplace) ? apifyResult.imageUrl : null,
        );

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
          description: apifyResult.text.slice(0, 2000),
          specs: {
            data_source: "apify",
            resolved_url: url,
            marketplace,
          },
          scrape_mode: "live",
          reviews_checked: false,
        };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Apify scrape fallback: ${msg}`);
    }
  }

  // 3. Optional Bright Data fallback if configured.
  if (config.brightdataConfigured && url && !pageGone) {
    try {
      const html = await fetchViaBrightData(url, config);
      const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || null;
      const title =
        extractMetaContent(html, "og:title") ||
        titleTag ||
        (await fallbackName()) ||
        "Produk Marketplace";
      const plainText = stripHtml(html);
      const description =
        extractMetaContent(html, "og:description") ||
        extractMetaContent(html, "description") ||
        plainText.slice(0, 1200) ||
        rawText ||
        title;
      const rawImg = extractMetaContent(html, "og:image");
      const imageUrl = await lastingImageUrl(
        isTrustedMarketplaceImageUrl(rawImg, marketplace) ? rawImg : null,
      );
      const fullText = `${title} ${description} ${plainText.slice(0, 2000)}`;
      const priceIdr = extractPriceIdr(fullText) ?? extractPriceIdr(rawText ?? "");
      const { rating, reviewCount } = extractRatingAndReviews(fullText);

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
          resolved_url: url,
          marketplace,
        },
        scrape_mode: "live",
        reviews_checked: false,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Bright Data scrape fallback: ${msg}`);
      if (!config.allowMockFallback) {
        throw error;
      }
    }
  }

  // 4. Live keys ARE configured, URL has no readable slug (e.g. numeric Shopee /product/shop/item),
  //    and extraction was blocked -> report unresolved honestly instead of hallucinating a wrong product!
  const hasLiveWebProvider =
    config.tavilyConfigured || config.apifyConfigured || config.brightdataConfigured;
  const name = await fallbackName();
  if ((hasLiveWebProvider || config.llmConfigured) && !name) {
    return {
      preview: {
        title: url
          ? `Produk ${marketplace} (Judul tidak terbaca dari URL)`
          : "Produk belum diketahui",
        price_idr: extractPriceIdr(rawText ?? ""),
        marketplace,
        rating: null,
        review_count: null,
        url,
        image_url: null,
      },
      description: url
        ? `Halaman ${marketplace} (${url}) tidak mencantumkan nama produk pada URL dan memblokir pembacaan otomatis.`
        : (rawText ?? "Nama produknya belum diketahui."),
      specs: {
        ...(url ? { resolved_url: url } : {}),
        marketplace,
        unresolved_reason: "Halaman, link, maupun teks dari user tidak menyebut nama produknya.",
      },
      scrape_mode: "live",
      reviews_checked: false,
      unresolved_product: true,
      page_gone: pageGone,
    };
  }

  if (!config.allowMockFallback && hasLiveWebProvider && !pageGone) {
    throw new Error("Live product scraping failed and mock fallback is disabled.");
  }

  if (!config.llmConfigured) {
    return mockScrapeProduct({ url, rawText });
  }

  // 5. A live analysis only gets what is really known: no canned price, rating, or specs.
  return {
    preview: {
      title: name || "Produk dari foto",
      price_idr: extractPriceIdr(rawText ?? ""),
      marketplace,
      rating: null,
      review_count: null,
      url,
      image_url: null,
    },
    description: pageGone
      ? "Toko menjawab bahwa produk ini sudah tidak ada. Yang diketahui hanya namanya, dari link."
      : (rawText ?? "Detail halaman produk tidak bisa dibaca; hanya nama produk yang diketahui."),
    specs: { data_source: "title_only", marketplace },
    scrape_mode: "live",
    reviews_checked: false,
  };
}

export async function searchSpecs(
  params: { query: string },
  config: AppConfig,
): Promise<SpecLookupResult> {
  const query = params.query.trim();

  if (config.tavilyConfigured) {
    try {
      // No generated answer: it can contradict the pages it cites, and differs between runs.
      const data = await tavilySearch(query, config, { maxResults: 5, includeAnswer: false });
      const specs: Record<string, string> = {};
      for (const item of data.results) {
        const snippet = (item.content ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
        if (snippet && item.url) specs[item.url] = `${item.title ?? ""}: ${snippet}`;
      }
      return {
        query,
        specs,
        notes: Object.keys(specs).length > 0 ? [] : ["Pencarian ini tidak menemukan apa pun."],
        source: "live",
      };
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
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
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

  if (config.llmConfigured) {
    return {
      query,
      specs: {},
      notes: ["Pencarian spesifikasi web tidak tersedia; jangan mengarang spesifikasi."],
      source: "unavailable",
    };
  }
  return mockSearchSpecs(query);
}

function mockSearchSpecs(query: string): SpecLookupResult {
  const category = guessMockCategory(query, "");

  if (category === "charger") {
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

  if (category === "fashion") {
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

  if (category === "bag") {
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
      general_check: "Bandingkan spesifikasi utama, garansi resmi, dan kompatibilitas teknis.",
    },
    notes: ["Tambahkan TAVILY_API_KEY untuk pencarian spesifikasi live dari web."],
    source: "mock",
  };
}

function tokenizeTitle(title: string): Set<string> {
  const stop = new Set(["jual", "promo", "murah", "terbaik", "original", "resmi", "tokopedia", "shopee", "blibli", "indonesia", "dan", "untuk"]);
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stop.has(t)),
  );
}

function isSameProduct(
  candidate: AlternativeProduct,
  exclude?: { url?: string | null; title?: string | null },
): boolean {
  if (!exclude) return false;
  if (candidate.url && exclude.url) {
    const cleanA = cleanTrackingParams(candidate.url);
    const cleanB = cleanTrackingParams(exclude.url);
    if (cleanA === cleanB) {
      return true;
    }
    // Treat variant URLs of the exact same marketplace listing slug (e.g. Tokopedia color/RAM variants) as same product
    const slugA = slugToTitle(cleanA);
    const slugB = slugToTitle(cleanB);
    if (slugA && slugB && slugA.toLowerCase() === slugB.toLowerCase()) {
      return true;
    }
  }
  if (candidate.title && exclude.title) {
    const a = tokenizeTitle(candidate.title);
    const b = tokenizeTitle(exclude.title);
    if (a.size >= 3 && b.size >= 3) {
      let overlap = 0;
      for (const tok of a) {
        if (b.has(tok)) overlap += 1;
      }
      const union = a.size + b.size - overlap;
      if (union > 0 && overlap / union >= 0.72) {
        return true;
      }
    }
  }
  return false;
}

export interface FilterAlternativesOptions {
  maxPriceIdr?: number | null;
  excludeProduct?: { url?: string | null; title?: string | null } | null;
}

/**
 * Enforces all alternative quality rules in code:
 * - Real product detail page on tokopedia.com, shopee.co.id, or blibli.com (no /find/, /search, category/blog)
 * - Known positive price_idr
 * - Within maxPriceIdr when given
 * - Not the same product as the locked product
 * - Valid trusted marketplace image_url (or null when none is found)
 */
export function filterMarketplaceAlternatives(
  items: AlternativeProduct[],
  options: FilterAlternativesOptions = {},
): AlternativeProduct[] {
  const seen = new Set<string>();
  const filtered: AlternativeProduct[] = [];

  for (const item of items) {
    const rawUrl = item.url?.trim() || "";
    if (!rawUrl || !isRealMarketplaceProductPageUrl(rawUrl)) continue;
    if (/login sekarang|waduh, tujuanmu|jual .* murah & terbaik/i.test(item.title)) continue;
    if (typeof item.price_idr !== "number" || !Number.isFinite(item.price_idr) || item.price_idr <= 0) {
      continue;
    }
    if (
      options.maxPriceIdr != null &&
      options.maxPriceIdr > 0 &&
      item.price_idr > options.maxPriceIdr
    ) {
      continue;
    }

    const cleanedUrl = cleanTrackingParams(rawUrl);
    if (seen.has(cleanedUrl)) continue;

    const marketplace = detectMarketplace(cleanedUrl);
    const candidate: AlternativeProduct = {
      title: item.title.trim().slice(0, 140),
      price_idr: Math.round(item.price_idr),
      reason: item.reason.trim(),
      url: cleanedUrl,
      marketplace,
      image_url: isTrustedMarketplaceImageUrl(item.image_url, marketplace)
        ? item.image_url!.trim()
        : null,
    };

    if (isSameProduct(candidate, options.excludeProduct ?? undefined)) continue;

    seen.add(cleanedUrl);
    filtered.push(candidate);
  }

  return filtered;
}

export async function searchAlternatives(
  params: {
    query: string;
    maxPriceIdr?: number | null;
    marketplace?: string;
    excludeProduct?: { url?: string | null; title?: string | null } | null;
  },
  config: AppConfig,
): Promise<AlternativeProduct[]> {
  if (config.tavilyConfigured) {
    try {
      // Query real product listings across Indonesian marketplaces (avoiding /find/ and /search pages)
      const searchQuery = `${params.query} harga Rp -inurl:find -inurl:search -inurl:inspirasi`;
      const data = await tavilySearch(searchQuery, config, {
        maxResults: 10,
        includeAnswer: false,
        domains: INDONESIAN_MARKETPLACE_DOMAINS,
        forPrices: true,
      });

      // Step 1: keep only real PDP URLs on tokopedia.com / shopee.co.id / blibli.com
      const pdpItems: TavilySearchResultItem[] = [];
      const seenUrls = new Set<string>();
      for (const item of data.results) {
        const u = item.url?.trim();
        if (!u || !isRealMarketplaceProductPageUrl(u)) continue;
        const cleaned = cleanTrackingParams(u);
        if (seenUrls.has(cleaned)) continue;
        seenUrls.add(cleaned);
        pdpItems.push({ ...item, url: cleaned });
        if (pdpItems.length >= 4) break;
      }

      // Step 2: read each page on its own, so one slow page does not lose the others.
      const pageByUrl = new Map<string, ProductPage>();
      await Promise.all(
        pdpItems
          .map((p) => p.url!)
          .map(async (u) => {
            try {
              pageByUrl.set(u, await readProductPage(u, config, { waitMs: 5_000 }));
            } catch (extractErr) {
              const msg = extractErr instanceof Error ? extractErr.message : String(extractErr);
              console.warn(`[SiPasti] Alternative page extract skipped: ${msg}`);
            }
          }),
      );

      const candidates: AlternativeProduct[] = [];
      for (const item of pdpItems) {
        const itemUrl = item.url!;
        const marketplace = detectMarketplace(itemUrl);
        const page = pageByUrl.get(itemUrl);
        if (page?.status === "gone") continue;
        const itemTitle =
          page?.title ||
          item.title?.replace(/\s*\|\s*(?:Tokopedia|Shopee Indonesia|Blibli).*$/i, "").trim() ||
          slugToTitle(itemUrl) ||
          "";
        if (!itemTitle) continue;

        const rawSnippet = (item.content ?? "").replace(/\s+/g, " ").trim();
        const detectedPrice =
          page?.details.price_idr ?? extractPriceIdr(`${itemTitle} ${rawSnippet}`);
        const isNavBoilerplate =
          /download tokopedia app|tentang tokopedia|mulai berjualan|tokopedia care|kejar diskon|atur jumlah dan catatan|kategori\s*#{2,}/i.test(
            rawSnippet,
          );
        // What the page says, for the model to judge; it writes the reason shown to the user.
        const pageText = page?.description ?? "";
        const descriptionAt =
          page?.source === "tavily_extract" ? Math.max(0, pageText.search(/deskripsi|detail produk/i)) : 0;
        const excerpt = pageText
          ? pageText.slice(descriptionAt, descriptionAt + 700)
          : isNavBoilerplate
            ? ""
            : rawSnippet.slice(0, 500);

        candidates.push({
          title: itemTitle.slice(0, 140),
          price_idr: detectedPrice,
          reason: excerpt,
          url: itemUrl,
          marketplace,
          image_url: page?.details.image_url ?? null,
        });
      }

      // Enforce all rules in code (PDP URL, known price, within budget, not same product, trusted image or null).
      // Returning fewer or 0 alternatives is strictly better than returning invalid/over-budget/search-page items!
      return filterMarketplaceAlternatives(candidates, {
        maxPriceIdr: params.maxPriceIdr,
        excludeProduct: params.excludeProduct,
      }).slice(0, 4);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[SiPasti] Tavily searchAlternatives error: ${msg}`);
      // A live caller must be able to tell "the search failed" from "nothing was found".
      if (config.llmConfigured || !config.allowMockFallback) {
        throw error;
      }
      return [];
    }
  }

  // Canned alternatives are for mock mode only; a live analysis gets none without a search provider.
  if (config.llmConfigured) return [];

  const mockCandidates: AlternativeProduct[] = [];
  const category = guessMockCategory(params.query, "");
  if (category === "charger") {
    mockCandidates.push(
      {
        title: "Baseus GaN5 Pro 65W Fast Charger 3-Port",
        price_idr: 229_000,
        reason: "Alternatif 65W PD/PPS dengan harga lebih ramah budget.",
        url: "https://www.tokopedia.com/baseusofficial/baseus-gan5-pro-65w-fast-charger-3-port-1730000001",
        marketplace: "Tokopedia",
        image_url: null,
      },
      {
        title: "Anker 335 67W GaN 3-Port Charger",
        price_idr: 329_000,
        reason: "Output 67W dengan kontrol suhu stabil di bawah Rp350.000.",
        url: "https://www.tokopedia.com/ankerofficial/anker-335-67w-gan-3-port-charger-1730000002",
        marketplace: "Tokopedia",
        image_url: null,
      },
      {
        title: "UGREEN Nexode 100W GaN 4-Port Charger",
        price_idr: 549_000,
        reason: "Saat 2 port aktif tetap menyalurkan 65W ke laptop + 30W ke HP tanpa throttling.",
        url: "https://www.tokopedia.com/ugreenofficial/ugreen-nexode-100w-gan-4-port-charger-1730000003",
        marketplace: "Tokopedia",
        image_url: null,
      },
    );
  } else if (category === "fashion") {
    mockCandidates.push({
      title: "Roughneck Everyday Canvas Jacket Unisex",
      price_idr: 189_000,
      reason: "Model serupa dengan size chart jelas dan harga lebih ekonomis.",
      url: "https://www.tokopedia.com/roughneck1991/roughneck-everyday-canvas-jacket-unisex-1730000004",
      marketplace: "Tokopedia",
      image_url: null,
    });
  } else if (category === "bag") {
    mockCandidates.push(
      {
        title: "Torch Daily Laptop Backpack 18L Water-Repellent",
        price_idr: 245_000,
        reason: "Ringan, water-repellent, dan lebih masuk ke budget harian.",
        url: "https://www.tokopedia.com/torchofficial/torch-daily-laptop-backpack-18l-1730000005",
        marketplace: "Tokopedia",
        image_url: null,
      },
      {
        title: "Bodypack Commuter Backpack 16 Inch 22L",
        price_idr: 349_000,
        reason: "Kompartemen laptop empuk hingga 16 inch dan tahan percikan hujan.",
        url: "https://www.tokopedia.com/bodypackofficial/bodypack-commuter-backpack-16-inch-22l-1730000006",
        marketplace: "Tokopedia",
        image_url: null,
      },
    );
  }

  return filterMarketplaceAlternatives(mockCandidates, {
    maxPriceIdr: params.maxPriceIdr,
    excludeProduct: params.excludeProduct,
  }).slice(0, 3);
}
