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

type MeasureKind =
  | "mass"
  | "length"
  | "time"
  | "charge"
  | "energy"
  | "power"
  | "data"
  | "volume"
  | "frequency"
  | "bitrate"
  | "datarate"
  | "dpi"
  | "mp"
  | "nits"
  | "db"
  | "rpm"
  | "pressure"
  | "lumen";

interface UnitSpec {
  kind: MeasureKind;
  factor: number;
  /** Single-letter units that collide with uppercase tokens (5G, 2M, Indonesian "ah") require exact case. */
  exactCase?: boolean;
}

const UNITS: ReadonlyArray<readonly [string, UnitSpec]> = [
  ["kilogram", { kind: "mass", factor: 1_000 }],
  ["miligram", { kind: "mass", factor: 0.001 }],
  ["gram", { kind: "mass", factor: 1 }],
  ["kilo", { kind: "mass", factor: 1_000 }],
  ["ons", { kind: "mass", factor: 100 }],
  ["kg", { kind: "mass", factor: 1_000 }],
  ["mg", { kind: "mass", factor: 0.001 }],
  ["gr", { kind: "mass", factor: 1 }],
  ["g", { kind: "mass", factor: 1, exactCase: true }],

  ["centimeter", { kind: "length", factor: 10 }],
  ["sentimeter", { kind: "length", factor: 10 }],
  ["milimeter", { kind: "length", factor: 1 }],
  ["inches", { kind: "length", factor: 25.4 }],
  ["inchi", { kind: "length", factor: 25.4 }],
  ["inch", { kind: "length", factor: 25.4 }],
  ["inci", { kind: "length", factor: 25.4 }],
  ["meter", { kind: "length", factor: 1_000 }],
  ["mm", { kind: "length", factor: 1 }],
  ["cm", { kind: "length", factor: 10 }],
  ["m", { kind: "length", factor: 1_000, exactCase: true }],

  ["milidetik", { kind: "time", factor: 0.001 }],
  ["minggu", { kind: "time", factor: 7 * 86_400 }],
  ["pekan", { kind: "time", factor: 7 * 86_400 }],
  ["detik", { kind: "time", factor: 1 }],
  ["menit", { kind: "time", factor: 60 }],
  ["bulan", { kind: "time", factor: 30 * 86_400 }],
  ["tahun", { kind: "time", factor: 12 * 30 * 86_400 }],
  ["hari", { kind: "time", factor: 86_400 }],
  ["jam", { kind: "time", factor: 3_600 }],
  ["dtk", { kind: "time", factor: 1 }],
  ["mnt", { kind: "time", factor: 60 }],
  ["bln", { kind: "time", factor: 30 * 86_400 }],
  ["thn", { kind: "time", factor: 12 * 30 * 86_400 }],
  ["ms", { kind: "time", factor: 0.001 }],

  ["mah", { kind: "charge", factor: 1 }],
  ["Ah", { kind: "charge", factor: 1_000, exactCase: true }],

  ["kwh", { kind: "energy", factor: 1_000 }],
  ["wh", { kind: "energy", factor: 1 }],

  ["kilowatt", { kind: "power", factor: 1_000 }],
  ["watt", { kind: "power", factor: 1 }],
  ["kw", { kind: "power", factor: 1_000 }],
  ["w", { kind: "power", factor: 1 }],

  ["gb/s", { kind: "datarate", factor: 1_000 }],
  ["mb/s", { kind: "datarate", factor: 1 }],
  ["gbps", { kind: "bitrate", factor: 1_000 }],
  ["mbps", { kind: "bitrate", factor: 1 }],
  ["kbps", { kind: "bitrate", factor: 0.001 }],

  ["tb", { kind: "data", factor: 1_000_000 }],
  ["gb", { kind: "data", factor: 1_000 }],
  ["mb", { kind: "data", factor: 1 }],
  ["kb", { kind: "data", factor: 0.001 }],

  ["mililiter", { kind: "volume", factor: 1 }],
  ["liter", { kind: "volume", factor: 1_000 }],
  ["ltr", { kind: "volume", factor: 1_000 }],
  ["ml", { kind: "volume", factor: 1 }],
  ["cc", { kind: "volume", factor: 1 }],
  ["l", { kind: "volume", factor: 1_000 }],

  ["ghz", { kind: "frequency", factor: 1_000_000_000 }],
  ["mhz", { kind: "frequency", factor: 1_000_000 }],
  ["khz", { kind: "frequency", factor: 1_000 }],
  ["hz", { kind: "frequency", factor: 1 }],

  ["megapixel", { kind: "mp", factor: 1 }],
  ["mp", { kind: "mp", factor: 1 }],
  ["desibel", { kind: "db", factor: 1 }],
  ["db", { kind: "db", factor: 1 }],
  ["lumens", { kind: "lumen", factor: 1 }],
  ["lumen", { kind: "lumen", factor: 1 }],
  ["lm", { kind: "lumen", factor: 1 }],
  ["nits", { kind: "nits", factor: 1 }],
  ["nit", { kind: "nits", factor: 1 }],
  ["dpi", { kind: "dpi", factor: 1 }],
  ["rpm", { kind: "rpm", factor: 1 }],
  ["pa", { kind: "pressure", factor: 1 }],
];

const UNIT_PATTERN = [...UNITS]
  .sort((a, b) => b[0].length - a[0].length)
  .map(([unit]) => unit.replace("/", "\\/"))
  .join("|");
const MEASURE = new RegExp(
  `(?<![a-z0-9.,/])([1-9]\\d{0,2}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)\\s*(${UNIT_PATTERN})(?![a-z0-9/])`,
  "gi",
);

const UNIT_BY_LOWER = new Map<string, UnitSpec>();
const UNIT_EXACT = new Map<string, UnitSpec>();
for (const [token, spec] of UNITS) {
  if (spec.exactCase) UNIT_EXACT.set(token, spec);
  else UNIT_BY_LOWER.set(token.toLowerCase(), spec);
}

interface Measure {
  value: number;
  kind: MeasureKind;
  raw: string;
  start: number;
  end: number;
}

function parseMeasureNumber(digits: string): number {
  if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(digits)) {
    return Number(digits.replaceAll(".", "").replace(",", "."));
  }
  return Number(digits.replace(",", "."));
}

function findMeasures(text: string): Measure[] {
  const found: Measure[] = [];
  for (const m of text.matchAll(MEASURE)) {
    const [raw, digits, unit] = m;
    const spec = UNIT_EXACT.get(unit) ?? UNIT_BY_LOWER.get(unit.toLowerCase());
    if (!spec) continue;
    const n = parseMeasureNumber(digits);
    if (!Number.isFinite(n)) continue;
    found.push({ value: n * spec.factor, kind: spec.kind, raw, start: m.index, end: m.index + raw.length });
  }
  return found;
}

const MEASURE_ADJ =
  /\blebih\s+(tahan\s+lama|ringan|berat|tipis|tebal|kecil|besar|pendek|panjang|awet|lama|singkat|cepat|lambat|pelan|rendah|tinggi|sedikit|banyak|sempit|lebar|luas|lega|jauh|kuat|kencang|terang|senyap|hening|tenang|berisik|bising)\b/gi;
const MEASURE_NEGATED = /\b(?:nggak|enggak|gak|ga|tidak|bukan|belum(?:\s+tentu)?)\s*(?:(?:terlalu|jauh|sedikit|agak|bisa)\s+)*[*_]*$/i;
const MEASURE_RANGE_OR_DIM = /\d\s*(?:[-–—~x×]|sampai|s\/d|hingga)\s*\d/i;
const MEASURE_JOINER_EXPLICIT = /(?:\b(?:lawan|dibanding(?:kan)?|sedangkan|sementara|daripada|dari\s+pada|ketimbang)\b|\bvs\.?(?=\s|$))/i;
const MEASURE_JOINER_GAP_SAFE = /(?:\blawan\b|\bvs\.?(?=\s|$))/i;
const MEASURE_BETWEEN1_BREAK = /\b(?:tapi|tetapi|namun|padahal|sedangkan|sementara|kalau|jika|bila|meski|walau|walaupun|bukan|lawan|vs|dibanding(?:kan)?|daripada|ketimbang)\b/i;
const MEASURE_BETWEEN1_GAP = /^[\s*_]*(?:(?:sekitar|kira-kira|kurang\s+lebih|cuma|hanya|hingga|sampai)\s+)*[*_]*$/i;
const MEASURE_COMMA_BLOCK = /\b(?:tapi|tetapi|namun|padahal|atau|bukan|alias|setara|sama\s+dengan|jadi|menjadi|termasuk|ditambah|plus|minus|kurang|selisih|beda|dari|naik|turun)\b/i;
const MEASURE_PROPER = /\b(?:[A-Z][a-z0-9]*\d[a-z0-9]*|[A-Z]{2,}[a-z0-9]*|[A-Z][a-z]{2,})\b/g;
const MEASURE_COMMON_CAPS = new Set(["berat", "bobot", "baterai", "daya", "ukuran", "kapasitas", "tebal", "panjang", "lebar", "tinggi", "sekitar", "cuma", "hanya", "yaitu", "yakni"]);

const SPEED_RATE_KINDS = new Set<MeasureKind>(["power", "frequency", "bitrate", "datarate", "rpm", "dpi"]);
const LEVEL_KINDS = new Set<MeasureKind>(["length", "power", "frequency", "bitrate", "datarate", "dpi", "mp", "nits", "db", "rpm", "pressure", "lumen"]);
const AMOUNT_KINDS = new Set<MeasureKind>(["data", "volume", "charge", "energy", "mass", "time"]);
const STRONG_KINDS = new Set<MeasureKind>(["power", "frequency", "bitrate", "datarate", "rpm", "pressure", "dpi", "lumen"]);

function measureRule(adj: string, kind: MeasureKind): { dir: "smaller" | "larger"; opposite: string } | null {
  switch (adj) {
    case "ringan":
      return kind === "mass" ? { dir: "smaller", opposite: "berat" } : null;
    case "berat":
      return kind === "mass" ? { dir: "larger", opposite: "ringan" } : null;
    case "tipis":
      return kind === "length" ? { dir: "smaller", opposite: "tebal" } : null;
    case "tebal":
      return kind === "length" ? { dir: "larger", opposite: "tipis" } : null;
    case "pendek":
      return kind === "length" || kind === "time" ? { dir: "smaller", opposite: "panjang" } : null;
    case "panjang":
      return kind === "length" || kind === "time" ? { dir: "larger", opposite: "pendek" } : null;
    case "sempit":
      return kind === "length" ? { dir: "smaller", opposite: "lebar" } : null;
    case "lebar":
      return kind === "length" ? { dir: "larger", opposite: "sempit" } : null;
    case "jauh":
      return kind === "length" ? { dir: "larger", opposite: "dekat" } : null;
    case "singkat":
      return kind === "time" ? { dir: "smaller", opposite: "lama" } : null;
    case "lama":
    case "awet":
    case "tahan lama":
      if (kind === "time") return { dir: "larger", opposite: "singkat" };
      if (kind === "charge" || kind === "energy") return { dir: "larger", opposite: "kecil" };
      return null;
    case "kecil":
      return { dir: "smaller", opposite: "besar" };
    case "besar":
      return { dir: "larger", opposite: "kecil" };
    case "rendah":
      return LEVEL_KINDS.has(kind) ? { dir: "smaller", opposite: "tinggi" } : null;
    case "tinggi":
      return LEVEL_KINDS.has(kind) ? { dir: "larger", opposite: "rendah" } : null;
    case "sedikit":
      return AMOUNT_KINDS.has(kind) ? { dir: "smaller", opposite: "banyak" } : null;
    case "banyak":
      return AMOUNT_KINDS.has(kind) ? { dir: "larger", opposite: "sedikit" } : null;
    case "lega":
      return kind === "data" || kind === "volume" || kind === "length" ? { dir: "larger", opposite: "kecil" } : null;
    case "luas":
      if (kind === "length") return { dir: "larger", opposite: "sempit" };
      if (kind === "data" || kind === "volume") return { dir: "larger", opposite: "kecil" };
      return null;
    case "kuat":
    case "kencang":
      return STRONG_KINDS.has(kind) ? { dir: "larger", opposite: "kecil" } : null;
    case "terang":
      return kind === "nits" || kind === "lumen" ? { dir: "larger", opposite: "redup" } : null;
    case "senyap":
    case "hening":
    case "tenang":
      return kind === "db" ? { dir: "smaller", opposite: "berisik" } : null;
    case "berisik":
    case "bising":
      return kind === "db" ? { dir: "larger", opposite: "senyap" } : null;
    case "cepat":
      if (kind === "time") return { dir: "smaller", opposite: "lama" };
      if (SPEED_RATE_KINDS.has(kind)) return { dir: "larger", opposite: "lambat" };
      return null;
    case "lambat":
    case "pelan":
      if (kind === "time") return { dir: "larger", opposite: "cepat" };
      if (SPEED_RATE_KINDS.has(kind)) return { dir: "smaller", opposite: "cepat" };
      return null;
    default:
      return null;
  }
}

/**
 * What is wrong in a sentence that compares two measures of the same kind after "lebih <adj>",
 * or null when right or unclear (ranges, three numbers, different units, or another subject first).
 */
export function findMeasureMistake(sentence: string): string | null {
  if (sentence.trimEnd().endsWith("?")) return null;
  const matches = [...sentence.matchAll(MEASURE_ADJ)];
  for (const [i, m] of matches.entries()) {
    const from = i === 0 ? 0 : matches[i - 1].index + matches[i - 1][0].length;
    const own = sentence.slice(from, m.index);
    if (MEASURE_NEGATED.test(own)) continue;

    const slice = sentence.slice(m.index + m[0].length, matches[i + 1]?.index);
    if (MEASURE_RANGE_OR_DIM.test(slice)) continue;
    const measures = findMeasures(slice);
    if (measures.length !== 2) continue;

    const [first, second] = measures;
    if (first.kind !== second.kind) continue;
    const adj = m[1].toLowerCase().replace(/\s+/g, " ");
    const rule = measureRule(adj, first.kind);
    if (!rule) continue;

    const between1 = slice.slice(0, first.start);
    if (between1.length > 55 || /[;.!?]/.test(between1) || MEASURE_BETWEEN1_BREAK.test(between1)) continue;
    const ownLower = own.toLowerCase();
    const otherSubject = [...between1.matchAll(MEASURE_PROPER)].some(([token]) => {
      const lower = token.toLowerCase();
      return !MEASURE_COMMON_CAPS.has(lower) && !ownLower.includes(lower);
    });
    if (otherSubject) continue;

    const between2 = slice.slice(first.end, second.start);
    const hasExplicit = MEASURE_JOINER_EXPLICIT.test(between2);
    const hasComma = between2.includes(",");
    if (!hasExplicit && !hasComma) continue;
    if (MEASURE_BETWEEN1_GAP.test(between1) && !MEASURE_JOINER_GAP_SAFE.test(between2)) continue;
    if (hasExplicit) {
      if (between2.length > 65 || /[;!?]/.test(between2) || /\bbukan\s*[*_]*$/i.test(between2)) continue;
    } else {
      if (between2.length > 50 || /[;.!?]/.test(between2) || MEASURE_COMMA_BLOCK.test(between2)) continue;
    }

    const eps = Math.max(Math.abs(first.value), Math.abs(second.value)) * 1e-9;
    const equal = Math.abs(first.value - second.value) <= eps;
    const wrong = equal || (rule.dir === "smaller" ? first.value > second.value + eps : first.value < second.value - eps);
    if (!wrong) continue;
    return equal
      ? `${first.raw} dan ${second.raw} itu sama`
      : `${first.raw} itu lebih ${rule.opposite} dari ${second.raw}`;
  }
  return null;
}

const SENTENCE_END = /(?<!\b(?:vs|rp))[.!?](?=[\s*_)"]*\s)|\n/i;
/** From here on a sentence may turn out to compare prices or measures, so it is held back until it ends. */
const MAY_COMPARE = /rp|\d|\blebih/i;

/** Lets an answer through while it is written, but shows a comparison of prices or measures only once it is checked. */
export class PriceGate {
  private held = "";
  shown = "";
  mistake: string | null = null;
  mistakeKind: "price" | "measure" | null = null;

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
    const full = this.sentence + rest;
    const priceMistake = findPriceMistake(
      full,
      this.products(),
      this.checked,
      this.onMistake === "explain",
      this.extraPrices(),
    );
    const measureMistake = priceMistake ? null : findMeasureMistake(full);
    const mistake = priceMistake ?? measureMistake;
    this.checked += full;
    if (mistake && this.mistake == null) {
      this.mistake = mistake;
      this.mistakeKind = priceMistake ? "price" : "measure";
    }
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
