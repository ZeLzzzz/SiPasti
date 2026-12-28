import type { ProductCard } from "../schemas.js";

/** "Yang aku lewati: A (Rp1), B (Rp2)": everything that follows is meant. */
const BEFORE = /(?:gugur|(?:tidak|nggak|gak)(?: \w+)? (?:ku)?(?:masuk|tawar|rekomendasi|saran)\w*|(?:ku ?)?(?:lewati|lewatkan|skip|coret|buang|hindari|keluarkan)|jangan (?:beli|dibeli|ambil|pilih))[^.:]{0,60}:/i;
/** "A (Rp1) tidak aku masukkan": only the last one named is meant. */
const AFTER = /\b(?:gugur|(?:tidak|nggak|gak)(?: \w+)? (?:ku)?(?:masuk|tawar|rekomendasi|saran)(?:kan|in)\b|(?:aku|ku) ?(?:lewati|lewatkan|skip|coret|buang|hindari|keluarkan)|jangan (?:beli|dibeli|diambil))/i;

/** The cards that the answer itself says it dropped. A product is known by its price, when only one has it. */
export function findRejected(answer: string, offered: ProductCard[]): ProductCard[] {
  const rejected = new Set<ProductCard>();
  for (const line of answer.replace(/\*/g, "").split(/\n|(?<=[a-z)!?])\. /)) {
    const prices = [...line.matchAll(/Rp ?(\d{1,3}(?:\.\d{3})+)/g)];
    const heading = line.match(BEFORE);
    prices.forEach((price, i) => {
      const meant = offered.filter((card) => card.price_idr === Number(price[1].replaceAll(".", "")));
      if (meant.length !== 1) return;
      const after = line.slice(price.index + price[0].length, prices[i + 1]?.index);
      if ((heading && heading.index! < price.index) || AFTER.test(after)) rejected.add(meant[0]);
    });
  }
  return [...rejected];
}
