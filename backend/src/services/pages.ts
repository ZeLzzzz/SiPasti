import { convert } from "html-to-text";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { ProductCard, PreviewRequest, PreviewResponse } from "../schemas.js";
import {
  cleanTrackingParams,
  detectMarketplace,
  extractSharedPrice,
  extractUrls,
  nameFromLink,
  nameFromSharedText,
  unwrapUrl,
  type SharedPrice,
} from "./links.js";
import { DESKTOP_USER_AGENT, NotPublicError, publicFetch, readLimited } from "./publicFetch.js";
import { readShopPage, shopProductUrl, type ShopPage, type ShopVariant } from "./shopPage.js";
import { LeftQueueError, asOneCaller, currentCaller } from "./shopQueue.js";
import { PRICE_TTL_S, isSearchPaused, lookup, tavilyReadPage } from "./tavily.js";

const MAX_HOPS = 6;
const HOP_TIMEOUT_MS = 8_000;
const FALLBACK_WAIT_MS = 6_000;
const MAX_TEXT_CHARS = 120_000;
export const PREVIEW_TIMEOUT_MS = 20_000;
export const SLOW_PREVIEW_MS = 10_000;

export type OpenedPage =
  | {
      status: "read";
      url: string;
      title: string;
      text: string;
      /** Set when the page sells one product. Every field comes from the page. */
      product: ProductCard | null;
      /** Set when read directly from a shop product page (never persisted). */
      shopPage?: ShopPage;
    }
  /** `gone`: the site says the page does not exist. */
  | { status: "gone" | "unreadable"; url: string; reason: string };

type FollowedLink =
  | { kind: "shop" | "gone"; url: string }
  | { kind: "page"; url: string; html: string; isHtml: boolean }
  | { kind: "refused"; url: string; reason: string };

/** Opens any public link: shop products from their data, everything else as text. */
export async function openPage(rawUrl: string, config: AppConfig): Promise<OpenedPage> {
  const url = cleanTrackingParams(unwrapUrl(rawUrl));
  const shopUrl = shopProductUrl(url);
  if (shopUrl) return openShopProduct(shopUrl, config);

  let opened: { shop: string } | OpenedPage;
  try {
    opened = await lookup<{ shop: string } | OpenedPage>(
      ["open-page", url],
      PRICE_TTL_S,
      null,
      config,
      async () => {
        const link = await followLink(url);
        if (link.kind === "shop") return { value: { shop: link.url }, keep: true, paid: false };
        if (link.kind === "gone") {
          return { value: { status: "gone", url: link.url, reason: "halamannya sudah tidak ada" }, keep: false, paid: false };
        }
        const page = link.kind === "page" ? readText(link) : null;
        if (page) return { value: page, keep: page.status === "read", paid: false };
        const reason = link.kind === "refused" ? link.reason : "halamannya kosong atau memblokir pembaca otomatis";
        return { value: { status: "unreadable", url: link.url, reason }, keep: false, paid: false };
      },
    );
  } catch (error) {
    if (error instanceof LeftQueueError) {
      // Another caller may have aborted the shared lookup while this one still waits.
      if (!currentCaller().signal.aborted) return openPage(rawUrl, config);
      return { status: "unreadable", url, reason: "permintaan dibatalkan" };
    }
    throw error;
  }
  if ("shop" in opened) return openShopProduct(opened.shop, config);
  if (opened.status === "unreadable" && !currentCaller().signal.aborted) {
    return (await openViaTavily(opened.url, config)) ?? opened;
  }
  return opened;
}

async function followLink(start: string): Promise<FollowedLink> {
  let url = start;
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const response = await publicFetch(url, { userAgent: DESKTOP_USER_AGENT, timeoutMs: HOP_TIMEOUT_MS });
      const location = response.headers.get("location");
      if (location && response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        url = cleanTrackingParams(unwrapUrl(new URL(location, url).toString()));
        const shopUrl = shopProductUrl(url);
        if (shopUrl) return { kind: "shop", url: shopUrl };
        continue;
      }
      const type = response.headers.get("content-type") ?? "text/html";
      if (response.ok && /^(?:text\/|application\/(?:xhtml|json|ld\+json))/i.test(type)) {
        return { kind: "page", url, html: await readLimited(response), isHtml: /html/i.test(type) };
      }
      await response.body?.cancel();
      if (response.status === 404 || response.status === 410) return { kind: "gone", url };
      return {
        kind: "refused",
        url,
        reason: response.ok ? `isinya bukan teks (${type.split(";")[0]})` : `situsnya menjawab HTTP ${response.status}`,
      };
    }
    return { kind: "refused", url, reason: "link-nya berputar-putar" };
  } catch (error) {
    if (error instanceof LeftQueueError) throw error;
    if (error instanceof NotPublicError) return { kind: "refused", url, reason: error.message };
    console.warn(`[SiPasti] Page not opened (${new URL(url).hostname}): ${String(error).slice(0, 160)}`);
    return { kind: "refused", url, reason: "situsnya tidak bisa dihubungi" };
  }
}

function isBlockedContent(text: string): boolean {
  if (text.trim().length < 200) return true;
  const start = text.slice(0, 2_500).toLowerCase();
  return (
    text.length < 2_500 &&
    ["access denied", "just a moment", "verify you are human", "enable javascript", "captcha", "login sekarang untuk mulai berbelanja"].some(
      (marker) => start.includes(marker),
    )
  );
}

function readText(link: { url: string; html: string; isHtml: boolean }): OpenedPage | null {
  // Some sites, the short links of Tokopedia among them, say "not found" with status 200.
  const start = link.isHtml ? (link.html.match(/<title[^>]*>([^<]+)</i)?.[1] ?? "") : link.html.slice(0, 200);
  if (/\b404\b|(?:page|halaman)?\s*(?:not found|tidak ditemukan)/i.test(start)) {
    return { status: "gone", url: link.url, reason: "halamannya sudah tidak ada" };
  }
  if (!link.isHtml) {
    return { status: "read", url: link.url, title: link.url, text: link.html.slice(0, MAX_TEXT_CHARS), product: null };
  }
  const text = htmlToText(link.html);
  const product = productFromJsonLd(link.html, link.url);
  if (isBlockedContent(text) && !product) return null;
  const title = link.html.match(/<title[^>]*>([^<]+)</i)?.[1];
  return {
    status: "read",
    url: link.url,
    title: (title ? convert(title, { wordwrap: false }) : link.url).replace(/\s+/g, " ").trim().slice(0, 200),
    text: product ? `${describeProduct(product)}\n\n${text}` : text,
    product,
  };
}

export function htmlToText(html: string): string {
  const skip = ["nav", "footer", "aside", "img", "svg", "noscript", "iframe", "button", "select"];
  return convert(html, {
    wordwrap: false,
    limits: { maxInputLength: 3_000_000 },
    formatters: {
      cell: (elem, walk, builder) => {
        walk(elem.children, builder);
        builder.addInline(" | ");
      },
    },
    selectors: [
      ...skip.map((selector) => ({ selector, format: "skip" })),
      { selector: "a", options: { ignoreHref: true } },
      { selector: "table", format: "block" },
      { selector: "tr", format: "block" },
      { selector: "td", format: "cell" },
      { selector: "th", format: "cell" },
      ...["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({ selector, options: { uppercase: false } })),
    ],
  })
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}

const JsonLdProductSchema = z.object({
  name: z.string().trim().min(1),
  image: z.unknown(),
  brand: z.object({ name: z.string() }).nullable().catch(null),
  offers: z.preprocess(
    (offers) => (Array.isArray(offers) ? offers[0] : offers),
    z
      .object({ price: z.coerce.number().optional(), lowPrice: z.coerce.number().optional(), priceCurrency: z.string().optional() })
      .nullable()
      .catch(null),
  ),
});

/** The one product a web shop describes in its page data; null for lists and articles. */
function productFromJsonLd(html: string, url: string): ProductCard | null {
  const products = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => {
    try {
      const data = JSON.parse(m[1]);
      return [data, ...(data["@graph"] ?? [])].flat().filter((node) => [node?.["@type"]].flat().includes("Product"));
    } catch {
      return [];
    }
  });
  if (products.length !== 1) return null;
  const parsed = JsonLdProductSchema.safeParse(products[0]);
  if (!parsed.success) return null;
  const { name, image, offers } = parsed.data;
  const price = offers?.priceCurrency === "IDR" ? Math.round(offers.price ?? offers.lowPrice ?? 0) : 0;
  const picture = [image].flat()[0] as string | { url?: string } | undefined;
  const pictureUrl = typeof picture === "string" ? picture : picture?.url;
  return {
    ...NO_DETAILS,
    title: name.slice(0, 180),
    price_idr: price || null,
    marketplace: detectMarketplace(url),
    url,
    image_url: pictureUrl && /^https:/.test(pictureUrl) ? pictureUrl : null,
  };
}

/** Costs a credit per five pages, so only for pages that refuse an ordinary request. */
async function openViaTavily(url: string, config: AppConfig): Promise<OpenedPage | null> {
  if (!config.tavilyConfigured || isSearchPaused(config) || detectMarketplace(url) === "Shopee") return null;
  try {
    const page = await tavilyReadPage(url, config, { waitMs: FALLBACK_WAIT_MS, isBlocked: isBlockedContent });
    if (!page) return null;
    const title = page.raw_content.match(/^#\s+(.{6,180})/m)?.[1]?.replace(/[*`\\[\]]+/g, "").trim();
    return { status: "read", url, title: title ?? url, text: page.raw_content.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\n\s*\n+/g, "\n\n"), product: null };
  } catch (error) {
    console.warn(`[SiPasti] Page fallback failed: ${String(error).slice(0, 160)}`);
    return null;
  }
}

const NO_DETAILS = {
  price_idr: null,
  price_min_idr: null,
  price_max_idr: null,
  variant: null,
  shop: null,
  rating: null,
  rating_count: null,
  image_url: null,
};

async function openShopProduct(url: string, config: AppConfig): Promise<OpenedPage> {
  const result = await readShopPage(url, config);
  if (result.status === "gone") return { status: "gone", url, reason: "toko menjawab produk ini sudah tidak ada" };
  if (result.status === "unreadable") {
    if (currentCaller().signal.aborted) return { status: "unreadable", url, reason: "permintaan dibatalkan" };
    const fallback = await openViaTavily(url, config);
    return fallback ?? { status: "unreadable", url, reason: "tokonya sedang menolak dibaca" };
  }
  const { page } = result;
  return { status: "read", url, title: page.title, text: describeShopPage(page, url), product: await shopCard(page, url), shopPage: page };
}

/** The card of a product, with the variant the link opens or another one of the page. */
export async function shopCard(page: ShopPage, url: string, variant: ShopVariant | null = null): Promise<ProductCard> {
  const prices = page.variants.flatMap((v) => v.price_idr ?? []);
  const dependsOnVariant = new Set(prices).size > 1;
  return {
    title: variant?.title ?? page.title,
    price_idr: variant ? variant.price_idr : page.price_idr,
    price_min_idr: dependsOnVariant ? Math.min(...prices) : null,
    price_max_idr: dependsOnVariant ? Math.max(...prices) : null,
    variant: variant?.name ?? page.variant,
    marketplace: detectMarketplace(url),
    shop: page.shop,
    rating: page.rating,
    rating_count: page.rating_count,
    url: variant?.url ?? url,
    image_url: await lastingImageUrl(variant?.image_url ?? page.image_url),
  };
}

const number = new Intl.NumberFormat("id-ID");
export const rupiah = (amount: number) => `Rp${number.format(amount)}`;

export function describeStars(stars: number[]): string {
  return stars.map((n, i) => `bintang ${i + 1}: ${number.format(n)}`).reverse().join(", ");
}

function describeProduct(product: ProductCard): string {
  return [
    `Nama: ${product.title}`,
    `Harga: ${product.price_idr == null ? "tidak tertulis di halaman" : rupiah(product.price_idr)}`,
  ].join("\n");
}

/** One line for each price. */
export function describeVariants(page: ShopPage): string[] {
  const byPrice = new Map<number | null, string[]>();
  for (const { name, price_idr, in_stock } of page.variants) {
    byPrice.set(price_idr, [...(byPrice.get(price_idr) ?? []), in_stock ? name : `${name} (stok habis)`]);
  }
  return [...byPrice].map(([price, names]) => `- ${price == null ? "" : `${rupiah(price)}: `}${names.join("; ")}`);
}

const hasAnyPrice = (card: Pick<ProductCard, "price_idr" | "price_min_idr" | "price_max_idr">) =>
  card.price_idr != null || card.price_min_idr != null || card.price_max_idr != null;

/**
 * Applies a price parsed from Shopee's shared text (or previously carried on this Shopee card)
 * only when the page itself gave no price. Never overrides a page that already has its own price.
 */
export function applyShopeeSharedPrice(
  card: ProductCard,
  source: string | SharedPrice | null | undefined,
): { card: ProductCard; applied: SharedPrice | null } {
  if (card.marketplace !== "Shopee" || hasAnyPrice(card) || !source) {
    return { card, applied: null };
  }
  const shared = typeof source === "string" ? extractSharedPrice(source) : source;
  if (!shared || !hasAnyPrice(shared)) return { card, applied: null };
  return {
    card: {
      ...card,
      price_idr: shared.price_idr,
      price_min_idr: shared.price_min_idr,
      price_max_idr: shared.price_max_idr,
    },
    applied: shared,
  };
}

export function sharedPriceNote(shared: SharedPrice): string {
  if (shared.price_idr != null) {
    return `Harga (dari teks yang dilihat user saat Share, bukan dari halaman Shopee; bisa milik varian lain atau sudah berubah): ${rupiah(shared.price_idr)}`;
  }
  return `Kisaran harga (dari teks yang dilihat user saat Share, bukan dari halaman Shopee; tergantung varian): ${rupiah(shared.price_min_idr!)} sampai ${rupiah(shared.price_max_idr!)}`;
}

/**
 * Returns the app/share price only when the shop page has a different public price
 * and the share price does not match any variant on that page (otherwise it is just another variant).
 */
export function resolveAppSharedPrice(
  pagePriceIdr: number | null,
  variants: readonly ShopVariant[] | undefined,
  sharedPriceIdr: number | null | undefined,
): number | undefined {
  if (pagePriceIdr == null || sharedPriceIdr == null || sharedPriceIdr === pagePriceIdr) return undefined;
  if (variants?.some((v) => v.price_idr === sharedPriceIdr)) return undefined;
  return sharedPriceIdr;
}

/** One line next to the page's public price when the user's Share text shows a different app price. */
export function appPriceNote(publicPriceIdr: number, sharedPriceIdr: number): string {
  const diff = Math.abs(publicPriceIdr - sharedPriceIdr);
  const relation = sharedPriceIdr < publicPriceIdr ? "lebih murah" : "lebih mahal";
  return `Harga di teks Share aplikasi user: ${rupiah(sharedPriceIdr)} (${rupiah(diff)} ${relation} dari harga publik ${rupiah(publicPriceIdr)}; bisa beda karena promo akun user atau sudah berubah, jangan bilang harga user salah).`;
}

/** The page as text for the model: the facts first, because old tool output gets cut. */
function describeShopPage(page: ShopPage, url: string): string {
  const lines = [`Nama: ${page.title}`];
  if (page.shop) lines.push(`Toko: ${page.shop} (${detectMarketplace(url)})`);
  lines.push(
    page.price_idr == null
      ? "Harga: tidak ditampilkan Shopee ke pembaca otomatis, jadi kamu tidak tahu harganya."
      : `Harga${page.variant ? ` varian yang dibuka link ini (${page.variant})` : ""}: ${rupiah(page.price_idr)}`,
  );
  if (page.condition) lines.push(`Kondisi: ${page.condition}`);
  lines.push(
    page.rating == null
      ? "Rating produk ini: belum ada penilaian"
      : `Rating produk ini: ${number.format(page.rating)} dari ${number.format(page.rating_count ?? 0)} penilaian${page.stars ? ` (${describeStars(page.stars)})` : ""}`,
  );
  lines.push(
    page.shop_rating == null
      ? "Rating toko: tidak terbaca di halaman ini (jangan sebut tokonya belum punya rating)"
      : `Rating toko: ${number.format(page.shop_rating)}`,
  );
  if (page.variants.length > 1) lines.push("Semua varian:", ...describeVariants(page));
  const attributes = Object.entries(page.attributes);
  if (attributes.length > 0) lines.push(`Atribut: ${attributes.map(([k, v]) => `${k}: ${v}`).join("; ")}`);
  lines.push(`Deskripsi penjual:\n${page.description || "(kosong)"}`);
  return lines.join("\n");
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

export interface PreviewOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  slowMs?: number;
}

/** What a link or shared text points to, for a card, without any model call. */
export async function previewProduct(
  request: PreviewRequest,
  config: AppConfig,
  options: PreviewOptions = {},
): Promise<PreviewResponse> {
  const link = extractUrls(`${request.url ?? ""} ${request.raw_text ?? ""}`)[0];
  if (!link) {
    return { ...NO_DETAILS, title: null, marketplace: null, url: null, name_found: false, page_status: "no_link" };
  }

  const started = Date.now();
  const timeoutMs = options.timeoutMs ?? PREVIEW_TIMEOUT_MS;
  const slowMs = options.slowMs ?? SLOW_PREVIEW_MS;
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  const timedOut = new Promise<null>((resolve) => {
    deadline.signal.addEventListener("abort", () => resolve(null), { once: true });
  });
  const callerSignal = options.signal ? AbortSignal.any([deadline.signal, options.signal]) : deadline.signal;

  const fallbackUnreadable = (url: string): PreviewResponse => {
    const marketplace = detectMarketplace(url);
    const title = nameFromLink(url) ?? nameFromSharedText(request.raw_text);
    const base: ProductCard = { ...NO_DETAILS, title: title ?? "", marketplace, url };
    const { card } = applyShopeeSharedPrice(base, request.raw_text);
    return {
      ...card,
      title,
      marketplace,
      url,
      name_found: title != null,
      page_status: "unreadable",
    };
  };

  let result: PreviewResponse;
  try {
    const page = await Promise.race([
      asOneCaller(callerSignal, () => openPage(link, config)),
      timedOut,
    ]);
    if (!page) {
      result = fallbackUnreadable(link);
    } else if (page.status === "read") {
      const base = page.product ?? {
        ...NO_DETAILS,
        title: page.title,
        marketplace: detectMarketplace(page.url),
        url: page.url,
      };
      const { card } = applyShopeeSharedPrice(base, request.raw_text);
      result = { ...card, name_found: true, page_status: "read" };
    } else if (page.status === "gone") {
      result = {
        ...NO_DETAILS,
        title: null,
        marketplace: detectMarketplace(page.url),
        url: page.url,
        name_found: false,
        page_status: "gone",
      };
    } else {
      result = fallbackUnreadable(page.url);
    }
  } catch {
    result = fallbackUnreadable(link);
  } finally {
    clearTimeout(timer);
    deadline.abort();
  }

  const elapsed = Date.now() - started;
  if (elapsed >= slowMs) {
    const host = new URL(link).hostname;
    console.warn(`[SiPasti] Slow preview (${host}, ms=${elapsed}, status=${result.page_status})`);
  }
  return result;
}
