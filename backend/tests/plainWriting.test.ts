import { describe, expect, it } from "vitest";
import { AnswerText, plainWriting } from "../src/agent/answerText.js";

const CASES: Array<[string, string]> = [
  ["Bagus \u2014 tapi mahal.", "Bagus, tapi mahal."],
  ["Bagus\u2014tapi mahal.", "Bagus, tapi mahal."],
  ["Toko ini \u2013 yang baru buka \u2013 belum punya rating.", "Toko ini, yang baru buka, belum punya rating."],
  ["Bagus -- tapi mahal.", "Bagus, tapi mahal."],
  ["- **Xiaomi A 43\"** \u2014 Rp2.985.000", "- **Xiaomi A 43\"**, Rp2.985.000"],
  ["**Rp2.985.000** \u2014 5 bintang", "**Rp2.985.000**, 5 bintang"],
  ["**Harga:** \u2014 murah", "**Harga:** murah"],
  ["Jangan. \u2014 Rusak", "Jangan. Rusak"],
  ["murah \u2014, dan awet \u2014", "murah, dan awet"],
  ["Satu \u2014\nDua", "Satu\nDua"],
  ["Ini:\n\u2014 satu\n  \u2013 dua", "Ini:\n- satu\n  - dua"],
  ["Tahun 2018\u20132019, Rp100\u2013200rb, 65W\u2014100W", "Tahun 2018-2019, Rp100-200rb, 65W-100W"],
  ["Rp2 juta \u2013 Rp3 juta, 1,5\u20132 kg", "Rp2 juta - Rp3 juta, 1,5-2 kg"],
  ["Buka Senin\u2013Jumat", "Buka Senin-Jumat"],
  ["Lihat https://a.id/x\u2013y \u2014 lengkap", "Lihat https://a.id/x\u2013y, lengkap"],
  ["Bagus. Satu catatan: baterainya kecil.", "Bagus. Baterainya kecil."],
  ["Jujur dulu \u2014 belum ada yang cocok.", "Belum ada yang cocok."],
  ["Murah.\n\n**Catatan:** ratingnya baru 2. Yang perlu kamu tahu, toko ini baru.", "Murah.\n\nRatingnya baru 2. Toko ini baru."],
  ["Satu hal lagi yang perlu kamu perhatikan: Rp5.000 lebih mahal", "Rp5.000 lebih mahal"],
  ["Yang perlu kamu tahu:\n- satu\n- dua", "Yang perlu kamu tahu:\n- satu\n- dua"],
  ["Satu ulasan bilang rusak, dua lagi puas. Catatan servisnya ada.", "Satu ulasan bilang rusak, dua lagi puas. Catatan servisnya ada."],
  ["Tas anti-air, CHU 2 - NON DSP, --hemat", "Tas anti-air, CHU 2 - NON DSP, --hemat"],
];

describe("plainWriting", () => {
  it.each(CASES)("%j", (written, wanted) => expect(plainWriting(written)).toBe(wanted));
});

describe("AnswerText", () => {
  it("shows the same while it is written, however the text is split", () => {
    for (const [written, wanted] of CASES) {
      for (let size = 1; size <= written.length; size++) {
        const answer = new AnswerText();
        let shown = "";
        for (let at = 0; at < written.length; at += size) shown += answer.push(written.slice(at, at + size));
        shown += answer.finish().rest;
        expect(shown.trimEnd(), `${JSON.stringify(written)} in parts of ${size}`).toBe(wanted);
      }
    }
  });
});
