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
  verdict_label: "Tergantung laptopmu",
  headline: "Cocok dengan catatan",
  summary: "Produk ini bisa dipakai, tapi ada beberapa hal yang perlu kamu perhatikan dulu.",
  reasons: [],
  evidence: [],
  alternatives: [],
  suggestions: ["Bisa buat dua perangkat?", "Bisa buat dua perangkat?", "Garansinya?"],
});

/** One scripted model turn: plain text, or the tools it calls. */
export type StubTurn = string | { tools: Array<{ name: string; input: Record<string, unknown> }> };

export function replyJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    still_to_do: null,
    new_facts: null,
    answer: "Jawaban lanjutan.",
    new_verdict: null,
    alternatives: [],
    suggestions: [],
    ...overrides,
  });
}

function toMessage(turn: StubTurn) {
  if (typeof turn === "string") return { role: "assistant", content: turn };
  return {
    role: "assistant",
    content: null,
    tool_calls: turn.tools.map((t, i) => ({
      id: `call_${i}_${Math.random()}`,
      type: "function",
      function: { name: t.name, arguments: JSON.stringify(t.input) },
    })),
  };
}

function chatReply(reply: StubTurn): Response {
  return Response.json({
    id: "stub",
    created: 0,
    model: "stub",
    choices: [
      {
        index: 0,
        message: toMessage(reply),
        finish_reason: typeof reply === "string" ? "stop" : "tool_calls",
      },
    ],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });
}

/**
 * Unless the test decides `product_in_message` itself, the stub takes the first line of the product
 * text as the name, as the real model does for plain product text.
 */
function withProductName<T>(reply: T, messages: Array<{ content: unknown }>): T | string {
  if (typeof reply !== "string" || !reply.startsWith("{") || reply.includes("product_in_message")) {
    return reply;
  }
  const prompt = messages.map((m) => JSON.stringify(m.content)).join("");
  const name = prompt.match(/TEKS PRODUK: (.*?)(?: Rp|\. |\\)/)?.[1] ?? null;
  return JSON.stringify({ ...JSON.parse(reply), product_in_message: name });
}

/**
 * Replaces fetch with an OpenAI-compatible stub. `followUp` turns are played in order and the last
 * one repeats. Requests to other hosts go to `web`, or fail the test.
 */
export function stubLlm(options: {
  understanding?: string | { status: number };
  verdict?: { status: number };
  /** What the vision model reads from an attached photo. */
  vision?: Record<string, unknown>;
  followUp?: StubTurn | StubTurn[];
  web?: (url: string, body: Record<string, unknown>) => Response | Promise<Response>;
}) {
  const followUpTurns = [options.followUp ?? replyJson()].flat();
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
      if (options.web) return options.web(url, JSON.parse(String(init?.body ?? "{}")));
      throw new Error(`Unexpected network call in test: ${url}`);
    }
    const body = JSON.parse(String(init?.body)) as {
      tools?: unknown[];
      messages: Array<{ role: string; content: unknown }>;
    };
    const text = JSON.stringify(body.messages);
    if (text.includes("SiPasti Vision")) {
      return chatReply(JSON.stringify({ summary: "", specs: {}, ...options.vision }));
    }
    const kind: keyof typeof calls = text.includes("Kamu tahap awal SiPasti")
      ? "understanding"
      : text.includes("Kamu sedang melanjutkan obrolan")
        ? "followUp"
        : body.tools
          ? "research"
          : "synthesis";
    calls[kind] += 1;
    prompts[kind] = text;

    const reply =
      kind === "understanding"
        ? withProductName(options.understanding ?? understandingJson(), body.messages)
        : kind === "research"
          ? "Catatan riset."
          : kind === "followUp"
            ? followUpTurns[Math.min(calls.followUp, followUpTurns.length) - 1]
            : (options.verdict ?? VERDICT_JSON);
    if (typeof reply !== "string" && "status" in reply) {
      return Response.json({ error: { message: "stub failure" } }, { status: reply.status });
    }
    return chatReply(reply);
  });

  return { calls, prompts };
}
