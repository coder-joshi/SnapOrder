import { describe, expect, it } from "vitest";
import { JsonCatalogRepository } from "../catalog/repository.ts";
import type { Catalog } from "../../shared/schemas.ts";
import { buildOrderFromLines, runOrderPipeline } from "./buildOrder.ts";
import { DEFAULT_PIPELINE_CONFIG } from "./config.ts";
import { FakeExtractionService } from "./extract.ts";

describe("Pipeline resolveLine & buildOrder edge cases", () => {
  const catalog = new JsonCatalogRepository().all();

  it("matches typo ('parle-gee 250g 2')", async () => {
    const extractor = new FakeExtractionService({
      rawLines: [{ text: "parle-gee 250g 2", legibility: 0.9 }],
    });

    const order = await runOrderPipeline({
      orderId: "ord-1",
      imageRef: "img-1",
      imageBuffer: Buffer.from("x"),
      extractor,
      catalog,
    });

    expect(order.lines[0].status).toBe("MATCHED");
    expect(order.lines[0].resolved).toEqual({
      productId: "parle-g",
      variantId: "parle-g-250g",
      qty: 2,
      unitPrice: 25,
      lineTotal: 50,
    });
    expect(order.total).toBe(50);
  });

  it("matches abbreviation ('PG 100g 3')", async () => {
    const extractor = new FakeExtractionService({
      rawLines: [{ text: "PG 100g 3", legibility: 0.95 }],
    });

    const order = await runOrderPipeline({
      orderId: "ord-2",
      imageRef: "img-2",
      imageBuffer: Buffer.from("x"),
      extractor,
      catalog,
    });

    expect(order.lines[0].status).toBe("MATCHED");
    expect(order.lines[0].resolved?.productId).toBe("parle-g");
    expect(order.lines[0].resolved?.variantId).toBe("parle-g-100g");
    expect(order.lines[0].resolved?.lineTotal).toBe(30);
  });

  it("flags MISSING_SIZE when product has >1 variant and no size given ('Parle G 2 box')", () => {
    const order = buildOrderFromLines({
      orderId: "ord-3",
      imageRef: "img-3",
      rawLines: [{ text: "Parle G 2 box", legibility: 0.95 }],
      catalog,
    });

    const line = order.lines[0];
    expect(line.status).toBe("NEEDS_CLARIFICATION");
    expect(line.reasons).toContain("MISSING_SIZE");
    expect(line.resolved).toBeNull();
    expect(line.clarification?.options.length).toBe(3);
    expect(order.total).toBe(0);
  });

  it("flags MISSING_QTY when qty is null ('atta 5kg') and never defaults to 1", () => {
    const order = buildOrderFromLines({
      orderId: "ord-4",
      imageRef: "img-4",
      rawLines: [{ text: "atta 5kg", legibility: 0.95 }],
      catalog,
    });

    const line = order.lines[0];
    expect(line.status).toBe("NEEDS_CLARIFICATION");
    expect(line.reasons).toContain("MISSING_QTY");
    expect(line.resolved).toBeNull();
    expect(order.total).toBe(0);
  });

  it("flags SIZE_NOT_AVAILABLE when requested size is not offered ('atta 2kg 1')", () => {
    const order = buildOrderFromLines({
      orderId: "ord-5",
      imageRef: "img-5",
      rawLines: [{ text: "atta 2kg 1", legibility: 0.95 }],
      catalog,
    });

    const line = order.lines[0];
    expect(line.status).toBe("NEEDS_CLARIFICATION");
    expect(line.reasons).toContain("SIZE_NOT_AVAILABLE");
    expect(line.resolved).toBeNull();
  });

  it("flags NOT_ON_LIST / NOT_IN_CATALOG for unknown products ('iPhone charger 1')", () => {
    const order = buildOrderFromLines({
      orderId: "ord-6",
      imageRef: "img-6",
      rawLines: [{ text: "iPhone charger 1", legibility: 0.95 }],
      catalog,
    });

    const line = order.lines[0];
    expect(line.status).toBe("NOT_ON_LIST");
    expect(line.reasons).toEqual(["NOT_IN_CATALOG"]);
    expect(line.resolved).toBeNull();
  });

  it("flags AMBIGUOUS_TOP2 for two similar products ('Surf Excel' vs 'Surf Excel Quickwash')", () => {
    const twoSurfCatalog: Catalog = [
      {
        id: "surf-excel",
        name: "Surf Excel",
        aliases: ["surf excel"],
        category: "Household",
        variants: [{ id: "se-1kg", label: "1kg", unit: "pack", price: 135 }],
      },
      {
        id: "surf-excel-quickwash",
        name: "Surf Excel Quickwash",
        aliases: ["surf excel quickwash"],
        category: "Household",
        variants: [{ id: "seq-1kg", label: "1kg", unit: "pack", price: 145 }],
      },
    ];

    const order = buildOrderFromLines({
      orderId: "ord-7",
      imageRef: "img-7",
      rawLines: [{ text: "Surf Excel 1kg 1", legibility: 0.95 }],
      catalog: twoSurfCatalog,
      config: DEFAULT_PIPELINE_CONFIG,
    });

    const line = order.lines[0];
    expect(line.status).toBe("NEEDS_CLARIFICATION");
    expect(line.reasons).toEqual(["AMBIGUOUS_TOP2"]);
    expect(line.clarification?.options.length).toBeGreaterThanOrEqual(2);
    expect(line.resolved).toBeNull();
  });

  it("flags UNREADABLE_TEXT when legibility < MIN_LEGIBILITY", () => {
    const order = buildOrderFromLines({
      orderId: "ord-8",
      imageRef: "img-8",
      rawLines: [{ text: "s[?] 1kg 2", legibility: 0.3 }],
      catalog,
    });

    const line = order.lines[0];
    expect(line.status).toBe("NEEDS_CLARIFICATION");
    expect(line.reasons).toEqual(["UNREADABLE_TEXT"]);
    expect(line.resolved).toBeNull();
  });

  it("handles blank line and line with only a number as NOT_ON_LIST", () => {
    const order = buildOrderFromLines({
      orderId: "ord-9",
      imageRef: "img-9",
      rawLines: [
        { text: "   ", legibility: 1 },
        { text: "5", legibility: 1 },
      ],
      catalog,
    });

    expect(order.lines[0].status).toBe("NOT_ON_LIST");
    expect(order.lines[0].reasons).toEqual(["NOT_IN_CATALOG"]);
    expect(order.lines[1].status).toBe("NOT_ON_LIST");
    expect(order.lines[1].reasons).toEqual(["NOT_IN_CATALOG"]);
    expect(order.total).toBe(0);
  });

  it("resolves mixed units ('1 dozen eggs') to Box of 12", () => {
    const order = buildOrderFromLines({
      orderId: "ord-10",
      imageRef: "img-10",
      rawLines: [{ text: "1 dozen eggs", legibility: 0.95 }],
      catalog,
    });

    const line = order.lines[0];
    expect(line.status).toBe("MATCHED");
    expect(line.resolved).toEqual({
      productId: "farm-fresh-eggs",
      variantId: "eggs-12pcs",
      qty: 1,
      unitPrice: 92,
      lineTotal: 92,
    });
  });

  it("keeps duplicate product on two lines and sums only resolved lines in total", () => {
    const order = buildOrderFromLines({
      orderId: "ord-11",
      imageRef: "img-11",
      rawLines: [
        { text: "Surf 1kg 2", legibility: 0.95 },
        { text: "Surf 1kg 1", legibility: 0.95 },
        { text: "atta 5kg", legibility: 0.95 }, // MISSING_QTY -> ignored in total
        { text: "iPhone charger 1", legibility: 0.95 }, // NOT_ON_LIST -> ignored
      ],
      catalog,
    });

    expect(order.state).toBe("DRAFT");
    expect(order.summary).toEqual({
      matched: 2,
      needsClarification: 1,
      notOnList: 1,
      edited: 0,
      totalLines: 4,
    });
    // Surf 1kg is ₹135; 2 + 1 = 3 * 135 = 405
    expect(order.total).toBe(405);
  });
});
