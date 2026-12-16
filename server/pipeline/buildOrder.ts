import {
  OrderSchema,
  type Catalog,
  type Order,
  type OrderLine,
} from "../../shared/schemas.js";
import { DEFAULT_PIPELINE_CONFIG, type PipelineConfig } from "./config.js";
import type { ExtractionService, RawLine } from "./extract.js";
import { matchProduct } from "./match.js";
import { parseLine } from "./parse.js";
import { resolveLine } from "./resolve.js";

export interface BuildOrderInput {
  orderId: string;
  imageRef: string;
  rawLines: RawLine[];
  catalog: Catalog;
  config?: PipelineConfig;
}

export function buildOrderFromLines(input: BuildOrderInput): Order {
  const config = input.config ?? DEFAULT_PIPELINE_CONFIG;

  const lines: OrderLine[] = input.rawLines.map((raw, idx) => {
    const parsed = parseLine(raw.text, {
      lineId: `line-${idx + 1}`,
      extractionConfidence: raw.legibility,
    });
    const candidates = matchProduct(parsed, input.catalog);
    return resolveLine(parsed, candidates, input.catalog, config);
  });

  const total = Number(
    lines
      .reduce((sum, line) => sum + (line.resolved?.lineTotal ?? 0), 0)
      .toFixed(2),
  );

  const summary = {
    matched: lines.filter((l) => l.status === "MATCHED").length,
    needsClarification: lines.filter((l) => l.status === "NEEDS_CLARIFICATION")
      .length,
    notOnList: lines.filter((l) => l.status === "NOT_ON_LIST").length,
    edited: lines.filter((l) => l.status === "EDITED").length,
    totalLines: lines.length,
  };

  return OrderSchema.parse({
    orderId: input.orderId,
    imageRef: input.imageRef,
    lines,
    total,
    summary,
    state: "DRAFT",
  });
}

export async function runOrderPipeline(params: {
  orderId: string;
  imageRef: string;
  imageBuffer: Buffer;
  mimeType?: string;
  extractor: ExtractionService;
  catalog: Catalog;
  config?: PipelineConfig;
}): Promise<Order> {
  const { rawLines } = await params.extractor.extract(
    params.imageBuffer,
    params.mimeType,
  );
  return buildOrderFromLines({
    orderId: params.orderId,
    imageRef: params.imageRef,
    rawLines,
    catalog: params.catalog,
    config: params.config,
  });
}
