import { ParsedLineSchema, type ParsedLine } from "../../shared/schemas.ts";

const SIZE_UNIT_MAP: Record<string, string> = {
  kg: "kg",
  kgs: "kg",
  kilo: "kg",
  kilos: "kg",
  g: "g",
  gm: "g",
  gms: "g",
  gram: "g",
  grams: "g",
  l: "l",
  ltr: "l",
  ltrs: "l",
  liter: "l",
  liters: "l",
  litre: "l",
  litres: "l",
  ml: "ml",
  mls: "ml",
};

const COUNT_UNIT_MAP: Record<string, string> = {
  pkt: "pkt",
  pkts: "pkt",
  packet: "pkt",
  packets: "pkt",
  pack: "pack",
  packs: "pack",
  box: "box",
  boxes: "box",
  dz: "dozen",
  doz: "dozen",
  dozen: "dozen",
  dozens: "dozen",
  pc: "pcs",
  pcs: "pcs",
  piece: "pcs",
  pieces: "pcs",
  tray: "tray",
  trays: "tray",
  bag: "bag",
  bags: "bag",
  bottle: "bottle",
  bottles: "bottle",
  sachet: "sachet",
  sachets: "sachet",
};

const SIZE_UNIT_PATTERN = Object.keys(SIZE_UNIT_MAP).join("|");
const COUNT_UNIT_PATTERN = Object.keys(COUNT_UNIT_MAP).join("|");

export interface ParseLineOptions {
  lineId?: string;
  extractionConfidence?: number;
}

export function normalizeSizeUnit(unit: string): string {
  const lower = unit.toLowerCase();
  return SIZE_UNIT_MAP[lower] ?? lower;
}

export function normalizeCountUnit(unit: string): string {
  const lower = unit.toLowerCase();
  return COUNT_UNIT_MAP[lower] ?? lower;
}

export function parseLine(
  rawText: string,
  options: ParseLineOptions = {},
): ParsedLine {
  const lineId = options.lineId ?? "line-1";
  const extractionConfidence = options.extractionConfidence ?? 1;

  // Strip leading list markers like "1. ", "2) ", "- ", "* "
  let text = rawText.trim().replace(/^(?:\d+[.)]\s+|[-*•]\s+)/, "").trim();

  // Blank line or line with only a number
  if (!text || /^\d+(?:\.\d+)?$/.test(text)) {
    return ParsedLineSchema.parse({
      lineId,
      rawText,
      productPhrase: "",
      sizePhrase: null,
      qty: null,
      unitPhrase: null,
      extractionConfidence,
    });
  }

  let sizePhrase: string | null = null;
  let qty: number | null = null;
  let unitPhrase: string | null = null;

  // 1. Extract explicit multiplier qty like "2x", "2 x", "x2"
  const multPrefixRe = /^(\d+(?:\.\d+)?)\s*x\b\s*/i;
  const multSuffixRe = /\s*\bx\s*(\d+(?:\.\d+)?)$|\s+(\d+(?:\.\d+)?)\s*x$/i;

  const prefixMult = text.match(multPrefixRe);
  if (prefixMult) {
    qty = Number(prefixMult[1]);
    text = text.slice(prefixMult[0].length).trim();
  } else {
    const suffixMult = text.match(multSuffixRe);
    if (suffixMult) {
      qty = Number(suffixMult[1] ?? suffixMult[2]);
      text = text.slice(0, suffixMult.index).trim();
    }
  }

  // 2. Extract size expression like "1kg", "5 kg", "500gm", "1 ltr"
  const sizeRe = new RegExp(
    `\\b(\\d+(?:\\.\\d+)?)\\s*(${SIZE_UNIT_PATTERN})\\b`,
    "i",
  );
  const sizeMatch = text.match(sizeRe);
  if (sizeMatch && sizeMatch.index !== undefined) {
    const num = sizeMatch[1];
    const normUnit = normalizeSizeUnit(sizeMatch[2]);
    sizePhrase = `${num}${normUnit}`;
    text = (
      text.slice(0, sizeMatch.index) +
      " " +
      text.slice(sizeMatch.index + sizeMatch[0].length)
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  // 3. Extract qty + count unit like "2 box", "1 dozen", "3 pkt"
  const qtyUnitRe = new RegExp(
    `\\b(\\d+(?:\\.\\d+)?)\\s*(${COUNT_UNIT_PATTERN})\\b`,
    "i",
  );
  const qtyUnitMatch = text.match(qtyUnitRe);
  if (qtyUnitMatch && qtyUnitMatch.index !== undefined) {
    if (qty === null) {
      qty = Number(qtyUnitMatch[1]);
    }
    unitPhrase = normalizeCountUnit(qtyUnitMatch[2]);
    text = (
      text.slice(0, qtyUnitMatch.index) +
      " " +
      text.slice(qtyUnitMatch.index + qtyUnitMatch[0].length)
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  // 4. Handle trailing bare number:
  //    - If sizePhrase is already known (e.g. "Surf 1kg 6"), trailing "6" is qty.
  //    - If sizePhrase is null and qty is null (e.g. "sugar 1"), it's ambiguous
  //      (qty or size?) -> strip it from productPhrase, leave qty=null & sizePhrase=null.
  const trailingNumRe = /\s+(\d+(?:\.\d+)?)$/;
  const trailingNumMatch = text.match(trailingNumRe);
  if (trailingNumMatch && trailingNumMatch.index !== undefined) {
    const num = Number(trailingNumMatch[1]);
    if (qty === null && sizePhrase !== null) {
      qty = num;
    }
    // Either consumed as qty or intentionally left ambiguous (not picked)
    text = text.slice(0, trailingNumMatch.index).trim();
  }

  // 5. Handle leading bare number without unit if qty is still null (e.g. "2 maggi", "2 Oat Milk 1L")
  const leadingNumRe = /^(\d+(?:\.\d+)?)\s+/;
  const leadingNumMatch = text.match(leadingNumRe);
  if (leadingNumMatch && qty === null) {
    // Leading number before product name like "2 maggi" or "2 Oat Milk 1L" is qty
    qty = Number(leadingNumMatch[1]);
    text = text.slice(leadingNumMatch[0].length).trim();
  }

  const productPhrase = text.replace(/\s+/g, " ").trim();

  return ParsedLineSchema.parse({
    lineId,
    rawText,
    productPhrase,
    sizePhrase,
    qty,
    unitPhrase,
    extractionConfidence,
  });
}
