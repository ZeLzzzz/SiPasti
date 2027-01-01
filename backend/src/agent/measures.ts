type Kind = "mass" | "length" | "time" | "charge" | "power" | "data";
type Dir = "smaller" | "larger";

/** `[token, kind, factorToBase, exactCase?]`; exactCase keeps single-letter `g` from matching `5G`. */
const UNITS: ReadonlyArray<readonly [string, Kind, number, boolean?]> = [
  ["gram", "mass", 1], ["gr", "mass", 1], ["g", "mass", 1, true], ["kg", "mass", 1_000],
  ["mm", "length", 1], ["cm", "length", 10], ["inci", "length", 25.4], ["meter", "length", 1_000],
  ["menit", "time", 60], ["jam", "time", 3_600], ["hari", "time", 86_400],
  ["bulan", "time", 30 * 86_400], ["tahun", "time", 12 * 30 * 86_400],
  ["mAh", "charge", 1],
  ["watt", "power", 1], ["W", "power", 1],
  ["GB", "data", 1], ["TB", "data", 1_000],
];

/** `[adjective, compatibleKinds, expectedDirection, oppositeWord]`. */
const ADJECTIVES: ReadonlyArray<readonly [string, readonly Kind[] | "any", Dir, string]> = [
  ["tahan lama", ["time"], "larger", "singkat"],
  ["tahan lama", ["charge"], "larger", "kecil"],
  ["ringan", ["mass"], "smaller", "berat"],
  ["berat", ["mass"], "larger", "ringan"],
  ["ringkas", ["mass"], "smaller", "berat"],
  ["ringkas", ["length"], "smaller", "besar"],
  ["tipis", ["length"], "smaller", "tebal"],
  ["tebal", ["length"], "larger", "tipis"],
  ["pendek", ["length", "time"], "smaller", "panjang"],
  ["panjang", ["length", "time"], "larger", "pendek"],
  ["awet", ["time"], "larger", "singkat"],
  ["awet", ["charge"], "larger", "kecil"],
  ["lama", ["time"], "larger", "singkat"],
  ["lama", ["charge"], "larger", "kecil"],
  ["kecil", "any", "smaller", "besar"],
  ["besar", "any", "larger", "kecil"],
  ["cepat", ["time"], "smaller", "lama"],
  ["cepat", ["power"], "larger", "lambat"],
];

const UNIT_PATTERN = [...UNITS].sort((a, b) => b[0].length - a[0].length).map(([u]) => u).join("|");
const ADJ_PATTERN = [...new Set(ADJECTIVES.map(([a]) => a.replace(" ", "\\s+")))].join("|");
const MEASURE = new RegExp(`(?<![a-z0-9.,/])([1-9]\\d{0,2}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)\\s*(${UNIT_PATTERN})(?![a-z0-9/])`, "gi");
const COMPARED = new RegExp(`\\blebih\\s+(${ADJ_PATTERN})\\b`, "gi");

const NEGATED = /\b(?:nggak|enggak|gak|ga|tidak|bukan|belum(?:\s+tentu)?)\s*(?:(?:terlalu|jauh|sedikit|agak)\s+)*[*_]*$/i;
const RANGE_OR_DIM = /\d\s*(?:[-–—~x×]|sampai|s\/d|hingga)\s*\d/i;
const EXPLICIT_JOINER = /(?:\b(?:lawan|dibanding(?:kan)?|sedangkan|sementara|daripada|dari\s+pada|ketimbang)\b|\bvs\.?(?=\s|$))/i;
const GAP_JOINER = /(?:\blawan\b|\bvs\.?(?=\s|$))/i;
const GAP_BETWEEN1 = /^[\s*_]*(?:(?:sekitar|kira-kira|cuma|hanya)\s+)*[*_]*$/i;
const BLOCKED_BETWEEN = /\b(?:tapi|tetapi|namun|padahal|atau|bukan|alias|setara|jadi|termasuk|ditambah|selisih|beda)\b/i;
const OTHER_SUBJECT = /\b(?:[A-Z][a-z0-9]*\d[a-z0-9]*|[A-Z]{2,}[a-z0-9]*|[A-Z][a-z]{2,})\b/g;

interface Measure { value: number; kind: Kind; raw: string; start: number; end: number }

function findMeasures(text: string): Measure[] {
  const found: Measure[] = [];
  for (const m of text.matchAll(MEASURE)) {
    const [raw, digits, unit] = m;
    const spec = UNITS.find(([u, , , exact]) => (exact ? unit === u : unit.toLowerCase() === u.toLowerCase()));
    if (!spec) continue;
    const n = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(digits)
      ? Number(digits.replaceAll(".", "").replace(",", "."))
      : Number(digits.replace(",", "."));
    if (Number.isFinite(n)) found.push({ value: n * spec[2], kind: spec[1], raw, start: m.index, end: m.index + raw.length });
  }
  return found;
}

/**
 * Checks one sentence for an inverted measure comparison after "lebih <adj>",
 * leaving unclear cases (three numbers, ranges, dimensions, different units,
 * negations, questions, or another subject in the middle) alone.
 */
export function findMeasureMistake(sentence: string): string | null {
  if (sentence.trimEnd().endsWith("?")) return null;
  const matches = [...sentence.matchAll(COMPARED)];
  for (const [i, m] of matches.entries()) {
    const from = i === 0 ? 0 : matches[i - 1].index + matches[i - 1][0].length;
    const own = sentence.slice(from, m.index);
    if (NEGATED.test(own)) continue;

    const slice = sentence.slice(m.index + m[0].length, matches[i + 1]?.index);
    if (RANGE_OR_DIM.test(slice)) continue;
    const measures = findMeasures(slice);
    if (measures.length !== 2 || measures[0].kind !== measures[1].kind) continue;

    const [first, second] = measures;
    const adj = m[1].toLowerCase().replace(/\s+/g, " ");
    const rule = ADJECTIVES.find(([w, kinds]) => w === adj && (kinds === "any" || kinds.includes(first.kind)));
    if (!rule) continue;

    const between1 = slice.slice(0, first.start);
    if (between1.length > 55 || /[;.!?]/.test(between1) || BLOCKED_BETWEEN.test(between1)) continue;
    const ownLower = own.toLowerCase();
    if ([...between1.matchAll(OTHER_SUBJECT)].some(([tok]) => !ownLower.includes(tok.toLowerCase()))) continue;

    const between2 = slice.slice(first.end, second.start);
    const hasExplicit = EXPLICIT_JOINER.test(between2);
    if (!hasExplicit && (!between2.includes(",") || BLOCKED_BETWEEN.test(between2) || /[;.!?]/.test(between2))) continue;
    if (between2.length > 65 || /[;!?]/.test(between2)) continue;
    if (GAP_BETWEEN1.test(between1) && !GAP_JOINER.test(between2)) continue;

    const eps = Math.max(Math.abs(first.value), Math.abs(second.value)) * 1e-9;
    const equal = Math.abs(first.value - second.value) <= eps;
    const wrong = equal || (rule[2] === "smaller" ? first.value > second.value + eps : first.value < second.value - eps);
    if (!wrong) continue;
    return equal ? `${first.raw} dan ${second.raw} itu sama` : `${first.raw} itu lebih ${rule[3]} dari ${second.raw}`;
  }
  return null;
}
