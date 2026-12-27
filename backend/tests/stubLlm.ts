import { vi } from "vitest";

export const STUB_LLM_ENV = {
  LLM_PROVIDER: "openrouter",
  OPENROUTER_API_KEY: "dummy-openrouter-key-for-test",
  OPENROUTER_BASE_URL: "http://llm.stub/v1",
};

/** One scripted model step: text, or text and the tools it calls. */
export type StubStep = string | { text?: string; tools: Array<{ name: string; input: Record<string, unknown> }> };

interface SentMessage {
  role: string;
  content: unknown;
  tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
}
export interface SentRequest {
  messages: SentMessage[];
  tool_choice?: unknown;
}

function streamed(step: StubStep, cutOff: boolean): Response {
  const { text = "", tools = [] } = typeof step === "string" ? { text: step } : step;
  const chunk = (delta: unknown, finish: string | null = null) =>
    `data: ${JSON.stringify({ id: "stub", created: 0, model: "stub", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  // Small pieces, so that lines for the app arrive broken up, as they really do.
  const parts = (text.match(/[\s\S]{1,3}/g) ?? []).map((content) => chunk({ content }));
  tools.forEach((t, index) =>
    parts.push(
      chunk({
        tool_calls: [
          { index, id: `call_${index}_${Math.random()}`, type: "function", function: { name: t.name, arguments: JSON.stringify(t.input) } },
        ],
      }),
    ),
  );
  if (!cutOff) {
    parts.push(chunk({}, tools.length > 0 ? "tool_calls" : "stop"));
    parts.push(`data: ${JSON.stringify({ id: "stub", choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } })}\n\n`);
    parts.push("data: [DONE]\n\n");
  }
  const body = new ReadableStream({
    pull(controller) {
      const part = parts.shift();
      if (part != null) controller.enqueue(new TextEncoder().encode(part));
      else if (cutOff) controller.error(new Error("connection lost"));
      else controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

/**
 * Replaces fetch with an OpenAI-compatible streaming stub that plays `steps` in order; the last one
 * repeats. Requests to other hosts go to `web`, or fail the test.
 */
export function stubLlm(options: {
  steps?: StubStep[];
  /** The stream of the last step breaks before it ends. */
  cutOff?: boolean;
  web?: (url: string) => Response | Promise<Response>;
}) {
  const steps = options.steps ?? ["Oke."];
  const requests: SentRequest[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith(STUB_LLM_ENV.OPENROUTER_BASE_URL)) {
      requests.push(JSON.parse(String(init?.body)));
      const at = Math.min(requests.length, steps.length) - 1;
      return streamed(steps[at], Boolean(options.cutOff) && at === steps.length - 1);
    }
    if (options.web) return options.web(url);
    throw new Error(`Unexpected network call in test: ${url}`);
  });
  /** What the tools answered in the last request to the model. */
  const toolResults = () =>
    (requests.at(-1)?.messages ?? []).filter((m) => m.role === "tool").map((m) => String(m.content));
  return { requests, toolResults };
}
