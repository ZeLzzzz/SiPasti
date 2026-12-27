import "dotenv/config";
import pg from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { PostgresSessionStore, type SessionStore } from "../src/db/sessionStore.js";
import { AnalyzeResponseSchema } from "../src/schemas.js";
import { lastingImageUrl } from "../src/services/webData.js";
import { STUB_LLM_ENV, stubLlm, understandingJson } from "./stubLlm.js";

// A real share from the Tokopedia app: a price and a link, but no product name.
const PROMO =
  "🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya kehabisan!";
const SHORT_LINK = "https://tk.tokopedia.com/ZStLt9VgT/";
const PRODUCT_URL = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp-in-ear-monitor-38518";
const NUMERIC_URL = "https://shopee.co.id/product/171064051/25935268986";
const ASKS_NAME = ["product_name_or_screenshot"];
/** The model's judgement of PROMO: no product name, but a price. */
const PROMO_READING = understandingJson({ product_in_message: null, price_seen: 565000 });

/** Shortlinks redirect to `target`; the page reads as `page`, or not at all; searches find nothing. */
function web(options: { target?: string; page?: string; queries?: unknown[] } = {}) {
  return (url: string, body: Record<string, unknown>) => {
    if (url.startsWith("https://tk.tokopedia.com/")) {
      return new Response(null, { status: 302, headers: { location: options.target ?? PRODUCT_URL } });
    }
    if (url.endsWith("/extract")) {
      return Response.json({ results: options.page ? [{ raw_content: options.page }] : [] });
    }
    // The shop itself cannot be opened here, so the page comes from Tavily or not at all.
    if (!url.startsWith("https://api.tavily.com/")) return new Response("", { status: 500 });
    options.queries?.push(body.query);
    return Response.json({ results: [{ url: "https://x.test", title: "Lain", content: "Rp247.800" }] });
  };
}

async function analyze(body: Record<string, unknown>, sessionStore: SessionStore | null = null) {
  const config = loadConfig({ ...STUB_LLM_ENV, TAVILY_API_KEY: "dummy", DATABASE_URL: "" });
  const res = await createApp({ config, sessionStore }).request("/api/v1/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return AnalyzeResponseSchema.parse(await res.json());
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shared text", () => {
  const page = `# Moondrop CHU 2 DSP In Ear Monitor\nRp599.000\n${"Deskripsi barang. ".repeat(10)}`;

  it.each([
    ["raw_text", { raw_text: `${PROMO} ${SHORT_LINK}`, question: "worth it gak?" }],
    ["the first question", { question: `${PROMO} ${SHORT_LINK}`, raw_text: null, image_base64: "AAAA" }],
  ])("uses the link inside %s and names the product from its page", async (_where, body) => {
    const llm = stubLlm({ web: web({ page }), understanding: PROMO_READING });
    const res = await analyze(body);
    expect(res.product).toMatchObject({
      title: "Moondrop CHU 2 DSP In Ear Monitor",
      url: PRODUCT_URL,
      price_idr: 599000,
    });
    // Both prices reach the model, and neither replaces the other.
    expect(llm.prompts.synthesis).toMatch(/Harga di teks dari user: Rp.?565\.000/);
    expect(llm.prompts.synthesis).toMatch(/Harga di halaman toko: Rp.?599\.000/);
  });

  it("falls back to the name in the link, never to the promo text", async () => {
    const queries: unknown[] = [];
    stubLlm({ web: web({ queries }), understanding: PROMO_READING });
    const res = await analyze({ raw_text: PROMO, url: SHORT_LINK, question: "worth it gak?" });
    expect(res.product).toMatchObject({
      title: "Moondrop Chu 2 Dsp In Ear Monitor",
      price_idr: 565000,
    });
    expect(queries[0]).toContain("Moondrop Chu 2 Dsp");
    expect(JSON.stringify(queries)).not.toContain("diskon");
  });

  it("asks for the name when neither page, link nor text has one, and searches nothing", async () => {
    const queries: unknown[] = [];
    const llm = stubLlm({
      web: web({ target: NUMERIC_URL, queries }),
      understanding: PROMO_READING,
    });
    const linked = await analyze({ raw_text: `${PROMO} ${SHORT_LINK}`, question: "worth it gak?" });
    expect(linked).toMatchObject({ status: "needs_clarification", missing_fields: ASKS_NAME });
    const textOnly = await analyze({ raw_text: PROMO, question: "worth it gak?" });
    expect(textOnly).toMatchObject({ status: "needs_clarification", missing_fields: ASKS_NAME });
    expect(queries).toEqual([]);
    expect(llm.calls.synthesis).toBe(0);
  });

  it("asks when the judging model is down and only a nameless link is known", async () => {
    stubLlm({ web: web(), understanding: { status: 500 } });
    const res = await analyze({ raw_text: PROMO, url: NUMERIC_URL });
    expect(res.missing_fields).toEqual(ASKS_NAME);
  });

  it("takes a name the text really holds, and no words the model added", async () => {
    const text = "Lihat Sepatu Lari Ortuseight Hyperglide, cuma Rp399.000!";
    stubLlm({
      web: web(),
      understanding: understandingJson({
        product_in_message: "Sepatu Lari Ortuseight Hyperglide",
        price_seen: 399000,
      }),
    });
    expect((await analyze({ raw_text: text, url: NUMERIC_URL })).product).toMatchObject({
      title: "Sepatu Lari Ortuseight Hyperglide",
      price_idr: 399000,
    });
    expect((await analyze({ raw_text: PROMO, url: NUMERIC_URL })).missing_fields).toEqual(ASKS_NAME);

    // The model sometimes fills only `product`; it counts when the user wrote it.
    stubLlm({
      web: web(),
      understanding: understandingJson({ product: "Kampas Rem Depan", product_in_message: null }),
    });
    const plain = await analyze({ raw_text: "Kampas rem depan Rp45.000", question: "bagus?" });
    expect(plain.product).toMatchObject({ title: "Kampas Rem Depan", price_idr: 45000 });
  });
});

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;

describe.skipIf(!testDbUrl)("answering the name question (sipasti_test)", () => {
  it("never locks a reply that is not a name, and takes the name from a screenshot", async () => {
    const store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    const pool = new pg.Pool({ connectionString: testDbUrl! });
    try {
      const unnamed = understandingJson({ product_in_message: null });
      stubLlm({ web: web(), understanding: unnamed });
      const first = await analyze({ url: NUMERIC_URL, question: "bagus gak?" }, store);
      expect(first.missing_fields).toEqual(ASKS_NAME);
      const session_id = first.session_id;

      const again = await analyze({ session_id, question: "ini screenshot-nya" }, store);
      expect(again).toMatchObject({ status: "needs_clarification", missing_fields: ASKS_NAME });
      expect(again.product.title).not.toContain("screenshot");

      stubLlm({
        web: web(),
        understanding: unnamed,
        vision: { summary: "Halaman toko", device_name: "Charger", product_title: "Charger GaN 65W 3 Port" },
      });
      const named = await analyze(
        { session_id, question: "ini screenshot-nya", image_base64: "AAAA" },
        store,
      );
      expect(named).toMatchObject({ status: "complete", product: { title: "Charger GaN 65W 3 Port" } });
      // The photo shows the product, so it is not something the user owns.
      expect((await store.getSession(session_id!))!.profile.devices).toEqual([]);
    } finally {
      await pool.query("TRUNCATE TABLE session_messages, analysis_sessions RESTART IDENTITY CASCADE");
      await pool.end();
      await store.close();
    }
  });
});

describe("product photos", () => {
  const HOST = "https://p16-images-sign-sg.tokopedia-static.net/tos-alisg-i-aphluv4xwc-sg";
  const signed = (file: string, secondsLeft: number) =>
    `${HOST}/${file}~tplv-aphluv4xwc-resize-jpeg:700:0.jpeg?lk3s=0c&x-expires=${Math.floor(Date.now() / 1000) + secondsLeft}&x-signature=abc`;
  const HASH = "f7f2dbdbf7174207bdc18972d3718abf";
  const publicHost = (length: string) => {
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(url);
      return new Response(null, { headers: { "content-length": length } });
    });
    return requests;
  };

  it("swaps a signed link for the public copy of the same photo", async () => {
    const requests = publicHost("41085");
    expect(await lastingImageUrl(signed(HASH, -60))).toBe(
      `https://images.tokopedia.net/img/cache/700/aphluv/1997/1/1/${HASH}~.jpeg`,
    );
    expect(await lastingImageUrl(signed("img/VqbcmM/2024/7/9/4f528aa8.jpg", 3600))).toBe(
      "https://images.tokopedia.net/img/cache/700/VqbcmM/2024/7/9/4f528aa8.jpg",
    );
    expect(requests).toHaveLength(2);
  });

  it("without a public copy, keeps a link that still lasts and drops one that does not", async () => {
    publicHost("0");
    const valid = signed(HASH, 3600);
    expect(await lastingImageUrl(valid)).toBe(valid);
    expect(await lastingImageUrl(signed(HASH, 60))).toBeNull();
    expect(await lastingImageUrl(signed(HASH, -60))).toBeNull();
    expect(await lastingImageUrl("https://images.tokopedia.net/a.jpg")).toBe("https://images.tokopedia.net/a.jpg");
  });

  it("never sends an expired photo in an answer", async () => {
    const page = `# Moondrop CHU 2\nRp599.000\n${"Deskripsi barang. ".repeat(10)}`;
    stubLlm({
      web: (url) =>
        url.endsWith("/extract")
          ? Response.json({ results: [{ raw_content: page, images: [signed(HASH, -60)] }] })
          : url.startsWith("https://images.tokopedia.net")
            ? new Response(null)
            : Response.json({ results: [] }),
    });
    expect((await analyze({ url: PRODUCT_URL, question: "bagus?" })).product.image_url).toBeNull();
  });
});
