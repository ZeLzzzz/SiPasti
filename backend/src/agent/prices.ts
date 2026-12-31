import type { ShelfItem } from "../db/sessionStore.js";
import { rupiah } from "../services/pages.js";

interface Amount {
  value: number;
  /** "kg" for "Rp12.000 per kg"; null for a plain price. */
  per: string | null;
  start: number;
  end: number;
}

const SCALE: Record<string, number> = { juta: 1e6, jt: 1e6, ribu: 1e3, rb: 1e3, k: 1e3 };
const AMOUNT = /(rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)(?:\s*(juta|jt|ribu|rb|k)(?:an)?(?![a-z]))?/gi;

/** Rupiah amounts in a text. Ranges ("Rp1,5–1,7 juta") are left out: they do not compare. */
export function findAmounts(text: string): Amount[] {
  const found = [...text.matchAll(AMOUNT)].flatMap((m): Amount[] => {
    const [whole, rp, digits, scale] = m;
    if (!rp && !scale) return [];
    const value = Math.round(Number(digits.replaceAll(".", "").replace(",", ".")) * (SCALE[scale?.toLowerCase() ?? ""] ?? 1));
    const end = m.index + whole.length;
    const per = text.slice(end).match(/^\s*(?:\/|per\s?)\s*([a-z]+)/i)?.[1].toLowerCase() ?? null;
    return [{ value, per, start: m.index, end }];
  });
  return found.filter(({ start, end, value }) =>
    value >= 100 &&
    !/^\s*(?:[-–—]|sampai|s\/d|hingga)\s*(?:rp|\d)/i.test(text.slice(end)) &&
    !/\d\s*(?:juta|jt|ribu|rb|k)?\s*(?:[-–—]|sampai|s\/d|hingga)\s*$/i.test(text.slice(0, start)));
}

const difference = (a: number, b: number) =>
  a === b ? "harganya sama" : `${rupiah(Math.abs(a - b))} lebih ${a < b ? "murah" : "mahal"}`;

type Products = Record<string, ShelfItem>;
const label = (id: string, { card }: ShelfItem) =>
  `${id}${card.variant ? ` (varian ${card.variant})` : ""} ${rupiah(card.price_idr!)}`;

/** Order, differences and what is left of the amounts the user named, for the products that were opened. */
export function describePrices(products: Products, userAmounts: number[]): string | null {
  const priced = Object.entries(products)
    .filter(([, item]) => item.opened && item.card.price_idr != null)
    .sort(([, a], [, b]) => a.card.price_idr! - b.card.price_idr!)
    .slice(0, 6);
  const lines: string[] = [];
  if (priced.length > 1) {
    lines.push(`Dari yang termurah: ${priced.map(([id, item]) => label(id, item)).join(", lalu ")}.`);
    priced.forEach(([id, item], i) =>
      priced.slice(i + 1).forEach(([other, { card }]) =>
        lines.push(`${id} dibanding ${other}: ${difference(item.card.price_idr!, card.price_idr!)}.`)));
  }
  const ranged = Object.entries(products).filter(
    ([, item]) => item.opened && item.card.price_idr == null && item.card.price_min_idr != null && item.card.price_max_idr != null,
  );
  for (const [id, { card }] of ranged) {
    lines.push(`${id} kisaran harga: ${rupiah(card.price_min_idr!)} sampai ${rupiah(card.price_max_idr!)}.`);
  }
  for (const amount of priced.length > 0 ? userAmounts : []) {
    const each = priced.map(([id, { card }]) => {
      const left = amount - card.price_idr!;
      return `${id} ${left >= 0 ? `sisa ${rupiah(left)}` : `kurang ${rupiah(-left)}`}`;
    });
    lines.push(`Dari ${rupiah(amount)} yang disebut user: ${each.join(", ")}.`);
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

export interface PriceLine {
  nama: string;
  harga: number;
  isi: number;
  satuan: string;
}

/** Price per unit, order and differences for amounts the model read on the pages. */
export function comparePrices(items: PriceLine[], budget: number | null): string {
  const perUnit = (item: PriceLine) => item.harga / item.isi;
  // Below a hundred rupiah the cents decide the order.
  const show = (n: number) => (n < 100 ? `Rp${n.toFixed(2).replace(".", ",")}` : rupiah(Math.round(n)));
  const percent = (part: number) => `${(part * 100).toFixed(1).replace(".", ",")}%`;
  const units = new Set(items.map((item) => item.satuan.toLowerCase()));
  const lines = items.map((item) => {
    const left = budget == null ? "" : `; ${budget >= item.harga ? "sisa" : "kurang"} ${rupiah(Math.abs(budget - item.harga))} dari budget`;
    return `- ${item.nama}: ${rupiah(item.harga)} untuk ${item.isi} ${item.satuan} = ${show(perUnit(item))} per ${item.satuan}${left}`;
  });
  if (units.size > 1) lines.push("Satuannya beda, jadi harga per satuannya tidak bisa dibandingkan. Samakan dulu.");
  else if (items.length > 1) {
    const sorted = [...items].sort((a, b) => perUnit(a) - perUnit(b));
    const [best, ...rest] = sorted;
    for (const item of rest) {
      const gap = perUnit(item) - perUnit(best);
      lines.push(gap === 0
        ? `Per ${best.satuan}, ${best.nama} dan ${item.nama} sama.`
        : `Per ${best.satuan}, ${best.nama} lebih murah ${show(gap)} dari ${item.nama}: ${percent(gap / perUnit(item))} lebih murah, atau dibalik, ${item.nama} ${percent(gap / perUnit(best))} lebih mahal.`);
    }
  }
  return lines.join("\n");
}

/** "Kalau mau lebih hemat lagi, ada X Rp350.000" compares with what was named before. */
const CHEAPER_ONE = /lebih\s+(?:murah|hemat)(\s+lagi)?\b[^.!?]*?\bada\b/i;
const COMPARED = /lebih\s+(murah|hemat|mahal)/gi;
const THAN = /\b(?:dari|daripada|dari\s+pada|dibanding(?:kan)?|ketimbang)\b/i;
const NEGATED = /\b(?:nggak|enggak|gak|ga|tidak|bukan|belum)\s*$/i;

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

/**
 * The one opened product a piece of text names, by the words only its title has. Products that were
 * only seen in a list are left out: there are too many of them that share a brand.
 */
function namedProduct(text: string, products: Products): Products[string] | null {
  const items = Object.values(products).filter(
    (item) => item.opened && (item.card.price_idr != null || (item.card.price_min_idr != null && item.card.price_max_idr != null)),
  );
  const titles = items.map((item) => words(item.card.title));
  const said = words(text);
  const scores = titles.map((title, i) =>
    [...title].filter((w) => said.has(w) && !titles.some((other, j) => j !== i && other.has(w))).length);
  const best = Math.max(0, ...scores);
  return best > 0 && scores.filter((s) => s === best).length === 1 ? items[scores.indexOf(best)] : null;
}

/** An exact price, or the range a product's variants span. */
interface Side { low: number; high: number; per: string | null; written: boolean }
const exactly = (a: Amount): Side => ({ low: a.value, high: a.value, per: a.per, written: true });
/** Where a name ends and the rest of the sentence begins. */
const NAME_END = /[,;:()]|\s(?:yang|di|tapi|karena|dan|jadi|sih|kok)\s/i;

function sideOf(text: string, amount: Amount | undefined, products: Products): Side | null {
  if (amount) return exactly(amount);
  const card = namedProduct(text, products)?.card;
  return card ? { low: card.price_min_idr ?? card.price_idr!, high: card.price_max_idr ?? card.price_idr!, per: null, written: false } : null;
}

/**
 * What is wrong in a sentence that compares two known prices, or null. It only sees a comparison
 * inside one sentence, between two prices that are written there or belong to products it names,
 * and an offer of something cheaper than the prices in `before`, the answer up to this sentence.
 */
export function findPriceMistake(
  sentence: string,
  products: Products,
  before = "",
  /** Leave out what rests on recognizing a product by its name. */
  onlyWritten = false,
  /** Additional legitimate amounts (such as a watch proposal's target price). */
  extraPrices: readonly number[] = [],
): string | null {
  if (sentence.trimEnd().endsWith("?")) return null;
  const offer = sentence.match(CHEAPER_ONE);
  if (offer && !THAN.test(offer[0])) {
    // Lists hold so many prices that "sisa budget Rp500.000" would equal one of them.
    const known = new Set(Object.values(products).filter((item) => item.opened).map((item) => item.card.price_idr));
    const named = findAmounts(before).filter((a) => a.per === null && known.has(a.value)).map((a) => a.value);
    const offered = findAmounts(sentence.slice(offer.index! + offer[0].length)).find((a) => known.has(a.value))?.value;
    const limit = offer[1] ? Math.min(...named) : Math.max(...named);
    if (named.length > 0 && offered != null && offered >= limit) {
      return offered === limit
        ? `harga ${rupiah(offered)} sama dengan yang sudah disebut`
        : `${rupiah(offered)} itu ${difference(offered, limit)} dari ${rupiah(limit)} yang sudah disebut`;
    }
  }
  const matches = [...sentence.matchAll(COMPARED)];
  for (const [i, m] of matches.entries()) {
    const from = i === 0 ? 0 : matches[i - 1].index + matches[i - 1][0].length;
    const own = sentence.slice(from, m.index);
    const after = sentence.slice(m.index + m[0].length, matches[i + 1]?.index);
    const than = after.match(THAN);
    if (!than || NEGATED.test(own)) continue;

    const left = findAmounts(own);
    const middle = findAmounts(after.slice(0, than.index));
    const last = left.at(-1);
    const reference = after.slice(than.index! + than[0].length);
    const referenceName = reference.split(NAME_END).find((part) => part.trim()) ?? "";
    const b = sideOf(referenceName, findAmounts(reference)[0], products);
    // "Rp14.000 lebih murah dari" and "lebih murah Rp14.000 dari" name the difference, not a price;
    // "Rp549.000 lebih murah dari" does not, which only its size tells.
    const isGap = last && b && /^[\s*_]*$/.test(own.slice(last.end)) && (left.length > 1 || last.value < b.low * 0.4);
    const gap = middle[0] ?? (isGap ? last : undefined);
    const a = sideOf(own, left.filter((amount) => amount !== gap).at(-1), products);
    if (!a || !b || a.per !== b.per || (onlyWritten && !(a.written && b.written))) continue;
    // When the difference is right for another known price (another product or a proposal limit), that one was meant.
    const { value: start } = left.filter((amount) => amount !== gap).at(-1) ?? { value: null };
    const sign = m[1].toLowerCase() === "mahal" ? -1 : 1;
    if (
      gap &&
      start != null &&
      !b.written &&
      (Object.values(products).some((item) => item.card.price_idr === start + sign * gap.value) ||
        extraPrices.some((price) => price === start + sign * gap.value))
    ) {
      continue;
    }

    const saysCheaper = m[1].toLowerCase() !== "mahal";
    const wrongWay = saysCheaper ? a.low >= b.high : a.high <= b.low;
    const exact = a.low === a.high && b.low === b.high;
    const real = Math.abs(a.low - b.low);
    const wrongGap = exact && gap != null && gap.per === a.per && Math.abs(gap.value - real) > Math.max(1_000, real * 0.1);
    if (!wrongWay && !wrongGap) continue;
    const per = a.per ? ` per ${a.per}` : "";
    return exact
      ? a.low === b.low
        ? `${rupiah(a.low)}${per} dan ${rupiah(b.low)}${per} itu sama`
        : `${rupiah(a.low)}${per} itu ${difference(a.low, b.low)} dari ${rupiah(b.low)}${per}`
      : `${rupiah(a.low)} sampai ${rupiah(a.high)} itu lebih ${saysCheaper ? "mahal" : "murah"} dari ${rupiah(b.low)}${b.low === b.high ? "" : ` sampai ${rupiah(b.high)}`}`;
  }
  return null;
}

const SENTENCE_END = /[.!?](?=[\s*_)"]*\s)|\n/;
/** From here on a sentence may turn out to compare prices, so it is held back until it ends. */
const MAY_COMPARE = /rp|\d|\blebih/i;

/** Lets an answer through while it is written, but shows a comparison of prices only once it is checked. */
export class PriceGate {
  private held = "";
  shown = "";
  mistake: string | null = null;

  constructor(
    private readonly products: () => Products,
    /** `stop`: show nothing from the wrong sentence on. `explain`: put the right figures behind it. */
    private readonly onMistake: "stop" | "explain",
    private readonly extraPrices: () => readonly number[] = () => [],
  ) {}

  push(delta: string): string {
    this.held += delta;
    let out = "";
    for (let end; !this.stopped && (end = this.held.match(SENTENCE_END)); ) {
      out += this.check(end.index! + 1);
    }
    if (this.stopped) return this.show(out);
    const start = this.held.match(MAY_COMPARE)?.index;
    // The last word may still be growing into one that has to wait.
    const free = start ?? this.held.search(/\S*$/);
    out += this.held.slice(0, free);
    this.held = this.held.slice(free);
    this.sentence += out.slice(out.length - free);
    return this.show(out);
  }

  /** For text that was only a note between two steps. */
  restart(): void {
    this.held = this.shown = this.sentence = this.checked = "";
  }

  finish(): string {
    return this.stopped ? "" : this.show(this.check(this.held.length));
  }

  /** The part of the current sentence that was already shown. */
  private sentence = "";
  /** The sentences before it. */
  private checked = "";
  private get stopped() {
    return this.mistake != null && this.onMistake === "stop";
  }

  private check(length: number): string {
    const rest = this.held.slice(0, length);
    const mistake = findPriceMistake(
      this.sentence + rest,
      this.products(),
      this.checked,
      this.onMistake === "explain",
      this.extraPrices(),
    );
    this.checked += this.sentence + rest;
    this.mistake ??= mistake;
    if (this.stopped) return "";
    this.held = this.held.slice(length);
    this.sentence = "";
    if (!mistake) return rest;
    const text = rest.trimEnd();
    return `${text} (Hitungan yang benar: ${mistake}.)${rest.slice(text.length)}`;
  }

  private show(text: string): string {
    this.shown += text;
    return text;
  }
}
