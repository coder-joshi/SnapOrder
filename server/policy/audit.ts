import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { LineStatus, Order } from "../../shared/schemas.ts";
import type { PolicyDecision, PolicyDecisionType } from "./policy.ts";

export interface PerLineConfidenceAudit {
  lineId: string;
  status: LineStatus;
  extraction: number;
  match: number;
  overall: number;
}

export interface PolicyAuditEntry {
  orderId: string;
  decision: PolicyDecisionType;
  failedRules: string[];
  perLineConfidence: PerLineConfidenceAudit[];
  timestamp: string;
  thresholdsVersion: string;
  shadow: boolean;
}

export interface PolicyAuditLogger {
  log(entry: PolicyAuditEntry): void;
}

const DEFAULT_AUDIT_LOG_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../data/policy-audit.jsonl",
);

export class JsonlAuditLogger implements PolicyAuditLogger {
  private readonly filePath: string;

  constructor(filePath: string = DEFAULT_AUDIT_LOG_PATH) {
    this.filePath = filePath;
  }

  log(entry: PolicyAuditEntry): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    appendFileSync(this.filePath, `${JSON.stringify(entry)}\n`, "utf-8");
  }
}

export function buildAuditEntry(
  order: Order,
  result: PolicyDecision,
  thresholdsVersion: string,
  shadow: boolean,
): PolicyAuditEntry {
  return {
    orderId: order.orderId,
    decision: result.decision,
    failedRules: result.failedRules,
    perLineConfidence: order.lines.map((line) => ({
      lineId: line.lineId,
      status: line.status,
      extraction: line.confidence.extraction,
      match: line.confidence.match,
      overall: line.confidence.overall,
    })),
    timestamp: new Date().toISOString(),
    thresholdsVersion,
    shadow,
  };
}
