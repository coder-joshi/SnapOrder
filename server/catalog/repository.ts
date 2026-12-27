import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CatalogSchema,
  type Product,
  type Variant,
} from "../../shared/schemas.ts";

export interface CatalogRepository {
  all(): Product[];
  getProduct(id: string): Product | undefined;
  getVariant(id: string): Variant | undefined;
}

const DEFAULT_CATALOG_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../data/catalog.json",
);

export class JsonCatalogRepository implements CatalogRepository {
  private readonly products: Product[];
  private readonly productById = new Map<string, Product>();
  private readonly variantById = new Map<string, Variant>();

  constructor(catalogPath: string = DEFAULT_CATALOG_PATH) {
    const raw = readFileSync(catalogPath, "utf-8");
    const parsed = CatalogSchema.parse(JSON.parse(raw));

    for (const product of parsed) {
      if (this.productById.has(product.id)) {
        throw new Error(`Duplicate product id: ${product.id}`);
      }
      this.productById.set(product.id, product);

      for (const variant of product.variants) {
        if (this.variantById.has(variant.id)) {
          throw new Error(`Duplicate variant id: ${variant.id}`);
        }
        this.variantById.set(variant.id, variant);
      }
    }

    this.products = parsed;
  }

  all(): Product[] {
    return this.products;
  }

  getProduct(id: string): Product | undefined {
    return this.productById.get(id);
  }

  getVariant(id: string): Variant | undefined {
    return this.variantById.get(id);
  }
}
