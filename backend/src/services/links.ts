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
