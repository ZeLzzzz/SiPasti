import "dotenv/config";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveLanguageModel } from "../src/agent/compatibilityAgent.js";
import { runFollowUp } from "../src/agent/followUp.js";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { PostgresSessionStore, type SessionRecord } from "../src/db/sessionStore.js";
import { AnalyzeResponseSchema } from "../src/schemas.js";
import { STUB_LLM_ENV, replyJson, stubLlm, understandingJson } from "./stubLlm.js";

const config = loadConfig({ ...STUB_LLM_ENV, TAVILY_API_KEY: "dummy", DATABASE_URL: "" });

const CHARGER_PAGE = "https://www.tokopedia.com/toko-a/adaptor-lenovo-65w-round-tip-1730000001";
const PRICEY_PAGE = "https://www.tokopedia.com/toko-b/adaptor-lenovo-65w-original-1730000002";
const OTHER_PAGE = "https://www.tokopedia.com/toko-c/earphone-type-c-dsp-1730000003";

/** Tavily stand-in: marketplace searches return two adapters, other searches one article. */
function web(url: string, body: Record<string, unknown>): Response {
  if (url.endsWith("/extract")) {
    const [page] = body.urls as string[];
    const price = page === PRICEY_PAGE ? "Rp450.000" : "Rp150.000";
    return Response.json({
      results: [
        { url: page, raw_content: `# Barang ${page.split("/").at(-1)}\n${price}\n${"Deskripsi barang. ".repeat(10)}` },
      ],
    });
  }
  return Response.json({
    results: body.include_domains
      ? [CHARGER_PAGE, PRICEY_PAGE].map((u) => ({ url: u, title: "Adaptor Lenovo", content: "" }))
      : [{ url: "https://psref.lenovo.com/x", title: "PSREF", content: "USB-C data transfer only." }],
  });
}

function sessionRecord(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    session_id: "ses_test",
    status: "complete",
    product_url: null,
    raw_text: "Charger GaN 65W Rp189.000",
    locked_product: {
      title: "Charger GaN 65W",
      price_idr: 189000,
      marketplace: "Manual Input",
      rating: null,
      review_count: null,
      url: null,
      image_url: null,
    },
    product_specs: { description: "Charger GaN 65W", specs: {}, scrape_mode: "live" },
    research_notes: { spec_lookups: [], reviews_checked: false },
    verdict: {
      verdict: "yellow",
      headline: "Tergantung laptopmu",
      summary: "Tergantung.",
      reasons: [],
      evidence: [],
      analysis_mode: "live",
      reviews_checked: false,
    },
    alternatives: [],
    profile: { devices: ["Lenovo IdeaPad 3"], budget_idr: 350000 },
    clarification_question: null,
    missing_fields: [],
    messages: [],
    created_at: new Date(),
    last_used_at: new Date(),
    expires_at: new Date(),
    ...overrides,
  };
}

const ask = (message: string, extra: Partial<Parameters<typeof runFollowUp>[0]> = {}) => {
  const session = extra.session ?? sessionRecord();
  return runFollowUp({
    session,
    profile: session.profile,
    message,
    photo: null,
    model: resolveLanguageModel(config),
    config,
    ...extra,
  });
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("follow-up turn", () => {
  it("answers without any search when the model needs none", async () => {
    const llm = stubLlm({ followUp: replyJson({ answer: "Sama-sama!" }) });
    expect(await ask("label di bawah laptop tulisannya 20V 3.25A")).toMatchObject({
      kind: "answer",
      answer: "Sama-sama!",
      lookups: [],
      alternatives: [],
      newVerdict: null,
    });
    expect(llm.calls.followUp).toBe(1);
  });

  it("researches, keeps the finding with its source, and only recommends verified picks", async () => {
    stubLlm({
      web,
      followUp: [
        {
          tools: [
            { name: "search_web", input: { query: "IdeaPad 3 USB-C charging" } },
            { name: "search_alternatives", input: { query: "adaptor lenovo round tip 65W" } },
          ],
        },
        replyJson({
          answer: "Pakai adaptor colokan bulat.",
          alternatives: [
            { url: CHARGER_PAGE, solves: true, reason: "Colokannya pas." },
            { url: PRICEY_PAGE, reason: "Di atas budget." },
            { url: "https://www.tokopedia.com/toko-x/karangan-model-1730000009", reason: "Karangan." },
          ],
        }),
      ],
    });
    const result = await ask("ada opsi lain yang bisa buat laptopku?");
    if (result.kind !== "answer") throw new Error("expected an answer");
    expect(result.lookups[0]).toMatchObject({
      query: "IdeaPad 3 USB-C charging",
      specs: { "https://psref.lenovo.com/x": "PSREF: USB-C data transfer only." },
    });
    expect(result.alternatives).toEqual([
      expect.objectContaining({ url: CHARGER_PAGE, price_idr: 150000, reason: "Colokannya pas." }),
    ]);
  });

  it("applies a new budget to a search made in the same step", async () => {
    stubLlm({
      web,
      followUp: [
        {
          tools: [
            { name: "search_alternatives", input: { query: "adaptor lenovo" } },
            { name: "update_user_facts", input: { budget_idr: 500000 } },
          ],
        },
        replyJson({ alternatives: [{ url: PRICEY_PAGE, reason: "Original." }] }),
      ],
    });
    const result = await ask("budgetku naik jadi 500rb deh");
    if (result.kind !== "answer") throw new Error("expected an answer");
    expect(result.profile.budget_idr).toBe(500000);
    expect(result.alternatives.map((a) => a.url)).toEqual([PRICEY_PAGE]);
  });

  it("does not send a reply that only promises to search, or flips the verdict unchecked", async () => {
    const search = { tools: [{ name: "search_web", input: { query: "T480 USB-C PD" } }] };
    const flip = {
      new_facts: { items: ["ThinkPad T480"] },
      new_verdict: { verdict: "green", label: "Cocok", headline: "Cocok buat T480" },
    };
    stubLlm({ web, followUp: [replyJson({ ...flip, answer: "Cocok." }), search, replyJson({ ...flip, answer: "Cocok, sudah dicek." })] });
    expect(await ask("eh ternyata laptopku ThinkPad T480")).toMatchObject({
      answer: "Cocok, sudah dicek.",
      newVerdict: { verdict: "green", headline: "Cocok buat T480" },
      profile: { devices: ["ThinkPad T480"] },
      lookups: [{ query: "T480 USB-C PD" }],
    });

    stubLlm({
      web,
      followUp: [
        replyJson({ still_to_do: "cari harga", answer: "Aku cariin ya." }),
        search,
        replyJson({ answer: "Ini hasilnya." }),
      ],
    });
    expect(await ask("cariin dong")).toMatchObject({ answer: "Ini hasilnya." });
  });

  it("drops a pick that does not solve the product's problem", async () => {
    stubLlm({
      web,
      followUp: [
        { tools: [{ name: "search_alternatives", input: { query: "adaptor" } }] },
        replyJson({
          alternatives: [{ url: CHARGER_PAGE, solves: false, reason: "USB-C juga." }],
        }),
      ],
    });
    expect(await ask("ada opsi lain?")).toMatchObject({ alternatives: [] });
  });

  it("does not report a reworded headline as a changed verdict", async () => {
    stubLlm({
      followUp: replyJson({
        new_verdict: { verdict: "yellow", label: "Tergantung", headline: "Masih tergantung laptopmu" },
      }),
    });
    expect(await ask("label laptopku 20V 3.25A")).toMatchObject({ newVerdict: null });
  });

  it("does not flip the verdict on a clue that fits every possibility", async () => {
    const flip = {
      new_facts: { items: ["Lenovo IdeaPad 3 (label 20V 3.25A)"] },
      new_info: { fact: "label 20V 3.25A", settles: false },
      new_verdict: { verdict: "red", label: "Tidak cocok", headline: "Tidak bisa buat laptopmu" },
    };
    const llm = stubLlm({
      web,
      followUp: [
        replyJson({ ...flip, answer: "Pasti tidak bisa." }),
        replyJson({ ...flip, new_verdict: null, answer: "Labelnya belum memastikan." }),
      ],
    });
    expect(await ask("label laptopku 20V 3.25A")).toMatchObject({
      answer: "Labelnya belum memastikan.",
      newVerdict: null,
    });
    expect(llm.calls.followUp).toBe(2);
  });

  it("re-examines the old headline when the user's device changes", async () => {
    const llm = stubLlm({
      web,
      followUp: [
        { tools: [{ name: "update_user_facts", input: { items: ["ThinkPad T480"] } }] },
        replyJson({ answer: "T480 bisa." }),
        { tools: [{ name: "search_web", input: { query: "T480 USB-C PD" } }] },
        replyJson({
          answer: "T480 bisa, sudah dicek.",
          new_verdict: { verdict: "green", label: "Cocok", headline: "Cocok buat T480" },
        }),
      ],
    });
    expect(await ask("ternyata laptopku T480")).toMatchObject({
      answer: "T480 bisa, sudah dicek.",
      newVerdict: { verdict: "green" },
    });
    expect(llm.calls.followUp).toBe(4);
  });

  it("tells the model a search failed and still answers", async () => {
    const llm = stubLlm({
      web: () => new Response("down", { status: 500 }),
      followUp: [
        { tools: [{ name: "search_alternatives", input: { query: "adaptor" } }] },
        replyJson({ answer: "Pencariannya gagal, coba lagi nanti ya." }),
      ],
    });
    expect(await ask("ada opsi lain?")).toMatchObject({
      answer: "Pencariannya gagal, coba lagi nanti ya.",
      alternatives: [],
    });
    expect(llm.prompts.followUp).toContain("Pencarian ini gagal");
  });

  it("stops asking a search provider that is down, and stores no empty findings", async () => {
    let requests = 0;
    const search = { tools: [{ name: "search_web", input: { query: "apa saja" } }] };
    const llm = stubLlm({
      web: () => {
        requests += 1;
        return new Response("down", { status: 500 });
      },
      followUp: [search, search, search, replyJson()],
    });
    expect(await ask("cari dong")).toMatchObject({ lookups: [] });
    expect(requests).toBe(2);
    expect(llm.prompts.followUp).toContain("Jangan coba lagi");
  });

  it("caps the searches one message may spend", async () => {
    let requests = 0;
    const topics = ["mic", "kabel", "berat", "warna", "daya", "bahan", "ukuran", "garansi", "suara"];
    const all = { tools: topics.map((query) => ({ name: "search_web", input: { query } })) };
    const counted = (url: string, body: Record<string, unknown>) => {
      requests += 1;
      return web(url, body);
    };
    // Three run at once; the rest must be asked for again, up to six.
    stubLlm({ web: counted, followUp: [all, replyJson()] });
    await ask("cari semuanya");
    expect(requests).toBe(3);

    requests = 0;
    stubLlm({ web: counted, followUp: [all, all, all, replyJson()] });
    await ask("cari semuanya");
    expect(requests).toBe(6);
  });

  it("does not pay for the same search twice, but allows a near-duplicate the model insists on", async () => {
    const queries: unknown[] = [];
    const search = (query: string) => ({ tools: [{ name: "search_web", input: { query } }] });
    const llm = stubLlm({
      web: (url, body) => {
        queries.push(body.query);
        return web(url, body);
      },
      followUp: [
        search("EPZ Q1 Pro mic review"),
        search("review mic: epz q1 pro"),
        search("EPZ Q1 mic review"),
        search("EPZ Q1 mic review"),
        replyJson(),
      ],
    });
    await ask("mic-nya bagus?");
    expect(queries).toEqual(["EPZ Q1 Pro mic review", "EPZ Q1 mic review"]);
    expect(llm.prompts.followUp).toContain("Sudah dicari");
    expect(llm.prompts.followUp).toContain("Mirip dengan pencarian");
  });

  it("answers a reworded product search with the earlier results, checked against the new budget", async () => {
    const queries: unknown[] = [];
    stubLlm({
      web: (url, body) => {
        if (body.query) queries.push(body.query);
        return web(url, body);
      },
      followUp: [
        { tools: [{ name: "search_alternatives", input: { query: "adaptor lenovo round tip 65W murah" } }] },
        replyJson({ alternatives: [{ url: PRICEY_PAGE, solves: true, reason: "Original." }] }),
      ],
    });
    const session = sessionRecord({
      profile: { devices: ["Lenovo IdeaPad 3"], budget_idr: 500000 },
      research_notes: {
        spec_lookups: [{ query: "produk dijual: adaptor lenovo round tip 65W", specs: {}, notes: [] }],
        reviews_checked: false,
      },
    });
    const result = await ask("ada yang lain?", { session });
    if (result.kind !== "answer") throw new Error("expected an answer");
    expect(queries).toEqual([expect.stringMatching(/^adaptor lenovo round tip 65W harga/)]);
    expect(result.alternatives.map((a) => a.url)).toEqual([PRICEY_PAGE]);
  });

  it("asks once more for a reply that is not valid JSON", async () => {
    const llm = stubLlm({ web, followUp: ["{rusak", replyJson({ answer: "Bisa." })] });
    expect(await ask("bisa?")).toMatchObject({ answer: "Bisa." });
    expect(llm.calls.followUp).toBe(2);
  });

  it("refuses to open a link the user did not send", async () => {
    const llm = stubLlm({
      web,
      followUp: [
        { tools: [{ name: "read_product", input: { url: "http://127.0.0.1:8000/health" } }] },
        replyJson(),
      ],
    });
    expect(await ask("cek dong")).toMatchObject({ lookups: [] });
    expect(llm.prompts.followUp).toContain("tidak dikirim oleh user");
  });

  it("stops searching after four tool steps and answers", async () => {
    const search = { tools: [{ name: "search_web", input: { query: "lagi" } }] };
    const llm = stubLlm({ web, followUp: [search, search, search, search, replyJson({ answer: "Cukup." })] });
    expect(await ask("cari terus")).toMatchObject({ answer: "Cukup." });
    expect(llm.calls.followUp).toBe(5);
    expect(llm.prompts.followUp).toContain("jangan cari lagi");
  });

  it("still reviews the verdict for a new device after the search steps ran out", async () => {
    const search = { tools: [{ name: "search_web", input: { query: "T480" } }] };
    const llm = stubLlm({
      web,
      followUp: [
        { tools: [{ name: "update_user_facts", input: { items: ["ThinkPad T480"] } }] },
        search,
        search,
        search,
        replyJson({ answer: "T480 bisa." }),
        replyJson({
          answer: "Sekarang cocok.",
          new_verdict: { verdict: "green", label: "Cocok", headline: "Cocok buat T480" },
        }),
      ],
    });
    expect(await ask("ternyata laptopku T480")).toMatchObject({
      answer: "Sekarang cocok.",
      newVerdict: { headline: "Cocok buat T480" },
    });
    expect(llm.calls.followUp).toBe(6);
  });

  it("cuts a slow search at the time limit and answers with what is there", async () => {
    const llm = stubLlm({
      web: () => new Promise<Response>(() => undefined),
      followUp: [
        { tools: [{ name: "search_web", input: { query: "lambat" } }] },
        replyJson({ answer: "Belum ketemu." }),
      ],
    });
    const limits = { toolSteps: 4, researchMs: 100, totalMs: 3_000 };
    expect(await ask("cari", { limits })).toMatchObject({ answer: "Belum ketemu." });
    expect(llm.prompts.followUp).toContain("Waktu mencari habis");
  });

  it("keeps a link as a comparison, and hands over only when the model starts a new check", async () => {
    stubLlm({
      web,
      followUp: [
        { tools: [{ name: "read_product", input: { url: OTHER_PAGE } }] },
        replyJson({ answer: "Yang ini lebih pas." }),
      ],
    });
    const compared = await ask(`kalau dibanding yang ini? ${OTHER_PAGE}`);
    expect(compared).toMatchObject({ kind: "answer", lookups: [{ query: OTHER_PAGE }] });

    stubLlm({
      followUp: { tools: [{ name: "start_new_check", input: { product: "http://evil.test/x" } }] },
    });
    expect(await ask(`cek ini aja ${OTHER_PAGE}`)).toMatchObject({
      kind: "new_check",
      url: OTHER_PAGE,
      productText: null,
    });
  });
});

const baseUrl = process.env.DATABASE_URL?.trim();
const testDbUrl = baseUrl ? Object.assign(new URL(baseUrl), { pathname: "/sipasti_test" }).toString() : null;

describe.skipIf(!testDbUrl)("follow-up persistence (sipasti_test)", () => {
  let store: PostgresSessionStore;
  let pool: pg.Pool;

  beforeAll(async () => {
    store = new PostgresSessionStore(testDbUrl!);
    expect(await store.init()).toBe(true);
    pool = new pg.Pool({ connectionString: testDbUrl! });
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE TABLE session_messages, analysis_sessions RESTART IDENTITY CASCADE");
  });
  afterAll(async () => {
    await store.close();
    await pool.end();
  });

  async function send(body: Record<string, unknown>) {
    const app = createApp({ config, sessionStore: store });
    const res = await app.request("/api/v1/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(200);
    return AnalyzeResponseSchema.parse(await res.json());
  }

  it("stores findings, facts and a changed verdict, and feeds them to the next question", async () => {
    stubLlm({ web, understanding: understandingJson() });
    const first = await send({ raw_text: "Charger GaN 65W Rp189.000", question: "cocok?" });

    stubLlm({
      web,
      followUp: [
        { tools: [{ name: "search_web", input: { query: "T480 USB-C PD" } }] },
        replyJson({
          answer: "Sekarang cocok, T480 bisa USB-C.",
          new_facts: { items: ["ThinkPad T480"], budget_idr: 500000 },
          new_verdict: { verdict: "green", label: "Cocok", headline: "Cocok buat T480" },
          suggestions: ["Bisa bareng HP?"],
        }),
      ],
    });
    const changed = await send({ session_id: first.session_id, question: "laptopku ternyata T480" });
    expect(changed).toMatchObject({
      is_follow_up: true,
      verdict: "green",
      verdict_changed: true,
      headline: "Cocok buat T480",
      suggestions: ["Bisa bareng HP?"],
      product: first.product,
    });

    const llm = stubLlm({ web });
    const next = await send({ session_id: first.session_id, question: "yakin?" });
    expect(next).toMatchObject({ verdict: "green", verdict_changed: false });
    expect(llm.prompts.followUp).toContain("T480 USB-C PD");
    expect(llm.prompts.followUp).toContain("psref.lenovo.com");

    const saved = await store.getSession(first.session_id!);
    expect(saved!.profile).toMatchObject({ devices: ["ThinkPad T480"], budget_idr: 500000 });
    expect(saved!.messages).toHaveLength(6);
  });

  it("loses nothing when two researched messages arrive together", async () => {
    stubLlm({ web, understanding: understandingJson() });
    const first = await send({ raw_text: "Charger GaN 65W Rp189.000", question: "cocok?" });
    stubLlm({
      web,
      followUp: [
        { tools: [{ name: "search_web", input: { query: "fakta satu" } }] },
        replyJson(),
        { tools: [{ name: "search_web", input: { query: "fakta dua" } }] },
        replyJson(),
      ],
    });
    await Promise.all([
      send({ session_id: first.session_id, question: "pertanyaan satu" }),
      send({ session_id: first.session_id, question: "pertanyaan dua" }),
    ]);
    const saved = await store.getSession(first.session_id!);
    expect(saved!.messages).toHaveLength(6);
    expect(saved!.research_notes.spec_lookups.map((l) => l.query)).toEqual(
      expect.arrayContaining(["fakta satu", "fakta dua"]),
    );
  });

  it("opens a new session for a new check and leaves the old one untouched", async () => {
    stubLlm({ web, understanding: understandingJson() });
    const first = await send({ raw_text: "Charger GaN 65W Rp189.000", question: "cocok?" });
    stubLlm({
      web,
      understanding: understandingJson(),
      followUp: { tools: [{ name: "start_new_check", input: { product: OTHER_PAGE } }] },
    });
    const next = await send({ session_id: first.session_id, question: `cek ini aja ${OTHER_PAGE}` });
    expect(next.session_id).not.toBe(first.session_id);
    expect(next).toMatchObject({ is_follow_up: false, product: { url: OTHER_PAGE } });
    expect((await store.getSession(first.session_id!))!.locked_product).toEqual(first.product);
  });
});
