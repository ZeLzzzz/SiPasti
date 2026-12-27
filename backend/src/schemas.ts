import { z } from "zod";

export const UserProfileSchema = z.object({
  height_cm: z.number().positive().max(260).nullable().optional(),
  weight_kg: z.number().positive().max(350).nullable().optional(),
  budget_idr: z.number().int().nonnegative().nullable().optional(),
  devices: z.array(z.string()).default([]),
  notes: z.string().nullable().optional(),
});

export const ConversationMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string(),
});

export const ProductPreviewSchema = z.object({
  title: z.string(),
  price_idr: z.number().int().nullable().optional().default(null),
  marketplace: z.string(),
  rating: z.number().nullable().optional().default(null),
  review_count: z.number().int().nullable().optional().default(null),
  url: z.string().nullable().optional().default(null),
  image_url: z.string().nullable().optional().default(null),
  shop: z.string().nullable().optional(),
  /** How many people gave stars. Not the number of written reviews. */
  rating_count: z.number().int().nullable().optional(),
  /** The variant `price_idr` belongs to. */
  variant: z.string().nullable().optional(),
  /** Set when the price depends on the variant. */
  price_min_idr: z.number().int().nullable().optional(),
  price_max_idr: z.number().int().nullable().optional(),
  variants: z
    .array(z.object({ name: z.string(), price_idr: z.number().int().nullable() }))
    .optional(),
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

export const PreviewResponseSchema = ProductPreviewSchema.extend({
  title: z.string().nullable(),
  name_found: z.boolean(),
  /** `gone`: the shop says the product does not exist. `no_link`: nothing to open. */
  page_status: z.enum(["read", "unreadable", "gone", "no_link"]),
});

export const AnalyzeRequestSchema = z
  .object({
    session_id: z.string().trim().min(1).nullable().optional(),
    url: z.string().nullable().optional(),
    raw_text: z.string().nullable().optional(),
    profile: UserProfileSchema.nullable().optional(),
    question: z.string().nullable().optional(),
    image_base64: z.string().nullable().optional(),
    conversation: z.array(ConversationMessageSchema).optional().default([]),
    /** A second product to compare the first with. Only used in the first message. */
    compare_with: PreviewRequestSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    const hasSession = Boolean(data.session_id && data.session_id.trim().length > 0);
    const hasUrl = Boolean(data.url && data.url.trim().length > 0);
    const hasText = Boolean(data.raw_text && data.raw_text.trim().length > 0);
    const hasImage = Boolean(data.image_base64 && data.image_base64.trim().length > 0);
    const hasQuestion = Boolean(data.question && data.question.trim().length > 0);

    if (hasSession) {
      if (!hasQuestion && !hasText && !hasImage && !hasUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "When 'session_id' is provided, at least one of 'question', 'raw_text', 'image_base64', or 'url' must be provided.",
          path: ["question"],
        });
      }
      return;
    }

    if (!hasUrl && !hasText && !hasImage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one of 'url', 'raw_text', or 'image_base64' must be provided.",
        path: ["url"],
      });
    }
  });

export const AlternativeProductSchema = z.object({
  title: z.string(),
  price_idr: z.number().int().nullable().optional().default(null),
  reason: z.string(),
  url: z.string().nullable().optional().default(null),
  marketplace: z.string(),
  image_url: z.string().nullable().optional().default(null),
});

export const AnalyzeResponseSchema = z.object({
  session_id: z.string().nullable().optional().default(null),
  status: z.enum(["complete", "needs_clarification"]).optional().default("complete"),
  is_follow_up: z.boolean().optional().default(false),
  answer: z.string().nullable().optional().default(null),
  clarification_question: z.string().nullable().optional().default(null),
  missing_fields: z.array(z.string()).optional().default([]),
  verdict: z.enum(["green", "yellow", "red"]),
  verdict_label: z.string().nullable().optional().default(null),
  verdict_changed: z.boolean().optional().default(false),
  headline: z.string(),
  summary: z.string(),
  reasons: z.array(z.string()),
  evidence: z.array(z.string()),
  product: ProductPreviewSchema,
  /** The product from `compare_with`, for the whole session. */
  compared_product: ProductPreviewSchema.nullable().optional().default(null),
  alternatives: z.array(AlternativeProductSchema),
  suggestions: z.array(z.string()).optional().default([]),
  reviews_checked: z.boolean().optional().default(false),
  analysis_mode: z.enum(["live", "mock"]),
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
  apify_configured: z.boolean(),
  brightdata_configured: z.boolean(),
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
});

export type UserProfile = z.infer<typeof UserProfileSchema>;
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
export type PreviewRequest = z.infer<typeof PreviewRequestSchema>;
export type PreviewResponse = z.infer<typeof PreviewResponseSchema>;
export type ProductPreview = z.infer<typeof ProductPreviewSchema>;
export type AlternativeProduct = z.infer<typeof AlternativeProductSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type IdentifyDeviceResponse = z.infer<typeof IdentifyDeviceResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
