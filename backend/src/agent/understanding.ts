import { generateText, type LanguageModel } from "ai";
import { z } from "zod";
import type { ConversationMessage, UserProfile } from "../schemas.js";
import { extractJsonObject } from "./modelOutput.js";

const UNDERSTANDING_TIMEOUT_MS = 8_000;

/** Reserved for the blocked-page flow, which treats the next reply as the product title. */
export const PRODUCT_NAME_FIELD = "product_name_or_screenshot";

/** What the model writes for a product nothing has named yet. */
export const UNKNOWN_PRODUCT = "belum diketahui";

const UnderstandingSchema = z.object({
  product: z.string().trim().min(2),
  product_kind: z.string().trim().min(2),
  product_in_message: z.string().trim().min(4).nullable().catch(null).default(null),
  price_seen: z.number().int().positive().nullable().catch(null).default(null),
  intent: z.enum(["fit", "compare", "worth_it", "find_cheaper", "other"]),
  other_products: z
    .array(
      z.object({
        mentioned: z.string().trim().min(1),
        likely_name: z.string().trim().min(1),
        is_guess: z.boolean(),
      }),
    )
    .max(3),
  budget_idr: z.number().int().positive().nullable(),
  user_side: z
    .array(
      z.object({
        kind: z.enum(["item", "person"]),
        thing: z.string().trim().min(1),
        detail: z.string().trim().nullable(),
      }),
    )
    .max(6),
  clarification: z
    .object({
      question: z.string().trim().min(10).max(500),
      missing_fields: z.array(z.string().trim().min(1)).min(1).max(5),
    })
    .nullable(),
});

export type RequestUnderstanding = z.infer<typeof UnderstandingSchema>;

export interface UnderstandingInput {
  productTitle: string | null;
  productText: string | null;
  question: string | null;
  /** Product the user attached to compare with, when its name is known. */
  comparedTitle?: string | null;
  profile: UserProfile;
  conversation: ConversationMessage[];
  image: { summary: string; device_name: string | null; specs: Record<string, string> } | null;
  allowClarification: boolean;
}

const SYSTEM_PROMPT =
  "Kamu tahap awal SiPasti, asisten yang membantu orang Indonesia memutuskan jadi beli suatu produk atau tidak. Pahami produk dan maksud user. Balas HANYA satu objek JSON valid.";

function buildPrompt(input: UnderstandingInput): string {
  return [
    "Isi JSON dengan urutan field ini:",
    '{"product": "merek dan model singkat produk ini",',
    '"product_kind": "jenis barangnya, 1-3 kata, istilah yang umum dipakai untuk mencari di web",',
    '"product_in_message": "nama barang yang mau dicek, disalin selengkap yang tertulis di TEKS PRODUK atau pesan user, tanpa harga" | null hanya kalau namanya tidak tertulis di sana,',
    '"price_seen": harga barang itu yang tertulis di TEKS PRODUK atau pesan user, sebagai angka: harga akhirnya, bukan besar potongan, ongkir, atau budget | null,',
    '"intent": "fit" (cocok/muat buat user) | "compare" (pilih A atau B) | "worth_it" (bagus/layak dibeli) | "find_cheaper" | "other",',
    '"other_products": [{"mentioned": "persis tulisan user", "likely_name": "merek dan model yang dimaksud", "is_guess": boolean}],',
    '"budget_idr": number | null,',
    '"user_side": [{"kind": "item" (barang milik user) | "person" (tubuh/kondisi user), "thing": "hal di sisi user yang harus cocok dengan produk ini, 1-2 kata saja", "detail": "merek, tipe, ukuran, atau angka apa pun yang SUDAH disebut" | null}],',
    '"clarification": {"question": string, "missing_fields": ["snake_case"]} | null}',
    "",
    "Aturan:",
    `- product_in_message: tetap diisi walaupun product sudah diisi. Merek dan tipe, atau jenis barangnya kalau tidak bermerek. Kalimat promo, ajakan membuka toko, sebutan seperti 'barang ini', dan keterangan soal foto bukan nama barang. Barang milik user dan pembanding juga bukan. Jangan menebak dari harga atau link. Kalau null dan PRODUK juga belum diketahui, isi product dan product_kind dengan '${UNKNOWN_PRODUCT}' dan clarification null.`,
    "- other_products: hanya produk lain yang disebut user sebagai pembanding, bukan barang miliknya. Kalau kamu tidak yakin merek/model itu ada persis seperti yang ditulis, is_guess true dan isi likely_name dengan produk nyata sejenis yang ejaannya paling dekat: ubah sesedikit mungkin huruf, dan pertahankan nomor serta nama seri yang ditulis user.",
    "- budget_idr: hanya batas uang yang disebut user, bukan harga produk.",
    "- user_side: isi hanya kalau user bertanya kecocokan untuk dirinya atau barangnya; selain itu []. Ambil detail dari pertanyaan, profil, percakapan, dan foto. detail null hanya kalau sama sekali belum ada keterangan; satu keterangan saja (ukuran, kapasitas, atau tipe) sudah dihitung ada.",
    "- clarification: isi HANYA kalau ada user_side dengan detail null dan jawabannya bisa membalik hasil cocok menjadi tidak cocok. Kalau semua detail sudah terisi, null: jangan minta detail lebih jauh.",
    "- Perbandingan dan pertanyaan bagus/layak dibeli: clarification null, langsung dianalisis. Tugas atau kegunaan yang sudah disebut user juga sudah cukup.",
    "- Informasi soal produknya sendiri tidak ditanyakan ke user; itu akan dicari sendiri.",
    "- question: satu pertanyaan singkat, bahasa Indonesia santai (aku/kamu), khusus untuk produk ini, hanya tentang user_side yang detail-nya null, dengan alasannya. Tanyakan hal yang gampang dijawab orang awam: untuk barang, merek dan tipenya, bukan angka teknis seperti daya. Kalau barangnya kendaraan, selalu minta merek, tipe, DAN tahunnya. Awali dengan gaya seperti \"Biar aku bisa cek pasnya, ...\"",
    "- missing_fields: satu entri untuk tiap hal yang ditanyakan di question.",
    ...(input.allowClarification
      ? []
      : ["- User sudah pernah ditanya. clarification WAJIB null."]),
    "",
    `PRODUK: ${input.productTitle ?? `(${UNKNOWN_PRODUCT})`}`,
    input.productText ? `TEKS PRODUK: ${input.productText.slice(0, 1200)}` : "",
    input.comparedTitle
      ? `PEMBANDING YANG DILAMPIRKAN USER: ${input.comparedTitle} (masukkan ke other_products dengan merek dan model singkatnya, is_guess false; intent "compare")`
      : "",
    `PERTANYAAN USER: ${input.question?.trim() || "(tidak ada)"}`,
    `PROFIL USER: ${JSON.stringify(input.profile)}`,
    input.conversation.length > 0
      ? `PERCAKAPAN:\n${input.conversation
          .slice(-8)
          .map((m) => `${m.role === "user" ? "User" : "SiPasti"}: ${m.content.slice(0, 600)}`)
          .join("\n")}`
      : "",
    input.image ? `ISI FOTO: ${JSON.stringify(input.image)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** While a clarification is open: does this message drop the product and ask to check its own link? */
export async function wantsNewCheck(
  productTitle: string,
  askedQuestion: string,
  message: string,
  model: LanguageModel,
): Promise<boolean> {
  try {
    const result = await generateText({
      model,
      system: 'Balas HANYA {"new_check": true} atau {"new_check": false}.',
      prompt: `User sedang mengecek "${productTitle}" dan ditanya: "${askedQuestion}". Balasannya berisi link: "${message}". true hanya kalau user ingin meninggalkan produk itu dan mengecek produk di link ini. false kalau link itu menjelaskan barang miliknya, pembanding, atau tidak jelas.`,
      temperature: 0,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(UNDERSTANDING_TIMEOUT_MS),
    });
    return z.object({ new_check: z.boolean() }).parse(extractJsonObject(result.text)).new_check;
  } catch (error) {
    console.warn(`[SiPasti] New-check decision failed, keeping the product: ${String(error).slice(0, 200)}`);
    return false;
  }
}

/**
 * The one model call that decides what the product is, what the user wants, and whether to ask
 * something first. Returns null when the call fails or its output is invalid: the analysis then
 * continues without a clarification.
 */
export async function understandRequest(
  input: UnderstandingInput,
  model: LanguageModel,
): Promise<RequestUnderstanding | null> {
  const started = Date.now();
  try {
    const result = await generateText({
      model,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildPrompt(input) }],
      temperature: 0,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(UNDERSTANDING_TIMEOUT_MS),
    });
    const parsed = UnderstandingSchema.parse(extractJsonObject(result.text));
    console.info(
      `[SiPasti] Understanding ok (intent=${parsed.intent}, clarify=${parsed.clarification != null}, ms=${Date.now() - started})`,
    );

    const missingFields =
      parsed.clarification?.missing_fields.filter((f) => f !== PRODUCT_NAME_FIELD) ?? [];
    const mayAsk =
      input.allowClarification &&
      parsed.intent !== "compare" &&
      parsed.user_side.some((s) => !s.detail) &&
      missingFields.length > 0;
    return {
      ...parsed,
      clarification:
        parsed.clarification && mayAsk
          ? { question: parsed.clarification.question, missing_fields: missingFields }
          : null,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(
      `[SiPasti] Understanding failed after ${Date.now() - started}ms (${msg.replace(/\s+/g, " ").slice(0, 300)}); continuing without clarification.`,
    );
    return null;
  }
}
