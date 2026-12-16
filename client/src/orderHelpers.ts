import type { Order, OrderLine } from "../../shared/schemas";

/**
 * Returns only lines that are MATCHED or EDITED with a resolved variant and qty > 0.
 */
export function getCartLines(order: Order): OrderLine[] {
  return order.lines.filter(
    (line) =>
      (line.status === "MATCHED" || line.status === "EDITED") &&
      line.resolved !== null &&
      line.resolved.qty > 0,
  );
}

/**
 * Returns lines that are not yet ready for the cart (NEEDS_CLARIFICATION, NOT_ON_LIST, etc.).
 */
export function getAttentionLines(order: Order): OrderLine[] {
  const cartIds = new Set(getCartLines(order).map((line) => line.lineId));
  return order.lines.filter((line) => !cartIds.has(line.lineId));
}
