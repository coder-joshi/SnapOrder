import { z } from "zod";

export const VariantSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  unit: z.string().min(1),
  price: z.number().positive(),
  inStock: z.boolean().optional(),
});

export type Variant = z.infer<typeof VariantSchema>;

export const ProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string()),
  category: z.string().min(1),
  variants: z.array(VariantSchema).min(1),
});

export type Product = z.infer<typeof ProductSchema>;

export const CatalogSchema = z.array(ProductSchema);

export type Catalog = z.infer<typeof CatalogSchema>;

export const LineStatusSchema = z.enum([
  "MATCHED",
  "NEEDS_CLARIFICATION",
  "NOT_ON_LIST",
  "EDITED",
]);

export type LineStatus = z.infer<typeof LineStatusSchema>;

export const ReasonCodeSchema = z.enum([
  "LOW_MATCH_SCORE",
  "AMBIGUOUS_TOP2",
  "MISSING_SIZE",
  "MISSING_QTY",
  "UNREADABLE_TEXT",
  "SIZE_NOT_AVAILABLE",
  "NOT_IN_CATALOG",
  "USER_EDITED",
]);

export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

const ConfidenceScoreSchema = z.number().min(0).max(1);

export const ParsedLineSchema = z.object({
  lineId: z.string().min(1),
  rawText: z.string(),
  productPhrase: z.string(),
  sizePhrase: z.string().nullable(),
  qty: z.number().positive().nullable(),
  unitPhrase: z.string().nullable(),
  extractionConfidence: ConfidenceScoreSchema,
});

export type ParsedLine = z.infer<typeof ParsedLineSchema>;

export const CandidateSchema = z.object({
  productId: z.string().min(1),
  score: ConfidenceScoreSchema,
});

export type Candidate = z.infer<typeof CandidateSchema>;

export const ResolvedLineSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  qty: z.number().positive(),
  unitPrice: z.number().positive(),
  lineTotal: z.number().nonnegative(),
});

export type ResolvedLine = z.infer<typeof ResolvedLineSchema>;

export const LineConfidenceSchema = z.object({
  extraction: ConfidenceScoreSchema,
  match: ConfidenceScoreSchema,
  overall: ConfidenceScoreSchema,
});

export type LineConfidence = z.infer<typeof LineConfidenceSchema>;

export const ClarificationOptionSchema = z.object({
  label: z.string().min(1),
  productId: z.string().min(1).optional(),
  variantId: z.string().min(1).optional(),
});

export type ClarificationOption = z.infer<typeof ClarificationOptionSchema>;

export const ClarificationSchema = z.object({
  question: z.string().min(1),
  options: z.array(ClarificationOptionSchema),
});

export type Clarification = z.infer<typeof ClarificationSchema>;

export const LineSourceSchema = z.enum(["AUTO", "USER"]);

export type LineSource = z.infer<typeof LineSourceSchema>;

export const OrderLineSchema = z.object({
  lineId: z.string().min(1),
  rawText: z.string(),
  parsed: ParsedLineSchema,
  candidates: z.array(CandidateSchema),
  resolved: ResolvedLineSchema.nullable(),
  confidence: LineConfidenceSchema,
  status: LineStatusSchema,
  reasons: z.array(ReasonCodeSchema),
  clarification: ClarificationSchema.nullable(),
  source: LineSourceSchema,
});

export type OrderLine = z.infer<typeof OrderLineSchema>;

export const OrderSummarySchema = z.object({
  matched: z.number().int().nonnegative(),
  needsClarification: z.number().int().nonnegative(),
  notOnList: z.number().int().nonnegative(),
  edited: z.number().int().nonnegative(),
  totalLines: z.number().int().nonnegative(),
});

export type OrderSummary = z.infer<typeof OrderSummarySchema>;

export const OrderStateSchema = z.enum(["DRAFT", "CONFIRMED"]);

export type OrderState = z.infer<typeof OrderStateSchema>;

export const ConfirmationSourceSchema = z.enum(["AUTO", "USER"]);

export type ConfirmationSource = z.infer<typeof ConfirmationSourceSchema>;

export const OrderSchema = z.object({
  orderId: z.string().min(1),
  imageRef: z.string().min(1),
  lines: z.array(OrderLineSchema),
  total: z.number().nonnegative(),
  summary: OrderSummarySchema,
  state: OrderStateSchema,
  confirmationSource: ConfirmationSourceSchema.optional(),
});

export type Order = z.infer<typeof OrderSchema>;
