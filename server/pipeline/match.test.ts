import { describe, expect, it } from "vitest";
import { JsonCatalogRepository } from "../catalog/repository.ts";
import type { Catalog } from "../../shared/schemas.ts";
import { matchProduct, normalizeForMatch } from "./match.ts";
import { parseLine } from "./parse.ts";

describe("matchProduct", () => {
  const catalog = new JsonCatalogRepository().all();

  it("normalizes case and punctuation", () => {
    expect(normalizeForMatch("Parle-G!! Gold")).toBe("parle g gold");
  });

  it("matches typos like 'parle-gee' to parle-g", () => {
    const parsed = parseLine("parle-gee 250g 2");
    const candidates = matchProduct(parsed, catalog);

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.length).toBeLessThanOrEqual(3);
    expect(candidates[0].productId).toBe("parle-g");
    expect(candidates[0].score).toBeGreaterThan(0.6);
  });

  it("matches abbreviations like 'PG' to parle-g", () => {
    const parsed = parseLine("PG 100g 1");
    const candidates = matchProduct(parsed, catalog);

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].productId).toBe("parle-g");
  });

  it("returns low or no candidates for 'iPhone charger'", () => {
    const parsed = parseLine("iPhone charger 1");
    const candidates = matchProduct(parsed, catalog);

    if (candidates.length > 0) {
      expect(candidates[0].score).toBeLessThan(0.5);
    }
  });

  it("returns close top-2 scores for two similar products", () => {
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

    const parsed = parseLine("Surf Excel 1kg 1");
    const candidates = matchProduct(parsed, twoSurfCatalog);

    expect(candidates.length).toBe(2);
    expect(candidates[0].score - candidates[1].score).toBeLessThan(0.15);
  });

  it("returns empty array for blank or number-only lines", () => {
    expect(matchProduct(parseLine("   "), catalog)).toEqual([]);
    expect(matchProduct(parseLine("123"), catalog)).toEqual([]);
  });
});
