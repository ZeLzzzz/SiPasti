import { describe, expect, it } from "vitest";
import { describeCopies, findCopiedTitles, pickVariant, shortName, titleSimilarity } from "../src/agent/candidates.js";
import type { ProductCard } from "../src/schemas.js";
import type { ListedProduct, ShopPage } from "../src/services/shopPage.js";

const page = (title: string, variants: Array<[string, number, boolean?]>, description = ""): ShopPage => ({
  title, description, image_url: null, shop: "Toko", price_idr: null, variant: null, attributes: {}, condition: "baru",
  rating: null, rating_count: null, stars: null,
  variants: variants.map(([name, price_idr, in_stock = true]) => ({ name, price_idr, in_stock, title: null, url: null, image_url: null })),
});

describe("pickVariant", () => {
  const tv = page("TV 32 40 43 INCH", [
    ["32 INCH = L32ST1, INSTAN", 2_749_000], ["43 INCH = L43ST1, KAYU", 4_199_000], ["43 INCH = L43ST1, INSTAN", 4_049_000], ["40 INCH, INSTAN", 3_549_000, false],
  ]);

  it("finds the wanted size however it is written, at the price of the cheapest in stock", () => {
    for (const wanted of ["43 inch", "43inci", '43"']) expect(pickVariant(tv, wanted)).toMatchObject({ variant: { price_idr: 4_049_000 }, note: null });
    expect(pickVariant(tv, "40 inch")).toMatchObject({ variant: null, note: expect.stringContaining("STOKNYA HABIS") });
    expect(pickVariant(tv, "50 inch")).toMatchObject({ variant: null, note: expect.stringContaining("TIDAK ADA") });
  });

  it("does not take one matching number for the whole size", () => {
    const mattress = page("Kasur 90x200 160x200", [["90x200", 500_000], ["160 x 200", 900_000], ["180x200", 1_000_000]]);
    expect(pickVariant(mattress, "160x200").variant?.price_idr).toBe(900_000);
    expect(pickVariant(mattress, "120x200").variant).toBeNull();
    const bank = page("Power bank", [["10.000 mAh", 100_000], ["20000mAh", 200_000]]);
    expect(pickVariant(bank, "20000 mah").variant?.price_idr).toBe(200_000);
  });

  it("says when the size is only in the title", () => {
    expect(pickVariant(page("HP 8/256", [["Hitam", 1], ["Biru", 1]]), "8/256")).toMatchObject({ variant: null, note: expect.stringContaining("cuma disebut di judul") });
    expect(pickVariant(page("HP RAM 8", [["128GB", 1], ["256GB", 2]]), "8/256")).toMatchObject({ variant: { price_idr: 2 }, note: expect.stringContaining("8 cuma") });
  });
});

describe("findCopiedTitles", () => {
  const listed = (shop: string, title: string, more: Partial<ListedProduct> = {}): ListedProduct => ({
    title, shop, price_idr: 2_329_000, url: `https://www.tokopedia.com/${shop}/${title.length}`, image_url: null, city: null, mall: false, rating: null, sold: null, ...more,
  });
  const TITLE = "Android Smart TV LE43AQT6700UG Aqua 43 Inch Smart AI";

  it("counts different unrated shops with one title, whatever sales word is in front", () => {
    const products = [listed("a", TITLE), listed("b", `Promo ${TITLE}`), listed("c", TITLE, { price_idr: 2_300_000 }), listed("d", "Tas ransel laptop hitam")];
    const copied = findCopiedTitles(products);
    expect([...copied.keys()]).toEqual(products.slice(0, 3).map((p) => p.url));
    expect(describeCopies(copied.get(products[0].url)!)).toBe("judul yang sama dipakai 3 toko yang semuanya belum punya rating dan penjualan, 2 barang di antaranya berharga persis sama");
  });

  it("leaves out shops with a rating, sales or a Mall badge, and one shop with many products", () => {
    expect(findCopiedTitles([listed("a", TITLE), listed("b", TITLE), listed("c", TITLE, { rating: 5 }), listed("d", TITLE, { sold: "1 terjual" }), listed("e", TITLE, { mall: true })]).size).toBe(0);
    expect(findCopiedTitles([listed("a", TITLE), listed("a", TITLE), listed("a", TITLE)]).size).toBe(0);
  });
});

describe("shortName", () => {
  it("keeps the start of a title that is a list of search words", () => {
    const name = (title: string) => shortName({ title } as ProductCard);
    expect(name("[KHUSUS INSTANT] TV COOCAA 32 - 43 INCH SMART TV")).toBe("TV COOCAA 32");
    expect(name("POCO M6 Pro 8/256 GB Garansi Resmi Xiaomi Indonesia Termurah")).toBe("POCO M6 Pro 8/256 GB Garansi Resmi Xiaomi");
    expect(name("【Promo】")).toBe("【Promo】");
  });
});

describe("titleSimilarity", () => {
  it("scores twin listings higher than different products", () => {
    const a = "Laptop Asus Tuf Gaming Ryzen 5 3550H 8Cpus Nvidia GTX 1650 Vram 4GB Ram 16 GB SSD 512GB Layar 120Hz Laptop Render 3D Desain Editing - Ram 16 ssd 512";
    const b = "Laptop Asus Tuf Gaming FX505 Ryzen 5 3550H Nvidia GTX 1650 Ram 16 GB SSD 512GB FHD 120Hz Laptop Gaming Berkualitas - Ram 16";
    const c = "Laptop Lenovo ThinkPad T14 G2 Core i5 Gen 11 RAM 16GB SSD 512 FHD IPS";
    expect(titleSimilarity(a, b)).toBeGreaterThanOrEqual(0.55);
    expect(titleSimilarity(a, c)).toBeLessThan(0.55);
  });
});
