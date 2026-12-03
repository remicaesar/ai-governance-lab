/**
 * The assessment's report (§6.3 "Report"): the JSON file `npm run assess`
 * writes (format `aigl-assessment/1`, lib/agentic-assessment/schema.ts) and a
 * short text summary for the terminal. Pure.
 */
import { randomBytes } from "node:crypto";
import { PRICES_AS_OF } from "./budget";
import type { PreparedAssessment, RunResult } from "./loop";
import { DROP_REASON_LABELS, REPORT_NOTICE, reportSchema, type AssessmentReport } from "./schema";
import type { Verified } from "./verify";

export const newRunId = (now: Date) => `${now.toISOString().slice(0, 19).replace(/[^0-9]/g, "")}-${randomBytes(4).toString("hex")}`;

export type ReportInput = {
  runId: string;
  now: Date;
  scan: { id: number; commitSha: string | null; scannerVersion: string };
  repository: AssessmentReport["repository"];
  prepared: PreparedAssessment;
  run: RunResult;
  verified: Verified;
};

export function buildReport(r: ReportInput): AssessmentReport {
  const m = r.prepared.meter;
  const report: AssessmentReport = {
    format: "aigl-assessment/1",
    runId: r.runId,
    createdAt: r.now.toISOString(),
    scan: r.scan,
    repository: r.repository,
    model: { requested: r.prepared.model, responded: r.run.respondedModels },
    request: { text: r.prepared.text, sha256: r.prepared.sha256 },
    budget: { limitUsd: m.limitUsd, spentUsd: Number(m.spentUsd.toFixed(6)), maxTurns: r.prepared.maxTurns, turns: r.run.turns, toolCalls: r.run.toolCalls, usage: m.usage, pricesAsOf: PRICES_AS_OF },
    status: r.run.status,
    statusDetail: r.run.detail,
    candidates: r.verified.candidates,
    evidenceMap: r.verified.evidenceMap,
    openQuestions: r.verified.openQuestions,
    verification: { checked: r.verified.checked, kept: r.verified.kept, dropped: r.verified.dropped },
    toolLog: r.run.toolLog,
    notice: REPORT_NOTICE,
  };
  return reportSchema.parse(report);
}

export const reportJson = (r: AssessmentReport) => `${JSON.stringify(r, null, 2)}\n`;

/** A few lines for the terminal. */
export function summarise(r: AssessmentReport): string {
  const counts = new Map<string, number>();
  for (const d of r.verification.dropped) counts.set(d.reason, (counts.get(d.reason) ?? 0) + 1);
  const agentRows = r.evidenceMap.filter((x) => x.origin !== "finding");
  return [
    `Status: ${r.status} — ${r.statusDetail}`,
    `Model ${r.model.requested}${r.model.responded.length && r.model.responded.join() !== r.model.requested ? ` (answered by ${r.model.responded.join(", ")})` : ""}; ${r.budget.turns} turn(s), ${r.budget.toolCalls} tool call(s); estimated cost $${r.budget.spentUsd.toFixed(4)} of the $${r.budget.limitUsd.toFixed(2)} budget (list prices as of ${r.budget.pricesAsOf}; not an invoice).`,
    `${r.candidates.length} candidate system(s): ${r.candidates.map((c) => `${c.id} ${c.name} (${c.fields.length} field(s), ${c.tools.length} tool(s))`).join("; ") || "none"}.`,
    `Evidence map: ${r.evidenceMap.length} row(s), ${agentRows.length} from the agent (${agentRows.filter((x) => x.state === "not_found").length} not found: absence proves nothing). ${r.openQuestions.length} open question(s).`,
    `Verification: ${r.verification.kept} item(s) kept, ${r.verification.dropped.length} removed${counts.size ? ` (${[...counts].map(([k, n]) => `${n} ${DROP_REASON_LABELS[k as keyof typeof DROP_REASON_LABELS]}`).join("; ")})` : ""}.`,
  ].join("\n");
}
