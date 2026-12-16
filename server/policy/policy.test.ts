import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Order, OrderLine } from "../../shared/schemas.ts";
import { JsonCatalogRepository } from "../catalog/repository.ts";
import { buildAuditEntry, JsonlAuditLogger } from "./audit.ts";
import {
  createDefaultPolicyRules,
  decide,
  DEFAULT_POLICY_CONFIG,
  type PolicyConfig,
} from "./policy.ts";

function makeLine(overrides: Partial<OrderLine> = {}): OrderLine {
  return {
    lineId: "line-1",
    rawText: "2 Parle G 100g",
    parsed: {
      lineId: "line-1",
      rawText: "2 Parle G 100g",
      productPhrase: "Parle G",
      sizePhrase: "100g",
      qty: 2,
      unitPhrase: null,
      extractionConfidence: 0.95,
    },
    candidates: [{ productId: "parle-g", score: 0.96 }],
    resolved: {
      productId: "parle-g",
      variantId: "parle-g-100g",
      qty: 2,
      unitPrice: 10,
      lineTotal: 20,
    },
    confidence: {
      extraction: 0.95,
      match: 0.96,
      overall: 0.93,
    },
    status: "MATCHED",
    reasons: [],
    clarification: null,
    source: "AUTO",
    ...overrides,
  };
}

function makeOrder(lines: OrderLine[], overrides: Partial<Order> = {}): Order {
  const total = Number(
    lines.reduce((s, l) => s + (l.resolved?.lineTotal ?? 0), 0).toFixed(2),
  );
  return {
    orderId: "ord-1",
    imageRef: "list.jpg",
    lines,
    total,
    summary: {
      matched: lines.filter((l) => l.status === "MATCHED").length,
      needsClarification: lines.filter(
        (l) => l.status === "NEEDS_CLARIFICATION",
      ).length,
      notOnList: lines.filter((l) => l.status === "NOT_ON_LIST").length,
      edited: lines.filter((l) => l.status === "EDITED").length,
      totalLines: lines.length,
    },
    state: "DRAFT",
    ...overrides,
  };
}

describe("policy.decide", () => {
  const catalogRepo = new JsonCatalogRepository();
  const rules = createDefaultPolicyRules(DEFAULT_POLICY_CONFIG, catalogRepo);

  it("returns AUTO_CONFIRM when all rules pass", () => {
    const order = makeOrder([makeLine()]);
    const result = decide(order, rules);
    expect(result).toEqual({ decision: "AUTO_CONFIRM", failedRules: [] });
  });

  it("never auto-confirms an order with a NEEDS_CLARIFICATION line", () => {
    const order = makeOrder([
      makeLine(),
      makeLine({
        lineId: "line-2",
        status: "NEEDS_CLARIFICATION",
        resolved: null,
        reasons: ["AMBIGUOUS_TOP2"],
      }),
    ]);
    const result = decide(order, rules);
    expect(result.decision).toBe("REQUIRE_REVIEW");
    expect(result.failedRules).toContain("GATE_PASSES");
    expect(result.failedRules).toContain("ALL_LINES_MATCHED");
  });

  it("rejects NOT_ON_LIST lines", () => {
    const order = makeOrder([
      makeLine({
        status: "NOT_ON_LIST",
        resolved: null,
        reasons: ["NOT_IN_CATALOG"],
      }),
    ]);
    const result = decide(order, rules);
    expect(result.decision).toBe("REQUIRE_REVIEW");
    expect(result.failedRules).toContain("NO_NOT_ON_LIST");
    expect(result.failedRules).toContain("GATE_PASSES");
  });

  it("rejects lines below AUTO_THRESHOLD confidence", () => {
    const order = makeOrder([
      makeLine({
        confidence: { extraction: 0.9, match: 0.8, overall: 0.8 },
      }),
    ]);
    const result = decide(order, rules);
    expect(result.decision).toBe("REQUIRE_REVIEW");
    expect(result.failedRules).toContain("CONFIDENCE_ABOVE_THRESHOLD");
  });

  it("rejects lines below MIN_LEGIBILITY extractionConfidence", () => {
    const line = makeLine();
    line.parsed.extractionConfidence = 0.6;
    const order = makeOrder([line]);
    const result = decide(order, rules);
    expect(result.decision).toBe("REQUIRE_REVIEW");
    expect(result.failedRules).toContain("LEGIBILITY_ABOVE_THRESHOLD");
  });

  it("rejects orders exceeding MAX_ORDER_TOTAL or MAX_QTY_PER_LINE", () => {
    const config: PolicyConfig = {
      ...DEFAULT_POLICY_CONFIG,
      MAX_ORDER_TOTAL: 100,
      MAX_QTY_PER_LINE: 5,
    };
    const customRules = createDefaultPolicyRules(config, catalogRepo);
    const order = makeOrder([
      makeLine({
        resolved: {
          productId: "parle-g",
          variantId: "parle-g-100g",
          qty: 12,
          unitPrice: 10,
          lineTotal: 120,
        },
      }),
    ]);
    const result = decide(order, customRules);
    expect(result.decision).toBe("REQUIRE_REVIEW");
    expect(result.failedRules).toContain("MAX_ORDER_TOTAL");
    expect(result.failedRules).toContain("MAX_QTY_PER_LINE");
  });

  it("rejects orders with duplicate products", () => {
    const order = makeOrder([
      makeLine({ lineId: "line-1" }),
      makeLine({
        lineId: "line-2",
        resolved: {
          productId: "parle-g",
          variantId: "parle-g-250g",
          qty: 1,
          unitPrice: 25,
          lineTotal: 25,
        },
      }),
    ]);
    const result = decide(order, rules);
    expect(result.decision).toBe("REQUIRE_REVIEW");
    expect(result.failedRules).toContain("NO_DUPLICATE_PRODUCTS");
  });

  it("rejects orders with out-of-stock variants", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "snaporder-stock-"));
    try {
      const catPath = join(tempDir, "catalog.json");
      const products = catalogRepo.all().map((p) =>
        p.id === "parle-g"
          ? {
              ...p,
              variants: p.variants.map((v) =>
                v.id === "parle-g-100g" ? { ...v, inStock: false } : v,
              ),
            }
          : p,
      );
      writeFileSync(catPath, JSON.stringify(products), "utf-8");
      const stockRepo = new JsonCatalogRepository(catPath);
      const stockRules = createDefaultPolicyRules(DEFAULT_POLICY_CONFIG, stockRepo);

      const order = makeOrder([makeLine()]);
      const result = decide(order, stockRules);
      expect(result.decision).toBe("REQUIRE_REVIEW");
      expect(result.failedRules).toContain("ALL_VARIANTS_IN_STOCK");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("JsonlAuditLogger", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it("appends JSONL entries with required fields", () => {
    const dir = mkdtempSync(join(tmpdir(), "snaporder-audit-"));
    tempDirs.push(dir);
    const logPath = join(dir, "audit.jsonl");
    const logger = new JsonlAuditLogger(logPath);

    const order = makeOrder([makeLine()]);
    const entry1 = buildAuditEntry(
      order,
      { decision: "AUTO_CONFIRM", failedRules: [] },
      "v1",
      true,
    );
    const entry2 = buildAuditEntry(
      order,
      { decision: "REQUIRE_REVIEW", failedRules: ["MAX_ORDER_TOTAL"] },
      "v1",
      false,
    );

    logger.log(entry1);
    logger.log(entry2);

    const lines = readFileSync(logPath, "utf-8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const parsed1 = JSON.parse(lines[0]);
    expect(parsed1.orderId).toBe("ord-1");
    expect(parsed1.decision).toBe("AUTO_CONFIRM");
    expect(parsed1.failedRules).toEqual([]);
    expect(parsed1.perLineConfidence).toHaveLength(1);
    expect(parsed1.thresholdsVersion).toBe("v1");
    expect(parsed1.shadow).toBe(true);
    expect(typeof parsed1.timestamp).toBe("string");
  });
});
