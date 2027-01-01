import { z } from "zod";

/** A product as its own page shows it. Never filled from model text. */
export const ProductCardSchema = z.object({
  title: z.string(),
  price_idr: z.number().int().nullable(),
  /** Set when the price depends on the variant. */
  price_min_idr: z.number().int().nullable(),
  price_max_idr: z.number().int().nullable(),
  /** The variant `price_idr` belongs to. */
  variant: z.string().nullable(),
  marketplace: z.string(),
  shop: z.string().nullable(),
  rating: z.number().nullable(),
  /** How many people gave stars. Not the number of written reviews. */
  rating_count: z.number().int().nullable(),
  url: z.string(),
  image_url: z.string().nullable(),
});

export const PreviewRequestSchema = z
  .object({
    url: z.string().trim().min(1).nullable().optional(),
    raw_text: z.string().trim().min(1).nullable().optional(),
  })
  .refine((data) => data.url || data.raw_text, {
    message: "At least one of 'url' or 'raw_text' must be provided.",
    path: ["url"],
  });

export const PreviewResponseSchema = ProductCardSchema.extend({
  title: z.string().nullable(),
  marketplace: z.string().nullable(),
  url: z.string().nullable(),
  name_found: z.boolean(),
  /** `gone`: the shop says the product does not exist. `no_link`: nothing to open. */
  page_status: z.enum(["read", "unreadable", "gone", "no_link"]),
});

export const MAX_LINKS = 3;

export const ChatRequestSchema = z
  .object({
    /** From an earlier response; without it a new chat starts. */
    session_id: z.string().trim().min(1).nullish(),
    message: z.string().trim().max(4_000).default(""),
    /** Products attached as cards. Links typed in `message` are read as well. */
    links: z
      .array(z.object({ url: z.string().trim().min(1).max(2_000), text: z.string().trim().max(1_000).nullish() }))
      .max(MAX_LINKS)
      .default([]),
    image_base64: z.string().min(1).nullish(),
  })
  .refine((data) => data.message || data.links.length > 0 || data.image_base64, {
    message: "At least one of 'message', 'links', or 'image_base64' must be provided.",
    path: ["message"],
  });

export const WATCH_DAYS = [7, 14, 30] as const;
export const MAX_TARGET_PRICE_IDR = 2_000_000_000;
export const DEFAULT_CHECK_EVERY_HOURS = 6;
export const DEFAULT_WATCH_DAYS = 14;
export const MAX_ACTIVE_WATCHES = 5;

const WatchDaysSchema = z.union([z.literal(7), z.literal(14), z.literal(30)]);

export const WatchProposalSchema = z.object({
  id: z.string().uuid(),
  type: z.literal("price_watch"),
  product: ProductCardSchema,
  target_price_idr: z.number().int().min(1).max(MAX_TARGET_PRICE_IDR),
  check_every_hours: z.number().int().positive(),
  days: WatchDaysSchema,
  expires_at: z.string().datetime(),
});

export const WatchStatusSchema = z.enum(["active", "reached", "unavailable", "ended"]);

export const WatchSchema = z.object({
  id: z.string().uuid(),
  status: WatchStatusSchema,
  product: ProductCardSchema,
  start_price_idr: z.number().int().positive(),
  target_price_idr: z.number().int().min(1).max(MAX_TARGET_PRICE_IDR),
  last_price_idr: z.number().int().nullable(),
  check_every_hours: z.number().int().positive(),
  approved_at: z.string().datetime(),
  last_checked_at: z.string().datetime().nullable(),
  next_check_at: z.string().datetime().nullable(),
  ends_at: z.string().datetime(),
  reached_at: z.string().datetime().nullable(),
});

export const WatchListResponseSchema = z.object({
  watches: z.array(WatchSchema),
});

export const ApproveWatchRequestSchema = z.object({
  target_price_idr: z.number().int().min(1).max(MAX_TARGET_PRICE_IDR).nullish().transform((v) => v ?? undefined),
  days: WatchDaysSchema.nullish().transform((v) => v ?? undefined),
});

export const ChatResponseSchema = z.object({
  /** Null when the chat could not be stored: it can be read, not continued. */
  session_id: z.string().nullable(),
  /** Light Markdown. */
  answer: z.string(),
  cards: z.array(ProductCardSchema),
  /** Pages that were really opened for this answer, without those of the products in `cards`. */
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  suggestions: z.array(z.string()),
  /** Price watch proposal waiting for user approval, or null. */
  proposal: WatchProposalSchema.nullable(),
});

/** Optional text; empty counts as absent. PostgreSQL text cannot hold NUL. */
const optionalText = (max: number) =>
  z
    .string()
    .transform((text) => text.replaceAll("\0", "").trim())
    .pipe(z.string().max(max))
    .nullish()
    .transform((text) => text || null);

export const FeedbackRequestSchema = z
  .object({
    /** Made by the app; the same id again replaces the earlier feedback. */
    id: z.string().uuid(),
    kind: z.enum(["answer", "general"]),
    /** `none` takes a thumb back. */
    rating: z.enum(["up", "down", "none"]).nullish().transform((rating) => rating ?? null),
    comment: optionalText(2_000),
    session_id: optionalText(200),
    question: optionalText(4_000),
    answer: optionalText(20_000),
  })
  .superRefine(({ kind, rating, comment }, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (kind === "answer" && !rating) issue("rating", "'rating' is required when 'kind' is 'answer'.");
    if (kind === "general" && rating) issue("rating", "'rating' must be left out when 'kind' is 'general'.");
    if (kind === "general" && !comment) issue("comment", "'comment' is required when 'kind' is 'general'.");
  });

export const IdentifyDeviceResponseSchema = z.object({
  device_name: z.string(),
  category: z.string(),
  specs: z.record(z.string(), z.string()),
  analysis_mode: z.enum(["live", "mock"]),
});

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  database_configured: z.boolean(),
  database_ok: z.boolean(),
  api_key_required: z.boolean(),
  rate_limit_max_requests: z.number().int().positive(),
  tavily_configured: z.boolean(),
  llm_configured: z.boolean(),
  llm_provider: z.enum(["gemini", "openai", "openrouter", "arnict"]),
  llm_model: z.string(),
  vision_model: z.string(),
  analysis_mode: z.enum(["live", "mock"]),
  search_usage: z
    .object({
      month: z.string(),
      credits: z.number(),
      searches: z.number().int(),
      pages: z.number().int(),
      cache_hits: z.number().int(),
    })
    .nullable(),
  search_paused: z.boolean(),
  daily_questions: z
    .object({
      used: z.number().int().nonnegative(),
      limit: z.number().int().positive(),
      limit_per_network: z.number().int().positive(),
    })
    .nullable(),
});

export type ProductCard = z.infer<typeof ProductCardSchema>;
export type WatchProposal = z.infer<typeof WatchProposalSchema>;
export type WatchStatus = z.infer<typeof WatchStatusSchema>;
export type Watch = z.infer<typeof WatchSchema>;
export type WatchListResponse = z.infer<typeof WatchListResponseSchema>;
export type ApproveWatchRequest = z.infer<typeof ApproveWatchRequestSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
export type FeedbackRequest = z.infer<typeof FeedbackRequestSchema>;
export type PreviewRequest = z.infer<typeof PreviewRequestSchema>;
export type PreviewResponse = z.infer<typeof PreviewResponseSchema>;
export type IdentifyDeviceResponse = z.infer<typeof IdentifyDeviceResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
