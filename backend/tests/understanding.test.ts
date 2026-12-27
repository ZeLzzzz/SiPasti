import "dotenv/config";
import pg from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { PostgresSessionStore } from "../src/db/sessionStore.js";
import { AnalyzeResponseSchema } from "../src/schemas.js";
import { STUB_LLM_ENV, stubLlm, understandingJson } from "./stubLlm.js";

async function analyze(body: Record<string, unknown>, env: Record<string, string> = {}) {
  const app = createApp({
    config: loadConfig({ ...STUB_LLM_ENV, SIPASTI_ALLOW_MOCK_FALLBACK: "true", ...env }),
    sessionStore: null,
  });
  const res = await app.request("/api/v1/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
  return AnalyzeResponseSchema.parse(await res.json());
}

const NOTEBOOK = {
  raw_text: "Buku tulis Sidu 58 lembar Rp35.000",
  question: "Bagus mana dengan merek Kiky?",
};
const CLARIFICATION = {
  question: "Motor kamu tipe apa dan tahun berapa? Biar aku cek kampasnya pas.",
  missing_fields: ["tipe_motor", "tahun_motor"],
};

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request understanding", () => {
  it("returns the model's own clarification without running the analysis", async () => {
    const llm = stubLlm({ understanding: understandingJson({ clarification: CLARIFICATION }) });
    const res = await analyze({
      raw_text: "Kampas rem depan Rp45.000",
      question: "cocok buat motor gue?",
    });
    expect(res.status).toBe("needs_clarification");
    expect(res.clarification_question).toBe(CLARIFICATION.question);
    expect(res.missing_fields).toEqual(CLARIFICATION.missing_fields);
    expect(res.product).toMatchObject({ title: "Kampas rem depan", price_idr: 45000 });
    expect(llm.calls).toMatchObject({ understanding: 1, research: 0, synthesis: 0 });
  });

  it("goes straight to the analysis when nothing is missing and marks a guessed name", async () => {
    const queries: unknown[] = [];
    const llm = stubLlm({
      web: (_url, body) => {
        queries.push(body.query);
        return Response.json({
          results: [{ url: "https://epz.test/q1", title: "EPZ Q1 Pro", content: "IEM 10mm" }],
        });
      },
      understanding: understandingJson({
        intent: "compare",
        other_products: [
          { mentioned: "eqz q1 pro", likely_name: "EPZ Q1 Pro", is_guess: true },
        ],
      }),
    });
    const res = await analyze(
      {
        raw_text: "Moondrop Chu 2 DSP type-c earphone",
        question: "mending ini atau eqz q1 pro ya ?",
      },
      { TAVILY_API_KEY: "dummy" },
    );
    expect(res.status).toBe("complete");
    expect(res.analysis_mode).toBe("live");
    // Empty reasons and evidence stay empty; suggestions are deduplicated.
    expect(res).toMatchObject({
      reasons: [],
      evidence: [],
      verdict_label: "Tergantung laptopmu",
      suggestions: ["Bisa buat dua perangkat?", "Garansinya?"],
    });
    expect(llm.calls).toMatchObject({ understanding: 1, synthesis: 1 });
    expect(llm.prompts.synthesis).toContain("DUGAAN awal: EPZ Q1 Pro");
    // The user's own spelling is researched; paying for the guess as well adds nothing.
    expect(queries).toEqual([
      "eqz q1 pro barang uji specs review",
      "Produk uji vs eqz q1 pro barang uji",
    ]);
    expect(llm.prompts.synthesis).toContain("https://epz.test/q1");
  });

  it.skipIf(!testDbUrl)("reuses complete findings when the same question is asked again", async () => {
    const store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    await store.close();
    const pool = new pg.Pool({ connectionString: testDbUrl! });
    await pool.query("TRUNCATE TABLE search_cache");
    let requests = 0;
    let status = 500;
    const start = () =>
      stubLlm({
        web: () => {
          requests += 1;
          return status === 200
            ? Response.json({ results: [{ url: "https://epz.test/q1", title: "Q1", content: "IEM" }] })
            : new Response("down", { status });
        },
        understanding: understandingJson({
          intent: "compare",
          other_products: [{ mentioned: "epz q1", likely_name: "EPZ Q1", is_guess: false }],
        }),
      });
    const send = (question: string) =>
      analyze(
        { raw_text: "Moondrop Chu 2 DSP", question },
        { TAVILY_API_KEY: "dummy-findings", DATABASE_URL: testDbUrl! },
      );
    try {
      start();
      await send("mending ini atau epz q1?");
      // The failed searches were not kept, so the next message researches again.
      status = 200;
      expect((start(), await send("mending ini atau epz q1?")).status).toBe("complete");
      expect(requests).toBe(4);

      const repeat = start();
      await send("Mending ini atau  EPZ Q1?");
      expect(requests).toBe(4);
      expect(repeat.calls).toMatchObject({ research: 0, synthesis: 1 });
      expect(repeat.prompts.synthesis).toContain("https://epz.test/q1");

      const other = start();
      await send("bagus mana sama epz q1 buat game?");
      expect(other.calls.research).toBe(1);
    } finally {
      await pool.end();
    }
  });

  it("never lets a comparison, a known fact, or an earlier answer end in a question", async () => {
    stubLlm({
      understanding: understandingJson({ intent: "compare", clarification: CLARIFICATION }),
    });
    expect((await analyze(NOTEBOOK)).status).toBe("complete");

    stubLlm({
      understanding: understandingJson({
        user_side: [{ kind: "item", thing: "motor", detail: "Honda Vario 125 2019" }],
        clarification: CLARIFICATION,
      }),
    });
    expect((await analyze(NOTEBOOK)).status).toBe("complete");

    stubLlm({ understanding: understandingJson({ clarification: CLARIFICATION }) });
    const answered = await analyze({
      ...NOTEBOOK,
      conversation: [
        { role: "assistant", content: CLARIFICATION.question },
        { role: "user", content: "nggak tau" },
      ],
    });
    expect(answered.status).toBe("complete");
  });

  it.each([
    ["HTTP failure", { status: 500 }],
    ["non-JSON text", "maaf, aku tidak bisa"],
    ["wrong shape", '{"product":"Buku","clarification":{"question":"Apa?"}}'],
  ])("continues to the analysis on %s", async (_name, understanding) => {
    const llm = stubLlm({ understanding });
    const res = await analyze(NOTEBOOK);
    expect(res.status).toBe("complete");
    expect(res.analysis_mode).toBe("live");
    expect(llm.calls).toMatchObject({ understanding: 1, synthesis: 1 });
    expect(JSON.stringify(llm.prompts)).not.toMatch(/charger|laptop_14|smartphone_fast_charge/i);
  });

  it("reads the product name from share text when the page itself is blocked", async () => {
    stubLlm({
      understanding: understandingJson({
        product_in_message: "Sepatu Lari Ortuseight",
        price_seen: 399000,
        clarification: null,
      }),
    });
    const url = "https://shopee.co.id/product/171064051/25935268986";
    const named = await analyze({ url, question: "Cek Sepatu Lari Ortuseight Rp399.000 di Shopee!" });
    expect(named.product).toMatchObject({ title: "Sepatu Lari Ortuseight", price_idr: 399000, url });

    // A name the user never wrote is not locked in.
    const invented = await analyze({ url, question: "bagus gak?" });
    expect(invented.missing_fields).toEqual(["product_name_or_screenshot"]);
  });

  it("does not present canned verdicts or prices when the live analysis breaks", async () => {
    stubLlm({ understanding: understandingJson(), verdict: { status: 400 } });
    const res = await analyze({
      url: "https://www.tokopedia.com/tokobuku/kertas-cat-air-a4-300gsm",
      question: "bagus gak dengan cat air?",
    });
    expect(res.verdict).toBe("yellow");
    expect(res.headline).toContain("Belum bisa dipastikan");
    expect(res.product.price_idr).toBeNull();
    expect(res.alternatives).toEqual([]);
  });
});
