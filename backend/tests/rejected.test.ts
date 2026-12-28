import { describe, expect, it } from "vitest";
import { findRejected } from "../src/agent/rejected.js";
import type { ProductCard } from "../src/schemas.js";

const card = (title: string, price_idr: number) => ({ title, price_idr }) as ProductCard;
const XIAOMI = card("Xiaomi", 2_985_000);
const LAIWAN = card("Laiwan", 3_199_000);
const TCL = card("TCL", 3_799_900);
const offered = [XIAOMI, LAIWAN, TCL];

describe("findRejected", () => {
  it("finds what the answer says it dropped, before or after the name", () => {
    expect(findRejected("Ambil **Xiaomi** (Rp2.985.000).\nYang aku tidak masukkan: TCL (Rp3.799.900) dan LAIWAN (Rp3.199.000), lewat budget.", offered)).toEqual([TCL, LAIWAN]);
    expect(findRejected("Xiaomi (Rp2.985.000) paling pas, sedangkan **LAIWAN** (Rp3.199.000) gugur karena lewat budget.", offered)).toEqual([LAIWAN]);
    expect(findRejected("LAIWAN Rp3.199.000 lewat budget, jadi tidak aku masukkan.", offered)).toEqual([LAIWAN]);
  });

  it("keeps what is offered with a remark, and prices that several products have", () => {
    for (const fine of [
      "LAIWAN (Rp3.199.000) lewat budget Rp199.000, tapi paling dekat.",
      "Aku masukkan LAIWAN (Rp3.199.000) di kartu.",
      "Xiaomi (Rp2.985.000) tidak menyebut RAM-nya. Jangan lupa cek ongkir.",
    ]) expect(findRejected(fine, offered), fine).toEqual([]);
    expect(findRejected("Yang aku lewati: LAIWAN (Rp3.199.000).", [LAIWAN, card("Lain", 3_199_000)])).toEqual([]);
  });
});
