import { describe, expect, it } from "vitest";
import { findRatingMistake } from "../src/agent/ratings.js";
import type { ProductCard } from "../src/schemas.js";

const card = (title: string, price_idr: number, rating: number | null) => ({ title, price_idr, rating, rating_count: rating && 1 }) as ProductCard;
const ROOMI = card("Roomi 43 inch", 2_800_000, 5);
const COOCAA = card("Coocaa 43 inch", 2_995_000, 5);
const HISENSE = card("Hisense 43E5G", 2_184_000, null);
const offered = [ROOMI, COOCAA, HISENSE];
const mistake = (answer: string, cards = offered) => findRatingMistake(answer, offered, cards);

describe("findRatingMistake", () => {
  it("finds rated products that are called unrated", () => {
    expect(mistake("**Roomi** Rp2.800.000 (Android 12) dan **Coocaa** Rp2.995.000 juga belum ada rating.")).toContain("SUDAH punya rating: Coocaa 43 inch Rp2.995.000 (rating 5");
    expect(mistake("Ini 3 TV. Semuanya belum punya rating.")).toContain("dari 3 barang di @KARTU, 2 punya rating (Roomi 43 inch; Coocaa 43 inch)");
  });

  it("finds a wrong count of the products it offers", () => {
    expect(mistake("Belum punya rating (cuma 1 dari 3 yang punya).")).not.toBeNull();
    expect(mistake("Cuma satu dari 3 yang belum punya rating, dan 2 dari 3 punya rating.")).toBeNull();
    expect(mistake("Ratingnya 5 dari 3 penilaian, ada yang bagus.")).toBeNull();
  });

  it("lets true and unclear sentences pass", () => {
    for (const fine of [
      "Hisense Rp2.184.000 belum punya rating.",
      "Roomi Rp2.800.000 (rating 5 dari 1 penilaian), Hisense belum ada rating.",
      "Hampir semuanya belum punya rating.",
      "Yang Rp2.700.000 belum ada rating.",
    ]) expect(mistake(fine), fine).toBeNull();
    expect(mistake("Semuanya belum punya rating.", [HISENSE])).toBeNull();
  });
});
