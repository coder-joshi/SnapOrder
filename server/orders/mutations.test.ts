import { describe, expect, it } from "vitest";
import { JsonCatalogRepository } from "../catalog/repository.js";
import { buildOrderFromLines } from "../pipeline/buildOrder.js";
import { applyEdit, OrderMutationError, removeLine } from "./mutations.js";

const catalogRepo = new JsonCatalogRepository();
const catalog = catalogRepo.all();

describe("applyEdit & removeLine", () => {
  it("applyEdit validates against catalog, sets EDITED/USER, and recomputes totals + summary", () => {
    const order = buildOrderFromLines({
      orderId: "ord-10",
      imageRef: "list.jpg",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "atta 5kg", legibility: 0.9 },
      ],
      catalog,
    });

    const product = catalog[0];
    const variant = product.variants[0];
    const updated = applyEdit(
      order,
      "line-2",
      { productId: product.id, variantId: variant.id, qty: 3 },
      catalogRepo,
    );

    const editedLine = updated.lines[1];
    expect(editedLine.status).toBe("EDITED");
    expect(editedLine.source).toBe("USER");
    expect(editedLine.clarification).toBeNull();
    expect(editedLine.reasons).toEqual(["USER_EDITED"]);
    expect(editedLine.resolved).toEqual({
      productId: product.id,
      variantId: variant.id,
      qty: 3,
      unitPrice: variant.price,
      lineTotal: Number((variant.price * 3).toFixed(2)),
    });

    expect(updated.summary).toEqual({
      matched: 1,
      needsClarification: 0,
      notOnList: 0,
      edited: 1,
      totalLines: 2,
    });
    expect(updated.total).toBe(
      Number((order.lines[0].resolved!.lineTotal + variant.price * 3).toFixed(2)),
    );
  });

  it("applyEdit rejects invalid variant for product", () => {
    const order = buildOrderFromLines({
      orderId: "ord-11",
      imageRef: "list.jpg",
      rawLines: [{ text: "Surf 1kg 2", legibility: 0.95 }],
      catalog,
    });

    expect(() =>
      applyEdit(
        order,
        "line-1",
        {
          productId: catalog[0].id,
          variantId: "invalid-variant-id",
          qty: 1,
        },
        catalogRepo,
      ),
    ).toThrow(OrderMutationError);
  });

  it("applyEdit rejects unknown product, qty <= 0, and missing lineId", () => {
    const order = buildOrderFromLines({
      orderId: "ord-12",
      imageRef: "list.jpg",
      rawLines: [{ text: "Surf 1kg 2", legibility: 0.95 }],
      catalog,
    });

    expect(() =>
      applyEdit(
        order,
        "line-1",
        { productId: "unknown-prod", variantId: "v1", qty: 1 },
        catalogRepo,
      ),
    ).toThrow(/Unknown product/);

    expect(() =>
      applyEdit(
        order,
        "line-1",
        {
          productId: catalog[0].id,
          variantId: catalog[0].variants[0].id,
          qty: 0,
        },
        catalogRepo,
      ),
    ).toThrow(/Quantity/);

    expect(() =>
      applyEdit(
        order,
        "line-999",
        {
          productId: catalog[0].id,
          variantId: catalog[0].variants[0].id,
          qty: 1,
        },
        catalogRepo,
      ),
    ).toThrow(/Line not found/);
  });

  it("removeLine removes the line and recomputes totals + summary", () => {
    const order = buildOrderFromLines({
      orderId: "ord-13",
      imageRef: "list.jpg",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "iPhone charger 1", legibility: 0.95 },
      ],
      catalog,
    });

    const updated = removeLine(order, "line-2");
    expect(updated.lines).toHaveLength(1);
    expect(updated.summary).toEqual({
      matched: 1,
      needsClarification: 0,
      notOnList: 0,
      edited: 0,
      totalLines: 1,
    });
    expect(updated.total).toBe(order.lines[0].resolved!.lineTotal);
  });
});
