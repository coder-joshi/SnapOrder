import type { OrderLine, Product, Variant } from "../../../shared/schemas";

export type StepKind = "product" | "ambiguity" | "size" | "qty";

export interface LineDraft {
  productId: string;
  variantId: string;
  qty: number | null;
  ambiguousNumber: string | null;
  ambiguousChoice: "qty" | "size" | null;
  step: StepKind;
}

const LIST_MARKER_RE = /^(?:\d+[.)]\s+|[-*•]\s+)/;
const TRAILING_NUMBER_RE = /\s+(\d+(?:\.\d+)?)$/;

/**
 * Detects when the parser left a trailing bare number ambiguous (qty vs size).
 * Returns the number string (e.g. "5") or null if not ambiguous.
 */
export function detectAmbiguousNumber(line: OrderLine): string | null {
  const { parsed } = line;
  if (
    parsed.sizePhrase !== null ||
    parsed.qty !== null ||
    parsed.unitPhrase !== null
  ) {
    return null;
  }

  const stripped = line.rawText.trim().replace(LIST_MARKER_RE, "").trim();
  const match = stripped.match(TRAILING_NUMBER_RE);
  return match ? match[1] : null;
}

/**
 * Matches a variant by an explicit size phrase (e.g. "5kg" -> "5kg" or "5 kg").
 */
export function matchVariantBySizePhrase(
  product: Product | undefined,
  sizePhrase: string | null | undefined,
): Variant | undefined {
  if (!product || !sizePhrase) {
    return undefined;
  }
  const target = sizePhrase.trim().toLowerCase().replace(/\s+/g, "");
  return product.variants.find(
    (v) => v.label.trim().toLowerCase().replace(/\s+/g, "") === target,
  );
}

/**
 * Computes initial stepper state for a line without silent guesses.
 */
export function computeInitialDraft(
  line: OrderLine,
  catalog: Product[],
): LineDraft {
  const productById = new Map(catalog.map((p) => [p.id, p]));
  const ambiguousNumber =
    line.status === "NEEDS_CLARIFICATION" ? detectAmbiguousNumber(line) : null;

  const isProductAmbiguous =
    line.reasons.includes("AMBIGUOUS_TOP2") ||
    line.reasons.includes("UNREADABLE_TEXT") ||
    line.status === "NOT_ON_LIST";

  let productId = "";
  if (line.resolved?.productId) {
    productId = line.resolved.productId;
  } else if (!isProductAmbiguous) {
    productId =
      line.candidates[0]?.productId ??
      line.clarification?.options.find((o) => o.productId)?.productId ??
      "";
  }

  const product = productId ? productById.get(productId) : undefined;

  let variantId = "";
  let qty: number | null = null;

  if (line.resolved) {
    variantId = line.resolved.variantId;
    qty = line.resolved.qty;
  } else if (ambiguousNumber === null) {
    // Only prefill values that are unambiguous in the parsed line.
    const matchedVariant = matchVariantBySizePhrase(
      product,
      line.parsed.sizePhrase,
    );
    if (matchedVariant) {
      variantId = matchedVariant.id;
    }
    if (line.parsed.qty !== null && line.parsed.qty > 0) {
      qty = line.parsed.qty;
    }
  }

  let step: StepKind;
  if (!productId) {
    step = "product";
  } else if (ambiguousNumber !== null) {
    step = "ambiguity";
  } else if (!variantId) {
    step = "size";
  } else {
    step = "qty";
  }

  return {
    productId,
    variantId,
    qty,
    ambiguousNumber,
    ambiguousChoice: null,
    step,
  };
}

export interface StepMeta {
  current: number;
  total: number;
}

/**
 * Computes "Step X of Y" for the current draft.
 */
export function getStepMeta(draft: LineDraft): StepMeta {
  const steps: StepKind[] = [];
  if (!draft.productId || draft.step === "product") {
    steps.push("product");
  }
  if (draft.ambiguousNumber !== null) {
    steps.push("ambiguity");
  }
  steps.push("size", "qty");

  const idx = steps.indexOf(draft.step);
  return {
    current: idx === -1 ? 1 : idx + 1,
    total: steps.length,
  };
}
