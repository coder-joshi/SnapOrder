import { describe, expect, it } from "vitest";
import { JsonCatalogRepository } from "../catalog/repository.js";
import { buildOrderFromLines } from "../pipeline/buildOrder.js";
import { canConfirm } from "./gate.js";
import { applyEdit, removeLine } from "./mutations.js";

const catalogRepo = new JsonCatalogRepository();
const catalog = catalogRepo.all();

describe("canConfirm", () => {
  it("returns ok=true when all lines are MATCHED", () => {
    const order = buildOrderFromLines({
      orderId: "ord-1",
      imageRef: "list.jpg",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "Tata Salt 1kg 1", legibility: 0.95 },
      ],
      catalog,
    });

    expect(canConfirm(order, catalogRepo)).toEqual({
      ok: true,
      blockingLineIds: [],
    });
  });

  it("blocks when any line is NEEDS_CLARIFICATION", () => {
    const order = buildOrderFromLines({
      orderId: "ord-2",
      imageRef: "list.jpg",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "atta 5kg", legibility: 0.9 },
      ],
      catalog,
    });

    expect(canConfirm(order, catalogRepo)).toEqual({
      ok: false,
      blockingLineIds: ["line-2"],
    });
  });

  it("blocks when any line is NOT_ON_LIST until removed or edited", () => {
    const order = buildOrderFromLines({
      orderId: "ord-3",
      imageRef: "list.jpg",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "iPhone charger 1", legibility: 0.95 },
      ],
      catalog,
    });

    expect(canConfirm(order, catalogRepo)).toEqual({
      ok: false,
      blockingLineIds: ["line-2"],
    });

    const afterRemove = removeLine(order, "line-2");
    expect(canConfirm(afterRemove, catalogRepo)).toEqual({
      ok: true,
      blockingLineIds: [],
    });
  });

  it("passes when an unresolved line is fixed via applyEdit", () => {
    const order = buildOrderFromLines({
      orderId: "ord-4",
      imageRef: "list.jpg",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "atta 5kg", legibility: 0.9 },
      ],
      catalog,
    });

    const firstProduct = catalog[0];
    const edited = applyEdit(
      order,
      "line-2",
      {
        productId: firstProduct.id,
        variantId: firstProduct.variants[0].id,
        qty: 1,
      },
      catalogRepo,
    );

    expect(canConfirm(edited, catalogRepo)).toEqual({
      ok: true,
      blockingLineIds: [],
    });
  });

  it("rejects an EDITED line with an invalid variant or qty <= 0", () => {
    const order = buildOrderFromLines({
      orderId: "ord-5",
      imageRef: "list.jpg",
      rawLines: [{ text: "Surf 1kg 2", legibility: 0.95 }],
      catalog,
    });

    const tamperedInvalidVariant = {
      ...order,
      lines: [
        {
          ...order.lines[0],
          status: "EDITED" as const,
          source: "USER" as const,
          resolved: {
            productId: order.lines[0].resolved!.productId,
            variantId: "non-existent-variant",
            qty: 1,
            unitPrice: 100,
            lineTotal: 100,
          },
        },
      ],
    };

    expect(canConfirm(tamperedInvalidVariant, catalogRepo)).toEqual({
      ok: false,
      blockingLineIds: ["line-1"],
    });

    const tamperedZeroQty = {
      ...order,
      lines: [
        {
          ...order.lines[0],
          status: "EDITED" as const,
          source: "USER" as const,
          resolved: {
            ...order.lines[0].resolved!,
            qty: 0,
            lineTotal: 0,
          },
        },
      ],
    };

    expect(canConfirm(tamperedZeroQty, catalogRepo)).toEqual({
      ok: false,
      blockingLineIds: ["line-1"],
    });
  });

  it("returns ok=false when order has no lines", () => {
    const order = buildOrderFromLines({
      orderId: "ord-6",
      imageRef: "list.jpg",
      rawLines: [{ text: "iPhone charger 1", legibility: 0.95 }],
      catalog,
    });

    const empty = removeLine(order, "line-1");
    expect(canConfirm(empty, catalogRepo)).toEqual({
      ok: false,
      blockingLineIds: [],
    });
  });
});
