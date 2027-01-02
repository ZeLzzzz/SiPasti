import type { ProductCard } from "../schemas.js";
import type { ListedProduct, ShopPage, ShopVariant } from "../services/shopPage.js";

/** From this many unrated shops on, one title is worth telling. */
export const COPIED_TITLE_SHOPS = 3;
/** Titles that share this much of their words are the same one: shops put "Promo" or "Murah" in front. */
const SAME_TITLE = 0.85;

/** Words and numbers apart, so that "43inch", "L43QCN1" and "43 inci" all hold a 43. */
function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\d)[.](\d{3})(?!\d)/g, "$1$2")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .split(/[^a-z0-9.]+/)
    .map((word) => word.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}
const isNumber = (token: string) => /^\d/.test(token);

export interface VariantChoice {
  /** Null when no variant is clearly the wanted one. */
  variant: ShopVariant | null;
  /** Whether the product can be offered for what was wanted. */
  fits: boolean;
  /** What the model has to know about the match; null when it is simply right. */
  note: string | null;
}

/**
 * The variant of a product that has the wanted size, capacity or type. Numbers decide, because the
 * words around them differ from shop to shop; the cheapest one in stock wins between equal ones.
 */
export function pickVariant(
  page: ShopPage,
  wanted: string,
  options: { allowOutOfStock?: boolean } = {},
): VariantChoice {
  const allowOutOfStock = Boolean(options.allowOutOfStock);
  // An exact name match (e.g. "DSP" vs "NON DSP") always beats a superset variant.
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const exact = page.variants.find((variant) => norm(variant.name) === norm(wanted));
  if (exact) {
    return exact.in_stock || allowOutOfStock
      ? { variant: exact, fits: true, note: null }
      : { variant: null, fits: false, note: `Varian "${exact.name}" STOKNYA HABIS.` };
  }

  const words = tokens(wanted);
  const numbers = words.filter(isNumber);
  const needed = numbers.length > 0 ? numbers : words;
  const named = page.variants.map((variant) => ({ variant, has: new Set(tokens(variant.name)) }));
  const inVariants = needed.filter((word) => named.some(({ has }) => has.has(word)));
  const elsewhere = new Set(tokens([page.title, page.description, ...Object.values(page.attributes)].join(" ")));
  const missing = needed.filter((word) => !inVariants.includes(word));
  const unsaid = missing.filter((word) => !elsewhere.has(word));

  if (unsaid.length > 0) {
    return { variant: null, fits: false, note: `"${wanted}" TIDAK ADA: ${unsaid.join(", ")} tidak disebut di varian, judul, maupun deskripsinya.` };
  }
  if (inVariants.length === 0) {
    return { variant: null, fits: true, note: `"${wanted}" cuma disebut di judul atau deskripsi, tidak ada pilihan variannya.` };
  }
  const fitting = named.filter(({ has }) => inVariants.every((word) => has.has(word)));
  if (fitting.length === 0) return { variant: null, fits: false, note: `"${wanted}" TIDAK ADA di antara variannya.` };
  const inStock = fitting.filter(({ variant }) => variant.in_stock);
  const candidates = inStock.length > 0 ? inStock : allowOutOfStock ? fitting : [];
  if (candidates.length === 0) return { variant: null, fits: false, note: `Varian "${wanted}" STOKNYA HABIS.` };
  const shared = ({ has }: { has: Set<string> }) => words.filter((word) => has.has(word)).length;
  const best = Math.max(...candidates.map(shared));
  const [{ variant }] = candidates
    .filter((candidate) => shared(candidate) === best)
    .sort((a, b) => (a.variant.price_idr ?? Infinity) - (b.variant.price_idr ?? Infinity));
  return {
    variant,
    fits: true,
    note: missing.length > 0 ? `${missing.join(", ")} cuma disebut di judul atau deskripsi, bukan di nama variannya.` : null,
  };
}

/** Nobody rated it, bought it, or checked the shop. */
export const isUnproven = (product: ListedProduct) => !product.rating && !product.sold && !product.mall;

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / (a.size + b.size - shared);
}

/** Share of title words two listings have in common, using the same tokenizer as variant matching. */
export const titleSimilarity = (a: string, b: string): number => jaccard(new Set(tokens(a)), new Set(tokens(b)));

function isSameTitle(a: Set<string>, b: Set<string>): boolean {
  return jaccard(a, b) >= SAME_TITLE;
}

/** The products whose title several shops use that nobody bought from or rated, by link, with those products. */
export function findCopiedTitles(products: ListedProduct[]): Map<string, ListedProduct[]> {
  const groups: Array<{ words: Set<string>; products: ListedProduct[] }> = [];
  for (const product of products.filter(isUnproven)) {
    const words = new Set(tokens(product.title));
    const group = groups.find((g) => isSameTitle(g.words, words));
    if (group) group.products.push(product);
    else groups.push({ words, products: [product] });
  }
  return new Map(
    groups
      .filter((group) => new Set(group.products.map((p) => p.shop)).size >= COPIED_TITLE_SHOPS)
      .flatMap((group) => group.products.map((p) => [p.url, group.products] as const)),
  );
}

export function describeCopies(copies: ListedProduct[]): string {
  const shops = new Set(copies.map((p) => p.shop)).size;
  const byPrice = new Map<number, number>();
  for (const { price_idr } of copies) byPrice.set(price_idr, (byPrice.get(price_idr) ?? 0) + 1);
  const equal = Math.max(...byPrice.values());
  return `judul yang sama dipakai ${shops} toko yang semuanya belum punya rating dan penjualan${equal > 1 ? `, ${equal} barang di antaranya berharga persis sama` : ""}`;
}

const SHORT_NAME_CHARS = 42;

/** What to call a product in a sentence: titles in shops are lists of search words. */
export function shortName(card: ProductCard): string {
  const plain = card.title.replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim() || card.title;
  let name = "";
  for (const word of plain.split(" ")) {
    if (name && (/^[-|/,–—]+$/.test(word) || name.length + word.length >= SHORT_NAME_CHARS)) break;
    name += `${name && " "}${word}`;
    if (/[,;|]$/.test(word)) break;
  }
  return name.replace(/[\s,;|/*-]+$/, "").slice(0, 80);
}
