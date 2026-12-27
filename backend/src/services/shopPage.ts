import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { PRICE_TTL_S, lookup } from "./tavily.js";

const REQUEST_TIMEOUT_MS = 6_000;
/** Shopee pages are about 0.7 MB; anything far beyond that is not a product page. */
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
/** Requests to one shop start at least this far apart. */
const REQUEST_GAP_MS = 250;
/** After a refusal, leave the shop alone and use the fallback for this long. */
const REFUSED_PAUSE_MS = 10 * 60 * 1000;
const MAX_DESCRIPTION_CHARS = 5_000;
/** Shopee and Tokopedia send the full product data to ordinary mobile browsers only. */
const MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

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
  if (host === "tokopedia.com" && /^\/[^/]+\/[^/]+\/?$/.test(parsed.pathname)) {
    return {
      url: `https://www.tokopedia.com${parsed.pathname.replace(/\/$/, "")}`,
      parse: parseTokopediaPage,
    };
  }
  return null;
}

/** Reads a Shopee or Tokopedia product page with one ordinary request. Free, and cached. */
export async function readShopPage(url: string, config: AppConfig): Promise<ShopPageResult> {
  const shop = shopFor(url);
  if (!shop) return { status: "unreadable" };
  try {
    return await lookup<ShopPageResult>(["shop-page", shop.url], PRICE_TTL_S, null, config, async () => {
      const value = await requestShopPage(shop);
      return { value, keep: value.status === "read", paid: false };
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[SiPasti] Shop page not read (${msg.slice(0, 160)}); using the fallback.`);
    return { status: "unreadable" };
  }
}

async function requestShopPage(shop: Shop): Promise<ShopPageResult> {
  const { host } = new URL(shop.url);
  if (Date.now() < (refusedUntil.get(host) ?? 0)) throw new Error(`${host} refused recently`);

  const startAt = Math.max(Date.now(), nextRequestAt.get(host) ?? 0);
  nextRequestAt.set(host, startAt + REQUEST_GAP_MS);
  await delay(startAt - Date.now());

  const started = Date.now();
  const response = await fetch(shop.url, {
    headers: {
      "User-Agent": MOBILE_USER_AGENT,
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel();
    return { status: "gone" };
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 403 || response.status === 429) {
      refusedUntil.set(host, Date.now() + REFUSED_PAUSE_MS);
    }
    throw new Error(`${host} HTTP ${response.status}`);
  }
  const result = shop.parse(await readLimited(response));
  console.info(`[SiPasti] Shop page ${host} ${result.status} (ms=${Date.now() - started})`);
  return result;
}

async function readLimited(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_PAGE_BYTES) throw new Error("page too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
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
      attributes: Object.fromEntries(item.attributes.map((a) => [a.name, a.value])),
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
  stats: z.object({ countReview: z.coerce.number().int(), rating: z.number() }).nullable().catch(null),
});
const TokopediaContentSchema = z.object({
  name: z.string().trim().min(1),
  parentName: text,
  price: z.object({ value: count }).nullable().catch(null),
});
const TokopediaVariantSchema = z.object({
  children: z.array(
    z.object({ productID: z.string(), optionName: z.array(z.string()), price: count }),
  ),
});

export function parseTokopediaPage(html: string): ShopPageResult {
  const json = html.match(/window\.__APOLLO_STATE__=(\{.*?\});\s*(?:window\.|<\/script>)/s)?.[1];
  if (!json) return { status: "unreadable" };
  let main;
  try {
    const root = JSON.parse(json).ROOT_QUERY as Record<string, any>;
    main = Object.entries(root).find(([key]) => key.startsWith("pdpMainInfo"))?.[1];
  } catch {
    return { status: "unreadable" };
  }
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
