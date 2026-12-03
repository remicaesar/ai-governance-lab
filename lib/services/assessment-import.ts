/**
 * Importing an agentic assessment's report into the workspace (M10, §6.3
 * "Report"; docs/AGENTIC_ASSESSMENT.md). The app never calls a model: `npm
 * run assess` wrote the report on the owner's machine, and this turns its
 * agent-made content into pending model suggestions on the scan's page,
 * reviewed with the model assist's existing accept and dismiss flow
 * (lib/services/model-assist.ts). It makes no network request and reads no key.
 *
 * What it checks before storing anything (any failure stores nothing):
 * - the file is an `aigl-assessment/1` report (strict schema), for this scan
 *   and its commit, with an intact first-request hash, not imported before;
 * - every finding id it names belongs to the scan;
 * - every provision citation names a corpus chunk and quotes its text
 *   (M8's quote check), and no text states a legal conclusion: a report
 *   edited after the command verified it is refused.
 *
 * What it stores: one run (task "assess": the first request exactly as sent,
 * and its SHA-256) and, from the agent's content only, suggestions: one group
 * per candidate system, a draft for each descriptive inventory field the
 * assist may fill (model type, tools and actions, documentation), one
 * evidence-map suggestion per agent row and one question per open question.
 * Each names the findings it rests on (an item with none is anchored on its
 * candidate's first finding, and says so). Rows the scanner's findings
 * already give are not imported: the scan's page shows those findings.
 * Nothing here sets a review status, a legal status, a screening answer, an
 * obligation or a control.
 */
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { corpusChunk } from "@/lib/corpus";
import { CANDIDATE_FIELD_LABELS, reportSchema, statesLegalConclusion, type AssessmentReport, type ReportEvidence } from "@/lib/agentic-assessment/schema";
import { verifyProvisionQuote } from "@/lib/tide/quotes";
import { APPLIES_IF_LABELS } from "@/lib/tide/schema";
import { auditActor, inTransaction, recordAudit } from "@/lib/services/audit";
import { DESCRIBE_FIELDS, DESCRIBE_LIMITS, OUTPUT_LIMITS, type AssistRunRow, type DescribeField } from "@/lib/services/model-assist";
import * as ra from "@/lib/services/repo-assessment";

export const ASSESS_TASK = "assess";
/** The largest report the import accepts. */
export const MAX_ASSESSMENT_BYTES = 5_000_000;
/** A suggestion copied into a finding's review note must leave room for the acceptance label (review notes hold 2,000 characters). */
const NOTE_TEXT_MAX = OUTPUT_LIMITS.groupRationale;

export type ImportResult = { run: AssistRunRow; suggestions: number; notes: string[] };

const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 30)}… (full text in the report)` : t);
const at = (e: ReportEvidence) => `${e.path}:${e.line}${e.findingId ? ` (F${e.findingId})` : ""}`;

/** Parses and validates a report file's text; throws with a reason. */
export function parseAssessmentReport(text: string): AssessmentReport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("That file is not JSON. Choose the report npm run assess wrote (scan-<id>-<run>.json).");
  }
  const r = reportSchema.safeParse(json);
  if (!r.success)
    throw new Error(
      `That file is not an aigl-assessment/1 report: ${r.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ")}.`,
    );
  return r.data;
}

/** Every finding id a report names. */
function idsIn(r: AssessmentReport): number[] {
  const ev = (list: ReportEvidence[]) => list.flatMap((e) => (e.findingId ? [e.findingId] : []));
  return [
    ...r.candidates.flatMap((c) => [...c.findingIds, ...c.fields.flatMap((f) => ev(f.evidence)), ...c.tools.flatMap((t) => ev(t.evidence))]),
    ...r.evidenceMap.flatMap((x) => [...x.findingIds, ...ev(x.evidence)]),
    ...r.openQuestions.flatMap((q) => q.findingIds),
  ];
}

/** Every free text a report carries from the model. */
function textsIn(r: AssessmentReport): string[] {
  return [
    ...r.candidates.flatMap((c) => [c.name, c.summary, ...c.fields.map((f) => f.value), ...c.tools.flatMap((t) => [t.name, t.action])]),
    ...r.evidenceMap.filter((x) => x.origin !== "finding").map((x) => x.note),
    ...r.openQuestions.flatMap((q) => [q.question, q.why]),
  ];
}

type NewSuggestion = { kind: "group" | "description" | "evidence" | "question"; field: DescribeField | null; title: string; text: string; findingIds: number[] };

/** The suggestions a report yields, before storing. Pure. */
export function suggestionsFrom(r: AssessmentReport): { items: NewSuggestion[]; notes: string[] } {
  const items: NewSuggestion[] = [];
  const notes: string[] = [];
  const cand = new Map(r.candidates.map((c) => [c.id, c]));
  const anchor = (candidateId: string, ids: number[], what: string): number[] | null => {
    if (ids.length) return [...new Set(ids)];
    const first = cand.get(candidateId)?.findingIds[0];
    if (first === undefined) {
      notes.push(`${what} was not imported: neither it nor its candidate names a finding to attach it to (it stays in the report).`);
      return null;
    }
    return [first];
  };
  for (const c of r.candidates) {
    const agentMade = c.origin !== "finding" || c.summary || c.fields.length || c.tools.length;
    if (!agentMade) continue;
    const ids = anchor(c.id, c.findingIds, `Candidate ${c.id}`);
    if (ids) {
      const lines = [
        c.summary,
        ...c.fields.map((f) => `${CANDIDATE_FIELD_LABELS[f.field]} (${f.origin}): ${f.value} [${f.evidence.map(at).join(", ")}]`),
        ...c.tools.map((t) => `Tool ${t.name} (${t.origin}): ${t.action} [${t.evidence.map(at).join(", ")}]`),
      ].filter(Boolean);
      items.push({ kind: "group", field: null, title: cut(`${c.id} ${c.name}`, OUTPUT_LIMITS.groupTitle), text: cut(`Candidate AI system (unit ${c.unit || "not given"}). ${lines.join("\n")}`, NOTE_TEXT_MAX), findingIds: ids });
    }
    for (const field of DESCRIBE_FIELDS) {
      const f = c.fields.find((x) => x.field === field);
      const fromTools = field === "toolsAndActions" && !f && c.tools.length ? c.tools.map((t) => `${t.name}: ${t.action}`).join("\n") : "";
      const value = f?.value ?? fromTools;
      if (!value) continue;
      const evidence = f ? f.evidence : c.tools.flatMap((t) => t.evidence);
      const fids = [...new Set(evidence.flatMap((e) => (e.findingId ? [e.findingId] : [])))];
      const text = cut(`${value}\n[${c.id}, ${f?.origin ?? "agent tools"}; evidence: ${evidence.map(at).join(", ")}]`, DESCRIBE_LIMITS[field]);
      items.push({ kind: "description", field, title: c.id, text, findingIds: fids.length ? fids : c.findingIds.slice(0, 1) });
    }
  }
  for (const x of r.evidenceMap) {
    if (x.origin === "finding") continue;
    const ids = anchor(x.candidateId, x.findingIds, `The evidence-map row ${x.candidateId} ${x.entryId}`);
    if (!ids) continue;
    const anchored = !x.findingIds.length ? ` (anchored on F${ids[0]}, ${x.candidateId}'s first finding)` : "";
    const cites = x.citations.map((c) => `${c.chunkId} [${APPLIES_IF_LABELS[c.appliesIf]}]: "${c.provisionQuote}"`);
    const text = [`${x.candidateId}, ${x.state.replace("_", " ")} (${x.origin})${anchored}. ${x.note}`, x.evidence.length ? `Evidence: ${x.evidence.map(at).join(", ")}` : "", ...cites].filter(Boolean).join("\n");
    items.push({ kind: "evidence", field: null, title: cut(`${x.entryTitle} (${x.entryId})`, OUTPUT_LIMITS.groupTitle), text: cut(text, NOTE_TEXT_MAX), findingIds: ids });
  }
  for (const q of r.openQuestions) {
    const ids = anchor(q.candidateId, q.findingIds, `An open question for ${q.candidateId}`);
    if (!ids) continue;
    items.push({ kind: "question", field: null, title: q.candidateId, text: cut(q.why ? `${q.question}\nWhy: ${q.why}` : q.question, NOTE_TEXT_MAX), findingIds: ids });
  }
  return { items, notes };
}

/** Imports a report's agent content as pending suggestions on its scan. Throws, storing nothing, on any check that fails. */
export function importAssessment(db: DB, scanId: number, text: string): ImportResult {
  if (text.length > MAX_ASSESSMENT_BYTES) throw new Error(`The report is larger than ${MAX_ASSESSMENT_BYTES / 1_000_000} MB.`);
  const scan = ra.getScan(db, scanId);
  if (!scan) throw new Error(`No scan #${scanId} in this workspace.`);
  if (scan.status !== "completed") throw new Error(`Scan #${scanId} is ${scan.status}; only a completed scan takes an assessment.`);
  const r = parseAssessmentReport(text);
  if (r.scan.id !== scanId) throw new Error(`This report is for scan #${r.scan.id}, not scan #${scanId}. Import it on that scan's page.`);
  if ((r.scan.commitSha ?? null) !== (scan.commitSha ?? null)) throw new Error(`This report read commit ${r.scan.commitSha ?? "(none)"}, but scan #${scanId} is of ${scan.commitSha ?? "(no commit)"}.`);
  if (createHash("sha256").update(r.request.text).digest("hex") !== r.request.sha256) throw new Error("The report's request does not match its SHA-256: the file was changed after npm run assess wrote it.");
  const scanFindings = new Set(ra.listFindings(db, scanId).map((f) => f.id));
  const stray = [...new Set(idsIn(r))].filter((id) => !scanFindings.has(id));
  if (stray.length) throw new Error(`The report names finding(s) ${stray.slice(0, 10).map((x) => `F${x}`).join(", ")} that are not in scan #${scanId}.`);
  for (const row of r.evidenceMap)
    for (const c of row.citations) {
      const chunk = corpusChunk(c.chunkId);
      if (!chunk || !verifyProvisionQuote(c.provisionQuote, chunk.chunk.text)) throw new Error(`The report cites ${c.chunkId} with a quote that is not in the lab's corpus: the file was changed after it was verified.`);
    }
  const conclusion = textsIn(r).find(statesLegalConclusion);
  if (conclusion) throw new Error(`The report states a legal conclusion ("${conclusion.slice(0, 120)}"), which the verified report never does: the file was changed after it was verified.`);
  const dup = db
    .select()
    .from(s.modelAssistRuns)
    .where(and(eq(s.modelAssistRuns.scanId, scanId), eq(s.modelAssistRuns.task, ASSESS_TASK), eq(s.modelAssistRuns.requestSha256, r.request.sha256)))
    .get();
  if (dup) throw new Error(`This report was already imported as run #${dup.id}.`);
  const { items, notes } = suggestionsFrom(r);
  if (!items.length) throw new Error(`This report holds no agent suggestions to review (run status: ${r.status}). ${r.statusDetail}`);
  const allIds = [...new Set(items.flatMap((i) => i.findingIds))].sort((a, b) => a - b);
  const run = inTransaction(db, (tx) => {
    const row = tx
      .insert(s.modelAssistRuns)
      .values({ scanId, task: ASSESS_TASK, requestedModel: r.model.requested, responseModel: r.model.responded.join(", ") || r.model.requested, request: r.request.text, requestSha256: r.request.sha256, findingIds: allIds, omitted: 0, actor: auditActor(tx) })
      .returning()
      .get();
    recordAudit(tx, "model_assist_run", row.id, "create", null, {
      task: ASSESS_TASK,
      assessmentRunId: r.runId,
      status: r.status,
      requestedModel: r.model.requested,
      responseModel: row.responseModel,
      requestSha256: r.request.sha256,
      scanId,
      spentUsd: r.budget.spentUsd,
      verification: { kept: r.verification.kept, dropped: r.verification.dropped.length },
      suggestions: items.length,
    });
    for (const it of items) tx.insert(s.modelSuggestions).values({ runId: row.id, scanId, origin: "model", kind: it.kind, field: it.field, title: it.title, text: it.text, findingIds: it.findingIds, status: "pending" }).run();
    return row;
  });
  if (r.status !== "submitted") notes.unshift(`The run ended with status ${r.status}: ${r.statusDetail}`);
  if (r.verification.dropped.length) notes.push(`The command removed ${r.verification.dropped.length} claim(s) that failed verification; they are listed in the report.`);
  return { run, suggestions: items.length, notes };
}

/** The command a user runs to assess a scan in a workspace. */
export function assessCommand(scanId: number, workspaceKey: string): string {
  return `npm run assess -- ${scanId}${workspaceKey && workspaceKey !== "study" ? ` --matter ${workspaceKey}` : ""}`;
}
