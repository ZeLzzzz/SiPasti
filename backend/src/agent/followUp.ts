import { generateText, stepCountIs, tool, type LanguageModel, type ModelMessage } from "ai";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { ResearchLookup, SessionRecord } from "../db/sessionStore.js";
import type { AlternativeProduct, UserProfile } from "../schemas.js";
import { extractUrls } from "../services/webData.js";
import { extractJsonObject, stripThinkingTags } from "./modelOutput.js";
import {
  ALTERNATIVES_SPEC,
  ANSWER_STYLE,
  SEARCH_UNAVAILABLE_NOTE,
  SUGGESTIONS_SPEC,
  MAX_DESCRIPTION_CHARS,
  VERDICT_SPEC,
  asData,
  cleanSuggestions,
  createResearchTools,
  pickAlternatives,
  type ProgressCallback,
  type ResearchState,
} from "./research.js";

export const FOLLOW_UP_LIMITS = {
  toolSteps: 4,
  /** No new results after this; the rest of the time is for writing the answer. */
  researchMs: 16_000,
  totalMs: 25_000,
};

/** Time one more reply needs. */
const REVIEW_MS = 6_000;

export interface NewVerdict {
  verdict: "green" | "yellow" | "red";
  label: string | null;
  headline: string;
  reasons: string[];
}

export type FollowUpResult =
  | {
      kind: "answer";
      answer: string;
      suggestions: string[];
      alternatives: AlternativeProduct[];
      newVerdict: NewVerdict | null;
      profile: UserProfile;
      lookups: ResearchLookup[];
    }
  | {
      kind: "new_check";
      url: string | null;
      productText: string | null;
      question: string | null;
      profile: UserProfile;
    };

const NewVerdictSchema = z.object({
  verdict: z.enum(["green", "yellow", "red"]),
  label: z.string().trim().max(40).nullable().catch(null).default(null),
  headline: z.string().trim().min(5),
  reasons: z.array(z.string().trim().min(1)).catch([]).default([]),
});

const FactsSchema = z.object({
  budget_idr: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .describe("Budget baru dalam rupiah; 0 kalau user bilang tidak ada batas"),
  items: z
    .array(z.string().trim().min(1))
    .nullish()
    .describe("Daftar LENGKAP barang user yang berlaku sekarang; yang diralat diganti"),
  height_cm: z.number().positive().max(260).nullish(),
  weight_kg: z.number().positive().max(350).nullish(),
  purpose: z.string().trim().nullish().describe("Tujuan atau kebiasaan pemakaian"),
});
type Facts = z.infer<typeof FactsSchema>;

const ReplySchema = z.object({
  still_to_do: z.string().trim().nullable().catch(null).default(null),
  new_facts: FactsSchema.nullable().catch(null).default(null),
  new_info: z
    .object({ fact: z.string(), settles: z.boolean() })
    .nullable()
    .catch(null)
    .default(null),
  answer: z.string().trim().min(1),
  new_verdict: NewVerdictSchema.nullable().catch(null).default(null),
  alternatives: z.unknown(),
  suggestions: z.unknown(),
});

const SYSTEM_PROMPT = `${ANSWER_STYLE}

Kamu sedang melanjutkan obrolan tentang satu PRODUK yang sudah kamu nilai. Tentukan sendiri apa yang dibutuhkan pesan terbaru:
- Kalau konteks sudah cukup, atau user cuma basa-basi, langsung jawab tanpa tool.
- Kalau jawabannya butuh fakta yang belum ada, cari sekarang, jangan cuma bilang datanya tidak ada atau menyuruh user mencari sendiri. Satu atau dua pencarian yang tajam biasanya cukup; panggil beberapa tool sekaligus kalau tidak saling bergantung. Berhenti begitu bisa menjawab.
- Kalau user memberi atau meralat fakta tentang dirinya (budget, barang, ukuran, tujuan), panggil update_user_facts dulu, lalu pikir ulang apakah hasil cek dan alternatifnya masih benar.
- Cari produk lain hanya kalau user meminta pilihan atau budgetnya berubah saat kalian sedang membahas pilihan.
- Kalau user mengirim link atau menyebut produk lain, anggap itu pembanding untuk PRODUK: baca atau cari, lalu bandingkan. Panggil start_new_check hanya kalau user jelas ingin meninggalkan PRODUK dan mengecek barang lain itu sendiri.

Setelah JSON di bawah terkirim, giliranmu selesai dan kamu tidak bisa mencari lagi. Jadi jangan pernah menulis akan mencarikan sesuatu: cari sekarang, lalu jawab dengan hasilnya.

Setelah selesai, balas HANYA satu objek JSON:
{"still_to_do": "fakta yang menentukan jawaban ini, atau pencarian yang diminta user, yang belum kamu cari; termasuk yang mau kamu sebut 'tidak ada datanya' padahal belum dicari" | null kalau tidak ada atau pencariannya sudah gagal,
"new_facts": null, atau fakta user dari pesan terbaru yang belum disimpan lewat update_user_facts, dengan field yang sama,
"new_info": null, atau kalau user memberi petunjuk soal hal yang tadinya belum pasti: {"fact": "petunjuknya", "settles": true hanya kalau petunjuk itu mustahil muncul di kemungkinan yang lain; false kalau sama saja di semua kemungkinan (berarti hasilnya tetap belum pasti)},
"alternatives": ${ALTERNATIVES_SPEC} untuk SETIAP barang dari search_alternatives atau ALTERNATIF TERSIMPAN yang kamu sarankan di answer, karena dari sini user mendapat link-nya; [] kalau tidak menyarankan barang lain. Yang solves-nya false jangan disarankan di answer,
"answer": "balasan untuk user, sepanjang yang perlu saja (biasanya 1-4 kalimat). Jawabannya di kalimat pertama; kalau ditanya pilih mana, pilih dan bilang untuk siapa. Kalau hasil cek berubah, bilang apa yang berubah dan kenapa",
"new_verdict": null kalau kesimpulan HASIL CEK masih tepat. Isi kalau info baru mengubahnya, atau kalau judulnya menyebut barang yang sudah diganti user: {"verdict": ${VERDICT_SPEC}, "label": "2-4 kata", "headline": "1 kalimat, maksimal 15 kata", "reasons": ["hanya yang penting, boleh kosong"]},
${SUGGESTIONS_SPEC}}`;

function buildContext(
  session: SessionRecord,
  profile: UserProfile,
  message: string,
  photo: unknown,
): string {
  const history = session.messages
    .slice(-14)
    .map((m) => `${m.role === "user" ? "User" : "SiPasti"}: ${m.content.slice(0, 900)}`)
    .join("\n");
  return [
    asData("PRODUK", {
      ...session.locked_product,
      deskripsi: session.product_specs.description.slice(0, MAX_DESCRIPTION_CHARS),
    }),
    session.research_notes.compared_product
      ? asData(
          "PRODUK KEDUA (dilampirkan user bersama PRODUK; rinciannya ada di temuan)",
          session.research_notes.compared_product,
        )
      : "",
    `HASIL CEK SEBELUMNYA: ${JSON.stringify(session.verdict)}`,
    asData("TEMUAN TERSIMPAN", session.research_notes.spec_lookups),
    asData("ALTERNATIF TERSIMPAN", session.alternatives.map(({ image_url: _image, ...alt }) => alt)),
    session.research_notes.vision_summary
      ? asData("FOTO SEBELUMNYA", session.research_notes.vision_summary)
      : "",
    `USER: ${JSON.stringify(profile)}`,
    photo ? asData("FOTO BARU DARI USER", photo) : "",
    `OBROLAN:\n${history}`,
    `PESAN TERBARU USER: ${message}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function parseReply(text: string): z.infer<typeof ReplySchema> | null {
  const clean = stripThinkingTags(text);
  try {
    return ReplySchema.parse(extractJsonObject(clean));
  } catch {
    // Plain prose is still a usable answer; broken JSON is not something to show.
    return clean && !clean.includes("{")
      ? {
          still_to_do: null,
          new_facts: null,
          new_info: null,
          answer: clean,
          new_verdict: null,
          alternatives: [],
          suggestions: [],
        }
      : null;
  }
}

export async function runFollowUp(
  input: {
    session: SessionRecord;
    profile: UserProfile;
    message: string;
    photo: unknown;
    model: LanguageModel;
    config: AppConfig;
    limits?: typeof FOLLOW_UP_LIMITS;
  },
  onProgress?: ProgressCallback,
): Promise<FollowUpResult> {
  const { session, message, model, config, limits = FOLLOW_UP_LIMITS } = input;
  const started = Date.now();
  const locked = session.locked_product;
  const profile: UserProfile = { ...input.profile };
  const messageUrls = extractUrls(message);
  // The verdict was based on these. A device that only gained a detail is still the same device.
  const verdictBasisChanged = () =>
    session.profile.devices.some(
      (old) => !profile.devices.some((d) => d.toLowerCase().includes(old.toLowerCase())),
    ) ||
    profile.height_cm !== session.profile.height_cm ||
    profile.weight_kg !== session.profile.weight_kg;
  const state: ResearchState = {
    lockedProduct: locked,
    budgetIdr: profile.budget_idr ?? null,
    lookups: [],
    alternatives: [],
    userUrls: [
      ...messageUrls,
      ...session.messages.filter((m) => m.role === "user").flatMap((m) => extractUrls(m.content)),
    ],
    deadline: started + limits.researchMs,
    earlierQueries: session.research_notes.spec_lookups.map((l) => l.query),
    searchUnavailable: false,
    incomplete: false,
  };

  const saveFacts = (facts: Facts) => {
    if (facts.budget_idr != null) {
      profile.budget_idr = facts.budget_idr === 0 ? null : facts.budget_idr;
      state.budgetIdr = profile.budget_idr;
    }
    if (facts.items && facts.items.length > 0) profile.devices = facts.items;
    if (facts.height_cm != null) profile.height_cm = facts.height_cm;
    if (facts.weight_kg != null) profile.weight_kg = facts.weight_kg;
    if (facts.purpose) profile.notes = facts.purpose;
    console.info(`[SiPasti] User facts saved: ${Object.keys(facts).join(",")}`);
  };

  const tools = {
    ...createResearchTools(state, config, onProgress),
    update_user_facts: tool({
      description:
        "Simpan fakta yang baru disebut atau diralat user. Isi hanya yang berubah. Boleh dipanggil bersamaan dengan tool lain.",
      inputSchema: FactsSchema,
      execute: (facts) => {
        saveFacts(facts);
        return { user_sekarang: profile };
      },
    }),
    // No execute: calling it ends the turn and hands over to a fresh analysis.
    start_new_check: tool({
      description:
        "Tinggalkan PRODUK dan mulai cek baru untuk barang lain. Hanya kalau user jelas memintanya.",
      inputSchema: z.object({
        product: z.string().trim().min(2).describe("Link atau nama barang baru, persis dari pesan user"),
        question: z
          .string()
          .trim()
          .nullish()
          .describe("Yang ingin user ketahui soal barang baru itu, kalau disebut"),
      }),
    }),
  };

  await onProgress?.({ step: "follow_up", message: "Memahami pertanyaanmu" });

  let messages: ModelMessage[] = [
    { role: "user", content: buildContext(session, profile, message, input.photo) },
  ];
  let stepsLeft = limits.toolSteps;
  let verdictReviewed = false;
  let askedForJson = false;
  let reply: z.infer<typeof ReplySchema> | null = null;
  const abortSignal = AbortSignal.timeout(limits.totalMs);
  try {
    // Runs again only when the reply cannot go out yet: it still promises a search, or it flips
    // the verdict without having checked anything.
    for (;;) {
      const toolSteps = stepsLeft;
      const result = await generateText({
        model,
        system: SYSTEM_PROMPT,
        messages,
        tools,
        temperature: 0.2,
        maxRetries: 1,
        abortSignal,
        stopWhen: stepCountIs(toolSteps + 1),
        prepareStep: ({ stepNumber, messages: soFar }) =>
          stepNumber >= toolSteps || (stepNumber > 0 && Date.now() >= state.deadline)
            ? {
                toolChoice: "none",
                messages: [
                  ...soFar,
                  {
                    role: "user",
                    content:
                      "Waktunya menjawab: jangan cari lagi. Balas objek JSON-nya dengan yang sudah ada, dan sebut kalau ada yang belum ketemu.",
                  },
                ],
              }
            : undefined,
      });

      const newCheck = result.steps
        .flatMap((s) => s.toolCalls)
        .find((c) => c.toolName === "start_new_check" && !c.invalid);
      if (newCheck) {
        const { product, question } = newCheck.input as { product: string; question?: string | null };
        const url = messageUrls[0] ?? null;
        return {
          kind: "new_check",
          url,
          productText: url ? null : product,
          question: question ?? null,
          profile,
        };
      }
      reply = parseReply(result.text);
      if (reply?.new_facts) saveFacts(reply.new_facts);
      const flips =
        reply?.new_verdict != null && reply.new_verdict.verdict !== session.verdict?.verdict;
      const unfoundedFlip =
        flips && (state.lookups.length === 0 || reply?.new_info?.settles === false);
      const staleVerdict = reply?.new_verdict == null && verdictBasisChanged();
      const needsReview = !verdictReviewed && (unfoundedFlip || staleVerdict);
      const todo =
        reply?.still_to_do ??
        (needsReview
          ? `periksa apakah fakta baru dari user benar-benar mengubah hasil cek "${session.verdict?.headline ?? ""}". Cari sumbernya kalau belum ada, termasuk kemungkinan yang membantahnya. Kalau yang tadinya tergantung tetap belum pasti, new_verdict null`
          : null);
      if (needsReview) verdictReviewed = true;
      console.info(
        `[SiPasti] Follow-up done (steps=${result.steps.length}, lookups=${state.lookups.length}, parsed=${reply != null}, todo=${todo ?? "-"}, ms=${Date.now() - started})`,
      );
      stepsLeft -= result.steps.length;
      // What was searched is already paid for, so an unreadable reply is asked for once more.
      if (!reply && !askedForJson && Date.now() - started < limits.totalMs - REVIEW_MS) {
        askedForJson = true;
        stepsLeft = 0;
        messages = [
          ...messages,
          ...result.response.messages,
          { role: "user", content: "Balasanmu belum berupa objek JSON yang valid. Kirim ulang lengkap." },
        ];
        continue;
      }
      if (!todo) break;
      // A verdict review can still be done from what is known, without another search.
      const canSearch = stepsLeft > 0 && Date.now() < state.deadline && !state.searchUnavailable;
      const canReview = needsReview && Date.now() - started < limits.totalMs - REVIEW_MS;
      if (!canSearch && !canReview) break;
      if (!canSearch) stepsLeft = 0;
      messages = [
        ...messages,
        ...result.response.messages,
        {
          role: "user",
          content: `Belum terkirim ke user. Lakukan dulu sekarang dengan tool: ${todo}. Lalu balas objek JSON yang lengkap.`,
        },
      ];
    }
  } catch (error) {
    // Out of time: keep what was found. Anything else is a real failure the client can retry,
    // unless an earlier round already produced a reply.
    if (!abortSignal.aborted && !reply) throw error;
    console.warn(
      `[SiPasti] Follow-up cut off after ${Date.now() - started}ms: ${String(error).slice(0, 200)}`,
    );
  }

  if (!reply) {
    return {
      kind: "answer",
      answer:
        state.lookups.length > 0
          ? "Aku sudah sempat mencari soal ini, tapi belum selesai merangkumnya. Kirim lagi pertanyaannya ya, hasil pencariannya sudah kusimpan."
          : "Maaf, aku belum berhasil menjawab yang ini. Coba kirim lagi ya.",
      suggestions: [],
      alternatives: [],
      newVerdict: null,
      profile,
      lookups: state.lookups,
    };
  }

  const next = reply.new_verdict;
  const flips = next != null && next.verdict !== session.verdict?.verdict;
  // The same colour with nothing new about the user is only a reworded headline, and a clue that
  // fits every possibility cannot decide between them.
  const verdictHolds =
    verdictBasisChanged() ||
    (flips
      ? reply.new_info?.settles !== false
      : profile.budget_idr !== session.profile.budget_idr ||
        profile.notes !== session.profile.notes);
  return {
    kind: "answer",
    answer: state.searchUnavailable ? `${reply.answer} ${SEARCH_UNAVAILABLE_NOTE}` : reply.answer,
    suggestions: cleanSuggestions(reply.suggestions),
    alternatives: pickAlternatives(
      reply.alternatives,
      [...state.alternatives, ...session.alternatives],
      { maxPriceIdr: profile.budget_idr, lockedProduct: locked },
    ),
    newVerdict: next && verdictHolds ? next : null,
    profile,
    lookups: state.lookups,
  };
}
