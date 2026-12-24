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

export const AnalyzeRequestSchema = z
  .object({
    url: z.string().nullable().optional(),
    raw_text: z.string().nullable().optional(),
    profile: UserProfileSchema.nullable().optional(),
    question: z.string().nullable().optional(),
    image_base64: z.string().nullable().optional(),
    conversation: z.array(ConversationMessageSchema).optional().default([]),
  })
  .superRefine((data, ctx) => {
    const hasUrl = Boolean(data.url && data.url.trim().length > 0);
    const hasText = Boolean(data.raw_text && data.raw_text.trim().length > 0);
    const hasImage = Boolean(data.image_base64 && data.image_base64.trim().length > 0);
    if (!hasUrl && !hasText && !hasImage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one of 'url', 'raw_text', or 'image_base64' must be provided.",
        path: ["url"],
      });
    }
  });

export const ProductPreviewSchema = z.object({
  title: z.string(),
  price_idr: z.number().int().nullable().optional().default(null),
  marketplace: z.string(),
  rating: z.number().nullable().optional().default(null),
  review_count: z.number().int().nullable().optional().default(null),
  url: z.string().nullable().optional().default(null),
  image_url: z.string().nullable().optional().default(null),
});

export const AlternativeProductSchema = z.object({
  title: z.string(),
  price_idr: z.number().int().nullable().optional().default(null),
  reason: z.string(),
  url: z.string().nullable().optional().default(null),
  marketplace: z.string(),
});

export const AnalyzeResponseSchema = z.object({
  status: z.enum(["complete", "needs_clarification"]).optional().default("complete"),
  clarification_question: z.string().nullable().optional().default(null),
  missing_fields: z.array(z.string()).optional().default([]),
  verdict: z.enum(["green", "yellow", "red"]),
  headline: z.string(),
  summary: z.string(),
  reasons: z.array(z.string()),
  evidence: z.array(z.string()),
  product: ProductPreviewSchema,
  alternatives: z.array(AlternativeProductSchema),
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
});

export type UserProfile = z.infer<typeof UserProfileSchema>;
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
export type ProductPreview = z.infer<typeof ProductPreviewSchema>;
export type AlternativeProduct = z.infer<typeof AlternativeProductSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type IdentifyDeviceResponse = z.infer<typeof IdentifyDeviceResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
