import {
  OrderLineSchema,
  type Candidate,
  type Catalog,
  type ClarificationOption,
  type OrderLine,
  type ParsedLine,
  type Product,
  type ReasonCode,
  type Variant,
} from "../../shared/schemas.js";
import { DEFAULT_PIPELINE_CONFIG, type PipelineConfig } from "./config.js";
import { normalizeSizeUnit } from "./parse.js";

function normalizeVariantSize(label: string): string | null {
  const match = label.match(
    /(\d+(?:\.\d+)?)\s*(kg|kgs|g|gm|gms|l|ltr|ml)\b/i,
  );
  if (!match) {
    return null;
  }
  return `${match[1]}${normalizeSizeUnit(match[2])}`;
}

function matchVariant(
  product: Product,
  parsed: ParsedLine,
): { variant: Variant | null; reason: ReasonCode | null } {
  if (parsed.sizePhrase) {
    const target = parsed.sizePhrase.toLowerCase();
    const matched = product.variants.find((v) => {
      const norm = normalizeVariantSize(v.label);
      return (
        norm?.toLowerCase() === target ||
        v.label.toLowerCase().replace(/\s+/g, "") === target
      );
    });
    if (matched) {
      return { variant: matched, reason: null };
    }
    return { variant: null, reason: "SIZE_NOT_AVAILABLE" };
  }

  // Handle count-based unit like "1 dozen eggs" -> "Box of 12"
  if (parsed.unitPhrase === "dozen") {
    const dozenVariant = product.variants.find((v) =>
      /\b12\b/.test(v.label),
    );
    if (dozenVariant) {
      return { variant: dozenVariant, reason: null };
    }
  }

  if (product.variants.length === 1) {
    return { variant: product.variants[0], reason: null };
  }

  return { variant: null, reason: "MISSING_SIZE" };
}

function variantOptions(product: Product): ClarificationOption[] {
  return product.variants.map((v) => ({
    label: `${v.label} (₹${v.price})`,
    productId: product.id,
    variantId: v.id,
  }));
}

function computeOverallConfidence(
  extraction: number,
  candidates: Candidate[],
  config: PipelineConfig,
): { match: number; overall: number } {
  const match = candidates[0]?.score ?? 0;
  let marginPenalty = 0;
  if (candidates.length >= 2) {
    const gap = candidates[0].score - candidates[1].score;
    if (gap < config.MARGIN) {
      marginPenalty = config.MARGIN - gap;
    }
  }
  const overall = Math.max(
    0,
    Math.min(1, Number((Math.min(extraction, match) - marginPenalty).toFixed(4))),
  );
  return { match, overall };
}

export function resolveLine(
  parsed: ParsedLine,
  candidates: Candidate[],
  catalog: Catalog,
  config: PipelineConfig = DEFAULT_PIPELINE_CONFIG,
): OrderLine {
  const confidence = {
    extraction: parsed.extractionConfidence,
    ...computeOverallConfidence(parsed.extractionConfidence, candidates, config),
  };

  const makeLine = (
    overrides: Pick<OrderLine, "status" | "reasons" | "resolved" | "clarification">,
  ): OrderLine =>
    OrderLineSchema.parse({
      lineId: parsed.lineId,
      rawText: parsed.rawText,
      parsed,
      candidates,
      confidence,
      source: "AUTO",
      ...overrides,
    });

  // 1. Unreadable text check
  if (parsed.extractionConfidence < config.MIN_LEGIBILITY) {
    return makeLine({
      status: "NEEDS_CLARIFICATION",
      reasons: ["UNREADABLE_TEXT"],
      resolved: null,
      clarification: {
        question: `Could not clearly read "${parsed.rawText}". Please confirm item.`,
        options: candidates.slice(0, 3).map((c) => {
          const p = catalog.find((item) => item.id === c.productId);
          return {
            label: p ? p.name : c.productId,
            productId: c.productId,
          };
        }),
      },
    });
  }

  // 2. Not in catalog check
  const top = candidates[0];
  if (!top || top.score < config.MIN_SCORE) {
    return makeLine({
      status: "NOT_ON_LIST",
      reasons: ["NOT_IN_CATALOG"],
      resolved: null,
      clarification: null,
    });
  }

  // 3. Ambiguous top-2 check
  const second = candidates[1];
  if (second && top.score - second.score < config.MARGIN) {
    const top3Options: ClarificationOption[] = candidates
      .slice(0, 3)
      .map((c) => {
        const p = catalog.find((item) => item.id === c.productId);
        return {
          label: p ? p.name : c.productId,
          productId: c.productId,
        };
      });

    return makeLine({
      status: "NEEDS_CLARIFICATION",
      reasons: ["AMBIGUOUS_TOP2"],
      resolved: null,
      clarification: {
        question: `Multiple matches for "${parsed.productPhrase}". Which product did you mean?`,
        options: top3Options,
      },
    });
  }

  const product = catalog.find((p) => p.id === top.productId);
  if (!product) {
    return makeLine({
      status: "NOT_ON_LIST",
      reasons: ["NOT_IN_CATALOG"],
      resolved: null,
      clarification: null,
    });
  }

  // 4. Variant resolution
  const { variant, reason: variantReason } = matchVariant(product, parsed);
  if (!variant && variantReason) {
    const reasons: ReasonCode[] = [variantReason];
    if (parsed.qty === null) {
      reasons.push("MISSING_QTY");
    }
    const question =
      variantReason === "SIZE_NOT_AVAILABLE"
        ? `"${parsed.sizePhrase}" is not available for ${product.name}. Pick a size:`
        : `Which size for ${product.name}?`;

    return makeLine({
      status: "NEEDS_CLARIFICATION",
      reasons,
      resolved: null,
      clarification: {
        question,
        options: variantOptions(product),
      },
    });
  }

  // 5. Quantity check (never default to 1)
  if (parsed.qty === null || !variant) {
    return makeLine({
      status: "NEEDS_CLARIFICATION",
      reasons: ["MISSING_QTY"],
      resolved: null,
      clarification: {
        question: `How many ${variant ? variant.label + " " : ""}of ${product.name}?`,
        options: [1, 2, 3, 5].map((n) => ({
          label: `${n}`,
          productId: product.id,
          variantId: variant?.id,
        })),
      },
    });
  }

  // 6. Fully matched
  const unitPrice = variant.price;
  const lineTotal = Number((unitPrice * parsed.qty).toFixed(2));

  return makeLine({
    status: "MATCHED",
    reasons: [],
    resolved: {
      productId: product.id,
      variantId: variant.id,
      qty: parsed.qty,
      unitPrice,
      lineTotal,
    },
    clarification: null,
  });
}
