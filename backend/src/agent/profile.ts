import { findAmounts } from "./prices.js";

export const MAX_FACTS = 20;

/** The model has to say what kind of fact it is, so that what may not be kept can be refused here. */
export const KINDS_KEPT = ["barang yang dia punya", "ukuran", "kebiasaan budget", "keperluan atau selera tetap"];
export const KINDS_REFUSED = ["kesehatan, keyakinan, atau data pribadi", "cuma untuk obrolan ini", "soal orang lain"];

export interface NewFact {
  catatan: string;
  /** The user's words it rests on. */
  kutipan: string;
  jenis: string;
}

const tokens = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Phone, card and identity numbers, and mail addresses. */
const CONTACT = /\d(?:[\s.-]?\d){8,}|\S@\S/;

/** Whether the user really wrote this, apart from a slip in quoting it. */
function saidByUser({ catatan, kutipan }: NewFact, userWords: string[]): boolean {
  const quoted = tokens(kutipan);
  const isQuote = userWords.some((message) => {
    const said = new Set(tokens(message));
    return quoted.length > 0 && quoted.filter((word) => said.has(word)).length >= quoted.length * 0.8;
  });
  if (!isQuote) return false;
  // Figures and model names have to be the user's own, not looked up; "600rb" may become "Rp600.000".
  const all = userWords.join(" ");
  const squeezed = tokens(all).join("");
  const amounts = findAmounts(all).map((a) => a.value);
  const own = findAmounts(catatan).filter((a) => amounts.includes(a.value));
  const rest = own.reduceRight((text, a) => text.slice(0, a.start) + text.slice(a.end), catatan);
  return tokens(rest).every((word) => !/\d.*\d/.test(word) || squeezed.includes(word));
}

/** Applies what the model wants to remember, and says what was refused and why. */
export function changeProfile(
  known: string[],
  added: NewFact[],
  removed: string[],
  userWords: string[],
): { facts: string[]; notes: string } {
  const same = (a: string, b: string) => tokens(a).join(" ") === tokens(b).join(" ");
  const facts = known.filter((fact) => !removed.some((old) => same(old, fact)));
  const notes: string[] = [];
  for (const fact of added) {
    const text = fact.catatan.replace(/\s+/g, " ").trim();
    if (facts.some((old) => same(old, text))) continue;
    if (!KINDS_KEPT.includes(fact.jenis)) notes.push(`"${text}" tidak disimpan: ${fact.jenis}.`);
    else if (CONTACT.test(text)) notes.push(`"${text}" tidak disimpan: data pribadi.`);
    else if (!saidByUser(fact, userWords)) notes.push(`"${text}" tidak disimpan: user tidak menulisnya sendiri.`);
    else if (facts.length >= MAX_FACTS) notes.push(`"${text}" tidak disimpan: catatannya penuh, hapus dulu yang tidak dipakai.`);
    else facts.push(text);
  }
  return { facts, notes: [`Catatan sekarang: ${facts.join("; ") || "(kosong)"}.`, ...notes].join("\n") };
}
