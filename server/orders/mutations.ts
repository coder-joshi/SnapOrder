import {
  OrderSchema,
  type Order,
  type OrderLine,
  type OrderSummary,
} from "../../shared/schemas.ts";
import type { CatalogRepository } from "../catalog/repository.ts";

export class OrderMutationError extends Error {
  readonly statusCode: number;

  constructor(
    statusCode: number,
    message: string,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.name = "OrderMutationError";
  }
}

export interface LineEditInput {
  productId: string;
  variantId: string;
  qty: number;
}

export function computeOrderTotal(lines: OrderLine[]): number {
  return Number(
    lines
      .reduce((sum, line) => sum + (line.resolved?.lineTotal ?? 0), 0)
      .toFixed(2),
  );
}

export function computeOrderSummary(lines: OrderLine[]): OrderSummary {
  return {
    matched: lines.filter((l) => l.status === "MATCHED").length,
    needsClarification: lines.filter((l) => l.status === "NEEDS_CLARIFICATION")
      .length,
    notOnList: lines.filter((l) => l.status === "NOT_ON_LIST").length,
    edited: lines.filter((l) => l.status === "EDITED").length,
    totalLines: lines.length,
  };
}

export function applyEdit(
  order: Order,
  lineId: string,
  edit: LineEditInput,
  catalogRepo: CatalogRepository,
): Order {
  if (order.state !== "DRAFT") {
    throw new OrderMutationError(409, "Confirmed order cannot be edited");
  }
  if (
    edit.qty === null ||
    edit.qty === undefined ||
    typeof edit.qty !== "number" ||
    !Number.isFinite(edit.qty) ||
    edit.qty <= 0
  ) {
    throw new OrderMutationError(400, "Quantity must be greater than 0");
  }

  const product = catalogRepo.getProduct(edit.productId);
  if (!product) {
    throw new OrderMutationError(400, `Unknown product: ${edit.productId}`);
  }

  const variant = product.variants.find((v) => v.id === edit.variantId);
  if (!variant) {
    throw new OrderMutationError(
      400,
      `Invalid variant ${edit.variantId} for product ${edit.productId}`,
    );
  }

  const lineIndex = order.lines.findIndex((l) => l.lineId === lineId);
  if (lineIndex === -1) {
    throw new OrderMutationError(404, `Line not found: ${lineId}`);
  }

  const lines = order.lines.map((line, idx) => {
    if (idx !== lineIndex) {
      return line;
    }
    const lineTotal = Number((variant.price * edit.qty).toFixed(2));
    return {
      ...line,
      resolved: {
        productId: product.id,
        variantId: variant.id,
        qty: edit.qty,
        unitPrice: variant.price,
        lineTotal,
      },
      status: "EDITED" as const,
      source: "USER" as const,
      clarification: null,
      reasons: ["USER_EDITED" as const],
    };
  });

  return OrderSchema.parse({
    ...order,
    lines,
    total: computeOrderTotal(lines),
    summary: computeOrderSummary(lines),
  });
}

export function removeLine(order: Order, lineId: string): Order {
  if (order.state !== "DRAFT") {
    throw new OrderMutationError(409, "Confirmed order cannot be modified");
  }

  const exists = order.lines.some((l) => l.lineId === lineId);
  if (!exists) {
    throw new OrderMutationError(404, `Line not found: ${lineId}`);
  }

  const lines = order.lines.filter((l) => l.lineId !== lineId);

  return OrderSchema.parse({
    ...order,
    lines,
    total: computeOrderTotal(lines),
    summary: computeOrderSummary(lines),
  });
}
