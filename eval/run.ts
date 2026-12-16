import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JsonCatalogRepository } from "../server/catalog/repository.ts";
import { buildOrderFromLines } from "../server/pipeline/buildOrder.ts";
import {
  DEFAULT_PIPELINE_CONFIG,
  type PipelineConfig,
} from "../server/pipeline/config.ts";
import {
  ExtractionResultSchema,
  GeminiExtractionService,
  type ExtractionService,
  type RawLine,
} from "../server/pipeline/extract.ts";
import { buildAuditEntry, JsonlAuditLogger } from "../server/policy/audit.ts";
import {
  createDefaultPolicyRules,
  decide,
  DEFAULT_POLICY_CONFIG,
  type PolicyDecisionType,
} from "../server/policy/policy.ts";
import { generateSyntheticImages } from "./generate-synthetic.ts";
import {
  evaluateImage,
  GroundTruthFileSchema,
  summarizeEval,
  type EvalSummary,
  type GroundTruthLine,
} from "./metrics.ts";

const EVAL_DIR = dirname(fileURLToPath(import.meta.url));
const IMAGES_DIR = resolve(EVAL_DIR, "images");
const GROUND_TRUTH_DIR = resolve(EVAL_DIR, "ground-truth");
const CACHE_DIR = resolve(EVAL_DIR, "cache");
const REPORT_PATH = resolve(EVAL_DIR, "report.md");

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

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

interface EvalCase {
  name: string;
  imagePath: string;
  mimeType: string;
  groundTruth: GroundTruthLine[];
  rawLines: RawLine[];
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function fmtConf(value: number | null): string {
  return value === null ? "n/a" : value.toFixed(3);
}

async function loadCases(refreshCache: boolean): Promise<EvalCase[]> {
  mkdirSync(IMAGES_DIR, { recursive: true });
  mkdirSync(CACHE_DIR, { recursive: true });

  let imageFiles = readdirSync(IMAGES_DIR)
    .filter((f) => IMAGE_EXTENSIONS.has(extname(f).toLowerCase()))
    .sort();

  if (imageFiles.length === 0) {
    generateSyntheticImages(false);
    imageFiles = readdirSync(IMAGES_DIR)
      .filter((f) => IMAGE_EXTENSIONS.has(extname(f).toLowerCase()))
      .sort();
  }

  let extractor: ExtractionService | null = null;
  const cases: EvalCase[] = [];

  for (const file of imageFiles) {
    const ext = extname(file);
    const name = basename(file, ext);
    const gtPath = resolve(GROUND_TRUTH_DIR, `${name}.json`);

    if (!existsSync(gtPath)) {
      console.warn(`[eval] Skipping ${file}: missing ground truth at ${gtPath}`);
      continue;
    }

    const groundTruth = GroundTruthFileSchema.parse(
      JSON.parse(readFileSync(gtPath, "utf-8")),
    );

    const cachePath = resolve(CACHE_DIR, `${name}.json`);
    let rawLines: RawLine[];

    if (!refreshCache && existsSync(cachePath)) {
      const cached = ExtractionResultSchema.parse(
        JSON.parse(readFileSync(cachePath, "utf-8")),
      );
      rawLines = cached.rawLines;
    } else {
      if (!extractor) {
        extractor = new GeminiExtractionService();
      }
      const imageBuffer = readFileSync(resolve(IMAGES_DIR, file));
      const extracted = await extractor.extract(
        imageBuffer,
        mimeTypeForExt(ext),
      );
      rawLines = extracted.rawLines;
      writeFileSync(
        cachePath,
        JSON.stringify(
          {
            model: process.env.VISION_MODEL ?? "gemini-3.8-flash",
            extractedAt: new Date().toISOString(),
            rawLines,
          },
          null,
          2,
        ),
      );
    }

    cases.push({
      name,
      imagePath: resolve(IMAGES_DIR, file),
      mimeType: mimeTypeForExt(ext),
      groundTruth,
      rawLines,
    });
  }

  return cases;
}

interface PolicyCaseResult {
  imageName: string;
  decision: PolicyDecisionType;
  failedRules: string[];
  isWrongAutoConfirm: boolean;
}

interface PolicyEvalSummary {
  totalOrders: number;
  autoConfirmedCount: number;
  autoConfirmRate: number;
  wrongAutoConfirmCount: number;
  wrongAutoConfirmRate: number;
  cases: PolicyCaseResult[];
}

function evaluateCases(
  cases: EvalCase[],
  config: PipelineConfig,
  auditLogger?: JsonlAuditLogger,
): { summary: EvalSummary; policySummary: PolicyEvalSummary } {
  const catalogRepo = new JsonCatalogRepository();
  const catalog = catalogRepo.all();
  const policyRules = createDefaultPolicyRules(
    DEFAULT_POLICY_CONFIG,
    catalogRepo,
  );

  const policyCases: PolicyCaseResult[] = [];
  const imageResults = cases.map((c) => {
    const order = buildOrderFromLines({
      orderId: `eval-${c.name}`,
      imageRef: c.imagePath,
      rawLines: c.rawLines,
      catalog,
      config,
    });
    const imageResult = evaluateImage(c.name, c.groundTruth, order.lines);

    const policyResult = decide(order, policyRules);
    auditLogger?.log(
      buildAuditEntry(
        order,
        policyResult,
        DEFAULT_POLICY_CONFIG.THRESHOLDS_VERSION,
        true,
      ),
    );

    const hasWrongLine =
      imageResult.silentWrongCount > 0 ||
      imageResult.extraLines.length > 0 ||
      imageResult.lines.some((l) => !l.isOverallCorrect);
    const isWrongAutoConfirm =
      policyResult.decision === "AUTO_CONFIRM" && hasWrongLine;

    policyCases.push({
      imageName: c.name,
      decision: policyResult.decision,
      failedRules: policyResult.failedRules,
      isWrongAutoConfirm,
    });

    return imageResult;
  });

  const summary = summarizeEval(imageResults);
  const totalOrders = policyCases.length;
  const autoConfirmedCount = policyCases.filter(
    (p) => p.decision === "AUTO_CONFIRM",
  ).length;
  const wrongAutoConfirmCount = policyCases.filter(
    (p) => p.isWrongAutoConfirm,
  ).length;

  return {
    summary,
    policySummary: {
      totalOrders,
      autoConfirmedCount,
      autoConfirmRate: totalOrders === 0 ? 0 : autoConfirmedCount / totalOrders,
      wrongAutoConfirmCount,
      wrongAutoConfirmRate:
        autoConfirmedCount === 0
          ? 0
          : wrongAutoConfirmCount / autoConfirmedCount,
      cases: policyCases,
    },
  };
}

function formatReportMarkdown(
  summary: EvalSummary,
  policySummary: PolicyEvalSummary,
  config: PipelineConfig,
): string {
  const lines: string[] = [];
  lines.push("# SnapOrder Evaluation Report");
  lines.push("");
  lines.push(
    `**Summary:** ${summary.matchedCorrectCount} of ${summary.totalExpectedLines} lines matched correctly (${summary.matchedCount} auto-MATCHED, ${summary.silentWrongCount} silent-wrong).`,
  );
  lines.push("");
  lines.push(
    `**Config:** \`MIN_SCORE=${config.MIN_SCORE}\`, \`MARGIN=${config.MARGIN}\`, \`MIN_LEGIBILITY=${config.MIN_LEGIBILITY}\``,
  );
  lines.push("");
  lines.push("## Overall Metrics");
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("| --- | --- |");
  lines.push(
    `| Extraction accuracy (rawText similarity) | ${pct(summary.extractionAccuracy)} |`,
  );
  lines.push(
    `| Match accuracy (correct among auto-MATCHED) | ${pct(summary.matchAccuracy)} (${summary.matchedCorrectCount}/${summary.matchedCount}) |`,
  );
  lines.push(
    `| Status accuracy (expected vs actual) | ${pct(summary.statusAccuracy)} (${summary.statusCorrectCount}/${summary.totalExpectedLines}) |`,
  );
  lines.push(
    `| Silent-wrong rate (target = 0) | ${pct(summary.silentWrongRate)} (${summary.silentWrongCount}/${summary.matchedCount}) |`,
  );
  lines.push(
    `| Over-asking rate (clear -> NEEDS_CLARIFICATION) | ${pct(summary.overAskingRate)} (${summary.overAskingCount}/${summary.clearExpectedCount}) |`,
  );
  lines.push(
    `| Avg confidence (correct vs incorrect) | ${fmtConf(summary.avgConfidenceCorrect)} vs ${fmtConf(summary.avgConfidenceIncorrect)} |`,
  );
  lines.push("");
  lines.push("## Per-Image Breakdown");
  lines.push("");
  lines.push(
    "| Image | Lines | Extraction | Matched Correct | Status Correct | Silent-Wrong | Over-Asking |",
  );
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const img of summary.images) {
    lines.push(
      `| ${img.imageName} | ${img.lines.length} | ${pct(img.extractionAccuracy)} | ${img.matchedCorrectCount}/${img.matchedCount} | ${img.statusCorrectCount}/${img.lines.length} | ${img.silentWrongCount} | ${img.overAskingCount} |`,
    );
  }
  lines.push("");
  lines.push("## Failures & Debug Details");
  lines.push("");

  const failures = summary.images.flatMap((img) =>
    img.lines.filter((l) => !l.isOverallCorrect),
  );
  const extras = summary.images.flatMap((img) => img.extraLines);

  if (failures.length === 0 && extras.length === 0) {
    lines.push("No line-level failures.");
  } else {
    lines.push(
      "| Image | Expected | Actual | Expected Status | Actual Status | Reason Codes | Notes |",
    );
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const f of failures) {
      const expTarget = f.expected.expectedProductId
        ? `${f.expected.expectedProductId}/${f.expected.expectedVariantId} x${f.expected.expectedQty}`
        : "-";
      const actTarget = f.actual?.resolved
        ? `${f.actual.resolved.productId}/${f.actual.resolved.variantId} x${f.actual.resolved.qty}`
        : "-";
      const reasons = f.actual?.reasons.join(", ") || "-";
      const note = f.isSilentWrong
        ? `SILENT-WRONG (got ${actTarget}, expected ${expTarget})`
        : f.isOverAsking
          ? "OVER-ASKING"
          : f.actual === null
            ? "MISSED_BY_OCR"
            : "STATUS_MISMATCH";
      lines.push(
        `| ${f.imageName} | ${f.expected.rawText} | ${f.actual?.rawText ?? "(missing)"} | ${f.expected.expectedStatus} | ${f.actual?.status ?? "MISSING"} | ${reasons} | ${note} |`,
      );
    }
    for (const e of extras) {
      const reasons = e.actual.reasons.join(", ") || "-";
      lines.push(
        `| ${e.imageName} | (none) | ${e.actual.rawText} | - | ${e.actual.status} | ${reasons} | ${e.isSilentWrong ? "EXTRA_SILENT_WRONG" : "EXTRA_LINE"} |`,
      );
    }
  }
  lines.push("");
  lines.push("## Auto-Confirm Policy");
  lines.push("");
  lines.push(
    `**Policy Config:** \`AUTO_THRESHOLD=${DEFAULT_POLICY_CONFIG.AUTO_THRESHOLD}\`, \`MIN_LEGIBILITY=${DEFAULT_POLICY_CONFIG.MIN_LEGIBILITY}\`, \`MAX_ORDER_TOTAL=${DEFAULT_POLICY_CONFIG.MAX_ORDER_TOTAL}\`, \`MAX_QTY_PER_LINE=${DEFAULT_POLICY_CONFIG.MAX_QTY_PER_LINE}\`, \`THRESHOLDS_VERSION=${DEFAULT_POLICY_CONFIG.THRESHOLDS_VERSION}\``,
  );
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("| --- | --- |");
  lines.push(
    `| Auto-confirm rate | ${pct(policySummary.autoConfirmRate)} (${policySummary.autoConfirmedCount}/${policySummary.totalOrders}) |`,
  );
  lines.push(
    `| Wrong-auto-confirm rate (target = 0) | ${pct(policySummary.wrongAutoConfirmRate)} (${policySummary.wrongAutoConfirmCount}/${policySummary.autoConfirmedCount}) |`,
  );
  lines.push("");
  lines.push("| Image | Decision | Failed Rules | Wrong Auto-Confirm |");
  lines.push("| --- | --- | --- | --- |");
  for (const c of policySummary.cases) {
    lines.push(
      `| ${c.imageName} | ${c.decision} | ${c.failedRules.join(", ") || "-"} | ${c.isWrongAutoConfirm} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

function runSweep(cases: EvalCase[]): void {
  const minScores = [0.35, 0.45, 0.5, 0.55, 0.65, 0.75];
  const margins = [0.05, 0.1, 0.15, 0.2, 0.25];

  const rows: Array<Record<string, string | number>> = [];
  for (const MIN_SCORE of minScores) {
    for (const MARGIN of margins) {
      const { summary } = evaluateCases(cases, {
        ...DEFAULT_PIPELINE_CONFIG,
        MIN_SCORE,
        MARGIN,
      });
      rows.push({
        MIN_SCORE,
        MARGIN,
        SilentWrong: summary.silentWrongCount,
        SilentWrongRate: pct(summary.silentWrongRate),
        OverAsking: summary.overAskingCount,
        OverAskingRate: pct(summary.overAskingRate),
        MatchAcc: pct(summary.matchAccuracy),
        StatusAcc: pct(summary.statusAccuracy),
      });
    }
  }

  console.log("\nThreshold Sweep (MIN_SCORE x MARGIN):");
  console.table(rows);
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const refreshCache = args.has("--no-cache") || args.has("--refresh");
  const sweep = args.has("--sweep");

  const cases = await loadCases(refreshCache);
  if (cases.length === 0) {
    console.error("[eval] No image + ground-truth pairs found in eval/.");
    process.exitCode = 1;
    return;
  }

  if (sweep) {
    runSweep(cases);
    return;
  }

  const auditLogger = new JsonlAuditLogger();
  const { summary, policySummary } = evaluateCases(
    cases,
    DEFAULT_PIPELINE_CONFIG,
    auditLogger,
  );
  const report = formatReportMarkdown(
    summary,
    policySummary,
    DEFAULT_PIPELINE_CONFIG,
  );
  writeFileSync(REPORT_PATH, report, "utf-8");

  console.log(
    `\n[eval] ${summary.matchedCorrectCount} of ${summary.totalExpectedLines} lines matched correctly (${summary.matchedCount} auto-MATCHED, ${summary.silentWrongCount} silent-wrong)`,
  );
  console.table([
    {
      ExtractionAcc: pct(summary.extractionAccuracy),
      MatchAcc: pct(summary.matchAccuracy),
      StatusAcc: pct(summary.statusAccuracy),
      SilentWrong: `${summary.silentWrongCount} (${pct(summary.silentWrongRate)})`,
      OverAsking: `${summary.overAskingCount} (${pct(summary.overAskingRate)})`,
      ConfCorrect: fmtConf(summary.avgConfidenceCorrect),
      ConfIncorrect: fmtConf(summary.avgConfidenceIncorrect),
    },
  ]);

  console.table(
    summary.images.map((img) => ({
      Image: img.imageName,
      Lines: img.lines.length,
      Extraction: pct(img.extractionAccuracy),
      Matched: `${img.matchedCorrectCount}/${img.matchedCount}`,
      StatusOK: `${img.statusCorrectCount}/${img.lines.length}`,
      SilentWrong: img.silentWrongCount,
      OverAsking: img.overAskingCount,
    })),
  );

  const failures = summary.images.flatMap((img) =>
    img.lines.filter((l) => !l.isOverallCorrect),
  );
  if (failures.length > 0) {
    console.log("\nFailures:");
    console.table(
      failures.map((f) => ({
        Image: f.imageName,
        Expected: f.expected.rawText,
        Actual: f.actual?.rawText ?? "(missing)",
        ExpStatus: f.expected.expectedStatus,
        ActStatus: f.actual?.status ?? "MISSING",
        Reasons: f.actual?.reasons.join(", ") || "-",
        SilentWrong: f.isSilentWrong,
      })),
    );
  }

  console.log("\nAuto-Confirm Policy Replay:");
  console.table([
    {
      AutoConfirmRate: `${pct(policySummary.autoConfirmRate)} (${policySummary.autoConfirmedCount}/${policySummary.totalOrders})`,
      WrongAutoConfirmRate: `${pct(policySummary.wrongAutoConfirmRate)} (${policySummary.wrongAutoConfirmCount}/${policySummary.autoConfirmedCount})`,
    },
  ]);
  console.table(
    policySummary.cases.map((c) => ({
      Image: c.imageName,
      Decision: c.decision,
      FailedRules: c.failedRules.join(", ") || "-",
      WrongAutoConfirm: c.isWrongAutoConfirm,
    })),
  );

  console.log(`\n[eval] Report written to ${REPORT_PATH}`);

  if (policySummary.wrongAutoConfirmCount > 0) {
    console.error(
      `[eval] FAIL: Wrong-auto-confirm count is ${policySummary.wrongAutoConfirmCount} (target = 0).`,
    );
    process.exitCode = 1;
  }

  if (summary.silentWrongCount > 0) {
    console.error(
      `[eval] FAIL: Silent-wrong count is ${summary.silentWrongCount} (target = 0).`,
    );
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("[eval] Error:", err);
  process.exitCode = 1;
});
