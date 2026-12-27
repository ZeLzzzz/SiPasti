import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { AnalyzeResponseSchema, PreviewResponseSchema } from "../src/schemas.js";
import { parseShopeePage, parseTokopediaPage } from "../src/services/shopPage.js";
import { STUB_LLM_ENV, stubLlm, understandingJson } from "./stubLlm.js";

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
    // Checking for the public copy of a photo is free.
    if (!url.startsWith("https://images.tokopedia.net/")) others.push(url);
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
const analyze = async (body: Record<string, unknown>) =>
  AnalyzeResponseSchema.parse(await (await post("/api/v1/analyze", body)).json());

afterEach(() => {
  vi.unstubAllGlobals();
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
    expect(llm.calls).toEqual({ understanding: 0, research: 0, synthesis: 0, followUp: 0 });
  });

  it("takes the variant whose price the user saw", async () => {
    stubLlm({ web: shops({ [TOKOPEDIA_URL]: TOKOPEDIA }) });
    expect(
      await preview({ url: TOKOPEDIA_URL, raw_text: "Potongan Rp50.000, jadi Rp449.000" }),
    ).toMatchObject({ price_idr: 449000, variant: "NON DSP" });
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
        title: "Barang Uji Ditolak 123",
        name_found: true,
      });
    }
    expect(shopRequests).toBe(1);
    expect(others).toHaveLength(2);
  });
});

describe("analysis from the shop page", () => {
  it("answers a Shopee link from its description and rating, and never asks for a screenshot", async () => {
    const llm = stubLlm({ web: shops({ [SHOPEE_URL]: SHOPEE }) });
    const res = await analyze({ url: SHOPEE_URL, question: "garansinya gimana?" });
    expect(res).toMatchObject({
      status: "complete",
      product: { title: EARPHONE, price_idr: null, rating_count: 8 },
      reviews_checked: false,
      compared_product: null,
    });
    expect(llm.prompts.synthesis).toContain("Garansi Resmi 1 Tahun");
    expect(llm.prompts.synthesis).toContain("Rating 5 dari 8 penilaian");
  });

  it("compares two attached products, each from its own page", async () => {
    // Tokopedia refused in an earlier test, so the second product is the other one on Shopee.
    const second = "https://shopee.co.id/product/59380628/24529004769";
    const llm = stubLlm({
      web: shops({ [SHOPEE_URL]: SHOPEE, [second]: SHOPEE }),
      understanding: understandingJson({
        clarification: { question: "Buat dipakai siapa barangnya?", missing_fields: ["pemakai"] },
      }),
    });
    const res = await analyze({
      url: SHOPEE_URL,
      compare_with: { url: second },
      question: "mending yang mana?",
    });
    expect(res).toMatchObject({
      status: "complete",
      product: { title: EARPHONE },
      compared_product: { title: expect.stringContaining("celana pendek"), rating_count: 7095 },
    });
    expect(llm.prompts.synthesis).toContain("PRODUK PEMBANDING");
    expect(llm.prompts.synthesis).toContain("Bahan : Lotto");
  });

  it("says so when the second product cannot be read, instead of guessing it", async () => {
    const llm = stubLlm({ web: shops({ [SHOPEE_URL]: SHOPEE, [GONE_URL]: fixture("shopee-gone.html") }) });
    const res = await analyze({
      url: SHOPEE_URL,
      compare_with: { url: GONE_URL },
      question: "mending yang mana?",
    });
    expect(res.compared_product).toBeNull();
    expect(llm.prompts.synthesis).toContain("Jangan menebak barangnya");
  });

  it("asks for another link when the product is gone", async () => {
    stubLlm({ web: shops({ [GONE_URL]: fixture("shopee-gone.html") }) });
    const res = await analyze({ url: GONE_URL, question: "bagus?" });
    expect(res.missing_fields).toEqual(["product_name_or_screenshot"]);
    expect(res.clarification_question).toContain("sudah tidak ada");
  });
});
