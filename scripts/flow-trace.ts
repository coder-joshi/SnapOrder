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

function printStage(title: string, explanation: string): void {
  console.log(`\n=== ${title} ===`);
  console.log(`Why: ${explanation}`);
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
    console.error("Usage: npm run flow:trace -- <image-path> [--cached]");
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

  printStage(
    "Stage 1: Image Upload",
    "multer (server/app.ts) reads the uploaded photo into memory as a raw Buffer (max 10 MB).",
  );
  console.log(`  file=${basename(imagePath)} | size=${stats.size} bytes | mime=${mimeType}`);

  printStage(
    "Stage 2: Extractor (GeminiExtractionService)",
    "AI vision model transcribes each line verbatim and scores legibility (0..1) without seeing the catalog.",
  );
  let extraction: ExtractionResult;
  const cachePath = resolve("eval/cache", `${name}.json`);

  if (cached) {
    if (!existsSync(cachePath)) {
      console.error(`Cached extraction not found at: ${cachePath}`);
      process.exit(1);
    }
    const rawCache = JSON.parse(readFileSync(cachePath, "utf-8")) as {
      rawLines?: unknown;
    };
    extraction = ExtractionResultSchema.parse({ rawLines: rawCache.rawLines });
    console.log(`  source=cache (${cachePath})`);
  } else {
    const extractor = new GeminiExtractionService();
    extraction = await extractor.extract(imageBuffer, mimeType);
    console.log(`  source=live Gemini (${process.env.VISION_MODEL ?? "gemini-3.8-flash"})`);
  }
  for (const [idx, line] of extraction.rawLines.entries()) {
    console.log(`  line-${idx + 1}: text=${JSON.stringify(line.text)} | legibility=${line.legibility}`);
  }

  const catalogRepo = new JsonCatalogRepository();
  const catalog = catalogRepo.all();

  printStage(
    "Stage 3: Parser (parseLine)",
    "Deterministic regexes split qty, sizePhrase, and unitPhrase from productPhrase.",
  );
  const parsedLines = extraction.rawLines.map((raw, idx) =>
    parseLine(raw.text, {
      lineId: `line-${idx + 1}`,
      extractionConfidence: raw.legibility,
    }),
  );
  for (const p of parsedLines) {
    console.log(
      `  ${p.lineId}: product=${JSON.stringify(p.productPhrase)} | size=${JSON.stringify(p.sizePhrase)} | qty=${p.qty}`,
    );
  }

  printStage(
    "Stage 4: Matcher (Fuse.js)",
    "matcher (Fuse.js) finds the top 3 closest catalog products by name and aliases.",
  );
  const candidatesPerLine = parsedLines.map((p) => matchProduct(p, catalog));
  for (const [idx, candidates] of candidatesPerLine.entries()) {
    const summary = candidates.map((c) => `${c.productId}=${c.score}`).join(" | ");
    console.log(`  ${parsedLines[idx].lineId}: ${summary || "(none)"}`);
  }

  printStage(
    "Stage 5: Resolver (resolveLine)",
    "Deterministic thresholds (MIN_SCORE=0.5, MARGIN=0.1, MIN_LEGIBILITY=0.55) decide MATCHED vs NEEDS_CLARIFICATION vs NOT_ON_LIST.",
  );
  const resolvedLines = parsedLines.map((p, idx) =>
    resolveLine(p, candidatesPerLine[idx], catalog, DEFAULT_PIPELINE_CONFIG),
  );
  for (const line of resolvedLines) {
    console.log(
      `  ${line.lineId}: ${line.status} | reasons=[${line.reasons.join(", ")}] | overall=${line.confidence.overall}`,
    );
  }

  printStage(
    "Stage 6: Order Builder (buildOrderFromLines)",
    "Sums resolved lineTotals and counts statuses into a DRAFT Order.",
  );
  const order = buildOrderFromLines({
    orderId: `flow-${name}`,
    imageRef: basename(imagePath),
    rawLines: extraction.rawLines,
    catalog,
    config: DEFAULT_PIPELINE_CONFIG,
  });
  console.log(`  total=₹${order.total} | summary=${JSON.stringify(order.summary)}`);

  printStage(
    "Stage 7: Confirm Gate (canConfirm)",
    "Server gate blocks confirmation (HTTP 409) until every line is MATCHED or EDITED.",
  );
  const gate = canConfirm(order, catalogRepo);
  console.log(`  canConfirm=${gate.ok} | blockingLines=[${gate.blockingLineIds.join(", ")}]`);
}

main().catch((err) => {
  console.error("flow:trace failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
