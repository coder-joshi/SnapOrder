import type { Order } from "../../shared/schemas.ts";
import type { CatalogRepository } from "../catalog/repository.ts";
import { canConfirm } from "../orders/gate.ts";

export type PolicyDecisionType = "AUTO_CONFIRM" | "REQUIRE_REVIEW";

export interface PolicyDecision {
  decision: PolicyDecisionType;
  failedRules: string[];
}

export interface PolicyConfig {
  AUTO_THRESHOLD: number;
  MIN_LEGIBILITY: number;
  MAX_ORDER_TOTAL: number;
  MAX_QTY_PER_LINE: number;
  THRESHOLDS_VERSION: string;
}

export const DEFAULT_POLICY_CONFIG: PolicyConfig = {
  AUTO_THRESHOLD: 0.85,
  MIN_LEGIBILITY: 0.75,
  MAX_ORDER_TOTAL: 5000,
  MAX_QTY_PER_LINE: 20,
  THRESHOLDS_VERSION: "v1",
};

export interface PolicyRule {
  name: string;
  check: (order: Order) => boolean;
}

/**
 * Builds the default ordered list of pure policy rules from config and catalog.
 */
export function createDefaultPolicyRules(
  config: PolicyConfig = DEFAULT_POLICY_CONFIG,
  catalogRepo?: CatalogRepository,
): PolicyRule[] {
  return [
    {
      name: "GATE_PASSES",
      check: (order) => canConfirm(order, catalogRepo).ok,
    },
    {
      name: "ALL_LINES_MATCHED",
      check: (order) =>
        order.lines.every((line) => line.status === "MATCHED"),
    },
    {
      name: "NO_NOT_ON_LIST",
      check: (order) =>
        order.lines.every((line) => line.status !== "NOT_ON_LIST"),
    },
    {
      name: "CONFIDENCE_ABOVE_THRESHOLD",
      check: (order) =>
        order.lines.every(
          (line) => line.confidence.overall >= config.AUTO_THRESHOLD,
        ),
    },
    {
      name: "LEGIBILITY_ABOVE_THRESHOLD",
      check: (order) =>
        order.lines.every(
          (line) => line.parsed.extractionConfidence >= config.MIN_LEGIBILITY,
        ),
    },
    {
      name: "MAX_ORDER_TOTAL",
      check: (order) => order.total <= config.MAX_ORDER_TOTAL,
    },
    {
      name: "MAX_QTY_PER_LINE",
      check: (order) =>
        order.lines.every(
          (line) =>
            line.resolved !== null &&
            line.resolved.qty <= config.MAX_QTY_PER_LINE,
        ),
    },
    {
      name: "NO_DUPLICATE_PRODUCTS",
      check: (order) => {
        const seen = new Set<string>();
        for (const line of order.lines) {
          if (!line.resolved) return false;
          if (seen.has(line.resolved.productId)) return false;
          seen.add(line.resolved.productId);
        }
        return true;
      },
    },
    {
      name: "ALL_VARIANTS_IN_STOCK",
      check: (order) => {
        if (!catalogRepo) return true;
        return order.lines.every((line) => {
          if (!line.resolved) return false;
          const variant = catalogRepo.getVariant(line.resolved.variantId);
          return variant !== undefined && variant.inStock !== false;
        });
      },
    },
  ];
}

/**
 * Evaluates all policy rules against an order without mutating it.
 */
export function decide(order: Order, rules: PolicyRule[]): PolicyDecision {
  const failedRules: string[] = [];
  for (const rule of rules) {
    if (!rule.check(order)) {
      failedRules.push(rule.name);
    }
  }
  return {
    decision: failedRules.length === 0 ? "AUTO_CONFIRM" : "REQUIRE_REVIEW",
    failedRules,
  };
}
