import { vi } from "vitest";

export const STUB_LLM_ENV = {
  LLM_PROVIDER: "openrouter",
  OPENROUTER_API_KEY: "dummy-openrouter-key-for-test",
  OPENROUTER_BASE_URL: "http://llm.stub/v1",
};

export function understandingJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    product: "Produk uji",
    product_kind: "barang uji",
    intent: "fit",
    other_products: [],
    budget_idr: null,
    user_side: [{ kind: "item", thing: "perangkat", detail: null }],
    clarification: null,
    ...overrides,
  });
}

const VERDICT_JSON = JSON.stringify({
  verdict: "yellow",
  headline: "Cocok dengan catatan",
  summary: "Produk ini bisa dipakai, tapi ada beberapa hal yang perlu kamu perhatikan dulu.",
  reasons: ["Ada batasan yang perlu dicek."],
  evidence: ["Tertulis di data produk."],
  alternatives: [],
});

/** Replaces fetch with an OpenAI-compatible stub; any request that is not the LLM is rejected. */
export function stubLlm(options: {
  understanding: string | { status: number };
  verdict?: { status: number };
  followUp?: string;
}) {
  const calls = { understanding: 0, research: 0, synthesis: 0, followUp: 0 };
  const prompts: Record<keyof typeof calls, string> = {
    understanding: "",
    research: "",
    synthesis: "",
    followUp: "",
  };

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(STUB_LLM_ENV.OPENROUTER_BASE_URL)) {
      throw new Error(`Unexpected network call in test: ${url}`);
    }
    const body = JSON.parse(String(init?.body)) as {
      tools?: unknown[];
      messages: Array<{ role: string; content: unknown }>;
    };
    const text = JSON.stringify(body.messages);
    const kind: keyof typeof calls = text.includes("Kamu tahap awal SiPasti")
      ? "understanding"
      : body.tools
        ? "research"
        : text.includes("FOLLOW-UP QUESTION")
          ? "followUp"
          : "synthesis";
    calls[kind] += 1;
    prompts[kind] = text;

    const reply =
      kind === "understanding"
        ? options.understanding
        : kind === "research"
          ? "Catatan riset."
          : kind === "followUp"
            ? (options.followUp ?? "Jawaban lanjutan.")
            : (options.verdict ?? VERDICT_JSON);
    if (typeof reply !== "string") {
      return Response.json({ error: { message: "stub failure" } }, { status: reply.status });
    }
    return Response.json({
      id: "stub",
      created: 0,
      model: "stub",
      choices: [
        { index: 0, message: { role: "assistant", content: reply }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  });

  return { calls, prompts };
}
