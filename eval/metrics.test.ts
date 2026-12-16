import { describe, expect, it } from "vitest";
import type { OrderLine } from "../shared/schemas.ts";
import {
  evaluateImage,
  rawTextSimilarity,
  summarizeEval,
  type GroundTruthLine,
} from "./metrics.ts";

function makeOrderLine(overrides: Partial<OrderLine> & { lineId: string; rawText: string }): OrderLine {
  return {
    parsed: {
      lineId: overrides.lineId,
      rawText: overrides.rawText,
      productPhrase: overrides.rawText,
      sizePhrase: null,
      qty: null,
      unitPhrase: null,
      extractionConfidence: 0.9,
    },
    candidates: [],
    resolved: null,
    confidence: {
      extraction: 0.9,
      match: 0.9,
      overall: 0.9,
    },
    status: "NEEDS_CLARIFICATION",
    reasons: [],
    clarification: null,
    source: "AUTO",
    ...overrides,
  };
}

describe("eval metrics", () => {
  it("computes normalized rawText similarity", () => {
    expect(rawTextSimilarity("2 Parle G 100g", "2  parle g 100g")).toBe(1);
    expect(rawTextSimilarity("2 Parle G 100g", "2 Parle G 200g")).toBeGreaterThan(0.85);
    expect(rawTextSimilarity("", "")).toBe(1);
  });

  it("flags silent-wrong when MATCHED has wrong product, variant, or qty", () => {
    const gt: GroundTruthLine[] = [
      {
        rawText: "2 Parle G 100g",
        expectedProductId: "parle-g",
        expectedVariantId: "parle-g-100g",
        expectedQty: 2,
        expectedStatus: "MATCHED",
      },
      {
        rawText: "1 Maggi",
        expectedProductId: null,
        expectedVariantId: null,
        expectedQty: null,
        expectedStatus: "NEEDS_CLARIFICATION",
      },
    ];

    const actual: OrderLine[] = [
      makeOrderLine({
        lineId: "line-1",
        rawText: "2 Parle G 100g",
        status: "MATCHED",
        resolved: {
          productId: "parle-g",
          variantId: "parle-g-100g",
          qty: 2,
          unitPrice: 10,
          lineTotal: 20,
        },
        confidence: { extraction: 0.95, match: 0.95, overall: 0.95 },
      }),
      makeOrderLine({
        lineId: "line-2",
        rawText: "1 Maggi",
        status: "MATCHED",
        resolved: {
          productId: "maggi-masala-noodles",
          variantId: "maggi-70g",
          qty: 1,
          unitPrice: 14,
          lineTotal: 14,
        },
        confidence: { extraction: 0.9, match: 0.8, overall: 0.8 },
      }),
    ];

    const img = evaluateImage("test.png", gt, actual);
    const summary = summarizeEval([img]);

    expect(summary.matchedCount).toBe(2);
    expect(summary.matchedCorrectCount).toBe(1);
    expect(summary.silentWrongCount).toBe(1);
    expect(summary.silentWrongRate).toBe(0.5);
    expect(summary.avgConfidenceCorrect).toBe(0.95);
    expect(summary.avgConfidenceIncorrect).toBe(0.8);
  });

  it("tracks over-asking when clear MATCHED line becomes NEEDS_CLARIFICATION", () => {
    const gt: GroundTruthLine[] = [
      {
        rawText: "2 Parle G 100g",
        expectedProductId: "parle-g",
        expectedVariantId: "parle-g-100g",
        expectedQty: 2,
        expectedStatus: "MATCHED",
      },
    ];

    const actual: OrderLine[] = [
      makeOrderLine({
        lineId: "line-1",
        rawText: "2 Parle G 100g",
        status: "NEEDS_CLARIFICATION",
        reasons: ["AMBIGUOUS_TOP2"],
        confidence: { extraction: 0.9, match: 0.65, overall: 0.6 },
      }),
    ];

    const summary = summarizeEval([evaluateImage("overask.png", gt, actual)]);
    expect(summary.silentWrongCount).toBe(0);
    expect(summary.overAskingCount).toBe(1);
    expect(summary.overAskingRate).toBe(1);
  });

  it("counts extra unmatched MATCHED lines as silent-wrong", () => {
    const gt: GroundTruthLine[] = [
      {
        rawText: "2 Parle G 100g",
        expectedProductId: "parle-g",
        expectedVariantId: "parle-g-100g",
        expectedQty: 2,
        expectedStatus: "MATCHED",
      },
    ];

    const actual: OrderLine[] = [
      makeOrderLine({
        lineId: "line-1",
        rawText: "2 Parle G 100g",
        status: "MATCHED",
        resolved: {
          productId: "parle-g",
          variantId: "parle-g-100g",
          qty: 2,
          unitPrice: 10,
          lineTotal: 20,
        },
      }),
      makeOrderLine({
        lineId: "line-2",
        rawText: "1 Oreo 120g",
        status: "MATCHED",
        resolved: {
          productId: "oreo-vanilla",
          variantId: "oreo-120g",
          qty: 1,
          unitPrice: 30,
          lineTotal: 30,
        },
      }),
    ];

    const summary = summarizeEval([evaluateImage("extra.png", gt, actual)]);
    expect(summary.extraActualLines).toBe(1);
    expect(summary.silentWrongCount).toBe(1);
  });
});
