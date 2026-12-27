import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CatalogSchema,
  LineStatusSchema,
  OrderSchema,
  ReasonCodeSchema,
} from "../../shared/schemas.ts";
import { JsonCatalogRepository } from "./repository.ts";

describe("Kirana Catalog & JsonCatalogRepository", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function writeTempCatalog(data: unknown): string {
    const dir = mkdtempSync(join(tmpdir(), "snaporder-cat-"));
    tempDirs.push(dir);
    const filePath = join(dir, "catalog.json");
    writeFileSync(filePath, JSON.stringify(data), "utf-8");
    return filePath;
  }

  it("loads and validates at least 50 products against Zod CatalogSchema", () => {
    const repo = new JsonCatalogRepository();
    const products = repo.all();

    expect(products.length).toBeGreaterThanOrEqual(50);
    expect(() => CatalogSchema.parse(products)).not.toThrow();
  });

  it("has unique product IDs and unique variant IDs", () => {
    const repo = new JsonCatalogRepository();
    const products = repo.all();

    const productIds = products.map((p) => p.id);
    expect(new Set(productIds).size).toBe(productIds.length);

    const variantIds = products.flatMap((p) => p.variants.map((v) => v.id));
    expect(new Set(variantIds).size).toBe(variantIds.length);
  });

  it("ensures every product has at least 1 variant and all prices are > 0", () => {
    const repo = new JsonCatalogRepository();

    for (const product of repo.all()) {
      expect(product.variants.length).toBeGreaterThanOrEqual(1);
      for (const variant of product.variants) {
        expect(variant.price).toBeGreaterThan(0);
      }
    }
  });

  it("retrieves products and variants by ID and returns undefined when missing", () => {
    const repo = new JsonCatalogRepository();

    const parle = repo.getProduct("parle-g");
    expect(parle?.name).toBe("Parle-G Gold Biscuits");
    expect(parle?.aliases).toContain("parle g");
    expect(repo.getProduct("non-existent-id")).toBeUndefined();

    const variant = repo.getVariant("parle-g-100g");
    expect(variant).toEqual({
      id: "parle-g-100g",
      label: "100g",
      unit: "pack",
      price: 10,
    });
    expect(repo.getVariant("non-existent-variant")).toBeUndefined();
  });

  it("throws on duplicate product IDs", () => {
    const item = {
      id: "dup-prod",
      name: "Test Item",
      aliases: [],
      category: "Test",
      variants: [{ id: "v1", label: "100g", unit: "pack", price: 10 }],
    };
    const path = writeTempCatalog([
      item,
      { ...item, variants: [{ id: "v2", label: "200g", unit: "pack", price: 20 }] },
    ]);

    expect(() => new JsonCatalogRepository(path)).toThrow(/Duplicate product id/);
  });

  it("throws on duplicate variant IDs", () => {
    const path = writeTempCatalog([
      {
        id: "p1",
        name: "Item 1",
        aliases: [],
        category: "Test",
        variants: [{ id: "dup-var", label: "100g", unit: "pack", price: 10 }],
      },
      {
        id: "p2",
        name: "Item 2",
        aliases: [],
        category: "Test",
        variants: [{ id: "dup-var", label: "200g", unit: "pack", price: 20 }],
      },
    ]);

    expect(() => new JsonCatalogRepository(path)).toThrow(/Duplicate variant id/);
  });

  it("throws when a product has zero variants or non-positive price", () => {
    const noVariantsPath = writeTempCatalog([
      {
        id: "p1",
        name: "No Variants",
        aliases: [],
        category: "Test",
        variants: [],
      },
    ]);
    expect(() => new JsonCatalogRepository(noVariantsPath)).toThrow();

    const badPricePath = writeTempCatalog([
      {
        id: "p2",
        name: "Free Item",
        aliases: [],
        category: "Test",
        variants: [{ id: "v1", label: "100g", unit: "pack", price: 0 }],
      },
    ]);
    expect(() => new JsonCatalogRepository(badPricePath)).toThrow();
  });
});

describe("Shared Order & Status Schemas", () => {
  it("validates a complete Order object with line statuses and reason codes", () => {
    expect(LineStatusSchema.options).toEqual([
      "MATCHED",
      "NEEDS_CLARIFICATION",
      "NOT_ON_LIST",
      "EDITED",
    ]);
    expect(ReasonCodeSchema.options).toEqual([
      "LOW_MATCH_SCORE",
      "AMBIGUOUS_TOP2",
      "MISSING_SIZE",
      "MISSING_QTY",
      "UNREADABLE_TEXT",
      "SIZE_NOT_AVAILABLE",
      "NOT_IN_CATALOG",
      "USER_EDITED",
    ]);

    const order = OrderSchema.parse({
      orderId: "ord-1",
      imageRef: "uploads/note-1.jpg",
      lines: [
        {
          lineId: "line-1",
          rawText: "parle g 100g x 2",
          parsed: {
            lineId: "line-1",
            rawText: "parle g 100g x 2",
            productPhrase: "parle g",
            sizePhrase: "100g",
            qty: 2,
            unitPhrase: null,
            extractionConfidence: 0.95,
          },
          candidates: [{ productId: "parle-g", score: 0.98 }],
          resolved: {
            productId: "parle-g",
            variantId: "parle-g-100g",
            qty: 2,
            unitPrice: 10,
            lineTotal: 20,
          },
          confidence: { extraction: 0.95, match: 0.98, overall: 0.93 },
          status: "MATCHED",
          reasons: [],
          clarification: null,
          source: "AUTO",
        },
      ],
      total: 20,
      summary: {
        matched: 1,
        needsClarification: 0,
        notOnList: 0,
        edited: 0,
        totalLines: 1,
      },
      state: "DRAFT",
    });

    expect(order.total).toBe(20);
  });
});
