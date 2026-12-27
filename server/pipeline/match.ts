import Fuse from "fuse.js";
import {
  CandidateSchema,
  type Candidate,
  type Catalog,
  type ParsedLine,
  type Product,
} from "../../shared/schemas.ts";

interface NormalizedProductDoc {
  id: string;
  normalizedName: string;
  normalizedAliases: string[];
}

export function normalizeForMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toNormalizedDoc(product: Product): NormalizedProductDoc {
  return {
    id: product.id,
    normalizedName: normalizeForMatch(product.name),
    normalizedAliases: product.aliases.map(normalizeForMatch).filter(Boolean),
  };
}

export function matchProduct(
  parsed: ParsedLine,
  catalog: Catalog,
): Candidate[] {
  const query = normalizeForMatch(parsed.productPhrase);
  if (!query || catalog.length === 0) {
    return [];
  }

  const docs = catalog.map(toNormalizedDoc);

  const fuse = new Fuse(docs, {
    keys: [
      { name: "normalizedName", weight: 1 },
      { name: "normalizedAliases", weight: 1 },
    ],
    includeScore: true,
    ignoreLocation: false,
    threshold: 0.6,
  });

  const results = fuse.search(query, { limit: 3 });

  return results.map((result) => {
    const fuseScore = result.score ?? 1;
    const similarity = Math.max(0, Math.min(1, 1 - fuseScore));
    return CandidateSchema.parse({
      productId: result.item.id,
      score: Number(similarity.toFixed(4)),
    });
  });
}
