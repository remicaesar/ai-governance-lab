/**
 * The assessment's verify pass (§6.3 "Verify", deterministic half): every
 * claim in the model's submission is checked by code before it reaches the
 * report, and a claim that fails is removed and counted (decision D10(a), as
 * in the grounded reviewer):
 *
 * - a file quote must occur, whitespace normalised, within the named line ±2
 *   of the file as the tools showed it (redacted); a quote that covers any
 *   line of prompt text is kept as a pointer with its text withheld;
 * - a finding id must be one of the scan's findings, and when it backs a file
 *   quote, in the same file and near the quoted line;
 * - a provision citation must name a corpus chunk the run read with
 *   get_chunk, that the signal-map entry rests on, with a provision quote
 *   from that chunk's text (lib/tide/quotes.ts, M8) and an applies_if the
 *   entry allows;
 * - free text that states a legal conclusion (compliance, lawfulness, a risk
 *   tier or a role) is removed, whatever the repository told the model;
 * - a field, tool or evidence row left with no verified evidence is removed.
 *
 * The second, model-based support check (§6.3, Haiku 5.5) is not part of
 * this pass; see docs/AGENTIC_ASSESSMENT.md, "Not yet".
 */
import { corpusChunk } from "@/lib/corpus";
import { normaliseQuote, verifyProvisionQuote } from "@/lib/tide/quotes";
import type { SignalMapFile } from "@/lib/signal-map/schema";
import type { SeedPlan } from "./plan";
import { LIMITS, statesLegalConclusion, type AssessmentReport, type DropReason, type Origin, type ReportCitation, type ReportEvidence, type SubmitInput, type SubmittedEvidence } from "./schema";
import { entryAppliesIf, isPromptLine, type FileRead, type ToolFinding } from "./tools";

export const MIN_FILE_QUOTE = 4;
export const LINE_SLACK = 2;

export { statesLegalConclusion };


export type Drop = { reason: DropReason; where: string; detail: string };

export type VerifyContext = {
  findings: ToolFinding[];
  seed: SeedPlan;
  map: SignalMapFile;
  /** Chunks the run read with get_chunk. */
  retrievedChunks: ReadonlySet<string>;
  readView: (path: string) => Promise<FileRead>;
};

export type Verified = Pick<AssessmentReport, "candidates" | "evidenceMap" | "openQuestions"> & { checked: number; kept: number; dropped: Drop[] };

const stripLinePrefix = (q: string) => q.replace(/^\s*\d+\|\s?/, "");

/** Whether `quote` occurs within `line` ±LINE_SLACK of the file's lines (joined with single spaces). Returns the first and last line the match covers. */
export function findQuote(lines: string[], line: number, quote: string): { start: number; end: number } | null {
  const q = normaliseQuote(stripLinePrefix(quote));
  if (q.length < MIN_FILE_QUOTE || !Number.isInteger(line) || line < 1) return null;
  const window: [number, string][] = [];
  for (let n = line - LINE_SLACK; n <= line + LINE_SLACK; n++) if (n >= 1 && n <= lines.length) window.push([n, normaliseQuote(lines[n - 1])]);
  let joined = "";
  const starts: number[] = [];
  for (const [, t] of window) {
    if (joined) joined += " ";
    starts.push(joined.length);
    joined += t;
  }
  const at = joined.indexOf(q);
  if (at < 0) return null;
  const lineAt = (pos: number) => {
    let k = 0;
    while (k + 1 < starts.length && starts[k + 1] <= pos) k++;
    return window[k][0];
  };
  return { start: lineAt(at), end: lineAt(at + q.length - 1) };
}

export async function verifySubmission(sub: SubmitInput | null, ctx: VerifyContext): Promise<Verified> {
  const dropped: Drop[] = [];
  let kept = 0;
  const drop = (reason: DropReason, where: string, detail = "") => dropped.push({ reason, where, detail: detail.slice(0, 200) });
  const findingById = new Map(ctx.findings.filter((f) => f.status !== "rejected").map((f) => [f.id, f]));
  const entries = new Map(ctx.map.entries.map((e) => [e.id, e]));

  const checkEvidence = async (e: SubmittedEvidence, where: string): Promise<ReportEvidence | null> => {
    const f = e.finding_id > 0 ? findingById.get(e.finding_id) : undefined;
    if (e.finding_id > 0 && !f) return drop("unknown_finding", where, `F${e.finding_id}`), null;
    const quote = normaliseQuote(stripLinePrefix(e.quote));
    if (f && (f.filePath !== e.path.replace(/^\.\//, "") || e.line < f.lineStart - LINE_SLACK || e.line > f.lineEnd + LINE_SLACK)) return drop("finding_mismatch", where, `F${f.id} is at ${f.filePath}:${f.lineStart}`), null;
    if (!quote && f) {
      kept++;
      return { path: f.filePath, line: Math.max(1, e.line), quote: "", findingId: f.id, withheld: false };
    }
    const view = await ctx.readView(e.path);
    if (!view.ok) return drop("file_not_readable", where, `${e.path}: ${view.reason}`), null;
    const span = findQuote(view.view.lines, e.line, e.quote);
    if (span === null) return drop("quote_not_found", where, `${e.path}:${e.line}`), null;
    kept++;
    let withheld = false;
    for (let n = span.start; n <= span.end && !withheld; n++) withheld = isPromptLine(view.view.prompt, n);
    return { path: e.path.replace(/^\.\//, ""), line: span.start, quote: withheld ? "" : quote.slice(0, LIMITS.quote), findingId: f?.id ?? null, withheld };
  };

  const evidenceOf = async (list: SubmittedEvidence[], where: string) => (await Promise.all(list.map((e, k) => checkEvidence(e, `${where} evidence ${k + 1}`)))).filter((x): x is ReportEvidence => x !== null);

  const freeText = (texts: string[], where: string) => {
    if (texts.some(statesLegalConclusion)) {
      // The offending text is not repeated in the report: only where it was.
      drop("legal_conclusion", where);
      return false;
    }
    return true;
  };

  const knownIds = (ids: number[], where: string) => {
    const out: number[] = [];
    for (const id of ids) {
      if (findingById.has(id)) out.push(id);
      else drop("unknown_finding", where, `F${id}`);
    }
    return [...new Set(out)];
  };

  // Candidates: the seed's, overlaid by the model's; new ones only with verified evidence.
  const candidates: Verified["candidates"] = ctx.seed.candidates.map((c) => ({ id: c.id, name: c.name, unit: c.unit, summary: "", origin: "finding", findingIds: c.findingIds, fields: [], tools: [] }));
  const byId = new Map(candidates.map((c) => [c.id, c]));
  for (const sc of sub?.candidates ?? []) {
    const where = `candidate ${sc.candidate_id}`;
    const existing = byId.get(sc.candidate_id);
    if (!existing && sc.candidate_id.startsWith("K")) {
      drop("unknown_candidate", where);
      continue;
    }
    if (existing && (existing.fields.length || existing.tools.length || existing.summary)) {
      drop("duplicate", where);
      continue;
    }
    if (!freeText([...(existing && sc.name === existing.name ? [] : [sc.name]), sc.summary], where)) continue;
    const fields: Verified["candidates"][number]["fields"] = [];
    for (const fd of sc.fields) {
      const w = `${where} field ${fd.field}`;
      if (fields.some((x) => x.field === fd.field)) {
        drop("duplicate", w);
        continue;
      }
      if (!freeText([fd.value], w)) continue;
      const ev = await evidenceOf(fd.evidence, w);
      if (!ev.length) {
        drop("no_evidence", w);
        continue;
      }
      kept++;
      fields.push({ field: fd.field, value: fd.value, origin: fd.basis === "observed" ? "agent-observed" : "agent-inferred", evidence: ev });
    }
    const tools: Verified["candidates"][number]["tools"] = [];
    for (const t of sc.tools) {
      const w = `${where} tool ${t.name.slice(0, 40)}`;
      if (!freeText([t.name, t.action], w)) continue;
      const ev = await evidenceOf(t.evidence, w);
      if (!ev.length) {
        drop("no_evidence", w);
        continue;
      }
      kept++;
      tools.push({ name: t.name, action: t.action, origin: t.basis === "observed" ? "agent-observed" : "agent-inferred", evidence: ev });
    }
    const ids = knownIds(sc.finding_ids, where);
    if (existing) {
      kept++;
      existing.name = sc.name;
      existing.summary = sc.summary;
      existing.findingIds = [...new Set([...existing.findingIds, ...ids])].sort((a, b) => a - b);
      existing.fields = fields;
      existing.tools = tools;
    } else {
      const evidence = [...fields.flatMap((x) => x.evidence), ...tools.flatMap((x) => x.evidence)];
      const allIds = [...new Set([...ids, ...evidence.flatMap((x) => (x.findingId ? [x.findingId] : []))])].sort((a, b) => a - b);
      if (!evidence.length && !allIds.length) {
        drop("no_evidence", where);
        continue;
      }
      if (byId.has(sc.candidate_id)) {
        drop("duplicate", where);
        continue;
      }
      kept++;
      const origin: Origin = [...fields, ...tools].some((x) => x.origin === "agent-observed") ? "agent-observed" : "agent-inferred";
      const c = { id: sc.candidate_id, name: sc.name, unit: "", summary: sc.summary, origin, findingIds: allIds, fields, tools };
      candidates.push(c);
      byId.set(c.id, c);
    }
  }

  // Evidence map: the findings' rows first, then the model's verified rows.
  const evidenceMap: Verified["evidenceMap"] = ctx.seed.evidenceRows.map((r) => ({ candidateId: r.candidateId, entryId: r.entryId, entryTitle: r.entryTitle, state: r.state, origin: "finding", note: "Scanner findings match this entry's signals (a signal is evidence to look at, not a conclusion).", findingIds: r.findingIds, evidence: r.evidence, citations: [] }));
  const seen = new Set<string>();
  for (const [k, row] of (sub?.evidence_map ?? []).entries()) {
    const where = `evidence row ${k + 1} (${row.candidate_id}, ${row.entry_id.slice(0, 60)})`;
    const entry = entries.get(row.entry_id);
    if (!entry) {
      drop("unknown_entry", where);
      continue;
    }
    if (!byId.has(row.candidate_id)) {
      drop("unknown_candidate", where);
      continue;
    }
    const key = `${row.candidate_id}|${row.entry_id}`;
    if (seen.has(key)) {
      drop("duplicate", where);
      continue;
    }
    if (!freeText([row.note], where)) continue;
    const ev = row.state === "not_found" ? [] : await evidenceOf(row.evidence, where);
    if (row.state !== "not_found" && !ev.length) {
      drop("no_evidence", where);
      continue;
    }
    const citations: ReportCitation[] = [];
    for (const [j, c] of row.citations.entries()) {
      const w = `${where} citation ${j + 1}`;
      if (!corpusChunk(c.chunk_id)) drop("unknown_chunk", w, c.chunk_id);
      else if (!ctx.retrievedChunks.has(c.chunk_id)) drop("chunk_not_retrieved", w, c.chunk_id);
      else if (!entry.provisions.includes(c.chunk_id)) drop("provision_not_in_entry", w, c.chunk_id);
      else if (!verifyProvisionQuote(c.provision_quote, corpusChunk(c.chunk_id)!.chunk.text)) drop("provision_quote_not_found", w, c.chunk_id);
      else if (!entryAppliesIf(entry).includes(c.applies_if)) drop("applies_if_not_allowed", w, `${c.chunk_id}: ${c.applies_if}`);
      else if (citations.some((x) => x.chunkId === c.chunk_id)) drop("duplicate", w, c.chunk_id);
      else {
        kept++;
        citations.push({ chunkId: c.chunk_id, provisionQuote: normaliseQuote(c.provision_quote), appliesIf: c.applies_if });
      }
    }
    seen.add(key);
    kept++;
    const fids = [...new Set(ev.flatMap((x) => (x.findingId ? [x.findingId] : [])))].sort((a, b) => a - b);
    evidenceMap.push({ candidateId: row.candidate_id, entryId: entry.id, entryTitle: entry.title, state: row.state, origin: row.state === "inferred" ? "agent-inferred" : "agent-observed", note: row.state === "not_found" ? `${row.note}${row.note ? " " : ""}(Not found: absence proves nothing.)` : row.note, findingIds: fids, evidence: ev, citations });
  }

  const openQuestions: Verified["openQuestions"] = [];
  for (const [k, q] of (sub?.open_questions ?? []).entries()) {
    const where = `question ${k + 1}`;
    if (!byId.has(q.candidate_id)) {
      drop("unknown_candidate", where);
      continue;
    }
    if (!freeText([q.question, q.why], where)) continue;
    if (openQuestions.some((x) => x.candidateId === q.candidate_id && normaliseQuote(x.question) === normaliseQuote(q.question))) {
      drop("duplicate", where);
      continue;
    }
    kept++;
    openQuestions.push({ candidateId: q.candidate_id, question: q.question, why: q.why, findingIds: knownIds(q.finding_ids, where) });
  }

  // Every check either kept an item (a quote, a citation, a field, a tool, a row, a question, a candidate) or dropped it with a reason.
  return { candidates, evidenceMap, openQuestions, checked: kept + dropped.length, kept, dropped };
}
