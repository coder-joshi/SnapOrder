import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OrderLine, Product } from "../../../shared/schemas";
import {
  computeInitialDraft,
  detectAmbiguousNumber,
  getStepMeta,
} from "./lineClarification";
import { LineCard } from "./LineCard";

const ATTA_PRODUCT: Product = {
  id: "aashirvaad-atta",
  name: "Aashirvaad Whole Wheat Atta",
  aliases: ["atta", "wheat flour"],
  category: "Staples & Grains",
  variants: [
    { id: "aashirvaad-atta-1kg", label: "1kg", unit: "pack", price: 62 },
    { id: "aashirvaad-atta-5kg", label: "5kg", unit: "bag", price: 265 },
    { id: "aashirvaad-atta-10kg", label: "10kg", unit: "bag", price: 495 },
  ],
};

const CATALOG: Product[] = [ATTA_PRODUCT];

function makeLine(overrides: Partial<OrderLine>): OrderLine {
  return {
    lineId: "line-1",
    rawText: "atta 5",
    parsed: {
      lineId: "line-1",
      rawText: "atta 5",
      productPhrase: "atta",
      sizePhrase: null,
      qty: null,
      unitPhrase: null,
      extractionConfidence: 0.95,
    },
    candidates: [{ productId: "aashirvaad-atta", score: 0.95 }],
    resolved: null,
    confidence: { extraction: 0.95, match: 0.95, overall: 0.95 },
    status: "NEEDS_CLARIFICATION",
    reasons: ["MISSING_SIZE", "MISSING_QTY"],
    clarification: {
      question: "Which size for Aashirvaad Whole Wheat Atta?",
      options: [
        {
          label: "1kg (₹62)",
          productId: "aashirvaad-atta",
          variantId: "aashirvaad-atta-1kg",
        },
        {
          label: "5kg (₹265)",
          productId: "aashirvaad-atta",
          variantId: "aashirvaad-atta-5kg",
        },
      ],
    },
    source: "AUTO",
    ...overrides,
  };
}

function renderCard(line: OrderLine): string {
  return renderToStaticMarkup(
    React.createElement(LineCard, {
      line,
      catalog: CATALOG,
      isBlocking: line.status === "NEEDS_CLARIFICATION",
      isConfirmed: false,
      busy: false,
      onEdit: vi.fn(async () => {}),
      onRemove: vi.fn(async () => {}),
    }),
  );
}

describe("LineCard clarification & edit stepper", () => {
  it('ambiguous line "atta 5" opens with NO size and NO qty selected', () => {
    const line = makeLine({ rawText: "atta 5" });
    expect(detectAmbiguousNumber(line)).toBe("5");

    const draft = computeInitialDraft(line, CATALOG);
    expect(draft.productId).toBe("aashirvaad-atta");
    expect(draft.variantId).toBe("");
    expect(draft.qty).toBeNull();
    expect(draft.step).toBe("ambiguity");

    const html = renderCard(line);
    expect(html).toContain("What does 5 mean?");
    expect(html).toContain("5 packs (pick size next)");
    expect(html).toContain("5 kg size (pick quantity next)");
    expect(html).toContain("Nothing selected yet");
    expect(html).not.toContain("option-row-selected");
  });

  it('line "atta 5kg" (size explicit, qty missing) prefills 5kg, keeps qty empty, and shows step 2', () => {
    const line = makeLine({
      rawText: "atta 5kg",
      parsed: {
        lineId: "line-2",
        rawText: "atta 5kg",
        productPhrase: "atta",
        sizePhrase: "5kg",
        qty: null,
        unitPhrase: null,
        extractionConfidence: 0.95,
      },
      reasons: ["MISSING_QTY"],
      clarification: {
        question: "How many 5kg of Aashirvaad Whole Wheat Atta?",
        options: [
          {
            label: "1",
            productId: "aashirvaad-atta",
            variantId: "aashirvaad-atta-5kg",
          },
        ],
      },
    });

    expect(detectAmbiguousNumber(line)).toBeNull();
    const draft = computeInitialDraft(line, CATALOG);
    expect(draft.variantId).toBe("aashirvaad-atta-5kg");
    expect(draft.qty).toBeNull();
    expect(draft.step).toBe("qty");
    expect(getStepMeta(draft)).toEqual({ current: 2, total: 2 });

    const html = renderCard(line);
    expect(html).toContain("Step 2 of 2");
    expect(html).toContain("How many?");
    expect(html).toContain("Choose quantity");
    expect(html).not.toContain("Not set");
    expect(html).toMatch(/inputmode="numeric"/i);
    expect(html).toContain("Aashirvaad Whole Wheat Atta - 5kg (Rs 265)");
  });

  it("Save line button is disabled until both size and qty are chosen", () => {
    const missingBoth = makeLine({ rawText: "atta 5" });
    const htmlMissingBoth = renderCard(missingBoth);
    expect(htmlMissingBoth).toMatch(
      /<button[^>]*disabled=""[^>]*>Save line<\/button>/,
    );

    const missingQty = makeLine({
      rawText: "atta 5kg",
      parsed: {
        lineId: "line-3",
        rawText: "atta 5kg",
        productPhrase: "atta",
        sizePhrase: "5kg",
        qty: null,
        unitPhrase: null,
        extractionConfidence: 0.95,
      },
      reasons: ["MISSING_QTY"],
    });
    const htmlMissingQty = renderCard(missingQty);
    expect(htmlMissingQty).toMatch(
      /<button[^>]*disabled=""[^>]*>Save line<\/button>/,
    );

    const missingSize = makeLine({
      rawText: "2 atta",
      parsed: {
        lineId: "line-4",
        rawText: "2 atta",
        productPhrase: "atta",
        sizePhrase: null,
        qty: 2,
        unitPhrase: null,
        extractionConfidence: 0.95,
      },
      reasons: ["MISSING_SIZE"],
    });
    const htmlMissingSize = renderCard(missingSize);
    expect(htmlMissingSize).toMatch(
      /<button[^>]*disabled=""[^>]*>Save line<\/button>/,
    );
    expect(htmlMissingSize).toContain("Step 1 of 2");
    expect(htmlMissingSize).toContain("Pick a size");
  });

  it("renders only one decision panel in the DOM per line (no separate yellow clarification box)", () => {
    const line = makeLine({ rawText: "atta 5" });
    const html = renderCard(line);

    const panelMatches = html.match(/class="decision-panel"/g) ?? [];
    expect(panelMatches).toHaveLength(1);
    expect(html).not.toContain("clarification-box");
    expect(html).not.toContain("edit-panel");
  });

  it("computes live summary and enables Save when both size and qty are present", () => {
    const line = makeLine({
      rawText: "2 atta 5kg",
      parsed: {
        lineId: "line-5",
        rawText: "2 atta 5kg",
        productPhrase: "atta",
        sizePhrase: "5kg",
        qty: 2,
        unitPhrase: null,
        extractionConfidence: 0.95,
      },
      reasons: ["MISSING_QTY"],
    });

    const html = renderCard(line);
    expect(html).toContain("Aashirvaad Whole Wheat Atta - 5kg x 2 = Rs 530");
    expect(html).not.toMatch(
      /<button[^>]*disabled=""[^>]*>Save line<\/button>/,
    );
  });
});
