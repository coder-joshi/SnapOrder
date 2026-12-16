import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { JsonCatalogRepository } from "../server/catalog/repository.ts";
import { canConfirm } from "../server/orders/gate.ts";
import { buildOrderFromLines } from "../server/pipeline/buildOrder.ts";
import { DEFAULT_PIPELINE_CONFIG } from "../server/pipeline/config.ts";
import {
  ExtractionResultSchema,
  GeminiExtractionService,
  type ExtractionResult,
} from "../server/pipeline/extract.ts";
import { matchProduct } from "../server/pipeline/match.ts";
import { parseLine } from "../server/pipeline/parse.ts";
import { resolveLine } from "../server/pipeline/resolve.ts";

function mimeTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    default:
      return "image/jpeg";
  }
}

function printHeading(title: string): void {
  console.log(`\n=== ${title} ===`);
}

function parseArgs(argv: string[]): { imagePath: string; cached: boolean } {
  let cached = false;
  let imagePath = "";

  for (const arg of argv) {
    if (arg === "--cached") {
      cached = true;
    } else if (!arg.startsWith("-") && !imagePath) {
      imagePath = arg;
    }
  }

  if (!imagePath) {
    console.error(
      "Usage: npm run demo:trace -- <image-path> [--cached]",
    );
    process.exit(1);
  }

  return { imagePath, cached };
}

async function main(): Promise<void> {
  const { imagePath: rawPath, cached } = parseArgs(process.argv.slice(2));
  const imagePath = resolve(rawPath);

  if (!existsSync(imagePath)) {
    console.error(`Image not found: ${imagePath}`);
    process.exit(1);
  }

  const ext = extname(imagePath);
  const name = basename(imagePath, ext);
  const mimeType = mimeTypeForExt(ext);
  const stats = statSync(imagePath);
  const imageBuffer = readFileSync(imagePath);

  // 1. Image info
  printHeading("1. IMAGE INFO");
  console.log(`Path: ${imagePath}`);
  console.log(`Size: ${stats.size} bytes (${(stats.size / 1024).toFixed(1)} KB)`);
  console.log(`Type: ${mimeType}`);

  // 2. RAW extraction output
  printHeading("2. RAW EXTRACTION OUTPUT");
  let extraction: ExtractionResult;
  const cachePath = resolve("eval/cache", `${name}.json`);

  if (cached) {
    if (!existsSync(cachePath)) {
      console.error(`Cached extraction not found at: ${cachePath}`);
      process.exit(1);
    }
    const rawCache = JSON.parse(readFileSync(cachePath, "utf-8")) as {
      model?: string;
      extractedAt?: string;
      rawLines?: unknown;
    };
    extraction = ExtractionResultSchema.parse({ rawLines: rawCache.rawLines });
    console.log(
      `Source: cache (${cachePath}, model=${rawCache.model ?? "unknown"}, extractedAt=${rawCache.extractedAt ?? "unknown"})`,
    );
  } else {
    const extractor = new GeminiExtractionService();
    extraction = await extractor.extract(imageBuffer, mimeType);
    console.log(
      `Source: live Gemini (${process.env.VISION_MODEL ?? "gemini-3.8-flash"})`,
    );
  }

  console.log(JSON.stringify(extraction, null, 2));
  for (const [idx, line] of extraction.rawLines.entries()) {
    console.log(
      `  line-${idx + 1}: text=${JSON.stringify(line.text)} | legibility=${line.legibility}`,
    );
  }

  const catalogRepo = new JsonCatalogRepository();
  const catalog = catalogRepo.all();

  // 3. Parsed fields per line
  printHeading("3. PARSED FIELDS PER LINE");
  const parsedLines = extraction.rawLines.map((raw, idx) =>
    parseLine(raw.text, {
      lineId: `line-${idx + 1}`,
      extractionConfidence: raw.legibility,
    }),
  );
  for (const p of parsedLines) {
    console.log(
      `  ${p.lineId}: productPhrase=${JSON.stringify(p.productPhrase)} | sizePhrase=${JSON.stringify(p.sizePhrase)} | qty=${p.qty} | unitPhrase=${JSON.stringify(p.unitPhrase)} | extractionConfidence=${p.extractionConfidence}`,
    );
  }

  // 4. Top 3 match candidates + scores per line
  printHeading("4. TOP 3 MATCH CANDIDATES + SCORES PER LINE");
  const candidatesPerLine = parsedLines.map((p) => matchProduct(p, catalog));
  for (const [idx, candidates] of candidatesPerLine.entries()) {
    const lineId = parsedLines[idx].lineId;
    if (candidates.length === 0) {
      console.log(`  ${lineId}: (no candidates)`);
      continue;
    }
    const formatted = candidates
      .map((c) => {
        const product = catalogRepo.getProduct(c.productId);
        return `${c.productId} (${product?.name ?? "?"}) = ${c.score}`;
      })
      .join(" | ");
    console.log(`  ${lineId}: ${formatted}`);
  }

  // 5. Decision per line
  printHeading("5. DECISION PER LINE");
  const resolvedLines = parsedLines.map((p, idx) =>
    resolveLine(p, candidatesPerLine[idx], catalog, DEFAULT_PIPELINE_CONFIG),
  );
  for (const line of resolvedLines) {
    console.log(
      `  ${line.lineId}: status=${line.status} | reasons=[${line.reasons.join(", ")}] | confidence=(extraction=${line.confidence.extraction}, match=${line.confidence.match}, overall=${line.confidence.overall})`,
    );
    if (line.clarification) {
      console.log(`    clarification: ${line.clarification.question}`);
    }
  }

  // 6. Final order
  printHeading("6. FINAL ORDER");
  const order = buildOrderFromLines({
    orderId: `trace-${name}`,
    imageRef: basename(imagePath),
    rawLines: extraction.rawLines,
    catalog,
    config: DEFAULT_PIPELINE_CONFIG,
  });
  for (const line of order.lines) {
    if (line.resolved) {
      const product = catalogRepo.getProduct(line.resolved.productId);
      const variant = catalogRepo.getVariant(line.resolved.variantId);
      console.log(
        `  ${line.lineId} [${line.status}]: ${product?.name ?? line.resolved.productId} (${variant?.label ?? line.resolved.variantId}) x ${line.resolved.qty} = ₹${line.resolved.lineTotal}`,
      );
    } else {
      console.log(
        `  ${line.lineId} [${line.status}]: "${line.rawText}" -> unresolved`,
      );
    }
  }
  console.log(`Total: ₹${order.total}`);
  console.log(`Summary: ${JSON.stringify(order.summary)}`);

  // 7. Gate result
  printHeading("7. GATE RESULT");
  const gate = canConfirm(order, catalogRepo);
  console.log(`canConfirm: ${gate.ok}`);
  console.log(
    `blockingLines: ${gate.blockingLineIds.length > 0 ? gate.blockingLineIds.join(", ") : "(none)"}`,
  );
}

main().catch((err) => {
  console.error("demo:trace failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
