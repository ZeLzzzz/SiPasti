import { describe, expect, it } from "vitest";
import { findMeasureMistake } from "../src/agent/measures.js";
import { PriceGate, comparePrices, describePrices, findAmounts, findPriceMistake } from "../src/agent/prices.js";
import type { ShelfItem } from "../src/db/sessionStore.js";

const item = (
  title: string,
  price_idr: number | null,
  range: [number, number] | null = null,
  shared_price_idr?: number,
): ShelfItem => ({
  opened: true,
  ...(shared_price_idr != null ? { shared_price_idr } : {}),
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

  it("reads plain and abbreviated rupiah limits, and ignores years, models, counts, and URLs", () => {
    const read = (text: string) => findAmounts(text).map((a) => a.value);
    expect(read("di bawah 1750000, 1.750.000, 1,75 juta, 1.75jt, 1750k, 350rb, 350 ribu")).toEqual([
      1_750_000, 1_750_000, 1_750_000, 1_750_000, 1_750_000, 350_000, 350_000,
    ]);
    expect(
      read(
        "tahun 2025 atau 2026, Logitech Pebble 2 M350s, SIMGOT EW300, beli 2, 10 pcs, 20000 mAh, 16000 DPI, 15.000 terjual, https://shopee.co.id/product/171064051/25935268986",
      ),
    ).toEqual([]);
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

  it("stops or explains a wrong measure comparison, including vs. with a period", () => {
    const text = "Oke. Pebble 2 juga lebih ringan, 76 gram lawan 70,5 gram. Ambil Pebble 2.";
    expect(pass(text, "stop").all).toBe("Oke. Pebble ");
    expect(pass(text, "explain").all).toBe(
      "Oke. Pebble 2 juga lebih ringan, 76 gram lawan 70,5 gram. (Hitungan yang benar: 76 gram itu lebih berat dari 70,5 gram.) Ambil Pebble 2.",
    );
    expect(pass("Pebble 2 lebih ringan, 76 gram vs. 70,5 gram. Oke.", "explain").all).toBe(
      "Pebble 2 lebih ringan, 76 gram vs. 70,5 gram. (Hitungan yang benar: 76 gram itu lebih berat dari 70,5 gram.) Oke.",
    );
    const ok = "Oke. B170 lebih ringan, 70,5 gram dibanding 76 gram. Ambil Pebble 2.";
    expect(pass(ok, "stop").all).toBe(ok);
  });

  it("accepts a shop product's app share price and still catches inverted comparisons", () => {
    const withAppPrice = {
      BRG1: item("Logitech Pebble 2 M350s", 373_000, null, 348_000),
      BRG2: item("Logitech B170", 126_000),
    };
    const described = describePrices(withAppPrice, [350_000])!;
    // Product comparison uses public prices (373k vs 126k = 247k), budget notes the user's app price (348k).
    expect(described).toContain("BRG2 dibanding BRG1: Rp247.000 lebih murah.");
    expect(described).toContain("sisa Rp2.000 dari harga di aplikasi user Rp348.000");
    expect(described).toContain("dari harga publik Rp373.000: kurang Rp23.000");

    // Legitimate comparisons using both prices pass without false alarm.
    expect(findPriceMistake("Di aplikasimu Rp348.000, Rp25.000 lebih murah dari harga publik Rp373.000.", withAppPrice)).toBeNull();
    expect(findPriceMistake("Harganya Rp373.000 di halaman publik, lebih mahal Rp25.000 dari Pebble 2 di aplikasimu.", withAppPrice)).toBeNull();

    // Inverted comparisons involving the second price are still caught.
    expect(findPriceMistake("Harga publik Rp373.000 lebih murah dari Rp348.000 di aplikasimu.", withAppPrice)).toBe(
      "Rp373.000 itu Rp25.000 lebih mahal dari Rp348.000",
    );
    expect(findPriceMistake("Di aplikasimu Rp348.000, lebih mahal dari harga publik Rp373.000.", withAppPrice)).toBe(
      "Rp348.000 itu Rp25.000 lebih murah dari Rp373.000",
    );
    expect(findPriceMistake("Di aplikasimu Rp348.000, Rp25.000 lebih mahal dari Pebble 2.", withAppPrice)).toBe(
      "Rp348.000 itu Rp25.000 lebih murah dari Rp373.000",
    );
  });
});

describe("findMeasureMistake", () => {
  it.each([
    ["Pebble 2 juga lebih ringan, 76 gram lawan 70,5 gram.", "76 gram itu lebih berat dari 70,5 gram"],
    ["Pebble juga lebih ringkas, 76 gram lawan 70,5 gram.", "76 gram itu lebih berat dari 70,5 gram"],
    ["Mouse A lebih ringkas, 120 mm lawan 100 mm.", "120 mm itu lebih besar dari 100 mm"],
    ["Pebble 2 lebih ringan, 76 gram, B170 70,5 gram.", "76 gram itu lebih berat dari 70,5 gram"],
    ["Pebble 2 lebih ringan, 76 gram sementara B170 70,5 gram.", "76 gram itu lebih berat dari 70,5 gram"],
    ["Pebble 2 lebih ringan, 76 gram vs. 70,5 gram.", "76 gram itu lebih berat dari 70,5 gram"],
    ["Pebble 2 lebih ringan, 76 gram daripada B170 yang 70,5 gram.", "76 gram itu lebih berat dari 70,5 gram"],
    ["B170 lebih awet, 12 bulan dibanding Pebble 2 yang 24 bulan.", "12 bulan itu lebih singkat dari 24 bulan"],
    ["B170 lebih tahan lama, 12 bulan, sedangkan Pebble 2 24 bulan.", "12 bulan itu lebih singkat dari 24 bulan"],
    ["Laptop A lebih ringan, 1,5 kg dibanding 1.200 gram.", "1,5 kg itu lebih berat dari 1.200 gram"],
    ["Laptop A lebih ringan, 1,15 kg lawan 1150 gram.", "1,15 kg dan 1150 gram itu sama"],
    ["Kabel A lebih panjang, 150 cm lawan 2 meter.", "150 cm itu lebih pendek dari 2 meter"],
    ["SSD A lebih besar, 512 GB vs 1 TB.", "512 GB itu lebih kecil dari 1 TB"],
    ["Baterai A lebih awet, 12 bulan lawan 1 tahun.", "12 bulan dan 1 tahun itu sama"],
    ["Charging A lebih cepat, 90 menit lawan 45 menit.", "90 menit itu lebih lama dari 45 menit"],
    ["Charger A lebih cepat, 30 watt vs 65 watt.", "30 watt itu lebih lambat dari 65 watt"],
    ["HP A lebih tipis, 9,2 mm dibanding 7,8 mm.", "9,2 mm itu lebih tebal dari 7,8 mm"],
    ["Layar A lebih besar, 13,3 inci lawan 14 inci.", "13,3 inci itu lebih kecil dari 14 inci"],
    ["Powerbank A lebih besar, 5.000 mAh lawan 10.000 mAh.", "5.000 mAh itu lebih kecil dari 10.000 mAh"],
    ["Baterai A lebih lama, 8 jam dibanding 12 jam.", "8 jam itu lebih singkat dari 12 jam"],
  ])("finds wrong measure comparison: %s", (sentence, correction) => {
    expect(findMeasureMistake(sentence)).toBe(correction);
  });

  it.each([
    "B170 lebih ringan, 70,5 gram dibanding 76 gram.",
    "B170 lebih ringkas, 70,5 gram lawan 76 gram.",
    "Mouse B lebih ringkas, 100 mm dibanding 120 mm.",
    "Pebble 2 lebih berat, 76 gram lawan 70,5 gram.",
    "Pebble 2 lebih awet, 24 bulan dibanding B170 yang 12 bulan.",
    "Laptop A lebih ringan, 1,2 kg lawan 1.500 gram.",
    "Charging A lebih cepat, 45 menit dibanding 90 menit.",
    "Charger A lebih cepat, 65 watt vs 30 watt.",
    "SSD A lebih besar, 1 TB dibanding 512 GB.",
    "B170 lebih ringan, 70,5 gram lawan 76 gram, tapi Pebble 2 lebih awet, 24 bulan lawan 12 bulan.",
    "HP ini mendukung 5G dan lebih ringan, 180 gram dibanding 200 gram.",
  ])("accepts right measure comparison: %s", (sentence) => {
    expect(findMeasureMistake(sentence)).toBeNull();
  });

  it.each([
    "Ada tiga mouse, A lebih ringan, 70 gram, 76 gram, dan 90 gram.",
    "Mouse A lebih ringan, 70-80 gram lawan 75 gram.",
    "Mouse A lebih ringan, 70 sampai 80 gram lawan 90 gram.",
    "Pebble 2 lebih kecil, 106,7 x 58,7 x 26,6 mm lawan 97,7 x 61,5 x 35,2 mm.",
    "Mouse A lebih ringan, 76 gram lawan 24 bulan.",
    "Baterainya lebih awet, 5000 mAh lawan 12 jam.",
    "Mouse ini lebih ringan, baterainya 24 bulan lawan 12 bulan.",
    "Pebble 2 tidak lebih ringan, 76 gram lawan 70,5 gram.",
    "Pebble 2 nggak lebih ringan, 76 gram dibanding 70,5 gram.",
    "Apa Pebble 2 lebih ringan, 76 gram lawan 70,5 gram?",
    "Pebble 2 lebih berat 5,5 gram dibanding B170 yang 70,5 gram.",
    "Pebble 2 lebih awet, B170 cuma 12 bulan, sedangkan Pebble 2 24 bulan.",
    "B170 lebih ringan, 70,5 gram, tapi dengan baterai jadi 90 gram.",
    "Laptop A lebih ringan, 1,2 kg, alias 1200 gram.",
  ])("leaves unclear or negated sentence alone: %s", (sentence) => {
    expect(findMeasureMistake(sentence)).toBeNull();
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
