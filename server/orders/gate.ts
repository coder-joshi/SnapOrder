import type { Order, OrderLine } from "../../shared/schemas.ts";
import type { CatalogRepository } from "../catalog/repository.ts";

export interface GateResult {
  ok: boolean;
  blockingLineIds: string[];
}

function isLineResolvedValid(
  line: OrderLine,
  catalogRepo?: CatalogRepository,
): boolean {
  if (line.status !== "MATCHED" && line.status !== "EDITED") {
    return false;
  }
  if (!line.resolved) {
    return false;
  }
  const { productId, variantId, qty } = line.resolved;
  if (!productId || !variantId || !Number.isFinite(qty) || qty <= 0) {
    return false;
  }
  if (catalogRepo) {
    const product = catalogRepo.getProduct(productId);
    if (!product) {
      return false;
    }
    const hasVariant = product.variants.some((v) => v.id === variantId);
    if (!hasVariant) {
      return false;
    }
  }
  return true;
}

/**
 * Pure gate check: an order can be confirmed only if it has at least one line
 * and every line is MATCHED or EDITED with a valid resolved variant and qty > 0.
 */
export function canConfirm(
  order: Order,
  catalogRepo?: CatalogRepository,
): GateResult {
  const blockingLineIds: string[] = [];

  for (const line of order.lines) {
    if (!isLineResolvedValid(line, catalogRepo)) {
      blockingLineIds.push(line.lineId);
    }
  }

  return {
    ok: order.lines.length > 0 && blockingLineIds.length === 0,
    blockingLineIds,
  };
}
