import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import {
  DESKTOP_USER_AGENT,
  MOBILE_USER_AGENT,
  publicFetch,
  readLimited,
} from "./publicFetch.js";
import { PRICE_TTL_S, lookup } from "./tavily.js";

const REQUEST_TIMEOUT_MS = 8_000;
/** Requests to one shop start at least this far apart. */
const REQUEST_GAP_MS = 1_000;
/** After a refusal, leave the shop alone and use the fallback for this long. */
const REFUSED_PAUSE_MS = 10 * 60 * 1000;
const MAX_DESCRIPTION_CHARS = 5_000;
export interface ShopVariant {
  name: string;
  /** Null when the shop hides prices from the page, as Shopee does. */
  price_idr: number | null;
}

/** What a shop's own product page says about one product. */
export interface ShopPage {
  title: string;
  image_url: string | null;
  shop: string | null;
  /** Price of the variant the link opens. */
  price_idr: number | null;
  variant: string | null;
  variants: ShopVariant[];
  description: string;
  attributes: Record<string, string>;
  condition: "baru" | "bekas" | null;
  rating: number | null;
  /** Everyone who gave stars, with or without a written review. */
  rating_count: number | null;
  /** Ratings per star, one star first. */
  stars: number[] | null;
}

/** `gone`: the shop answered that this product does not exist. */
export type ShopPageResult =
  | { status: "read"; page: ShopPage }
  | { status: "gone" }
  | { status: "unreadable" };

interface Shop {
  /** The one URL to request, so every form of a link shares one cache entry. */
  url: string;
  parse: (html: string) => ShopPageResult;
}

/** First path segments of tokopedia.com that are not a shop, and second ones that are not a product. */
const TOKOPEDIA_SECTIONS = new Set([
  "find", "search", "p", "discovery", "promo", "blog", "help", "katalog", "tag", "hot", "rekomendasi",
  "official-store", "cart", "wishlist", "s", "v", "mitra", "now", "play", "feed", "artikel", "about",
]);
const SHOP_TABS = new Set(["product", "review", "info", "etalase", "home", "page"]);

const nextRequestAt = new Map<string, number>();
const refusedUntil = new Map<string, number>();

function shopFor(url: string): Shop | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^(?:www|m)\./, "");
  if (host === "shopee.co.id") {
    const ids =
      parsed.pathname.match(/^\/product\/(\d+)\/(\d+)\/?$/) ??
      parsed.pathname.match(/-i\.(\d+)\.(\d+)\/?$/);
    if (!ids) return null;
    const [, shopId, itemId] = ids;
    return {
      url: `https://shopee.co.id/product/${shopId}/${itemId}`,
      parse: (html) => parseShopeePage(html, itemId),
    };
  }
  const [, first, second, ...deeper] = parsed.pathname.replace(/\/$/, "").split("/");
  if (host === "tokopedia.com" && second && deeper.length === 0 && !TOKOPEDIA_SECTIONS.has(first) && !SHOP_TABS.has(second)) {
    return {
      url: `https://www.tokopedia.com${parsed.pathname.replace(/\/$/, "")}`,
      parse: parseTokopediaPage,
    };
  }
  return null;
}

/** The one URL of a product page, or null when the link is not a product of a shop read here. */
export function shopProductUrl(url: string): string | null {
  return shopFor(url)?.url ?? null;
}

/** Reads a Shopee or Tokopedia product page with one ordinary request. Free, and cached. */
export async function readShopPage(url: string, config: AppConfig): Promise<ShopPageResult> {
  const shop = shopFor(url);
  if (!shop) return { status: "unreadable" };
  const gone = { status: "gone" } as const;
  return (await readShop(["shop-page-2", shop.url], shop.url, MOBILE_USER_AGENT, config, (html) => {
    const result = html == null ? gone : shop.parse(html);
    return { value: result, keep: result.status === "read" };
  })) ?? { status: "unreadable" };
}

/** Null when the shop could not be read. `parse` gets null when it answers "not found". */
async function readShop<T>(
  cacheKey: string[],
  url: string,
  userAgent: string,
  config: AppConfig,
  parse: (html: string | null) => { value: T; keep: boolean },
): Promise<T | null> {
  try {
    return await lookup<T>(cacheKey, PRICE_TTL_S, null, config, async () => ({
      ...parse(await requestShop(url, userAgent)),
      paid: false,
    }));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[SiPasti] Shop page not read (${msg.slice(0, 160)}).`);
    return null;
  }
}

async function requestShop(url: string, userAgent: string): Promise<string | null> {
  const { host } = new URL(url);
  if (Date.now() < (refusedUntil.get(host) ?? 0)) throw new Error(`${host} refused recently`);

  const startAt = Math.max(Date.now(), nextRequestAt.get(host) ?? 0);
  nextRequestAt.set(host, startAt + REQUEST_GAP_MS);
  await delay(startAt - Date.now());

  const response = await publicFetch(url, { userAgent, timeoutMs: REQUEST_TIMEOUT_MS });
  if (response.ok) return readLimited(response);
  await response.body?.cancel();
  if (response.status === 404 || response.status === 410) return null;
  if (response.status === 403 || response.status === 429) {
    refusedUntil.set(host, Date.now() + REFUSED_PAUSE_MS);
  }
  throw new Error(`${host} HTTP ${response.status}`);
}

export interface Review {
  stars: number;
  variant: string | null;
  when: string;
  text: string;
}

export interface ShopReviews {
  rating: number | null;
  /** Everyone who gave stars; `reviews` holds only the first part of the written ones. */
  rating_count: number;
  stars: number[];
  reviews: Review[];
}

/** The first written reviews of a Tokopedia product. Shopee refuses requests for its reviews. */
export async function readTokopediaReviews(
  productUrl: string,
  config: AppConfig,
): Promise<ShopReviews | null> {
  const url = `${productUrl}/review`;
  return readShop(["shop-reviews", url], url, MOBILE_USER_AGENT, config, (html) => {
    const value = html == null ? null : parseTokopediaReviews(html);
    return { value, keep: value != null };
  });
}

export interface ListedProduct {
  title: string;
  url: string;
  price_idr: number;
  image_url: string | null;
  shop: string | null;
  city: string | null;
  rating: number | null;
  sold: string | null;
}

/** Tokopedia's own list for a search phrase, free. Null when it could not be read. */
export async function findOnTokopedia(
  query: string,
  maxPriceIdr: number | null,
  config: AppConfig,
): Promise<ListedProduct[] | null> {
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) return [];
  const url = `https://www.tokopedia.com/find/${slug}${maxPriceIdr ? `?pmax=${maxPriceIdr}` : ""}`;
  // Only desktop browsers get the list inside the page.
  return readShop(["shop-find", url], url, DESKTOP_USER_AGENT, config, (html) => {
    const value = html == null ? [] : parseTokopediaListing(html);
    return { value, keep: value.length > 0 };
  });
}

const text = z.string().trim().min(1).nullable().catch(null);
const count = z.number().int().nonnegative().nullable().catch(null);

const ShopeeItemSchema = z.object({
  name: z.string().trim().min(1),
  image: text,
  description: z.string().catch(""),
  attributes: z.array(z.object({ name: z.string(), value: z.string() })).catch([]),
  tier_variations: z
    .array(z.object({ name: z.string(), options: z.array(z.string()) }))
    .catch([]),
  item_rating: z
    .object({
      rating_star: z.number(),
      /** The total first, then one to five stars. */
      rating_count: z.array(z.number().int()).length(6),
    })
    .nullable()
    .catch(null),
});

/** The page also carries other products, so only the data stored under this item id is used. */
export function parseShopeePage(html: string, itemId: string): ShopPageResult {
  const json = scriptBody(html, /<script type="text\/mfe-initial-data"[^>]*>/);
  if (!json) return { status: "unreadable" };
  let state;
  try {
    state = JSON.parse(json).initialState;
  } catch {
    return { status: "unreadable" };
  }
  const items = state?.item?.items;
  if (!items) return { status: "unreadable" };
  if (!items[itemId]?.name) return { status: "gone" };
  const item = ShopeeItemSchema.parse(items[itemId]);

  const entries = Object.entries(state.DOMAIN_PDP?.data?.PDP_BFF_DATA?.cachedMap ?? {});
  const details = entries.find(([key]) => key.endsWith(`/${itemId}`))?.[1] as
    | { shop_detailed?: { name?: unknown; account?: { username?: unknown } } }
    | undefined;
  const shop = details?.shop_detailed;
  const total = item.item_rating?.rating_count[0] ?? 0;
  return {
    status: "read",
    page: {
      title: item.name,
      // `_tn` is the shop's own 320 px copy; the original can be a megabyte.
      image_url: item.image
        ? `https://down-id.img.susercontent.com/file/${item.image}_tn`
        : null,
      shop: text.parse(shop?.name) ?? text.parse(shop?.account?.username),
      price_idr: null,
      variant: null,
      variants: item.tier_variations.flatMap((tier) =>
        tier.options
          .filter((option) => option.trim())
          .map((option) => ({ name: tier.name ? `${tier.name}: ${option}` : option, price_idr: null })),
      ),
      description: item.description.trim().slice(0, MAX_DESCRIPTION_CHARS),
      attributes: Object.fromEntries(
        item.attributes
          .filter(({ name, value }) => name && value && value !== "-" && value !== "Lainnya")
          .map(({ name, value }) => [name, value]),
      ),
      condition: null,
      rating: total > 0 ? Math.round(item.item_rating!.rating_star * 10) / 10 : null,
      rating_count: total > 0 ? total : null,
      stars: total > 0 ? item.item_rating!.rating_count.slice(1) : null,
    },
  };
}

const TokopediaInfoSchema = z.object({
  productID: z.string(),
  shopName: text,
  defaultMediaURL: text,
  condition: text,
  stats: z.object({ countReview: z.coerce.number().int(), rating: z.number() }).nullable().catch(null),
});
const TokopediaContentSchema = z.object({
  name: z.string().trim().min(1),
  parentName: text,
  price: z.object({ value: count }).nullable().catch(null),
});
const CONDITIONS: Record<string, ShopPage["condition"]> = { NEW: "baru", USED: "bekas" };
const TokopediaVariantSchema = z.object({
  children: z.array(
    z.object({ productID: z.string(), optionName: z.array(z.string()), price: count }),
  ),
});

type State = Record<string, any>;

function tokopediaState(html: string): State | null {
  const json = html.match(/window\.__APOLLO_STATE__=(\{.*?\});\s*(?:window\.|<\/script>)/s)?.[1];
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

const entryStartingWith = (root: State | undefined, prefix: string) =>
  Object.entries(root ?? {}).find(([key]) => key.startsWith(prefix))?.[1];

const TokopediaReviewSchema = z.object({
  productRating: z.number(),
  variantName: text,
  message: z.string().catch(""),
  reviewCreateTimestamp: z.string().catch(""),
});
const TokopediaRatingSchema = z.object({
  ratingScore: z.coerce.number(),
  totalRating: z.number().int(),
  detail: z.array(z.object({ rate: z.number(), totalReviews: z.number() })),
});

export function parseTokopediaReviews(html: string): ShopReviews | null {
  const state = tokopediaState(html);
  const rating = TokopediaRatingSchema.safeParse(
    entryStartingWith(state?.ROOT_QUERY, "productrevGetProductRatingAndTopics")?.rating,
  );
  if (!rating.success) return null;
  const list = entryStartingWith(state!.ROOT_QUERY, "productrevGetProductReviewList")?.list ?? [];
  return {
    rating: rating.data.totalRating > 0 ? rating.data.ratingScore : null,
    rating_count: rating.data.totalRating,
    stars: [1, 2, 3, 4, 5].map(
      (star) => rating.data.detail.find((d) => d.rate === star)?.totalReviews ?? 0,
    ),
    reviews: list.flatMap((ref: { __ref?: string }) => {
      const review = TokopediaReviewSchema.safeParse(ref.__ref ? state![ref.__ref] : ref);
      if (!review.success || !review.data.message.trim()) return [];
      const { productRating, variantName, message, reviewCreateTimestamp } = review.data;
      return [{ stars: productRating, variant: variantName, when: reviewCreateTimestamp, text: message.trim() }];
    }),
  };
}

/** The search phrase page keeps its data in a flat table of objects that point at each other. */
export function parseTokopediaListing(html: string): ListedProduct[] {
  const start = html.indexOf("window.__cache=");
  if (start === -1) return [];
  const end = html.indexOf("</script>", start);
  const json = html.slice(html.indexOf("{", start), end).replace(/;?\s*(?:window\.[\s\S]*)?$/, "");
  let table: State;
  try {
    table = JSON.parse(json);
  } catch {
    return [];
  }
  const at = (ref: { id?: string } | undefined) => table[ref?.id ?? ""] ?? {};
  return Object.entries(table).flatMap(([key, item]) => {
    if (!/^searchProductV5Product\d+$/.test(key)) return [];
    const price = at(item.price).number;
    if (!item.name || !URL.canParse(item.url) || !Number.isInteger(price)) return [];
    const sold = (item.labelGroups ?? []).map(at).find((l: State) => l.position === "ri_product_credibility");
    return [{
      title: item.name.trim(),
      url: shopProductUrl(item.url) ?? item.url,
      price_idr: price,
      image_url: at(item.mediaURL).image300 ?? null,
      shop: at(item.shop).name ?? null,
      city: at(item.shop).city ?? null,
      rating: Number(item.rating) || null,
      sold: sold?.title ?? null,
    }];
  });
}

export function parseTokopediaPage(html: string): ShopPageResult {
  const root = tokopediaState(html)?.ROOT_QUERY;
  const main = entryStartingWith(root, "pdpMainInfo");
  const component = (type: string) =>
    main?.components?.find((c: { type?: string; data?: unknown[] }) => c.type === type && c.data?.length)
      ?.data[0];
  const info = TokopediaInfoSchema.safeParse(main?.data?.basicInfo);
  const content = TokopediaContentSchema.safeParse(component("product_content"));
  if (!info.success || !content.success) return { status: "unreadable" };

  // Combinations that are not sold repeat the opened variant under a negative id.
  const children = (
    TokopediaVariantSchema.safeParse(component("variant")).data?.children ?? []
  ).filter((child) => !child.productID.startsWith("-"));
  const nameOf = (options: string[]) => options.map((o) => o.trim()).join(", ");
  const opened = children.find((child) => child.productID === info.data.productID);
  const { stats } = info.data;
  return {
    status: "read",
    page: {
      title: content.data.name,
      image_url: info.data.defaultMediaURL,
      shop: info.data.shopName,
      price_idr: opened?.price ?? content.data.price?.value ?? null,
      variant: opened ? nameOf(opened.optionName) : null,
      variants: children.map((child) => ({ name: nameOf(child.optionName), price_idr: child.price })),
      description: String(component("product_detail")?.productDetailDescription?.content ?? "")
        .trim()
        .slice(0, MAX_DESCRIPTION_CHARS),
      attributes: {},
      condition: CONDITIONS[info.data.condition ?? ""] ?? null,
      // Named "review", but it is the number the shop shows as ratings.
      rating: stats && stats.countReview > 0 ? stats.rating : null,
      rating_count: stats && stats.countReview > 0 ? stats.countReview : null,
      stars: null,
    },
  };
}

function scriptBody(html: string, openingTag: RegExp): string | null {
  const match = openingTag.exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  const end = html.indexOf("</script>", start);
  return end === -1 ? null : html.slice(start, end);
}
