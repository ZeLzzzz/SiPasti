import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { PreviewResponseSchema } from "../src/schemas.js";
import { lastingImageUrl } from "../src/services/pages.js";
import {
  parseReviewAnswer,
  parseShopeePage,
  parseTokopediaListing,
  parseTokopediaPage,
  parseTokopediaReviews,
  readShopPage,
  shopProductUrl,
} from "../src/services/shopPage.js";
import { STUB_LLM_ENV, stubLlm } from "./stubLlm.js";

// Recorded on 2026-12-27 and cut down to the parts that are read. The Shopee page holds a second
// product as well, as the real ones do.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const SHOPEE = fixture("shopee-product.html");
const TOKOPEDIA = fixture("tokopedia-variants.html");

const SHOPEE_URL = "https://shopee.co.id/product/171064051/25935268986";
const TOKOPEDIA_URL =
  "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp-in-ear-monitor-earphone-with-mic-type-c-plug-dsp-38518";
const EARPHONE = "SIMGOT EW300 1DD + 1Planar + 1PZT Driver In Ear Monitor Earphone";
const GONE_URL = "https://shopee.co.id/product/123456789/9876543210";

/** The shops answer from `pages`; every other request is recorded, and Tavily finds nothing. */
function shops(pages: Record<string, string | number>, others: string[] = []) {
  return (url: string) => {
    if (url.startsWith("https://tk.tokopedia.com/")) {
      return new Response(null, { status: 302, headers: { location: TOKOPEDIA_URL } });
    }
    const page = pages[url];
    if (typeof page === "string") return new Response(page);
    if (typeof page === "number") return new Response("", { status: page });
    others.push(url);
    return Response.json({ results: [] });
  };
}

async function post(path: string, body: Record<string, unknown>, env: Record<string, string> = {}) {
  const config = loadConfig({ ...STUB_LLM_ENV, TAVILY_API_KEY: "dummy", DATABASE_URL: "", ...env });
  return createApp({ config, sessionStore: null }).request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const preview = async (body: Record<string, unknown>) =>
  PreviewResponseSchema.parse(await (await post("/api/v1/preview", body)).json());

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a shop that does not answer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is asked once more, because the second request is usually answered at once", async () => {
    let asked = 0;
    vi.stubGlobal("fetch", async () => {
      if (++asked === 1) throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      return new Response(TOKOPEDIA);
    });
    const config = loadConfig({ DATABASE_URL: "", TAVILY_API_KEY: "" });
    expect(await readShopPage("https://www.tokopedia.com/toko/menggantung-dulu", config)).toMatchObject({ status: "read" });
    expect(asked).toBe(2);
  }, 10_000);
});

describe("shop pages", () => {
  it("reads the Shopee product with the requested id, not the other one on the page", () => {
    expect(parseShopeePage(SHOPEE, "25935268986")).toMatchObject({
      status: "read",
      page: {
        title: EARPHONE,
        shop: "Saban Audio Official",
        price_idr: null,
        variants: [{ name: "Warna: Standard" }, { name: "Warna: HBB" }, { name: "Warna: DSP USB Type C" }],
        description: expect.stringMatching(/^Garansi Resmi 1 Tahun/),
        rating: 5,
        rating_count: 8,
      },
    });
    expect(parseShopeePage(SHOPEE, "24529004769")).toMatchObject({
      page: { rating: 4.5, rating_count: 7095, stars: [105, 135, 517, 1385, 4953] },
    });
    expect(parseShopeePage(SHOPEE, "1")).toEqual({ status: "gone" });
    expect(parseShopeePage(fixture("shopee-gone.html"), "9876543210")).toEqual({ status: "gone" });
    expect(parseShopeePage("<html>captcha</html>", "1")).toEqual({ status: "unreadable" });
  });

  it("ties every Tokopedia price to its variant and leaves out combinations that are not sold", () => {
    expect(parseTokopediaPage(TOKOPEDIA)).toMatchObject({
      page: {
        price_idr: 565000,
        variant: "DSP",
        variants: [
          { name: "DSP", price_idr: 565000 },
          { name: "NON DSP", price_idr: 449000 },
          { name: "CHU 3 Black Jack 3.5", price_idr: 499000 },
        ],
        rating: 4.9,
        rating_count: 583,
      },
    });
    const many = parseTokopediaPage(fixture("tokopedia-many-variants.html"));
    if (many.status !== "read") throw new Error("expected a page");
    expect(many.page.variants).toHaveLength(17);
    expect(new Set(many.page.variants.map((v) => v.name)).size).toBe(17);
  });

  it("reads reviews with the variant they are about, and how many there really are", () => {
    const reviews = parseTokopediaReviews(fixture("tokopedia-reviews.html"));
    expect(reviews).toMatchObject({ rating: 5, rating_count: 52, stars: [0, 0, 0, 2, 50] });
    expect(reviews!.reviews).toHaveLength(3);
    expect(reviews!.reviews[0]).toMatchObject({
      stars: 5,
      variant: "i5-3320/8G+256G - PC ONLY",
      when: "11 bulan lalu",
      text: expect.stringContaining("PC nya mungil"),
    });
    expect(parseTokopediaReviews("<html>captcha</html>")).toBeNull();
  });

  it("reads all counts of the reviews, and the low ones besides the first", () => {
    const found = parseReviewAnswer(fixture("tokopedia-review-answer.json"))!;
    expect(found).toMatchObject({ rating: 4.6, rating_count: 254, stars: [7, 5, 13, 21, 208], written_count: 149, low_count: 11 });
    expect(found.reviews.map((r) => r.stars)).toEqual([5, 5, 5, 5, 2, 2, 2]);
    expect(found.reviews.at(-3)).toMatchObject({ variant: "Default", text: expect.stringContaining("gagang") });
    expect(parseReviewAnswer('[{"errors":[]}]')).toBeNull();
    expect(parseReviewAnswer("<html>")).toBeNull();
  });

  it("reads the search list with prices and product links", () => {
    const list = parseTokopediaListing(fixture("tokopedia-find.html"));
    expect(list.map((p) => p.price_idr)).toEqual([264088, 276545, 272690, 239000]);
    expect(list[3]).toMatchObject({
      title: "Advance - G08 Rice Cooker Mini Portable Cocok Untuk Anak Kos Bergaransi",
      url: "https://www.tokopedia.com/advancetopstore-855/advance-g08-rice-cooker-mini-portable-cocok-untuk-anak-kos-bergaransi-1731808755730711774",
      shop: "advancetopstore",
      sold: "100+ terjual",
      mall: expect.any(Boolean),
      rating: 4.8,
    });
    expect(parseTokopediaListing("<html></html>")).toEqual([]);
  });

  it("knows product links from the other pages of a shop", () => {
    expect(shopProductUrl("https://m.tokopedia.com/toko/barang-bagus?extParam=x")).toBe("https://www.tokopedia.com/toko/barang-bagus");
    expect(shopProductUrl("https://shopee.co.id/Barang-Bagus-i.12.345?sp_atk=x")).toBe("https://shopee.co.id/product/12/345");
    for (const other of ["find/charger", "toko/review", "toko", "toko/etalase/baru", "p/komputer"]) {
      expect(shopProductUrl(`https://www.tokopedia.com/${other}`), other).toBeNull();
    }
  });
});

describe("POST /api/v1/preview", () => {
  it("shows a product from shared text without a model call or a search", async () => {
    const others: string[] = [];
    const llm = stubLlm({ web: shops({ [TOKOPEDIA_URL]: TOKOPEDIA }, others) });
    expect(
      await preview({ raw_text: "Ada diskon jadi Rp565.000! https://tk.tokopedia.com/ZStLt9VgT/" }),
    ).toMatchObject({
      title: "Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-C Plug - DSP",
      name_found: true,
      page_status: "read",
      price_idr: 565000,
      price_min_idr: 449000,
      price_max_idr: 565000,
      variant: "DSP",
      shop: "URBAN GEEKS",
      marketplace: "Tokopedia",
      url: TOKOPEDIA_URL,
    });
    expect(others).toEqual([]);
    expect(llm.requests).toEqual([]);
  });

  it("tells a product that is gone from a page that cannot be read", async () => {
    const others: string[] = [];
    stubLlm({ web: shops({ [GONE_URL]: fixture("shopee-gone.html"), [SHOPEE_URL]: 500 }, others) });
    expect(await preview({ url: GONE_URL })).toMatchObject({ page_status: "gone", name_found: false });
    expect(await preview({ url: SHOPEE_URL })).toMatchObject({
      page_status: "unreadable",
      title: null,
    });
    // Tavily cannot read Shopee and would charge for it.
    expect(others).toEqual([]);
    expect(await preview({ raw_text: "tanpa link" })).toMatchObject({ page_status: "no_link" });
    expect((await post("/api/v1/preview", {})).status).toBe(422);
    expect((await post("/api/v1/preview", { url: SHOPEE_URL }, { SIPASTI_API_KEY: "k" })).status).toBe(401);
  });

  it("reads a page again when it came without its data", async () => {
    let requests = 0;
    stubLlm({ web: (url) => (url === TOKOPEDIA_URL && ++requests === 1 ? new Response("<html></html>") : shops({ [TOKOPEDIA_URL]: TOKOPEDIA })(url)) });
    expect(await preview({ url: TOKOPEDIA_URL })).toMatchObject({ page_status: "read", price_idr: 565000 });
    expect(requests).toBe(2);
  });

  it("asks a shop that refuses only once, then uses the fallback", async () => {
    const url = "https://www.tokopedia.com/toko/barang-uji-ditolak-123";
    let shopRequests = 0;
    const others: string[] = [];
    const answer = shops({}, others);
    stubLlm({
      web: (target) => {
        if (target !== url) return answer(target);
        shopRequests += 1;
        return new Response("", { status: 403 });
      },
    });
    for (let i = 0; i < 2; i++) {
      expect(await preview({ url })).toMatchObject({
        page_status: "unreadable",
        title: "barang uji ditolak 123",
        name_found: true,
      });
    }
    expect(shopRequests).toBe(1);
    expect(others).toHaveLength(2);
    expect(others.every((other) => other.includes("tavily"))).toBe(true);
  });
});

describe("lastingImageUrl", () => {
  it("rewrites both Tokopedia signed link forms to public links even when expired, keeps other valid signed links, and makes no network request", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const live = Math.floor(Date.now() / 1000) + 3600;
    const soon = Math.floor(Date.now() / 1000) + 300;
    const expired = Math.floor(Date.now() / 1000) - 600;

    const hashSigned = (exp: number) =>
      `https://p16-images-sign-sg.tokopedia-static.net/tos-alisg-i-aphluv4xwc-sg/e87e291bbded425b83b2563824be76b4~tplv-aphluv4xwc-resize-jpeg:700:0.jpeg?x-expires=${exp}&x-signature=abc`;
    const legacySigned = (exp: number) =>
      `https://p16-images-sign-sg.tokopedia-static.net/tos-alisg-i-aphluv4xwc-sg/img/VqbcmM/2024/5/1/abc-123.jpg~tplv-aphluv4xwc-resize-jpeg:700:0.jpeg?x-expires=${exp}&x-signature=abc`;

    expect(lastingImageUrl(hashSigned(live))).toBe(
      "https://images.tokopedia.net/img/cache/700/aphluv/1997/1/1/e87e291bbded425b83b2563824be76b4~.jpeg",
    );
    expect(lastingImageUrl(legacySigned(live))).toBe(
      "https://images.tokopedia.net/img/cache/700/VqbcmM/2024/5/1/abc-123.jpg",
    );
    expect(lastingImageUrl(hashSigned(expired))).toBe(
      "https://images.tokopedia.net/img/cache/700/aphluv/1997/1/1/e87e291bbded425b83b2563824be76b4~.jpeg",
    );
    expect(lastingImageUrl(legacySigned(expired))).toBe(
      "https://images.tokopedia.net/img/cache/700/VqbcmM/2024/5/1/abc-123.jpg",
    );

    const otherLive = `https://cdn.example/photo.jpg?expires=${live}`;
    const otherSoon = `https://cdn.example/photo.jpg?expires=${soon}`;
    const otherExpired = `https://cdn.example/photo.jpg?x-expires=${expired}`;
    expect(lastingImageUrl(otherLive)).toBe(otherLive);
    expect(lastingImageUrl(otherSoon)).toBeNull();
    expect(lastingImageUrl(otherExpired)).toBeNull();
    expect(lastingImageUrl("https://cdn.example/plain.jpg")).toBe("https://cdn.example/plain.jpg");
    expect(lastingImageUrl(null)).toBeNull();

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
