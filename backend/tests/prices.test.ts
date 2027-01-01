import { describe, expect, it } from "vitest";
import { PriceGate, comparePrices, findAmounts, findPriceMistake } from "../src/agent/prices.js";
import type { ShelfItem } from "../src/db/sessionStore.js";

const item = (title: string, price_idr: number | null, range: [number, number] | null = null): ShelfItem => ({
  opened: true,
  card: {
    title, price_idr, price_min_idr: range?.[0] ?? null, price_max_idr: range?.[1] ?? null, variant: null,
    marketplace: "Tokopedia", shop: null, rating: null, rating_count: null, url: `https://toko.example/${title}`, image_url: null,
  },
});
const PRODUCTS = {
  P1: item("Moondrop CHU 2 DSP earphone", 565_000),
  P2: item("Kiwi Ears Belle earphone USB-C", 579_000),
  P4: { ...item("Moondrop CHU 3 earphone murah", 129_900), opened: false },
  P3: item("Simgot EW300 earphone", 900_000, [800_000, 950_000]),
};

describe("findAmounts", () => {
  it("reads the ways people write rupiah, and leaves out ranges and other numbers", () => {
    const read = (text: string) => findAmounts(text).map((a) => (a.per ? `${a.value}/${a.per}` : a.value));
    expect(read("Rp1.349.001, 400rb, 1,5 juta, 600 ribuan, Rp 26.000")).toEqual([1_349_001, 400_000, 1_500_000, 600_000, 26_000]);
    expect(read("Rp2.095 per lembar atau Rp12.500/kg")).toEqual(["2095/lembar", "12500/kg"]);
    expect(read("Rp1,5–1,7 juta, Rp500.000 sampai Rp600.000, 65W, 4,9 dari 1.949, 5000 mAh, 2 kg")).toEqual([]);
  });
});

describe("findPriceMistake", () => {
  it.each([
    ["Kiwi Ears Belle Rp579.000, cuma Rp14.000 lebih murah dari Moondrop Rp565.000.", "Rp579.000 itu Rp14.000 lebih mahal dari Rp565.000"],
    ["**Kiwi Ears Belle** lebih murah daripada Moondrop CHU 2.", "Rp579.000 itu Rp14.000 lebih mahal dari Rp565.000"],
    ["Yang ini Rp2.095 per lembar, lebih mahal dari yang Rp2.553 per lembar.", "Rp2.095 per lembar itu Rp458 lebih murah dari Rp2.553 per lembar"],
    ["Rp390.000 lebih hemat dibanding Rp390.000.", "Rp390.000 dan Rp390.000 itu sama"],
    ["Moondrop Rp565.000, lebih murah Rp40.000 dari Kiwi yang Rp579.000.", "Rp565.000 itu Rp14.000 lebih murah dari Rp579.000"],
    ["Simgot lebih murah dari Moondrop.", "Rp800.000 sampai Rp950.000 itu lebih mahal dari Rp565.000"],
  ])("finds: %s", (sentence, correction) => {
    expect(findPriceMistake(sentence, PRODUCTS)).toBe(correction);
  });

  it("finds an offer of something cheaper that is not cheaper than what was named", () => {
    const before = "Aku sarankan Moondrop (Rp565.000).";
    expect(findPriceMistake("Kalau mau lebih hemat lagi, ada **Kiwi** Rp579.000.", PRODUCTS, before)).toBe(
      "Rp579.000 itu Rp14.000 lebih mahal dari Rp565.000 yang sudah disebut",
    );
    expect(findPriceMistake("Kalau mau lebih hemat, ada Moondrop Rp565.000.", PRODUCTS, "Kiwi itu Rp579.000.")).toBeNull();
    expect(findPriceMistake("Kalau mau lebih hemat, ada voucher Rp600.000.", PRODUCTS, before)).toBeNull();
    // Equal to a price that was only in a search list, but it is what is left of the budget.
    expect(findPriceMistake("Kalau mau lebih hemat, ada Moondrop Rp565.000.", PRODUCTS, "Kiwi Rp579.000, sisa Rp129.900.")).toBeNull();
  });

  it.each([
    "Moondrop Rp565.000, Rp14.000 lebih murah dari Kiwi Rp579.000.",
    "Yang Rp549.000 lebih murah dari Moondrop.",
    "Kiwi Ears Rp579.000 (Rp321.000 lebih murah dari Moondrop CHU 2) di deskripsinya mirip Simgot.",
    "Omicko BL-T11 (Rp152.300, Rp412.700 lebih murah dari Moondrop) di deskripsinya tertulis Kiwi Ears.",
    "Moondrop lebih murah sekitar Rp15 ribu dari Kiwi Ears.",
    "Kiwi Ears Belle tidak lebih murah dari Moondrop.",
    "Apa Kiwi lebih murah dari Moondrop?",
    "Rp26.000 per botol lebih murah dari Rp1.500 per lembar.",
    "Kiwi lebih mahal, tapi Moondrop lebih murah dari Simgot.",
    "Earphone ini lebih murah dari biasanya.",
    "Harganya Rp579.000. Moondrop lebih enak suaranya dari Kiwi.",
  ])("leaves alone: %s", (sentence) => {
    expect(findPriceMistake(sentence, PRODUCTS)).toBeNull();
  });
});

describe("PriceGate", () => {
  const pass = (text: string, onMistake: "stop" | "explain") => {
    const gate = new PriceGate(() => PRODUCTS, onMistake);
    const steps = [...text].map((char) => gate.push(char));
    return { all: steps.join("") + gate.finish(), steps };
  };

  it("lets everything else through unchanged, and other sentences while they are written", () => {
    const text = "Bagus, 4,9 dari 5.\n\n- Moondrop lebih murah dari Kiwi. Oke! Ambil Rp565.000";
    expect(pass(text, "stop").all).toBe(text);
    expect(pass("Suaranya enak buat", "stop").steps.join("")).toBe("Suaranya enak ");
  });

  it("stops before the wrong part, or explains it", () => {
    const text = "Oke. Kiwi lebih murah dari Moondrop. Ambil Kiwi.";
    expect(pass(text, "stop").all).toBe("Oke. Kiwi ");
    expect(pass("Kiwi Rp579.000 lebih murah dari Rp565.000. Oke.", "explain").all).toBe(
      "Kiwi Rp579.000 lebih murah dari Rp565.000. (Hitungan yang benar: Rp579.000 itu Rp14.000 lebih mahal dari Rp565.000.) Oke.",
    );
    // The last word is only corrected when both prices are written there.
    expect(pass(text, "explain").all).toBe(text);
  });

  it("treats a watch proposal's target price as a legitimate amount, also when chosen by the model", () => {
    const gate = new PriceGate(
      () => PRODUCTS,
      "stop",
      () => [508_500],
    );
    const sentence = "Moondrop CHU 2 DSP Rp565.000, sekitar Rp56.500 lebih mahal dari batas pantauan Moondrop CHU 2 DSP. Batasnya bisa kamu ubah di kartu.";
    const out = [...sentence].map((char) => gate.push(char)).join("") + gate.finish();
    expect(out).toBe(sentence);
    expect(gate.mistake).toBeNull();
  });
});

describe("comparePrices", () => {
  it("works out the price per unit, the difference and the budget", () => {
    const text = comparePrices(
      [
        { nama: "L", harga: 176_000, isi: 84, satuan: "lembar" },
        { nama: "XL", harga: 194_000, isi: 76, satuan: "lembar" },
      ],
      180_000,
    );
    expect(text).toContain("- L: Rp176.000 untuk 84 lembar = Rp2.095 per lembar; sisa Rp4.000 dari budget");
    expect(text).toContain("- XL: Rp194.000 untuk 76 lembar = Rp2.553 per lembar; kurang Rp14.000 dari budget");
    expect(text).toContain("Per lembar, L lebih murah Rp457 dari XL: 17,9% lebih murah, atau dibalik, XL 21,8% lebih mahal.");
    expect(comparePrices([{ nama: "a", harga: 1, isi: 1, satuan: "kg" }, { nama: "b", harga: 1, isi: 1, satuan: "pcs" }], null)).toContain("Satuannya beda");
  });
});
