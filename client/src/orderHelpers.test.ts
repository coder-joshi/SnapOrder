import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Order, OrderLine } from "../../shared/schemas";
import { Navbar } from "./components/Navbar";
import { getAttentionLines, getCartLines } from "./orderHelpers";

function makeLine(
  lineId: string,
  status: OrderLine["status"],
  resolved: OrderLine["resolved"],
): OrderLine {
  return {
    lineId,
    rawText: `item-${lineId}`,
    parsed: {
      lineId,
      rawText: `item-${lineId}`,
      productPhrase: "atta",
      sizePhrase: "5kg",
      qty: resolved ? resolved.qty : null,
      unitPhrase: null,
      extractionConfidence: 0.9,
    },
    candidates: [],
    resolved,
    confidence: { extraction: 0.9, match: 0.9, overall: 0.9 },
    status,
    reasons: [],
    clarification: null,
    source: status === "EDITED" ? "USER" : "AUTO",
  };
}

function makeOrder(lines: OrderLine[]): Order {
  return {
    orderId: "order-1",
    imageRef: "list.jpg",
    lines,
    total: lines.reduce((sum, l) => sum + (l.resolved?.lineTotal ?? 0), 0),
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
  };
}

describe("orderHelpers", () => {
  it("getCartLines returns only MATCHED or EDITED lines with resolved qty > 0", () => {
    const matched = makeLine("l1", "MATCHED", {
      productId: "p1",
      variantId: "v1",
      qty: 2,
      unitPrice: 50,
      lineTotal: 100,
    });
    const edited = makeLine("l2", "EDITED", {
      productId: "p2",
      variantId: "v2",
      qty: 1,
      unitPrice: 80,
      lineTotal: 80,
    });
    const clarify = makeLine("l3", "NEEDS_CLARIFICATION", null);
    const notOnList = makeLine("l4", "NOT_ON_LIST", null);
    const matchedNullResolved = makeLine("l5", "MATCHED", null);

    const order = makeOrder([
      matched,
      edited,
      clarify,
      notOnList,
      matchedNullResolved,
    ]);

    const cartLines = getCartLines(order);
    expect(cartLines.map((l) => l.lineId)).toEqual(["l1", "l2"]);
  });

  it("getAttentionLines returns all remaining lines not in cart", () => {
    const matched = makeLine("l1", "MATCHED", {
      productId: "p1",
      variantId: "v1",
      qty: 2,
      unitPrice: 50,
      lineTotal: 100,
    });
    const clarify = makeLine("l2", "NEEDS_CLARIFICATION", null);
    const notOnList = makeLine("l3", "NOT_ON_LIST", null);

    const order = makeOrder([matched, clarify, notOnList]);
    const attentionLines = getAttentionLines(order);

    expect(attentionLines.map((l) => l.lineId)).toEqual(["l2", "l3"]);
  });

  it("Navbar cart badge count equals getCartLines length", () => {
    const order = makeOrder([
      makeLine("l1", "MATCHED", {
        productId: "p1",
        variantId: "v1",
        qty: 1,
        unitPrice: 60,
        lineTotal: 60,
      }),
      makeLine("l2", "EDITED", {
        productId: "p2",
        variantId: "v2",
        qty: 3,
        unitPrice: 40,
        lineTotal: 120,
      }),
      makeLine("l3", "NEEDS_CLARIFICATION", null),
    ]);

    const cartCount = getCartLines(order).length;
    expect(cartCount).toBe(2);

    const html = renderToStaticMarkup(
      React.createElement(Navbar, {
        showActions: true,
        imageUrl: "blob:http://localhost/123",
        cartCount,
        busy: false,
        onOpenImage: vi.fn(),
        onOpenCart: vi.fn(),
        onNewScan: vi.fn(),
      }),
    );

    expect(html).toContain('aria-label="Cart, 2 items"');
    expect(html).toContain(`<span class="navbar-cart-badge" aria-hidden="true">${cartCount}</span>`);
  });
});
