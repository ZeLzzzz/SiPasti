const TRACKING_PARAMS = new Set([
  "sp_atk", "xptdk", "uls_trackid", "d_id", "extparam", "aff_unique_id", "src", "gclid", "fbclid",
  "share_source", "smtt", "mmp_pid", "publish_id", "whid", "is_from_signup",
]);
const WRAPPER_PARAMS = ["redir", "redirect", "url", "target", "af_web_dp", "deep_link_value"];

/** Every link in a text, also shop links typed without https://. */
export function extractUrls(text: string): string[] {
  const found = text.match(
    /https?:\/\/[^\s<>"{}|\\^`[\]]+|(?<![\w./@-])(?:[\w-]+\.)*(?:tokopedia\.com|shopee\.co\.id|shp\.ee|shope\.ee|blibli\.com|lazada\.co\.id)\/[^\s<>"{}|\\^`[\]]+/gi,
  );
  const urls = (found ?? []).map((url) => {
    // A closing bracket belongs to the link only when the link also opens one.
    const trimmed = url.replace(/[.,!?;:'*_]+$/, "").replace(/\)+$/, (end) => (url.includes("(") ? end : ""));
    return /^https?:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  });
  return [...new Set(urls)].filter((url) => URL.canParse(url));
}

export function cleanTrackingParams(rawUrl: string): string {
  const url = new URL(rawUrl);
  for (const key of [...url.searchParams.keys()]) {
    const name = key.toLowerCase();
    if (name.startsWith("utm_") || TRACKING_PARAMS.has(name)) url.searchParams.delete(key);
  }
  url.hash = "";
  return url.toString();
}

/** App links of the shops carry the real page in a parameter. */
export function unwrapUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  if (!/(?:app\.link|onelink\.me|shopee\.co\.id|tokopedia\.(?:com|link))$/.test(url.hostname)) return rawUrl;
  for (const param of WRAPPER_PARAMS) {
    const target = url.searchParams.get(param)?.trim();
    if (target && /^https?:\/\//i.test(target) && URL.canParse(target)) return target;
  }
  return rawUrl;
}

export function detectMarketplace(url: string): string {
  const host = new URL(url).hostname.toLowerCase().replace(/^(?:www|m)\./, "");
  if (host.includes("shopee") || host.endsWith("shp.ee")) return "Shopee";
  if (host.includes("tokopedia")) return "Tokopedia";
  if (host.includes("blibli")) return "Blibli";
  if (host.includes("lazada")) return "Lazada";
  return host;
}

/** The product name a link spells out. It is what the address says, not what a page says. */
export function nameFromLink(rawUrl: string): string | null {
  const url = new URL(rawUrl);
  const segments = url.pathname.split("/").filter((s) => s && !/^[\d.i]+$/.test(s));
  const slug = (segments.at(-1) ?? "")
    .replace(/%[0-9a-f]{2}/gi, " ")
    .replace(/-i\.\d+\.\d+$/i, "")
    .replace(/(?:-\d{8,})+$/, "")
    .replace(/-(?=[0-9a-f]*\d)[0-9a-f]{5}$/i, "")
    .replace(/[-_+\s]+/g, " ")
    .trim();
  return slug.includes(" ") ? slug : null;
}

export interface SharedPrice {
  price_idr: number | null;
  price_min_idr: number | null;
  price_max_idr: number | null;
}

const RP_NUM = String.raw`(\d{1,3}(?:\.\d{3})+|\d{3,})(?:,00)?`;
const RP_RANGE = new RegExp(
  String.raw`rp\.?\s*${RP_NUM}\s*(?:[-–—~]|sampai|s\/d|hingga)\s*(?:rp\.?\s*)?${RP_NUM}`,
  "i",
);
const RP_SINGLE = new RegExp(String.raw`rp\.?\s*${RP_NUM}`, "i");
const MAX_SHARED_PRICE_IDR = 2_000_000_000;

function parseRpInt(raw: string): number | null {
  const value = Number(raw.replaceAll(".", ""));
  return Number.isSafeInteger(value) && value >= 100 && value <= MAX_SHARED_PRICE_IDR ? value : null;
}

function matchSharedPrice(text: string): SharedPrice | null {
  const range = text.match(RP_RANGE);
  if (range) {
    const a = parseRpInt(range[1]);
    const b = parseRpInt(range[2]);
    if (a != null && b != null) {
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      return low === high
        ? { price_idr: low, price_min_idr: null, price_max_idr: null }
        : { price_idr: null, price_min_idr: low, price_max_idr: high };
    }
  }
  const single = text.match(RP_SINGLE);
  if (single) {
    const value = parseRpInt(single[1]);
    if (value != null) return { price_idr: value, price_min_idr: null, price_max_idr: null };
  }
  return null;
}

/**
 * Reads a single rupiah price or rupiah range from untrusted Share text (e.g. Shopee's "seharga Rp1.390.461").
 * Ranges fill price_min_idr and price_max_idr instead of price_idr.
 */
export function extractSharedPrice(rawText: string | null | undefined): SharedPrice | null {
  if (!rawText) return null;
  const text = rawText.replace(/https?:\/\/\S+/gi, " ");
  const afterJadi = text.match(/\bjadi\s+([^\n]+)/i)?.[1];
  const afterLabel = text.match(/\b(?:seharga|dengan\s+harga|harga|for)\s+([^\n]+)/i)?.[1];
  return (afterJadi ? matchSharedPrice(afterJadi) : null) ?? (afterLabel ? matchSharedPrice(afterLabel) : null) ?? matchSharedPrice(text);
}

/** Product name extracted from a shop app's Share text when the link itself has no readable slug (e.g. id.shp.ee). */
export function nameFromSharedText(rawText: string | null | undefined): string | null {
  if (!rawText) return null;
  const text = rawText.replace(/https?:\/\/\S+/gi, " ").replace(/\s+/g, " ").trim();
  const match =
    text.match(/\btemukan\s+(.+?)\s+(?:seharga|dengan\s+harga|di\s+shopee)/i) ??
    text.match(/\bbeli\s+(.+?)\s+(?:seharga|dengan\s+harga|di\s+(?:tokopedia|shopee))/i);
  const name = match?.[1]?.replace(/^[\s"'`:-]+|[\s"'`:.,!-]+$/g, "").trim() ?? "";
  return name.length >= 3 ? name.slice(0, 180) : null;
}
