import { z } from "zod";
import { LineStatusSchema, type OrderLine } from "../shared/schemas.ts";

export const GroundTruthLineSchema = z.object({
  rawText: z.string(),
  expectedProductId: z.string().nullable(),
  expectedVariantId: z.string().nullable(),
  expectedQty: z.number().positive().nullable(),
  expectedStatus: LineStatusSchema,
});

export type GroundTruthLine = z.infer<typeof GroundTruthLineSchema>;

export const GroundTruthFileSchema = z.array(GroundTruthLineSchema);

export interface LineEvalResult {
  imageName: string;
  lineIndex: number;
  expected: GroundTruthLine;
  actual: OrderLine | null;
  rawTextSimilarity: number;
  statusMatch: boolean;
  isMatchedCorrect: boolean;
  isSilentWrong: boolean;
  isOverAsking: boolean;
  isOverallCorrect: boolean;
  confidence: number;
}

export interface ExtraActualLine {
  imageName: string;
  actual: OrderLine;
  isSilentWrong: boolean;
}

export interface ImageEvalResult {
  imageName: string;
  lines: LineEvalResult[];
  extraLines: ExtraActualLine[];
  extractionAccuracy: number;
  matchedCorrectCount: number;
  matchedCount: number;
  silentWrongCount: number;
  overAskingCount: number;
  statusCorrectCount: number;
}

export interface EvalSummary {
  images: ImageEvalResult[];
  totalExpectedLines: number;
  totalActualLines: number;
  extraActualLines: number;
  extractionAccuracy: number;
  matchedCount: number;
  matchedCorrectCount: number;
  matchAccuracy: number;
  statusCorrectCount: number;
  statusAccuracy: number;
  silentWrongCount: number;
  silentWrongRate: number;
  clearExpectedCount: number;
  overAskingCount: number;
  overAskingRate: number;
  avgConfidenceCorrect: number | null;
  avgConfidenceIncorrect: number | null;
}

function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array<number>(n + 1);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

export function rawTextSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;
  const dist = levenshtein(na, nb);
  return Math.max(0, Number((1 - dist / maxLen).toFixed(4)));
}

export function alignLines(
  expected: GroundTruthLine[],
  actual: OrderLine[],
): {
  pairs: Array<{ expected: GroundTruthLine; actual: OrderLine | null; similarity: number }>;
  extra: OrderLine[];
} {
  const usedActual = new Set<number>();
  const pairs: Array<{
    expected: GroundTruthLine;
    actual: OrderLine | null;
    similarity: number;
  }> = [];

  // Score all (i, j) pairs and greedily match highest similarity first
  const candidates: Array<{
    ei: number;
    ai: number;
    similarity: number;
    orderPenalty: number;
  }> = [];

  for (let ei = 0; ei < expected.length; ei++) {
    for (let ai = 0; ai < actual.length; ai++) {
      const similarity = rawTextSimilarity(expected[ei].rawText, actual[ai].rawText);
      const orderPenalty = Math.abs(ei - ai) * 0.001;
      candidates.push({ ei, ai, similarity, orderPenalty });
    }
  }

  candidates.sort((x, y) => {
    const scoreDiff = (y.similarity - y.orderPenalty) - (x.similarity - x.orderPenalty);
    return scoreDiff !== 0 ? scoreDiff : x.ei - y.ei;
  });

  const matchedExpected = new Map<number, { actual: OrderLine; similarity: number }>();

  for (const c of candidates) {
    if (matchedExpected.has(c.ei) || usedActual.has(c.ai)) {
      continue;
    }
    // Avoid pairing completely unrelated lines when counts differ
    if (expected.length !== actual.length && c.similarity < 0.2) {
      continue;
    }
    matchedExpected.set(c.ei, { actual: actual[c.ai], similarity: c.similarity });
    usedActual.add(c.ai);
  }

  for (let ei = 0; ei < expected.length; ei++) {
    const match = matchedExpected.get(ei);
    pairs.push({
      expected: expected[ei],
      actual: match?.actual ?? null,
      similarity: match?.similarity ?? 0,
    });
  }

  const extra = actual.filter((_, idx) => !usedActual.has(idx));
  return { pairs, extra };
}

export function evaluateImage(
  imageName: string,
  expected: GroundTruthLine[],
  actual: OrderLine[],
): ImageEvalResult {
  const { pairs, extra } = alignLines(expected, actual);

  const lines: LineEvalResult[] = pairs.map((pair, idx) => {
    const exp = pair.expected;
    const act = pair.actual;

    const statusMatch = act !== null && act.status === exp.expectedStatus;
    const isMatchedCorrect =
      act !== null &&
      act.status === "MATCHED" &&
      act.resolved !== null &&
      act.resolved.productId === exp.expectedProductId &&
      act.resolved.variantId === exp.expectedVariantId &&
      act.resolved.qty === exp.expectedQty;

    const isSilentWrong = act !== null && act.status === "MATCHED" && !isMatchedCorrect;
    const isOverAsking =
      exp.expectedStatus === "MATCHED" && act?.status === "NEEDS_CLARIFICATION";
    const isOverallCorrect =
      statusMatch && (act?.status !== "MATCHED" || isMatchedCorrect);

    return {
      imageName,
      lineIndex: idx + 1,
      expected: exp,
      actual: act,
      rawTextSimilarity: pair.similarity,
      statusMatch,
      isMatchedCorrect,
      isSilentWrong,
      isOverAsking,
      isOverallCorrect,
      confidence: act?.confidence.overall ?? 0,
    };
  });

  const extraLines: ExtraActualLine[] = extra.map((act) => ({
    imageName,
    actual: act,
    isSilentWrong: act.status === "MATCHED",
  }));

  const extractionAccuracy =
    lines.length > 0
      ? Number(
          (
            lines.reduce((sum, l) => sum + l.rawTextSimilarity, 0) /
            lines.length
          ).toFixed(4),
        )
      : 1;

  const matchedCount =
    lines.filter((l) => l.actual?.status === "MATCHED").length +
    extraLines.filter((e) => e.actual.status === "MATCHED").length;

  const matchedCorrectCount = lines.filter((l) => l.isMatchedCorrect).length;
  const silentWrongCount =
    lines.filter((l) => l.isSilentWrong).length +
    extraLines.filter((e) => e.isSilentWrong).length;
  const overAskingCount = lines.filter((l) => l.isOverAsking).length;
  const statusCorrectCount = lines.filter((l) => l.statusMatch).length;

  return {
    imageName,
    lines,
    extraLines,
    extractionAccuracy,
    matchedCorrectCount,
    matchedCount,
    silentWrongCount,
    overAskingCount,
    statusCorrectCount,
  };
}

export function summarizeEval(images: ImageEvalResult[]): EvalSummary {
  const allLines = images.flatMap((img) => img.lines);
  const allExtra = images.flatMap((img) => img.extraLines);

  const totalExpectedLines = allLines.length;
  const totalActualLines =
    allLines.filter((l) => l.actual !== null).length + allExtra.length;
  const extraActualLines = allExtra.length;

  const extractionAccuracy =
    totalExpectedLines > 0
      ? Number(
          (
            allLines.reduce((sum, l) => sum + l.rawTextSimilarity, 0) /
            totalExpectedLines
          ).toFixed(4),
        )
      : 1;

  const matchedCount = images.reduce((s, img) => s + img.matchedCount, 0);
  const matchedCorrectCount = images.reduce(
    (s, img) => s + img.matchedCorrectCount,
    0,
  );
  const matchAccuracy =
    matchedCount > 0
      ? Number((matchedCorrectCount / matchedCount).toFixed(4))
      : 1;

  const statusCorrectCount = images.reduce(
    (s, img) => s + img.statusCorrectCount,
    0,
  );
  const statusAccuracy =
    totalExpectedLines > 0
      ? Number((statusCorrectCount / totalExpectedLines).toFixed(4))
      : 1;

  const silentWrongCount = images.reduce((s, img) => s + img.silentWrongCount, 0);
  const silentWrongRate =
    matchedCount > 0
      ? Number((silentWrongCount / matchedCount).toFixed(4))
      : 0;

  const clearExpectedCount = allLines.filter(
    (l) => l.expected.expectedStatus === "MATCHED",
  ).length;
  const overAskingCount = images.reduce((s, img) => s + img.overAskingCount, 0);
  const overAskingRate =
    clearExpectedCount > 0
      ? Number((overAskingCount / clearExpectedCount).toFixed(4))
      : 0;

  const correctConfs = allLines
    .filter((l) => l.isOverallCorrect)
    .map((l) => l.confidence);
  const incorrectConfs = [
    ...allLines.filter((l) => !l.isOverallCorrect).map((l) => l.confidence),
    ...allExtra.map((e) => e.actual.confidence.overall),
  ];

  const avg = (nums: number[]): number | null =>
    nums.length > 0
      ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4))
      : null;

  return {
    images,
    totalExpectedLines,
    totalActualLines,
    extraActualLines,
    extractionAccuracy,
    matchedCount,
    matchedCorrectCount,
    matchAccuracy,
    statusCorrectCount,
    statusAccuracy,
    silentWrongCount,
    silentWrongRate,
    clearExpectedCount,
    overAskingCount,
    overAskingRate,
    avgConfidenceCorrect: avg(correctConfs),
    avgConfidenceIncorrect: avg(incorrectConfs),
  };
}
