import type { ProductCard } from "../schemas.js";
import { rupiah } from "../services/pages.js";
import { shortName } from "./candidates.js";

const NUMBER_WORDS = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh"];
const toNumber = (word: string) => (/^\d/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word));
const UNRATED = /(?:belum|tidak|nggak|gak)(?: \w+)? (?:ada|punya|memiliki)(?: \w+)? (?:rating|penilaian)|tanpa rating/gi;
const COUNT = new RegExp(`\\b(\\d+|${NUMBER_WORDS.join("|")}) dari (\\d+|${NUMBER_WORDS.join("|")})\\b(?! ?(?:penilaian|ulasan|bintang))([^.;]{0,30})`, "gi");
const STATES_RATING = /\d ?penilaian|rating \d/i;

/**
 * What an answer says wrongly about which products have a rating; null when nothing is provably wrong.
 * A product counts as meant when its price is the last one before "belum punya rating".
 */
export function findRatingMistake(answer: string, known: ProductCard[], offered: ProductCard[]): string | null {
  const rated = offered.filter((card) => card.rating != null);
  const wrong = new Set<string>();
  let isCountWrong = false;

  for (const sentence of answer.replace(/\*/g, "").split(/\n|(?<=[a-z)!?])\. /)) {
    for (const claim of sentence.matchAll(UNRATED)) {
      const before = sentence.slice(0, claim.index);
      const price = [...before.matchAll(/Rp ?(\d{1,3}(?:\.\d{3})+)/g)].at(-1);
      if (price && !STATES_RATING.test(before.slice(price.index))) {
        const meant = known.filter((card) => card.price_idr === Number(price[1].replaceAll(".", "")));
        if (meant.length > 0 && meant.every((card) => card.rating != null)) meant.forEach((card) => wrong.add(describe(card)));
      } else if (!price && /(?<!hampir )\bsemua(?:nya)?\b[^,;:]*$/i.test(before) && rated.length > 0) {
        isCountWrong = true;
      }
    }
    if (!/rating/i.test(sentence)) continue;
    for (const [, some, all, after] of sentence.matchAll(COUNT)) {
      if (toNumber(all.toLowerCase()) !== offered.length || !/punya|ada|belum|tanpa/i.test(after)) continue;
      const expected = /belum|tidak|tanpa/i.test(after) ? offered.length - rated.length : rated.length;
      if (toNumber(some.toLowerCase()) !== expected) isCountWrong = true;
    }
  }
  if (wrong.size === 0 && !isCountWrong) return null;
  return [
    ...(wrong.size > 0 ? [`yang ini SUDAH punya rating: ${[...wrong].join("; ")}`] : []),
    `dari ${offered.length} barang di @KARTU, ${rated.length} punya rating${rated.length > 0 ? ` (${rated.map(shortName).join("; ")})` : ""}`,
  ].join(". ");
}

const describe = (card: ProductCard) =>
  `${shortName(card)} ${rupiah(card.price_idr!)} (rating ${card.rating} dari ${card.rating_count ?? "?"} penilaian)`;
