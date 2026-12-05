/**
 * Orchestrates one scan: resolve the root, list files (git ls-files when the
 * root is a git repository, else a file-system walk), read each permitted
 * text file within the caps, run the matching detectors, redact every
 * snippet, dedupe and sort the findings, and validate the result.
 *
 * The scan stops at the first of: the caller's AbortSignal (recorded as
 * cancelled), the wall-clock cap, the file-count cap or the total-bytes cap
 * (each recorded in limitsHit). Repository content is data: nothing read here
 * is executed, interpreted as an instruction or sent anywhere.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { buildCallGraphFindings } from "./callgraph";
import { LABEL_GATE_DETECTOR, labelsNote, normaliseLabels, type CallGraphLabels, type LabelCandidate } from "./callgraph/labels";
import { CALL_GRAPH_FAILED_NOTE } from "./callgraph/subjects";
import { contextOf } from "./context";
import { APPROVAL_CALL_DETECTOR, MAX_GATE_NAMES, approvalCallPattern, approvalCalls, approvalGateNames, definitionPattern, labelGateDefinitions } from "./detectors/oversight";
import { DETECTORS, detectorsFor } from "./detectors/registry";
import { isCode } from "./detectors/util";
import { readGitInfo } from "./git";
import { snippet } from "./redact";
import { DEFAULT_LIMITS, SCANNER_VERSION, rawFindingSchema, scanResultSchema, type Detector, type DetectorHit, type RawFinding, type ScanLimits, type ScanResult, type SkippedFile } from "./types";
import { checkPath, isExcludedPath, isSecretFile, resolveRoot, walkFs } from "./walk";

export type ScanOptions = {
  limits?: Partial<ScanLimits>;
  signal?: AbortSignal;
  allowedRoots?: string[];
  detectors?: Detector[];
  /** Root-relative files to scan instead of listing the root (the base commit's extracted files); checked and capped like git-listed files. */
  files?: string[];
  /** Root-relative files the caller could not read (the base commit's oversized or unreadable files): the call graph marks them as not indexed. */
  unread?: string[];
  /**
   * M11c: owner-accepted call-graph labels for this repository (lib/repo-scan/callgraph/labels.ts): extra approval gates
   * and side effects the gate walk uses. Only accepted labels are ever passed; none, and the scan is exactly as without.
   */
  labels?: CallGraphLabels;
};

/** How many skipped paths a result lists (the count is always complete). */
export const SKIPPED_LISTED = 200;
/** Per detector and file, at most this many findings are kept. */
export const PER_FILE_DETECTOR_CAP = 25;

/** Stable identity of a finding across scans: detector, subject and file (not the line, which moves). */
export function fingerprint(f: { detectorId: string; subject: string; filePath: string }): string {
  return createHash("sha256").update(`${f.detectorId}\u0000${f.subject}\u0000${f.filePath}`).digest("hex").slice(0, 24);
}

export const order = (a: RawFinding, b: RawFinding) =>
  a.filePath.localeCompare(b.filePath) || a.lineStart - b.lineStart || a.detectorId.localeCompare(b.detectorId) || a.subject.localeCompare(b.subject);

/** Detectors see at most this many characters of a line (a snippet keeps 200), which bounds the regex work on minified or hostile files. */
export const MAX_LINE_CHARS = 4000;

const splitLines = (text: string) => text.split(/\r?\n/).map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS) : l));

/**
 * Prefix counts of the lines some hit reads as prompt text (`promptLines`):
 * entry i is the number of such lines among lines 1..i. Null when there are none.
 */
export type PromptLines = Int32Array | null;
function promptLinesOf(lineCount: number, hits: DetectorHit[]): PromptLines {
  let diff: Int32Array | null = null;
  for (const h of hits) {
    if (!h.promptLines) continue;
    const a = Math.max(1, h.promptLines[0]);
    const b = Math.min(lineCount, h.promptLines[1]);
    if (a > b) continue;
    diff ??= new Int32Array(lineCount + 2);
    diff[a]++;
    diff[b + 1]--;
  }
  if (!diff) return null;
  const count = new Int32Array(lineCount + 1);
  for (let i = 1, open = 0; i <= lineCount; i++) {
    open += diff[i];
    count[i] = count[i - 1] + (open > 0 ? 1 : 0);
  }
  return count;
}

/** Whether lines first..last touch prompt text. */
function inPrompt(prompt: PromptLines, first: number, last: number): boolean {
  if (!prompt) return false;
  const top = prompt.length - 1;
  const a = Math.min(Math.max(1, first), top + 1);
  const b = Math.min(last, top);
  return b >= a && prompt[b] - prompt[a - 1] > 0;
}

/**
 * Turns one detector's hits on one file into finished (redacted, validated,
 * deduped, capped) findings, appended to `out`. A hit on a line of prompt
 * text (other than the prompt's own hit, whose evidence is its hash) keeps
 * no line: its evidence is `<subject> (line in a prompt)`.
 */
function finish(d: { id: string; version: string }, path: string, hits: DetectorHit[], out: RawFinding[], seen: Set<string>, cap = PER_FILE_DETECTOR_CAP, prompt: PromptLines = null) {
  let n = 0;
  const context = contextOf(path);
  for (const h of hits) {
    if (n >= cap) break;
    const lineEnd = Math.max(h.lineStart, h.lineEnd ?? h.lineStart);
    const evidence = !h.promptLines && inPrompt(prompt, h.lineStart, lineEnd) ? `${h.subject} (line in a prompt)` : h.evidence;
    const f: RawFinding = {
      detectorId: d.id,
      detectorVersion: d.version,
      category: h.category,
      subject: h.subject.slice(0, 200),
      filePath: path,
      lineStart: h.lineStart,
      lineEnd,
      evidence: snippet(evidence),
      confidence: h.confidence,
      basis: h.basis,
      context,
    };
    const key = `${f.detectorId}|${f.subject}|${f.lineStart}`;
    if (seen.has(key) || !rawFindingSchema.safeParse(f).success) continue;
    seen.add(key);
    out.push(f);
    n++;
  }
}

/** Runs the matching detectors over one text file: finished (redacted, validated) findings, and its prompt lines for the approval-call pass. */
export function detectFileAndPrompts(path: string, text: string, detectors: Detector[] = DETECTORS): { findings: RawFinding[]; prompt: PromptLines } {
  const file = { path, text, lines: splitLines(text) };
  const runs: [Detector, DetectorHit[]][] = [];
  for (const d of detectorsFor(path, detectors)) {
    try {
      runs.push([d, d.detect(file)]);
    } catch {
      continue; // a detector failing on odd input never fails the scan
    }
  }
  const prompt = promptLinesOf(file.lines.length, runs.flatMap(([, hits]) => hits));
  const out: RawFinding[] = [];
  const seen = new Set<string>();
  for (const [d, hits] of runs) finish(d, path, hits, out, seen, PER_FILE_DETECTOR_CAP, prompt);
  return { findings: out.sort(order), prompt };
}

/** Runs the matching detectors over one text file and returns finished (redacted, validated) findings. */
export const detectFile = (path: string, text: string, detectors: Detector[] = DETECTORS): RawFinding[] => detectFileAndPrompts(path, text, detectors).findings;

/** Runs the path-only detectors (model artefacts by name) on a file the scan does not read as text; nothing of the file is opened here. */
export function detectPath(path: string, detectors: Detector[] = DETECTORS): RawFinding[] {
  const file = { path, text: "", lines: [] as string[] };
  const out: RawFinding[] = [];
  const seen = new Set<string>();
  for (const d of detectorsFor(path, detectors)) {
    if (!d.pathOnly) continue;
    let hits;
    try {
      hits = d.detect(file);
    } catch {
      continue;
    }
    finish(d, path, hits, out, seen);
  }
  return out.sort(order);
}

/**
 * The whole-scan pass (EMI-99): call sites of the approval gates found in
 * this scan, in every code file read. `files` holds each code file's lines.
 */
export function detectApprovalCalls(findings: { detectorId: string; subject: string; filePath?: string }[], files: { path: string; lines: string[]; prompt?: PromptLines }[]): { calls: RawFinding[]; gatesDropped: number } {
  const { names, dropped } = approvalGateNames(findings);
  const call = approvalCallPattern(names);
  // M11c: a labelled gate's definition need not look like a gate's, so its own definition line is recognised by name.
  const labelled = new Map<string, RegExp>();
  for (const f of findings) if (f.detectorId === LABEL_GATE_DETECTOR.id && names.includes(f.subject.slice("approval-gate:".length))) labelled.set(f.subject.slice("approval-gate:".length), definitionPattern(f.subject.slice("approval-gate:".length)));
  if (!call) return { calls: [], gatesDropped: dropped };
  const out: RawFinding[] = [];
  for (const f of files) {
    let hits: DetectorHit[];
    try {
      hits = approvalCalls({ path: f.path, text: "", lines: f.lines }, call, labelled);
    } catch {
      continue;
    }
    finish(APPROVAL_CALL_DETECTOR, f.path, hits, out, new Set(), Infinity, f.prompt ?? null);
  }
  return { calls: out.sort(order), gatesDropped: dropped };
}

/** A crude binary sniff: a NUL byte in the first 8 KB. */
const isBinary = (buf: Buffer) => buf.subarray(0, 8192).includes(0);

export async function scanRepository(input: string, opts: ScanOptions = {}): Promise<ScanResult> {
  const limits: ScanLimits = { ...DEFAULT_LIMITS, ...opts.limits };
  const root = await resolveRoot(input, opts.allowedRoots);
  const detectors = opts.detectors ?? DETECTORS;
  const started = Date.now();
  const timeUp = () => Date.now() - started >= limits.timeoutMs;
  const cancelled = () => opts.signal?.aborted === true;
  // git commands get a signal that fires on the caller's abort or on the time cap.
  const gitAbort = new AbortController();
  const onAbort = () => gitAbort.abort();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => gitAbort.abort(), Math.max(0, limits.timeoutMs));

  const limitsHit: string[] = [];
  const notes: string[] = [];
  const skipped: SkippedFile[] = [];
  let skippedCount = 0;
  const skip = (path: string, reason: SkippedFile["reason"]) => {
    skippedCount++;
    if (skipped.length < SKIPPED_LISTED) skipped.push({ path, reason });
  };
  const findings: RawFinding[] = [];
  /** Lines of the code files read, for the whole-scan approval-call pass (bounded by the total-bytes cap). */
  const codeFiles: { path: string; lines: string[]; prompt: PromptLines }[] = [];
  const unread: string[] = [...(opts.unread ?? [])];
  const labels = normaliseLabels(opts.labels);
  let labelCandidates: LabelCandidate[] = [];
  let filesScanned = 0;
  let mode: ScanResult["mode"] = "fs";
  let commitSha: string | null = null;
  let branch = "";
  let worktreeDirty: ScanResult["worktreeDirty"] = "unknown";

  try {
    let candidates: string[] = [];
    if (opts.files) candidates = [...opts.files].sort();
    else if (!cancelled() && !timeUp()) {
      const git = await readGitInfo(root, gitAbort.signal).catch(() => null);
      if (git && git.files) {
        mode = "git";
        ({ commitSha, branch, worktreeDirty } = git);
        notes.push(...git.notes);
        candidates = [...git.files].sort();
      } else if (!cancelled() && !timeUp()) {
        const walked = await walkFs(root, { maxFiles: limits.maxFiles, signal: opts.signal });
        for (const s of walked.skipped) skip(s.path, s.reason);
        candidates = walked.paths;
        if (walked.truncated) limitsHit.push(`file-count cap (${limits.maxFiles}) reached while listing files`);
        notes.push("Not a git repository (or git could not read it): files were listed from the file system; no commit SHA is recorded.");
      }
    }

    let totalBytes = 0;
    let stopped: string | null = null;
    if (!candidates.length && !cancelled() && timeUp()) limitsHit.push(`time cap (${limits.timeoutMs} ms) reached before files were listed`);
    for (let i = 0; i < candidates.length; i++) {
      const rel = candidates[i];
      if (cancelled()) {
        stopped = "cancelled";
        break;
      }
      if (timeUp()) {
        limitsHit.push(`time cap (${limits.timeoutMs} ms) reached after ${filesScanned} files`);
        stopped = "time";
        break;
      }
      if (isExcludedPath(rel)) {
        skip(rel, "excluded_dir");
        continue;
      }
      if (isSecretFile(rel)) {
        skip(rel, "secret_file");
        continue;
      }
      if (filesScanned >= limits.maxFiles) {
        limitsHit.push(`file-count cap (${limits.maxFiles}) reached; ${candidates.length - i} file(s) not read`);
        stopped = "files";
        break;
      }
      const ok = await checkPath(root, rel);
      if (!ok.ok) {
        skip(rel, ok.reason);
        continue;
      }
      /** Findings from the path alone, for a file not read as text; false when the findings cap is reached. */
      const fromPath = () => {
        for (const f of detectPath(rel, detectors)) {
          if (findings.length >= limits.maxFindings) break;
          findings.push(f);
        }
        if (findings.length < limits.maxFindings) return true;
        limitsHit.push(`findings cap (${limits.maxFindings}) reached; later files were not read`);
        stopped = "findings";
        return false;
      };
      if (ok.size > limits.maxFileBytes) {
        skip(rel, "too_large");
        unread.push(rel);
        if (!fromPath()) break;
        continue;
      }
      if (totalBytes + ok.size > limits.maxTotalBytes) {
        limitsHit.push(`total-bytes cap (${limits.maxTotalBytes} bytes) reached; ${candidates.length - i} file(s) not read`);
        stopped = "bytes";
        break;
      }
      let buf: Buffer;
      try {
        buf = await fs.readFile(ok.abs);
      } catch {
        skip(rel, "unreadable");
        unread.push(rel);
        continue;
      }
      totalBytes += buf.length;
      if (isBinary(buf)) {
        skip(rel, "binary");
        if (!fromPath()) break;
        continue;
      }
      filesScanned++;
      const text = buf.toString("utf8");
      const { findings: found, prompt } = detectFileAndPrompts(rel, text, detectors);
      if (isCode(rel)) codeFiles.push({ path: rel, lines: splitLines(text), prompt });
      for (const f of found) {
        if (findings.length >= limits.maxFindings) break;
        findings.push(f);
      }
      if (findings.length >= limits.maxFindings) {
        limitsHit.push(`findings cap (${limits.maxFindings}) reached; later files were not read`);
        stopped = "findings";
        break;
      }
    }
    if (stopped === "cancelled") findings.length = 0;
    else if (!cancelled() && detectors.some((d) => d.id === "oversight.approval")) {
      // M11c: the definitions of the gates owner-accepted labels name, recorded like detected gates, before their call sites are looked for.
      const note = labelsNote(labels);
      if (note) {
        notes.push(note);
        const defs: RawFinding[] = [];
        for (const f of codeFiles) finish(LABEL_GATE_DETECTOR, f.path, labelGateDefinitions({ path: f.path, text: "", lines: f.lines }, labels.gates), defs, new Set(), PER_FILE_DETECTOR_CAP, f.prompt);
        const defined = new Set(defs.map((f) => f.subject.slice("approval-gate:".length)));
        const missing = labels.gates.filter((g) => !defined.has(g.name));
        if (missing.length) notes.push(`Owner-accepted gate label(s) with no production definition in this scan, so not applied: ${missing.map((g) => `${g.name} (${g.ref})`).join(", ")}.`);
        const room0 = Math.max(0, limits.maxFindings - findings.length);
        findings.push(...defs.sort(order).slice(0, room0));
        if (defs.length > room0 && stopped !== "findings") limitsHit.push(`findings cap (${limits.maxFindings}) reached; ${defs.length - room0} labelled gate definition(s) not recorded`);
      }
      const { calls, gatesDropped } = detectApprovalCalls(findings, codeFiles);
      if (gatesDropped) limitsHit.push(`approval-gate names cap (${MAX_GATE_NAMES}) reached; call sites of ${gatesDropped} gate name(s) not looked for`);
      const room = Math.max(0, limits.maxFindings - findings.length);
      findings.push(...calls.slice(0, room));
      if (calls.length > room && stopped !== "findings") limitsHit.push(`findings cap (${limits.maxFindings}) reached; ${calls.length - room} approval-gate call site(s) not recorded`);
      // M11a: gate reachability on the call graph, over the same files (already read, within every cap); nothing is read again.
      // M11b: on the same graph, personal data reaching provider calls and loggers next to model calls.
      try {
        const graph = await buildCallGraphFindings(
          codeFiles.map((f) => ({ path: f.path, text: f.lines.join("\n") })),
          findings,
          { timeUp: () => timeUp() || cancelled(), unread, sideEffects: labels.sideEffects.map((x) => x.callee) },
        );
        notes.push(graph.note);
        labelCandidates = graph.labelCandidates;
        if (graph.timeCapHit && !cancelled()) limitsHit.push(`time cap (${limits.timeoutMs} ms) reached while building the call graph; ${graph.fellBack["time-cap"]} code file(s) left to the count heuristic${graph.unwalkedTools ? `, ${graph.unwalkedTools} tool(s) left without a verdict` : ""}${graph.dataFlow.stopped ? ", data flow not reported" : ""}`);
        const room2 = Math.max(0, limits.maxFindings - findings.length);
        findings.push(...graph.findings.slice(0, room2));
        if (graph.findings.length > room2 && stopped !== "findings") limitsHit.push(`findings cap (${limits.maxFindings}) reached; ${graph.findings.length - room2} call-graph finding(s) not recorded`);
      } catch {
        // Like a failing detector, a failing call graph never fails the scan: the count heuristic stands alone, and the notes say so.
        notes.push(`${CALL_GRAPH_FAILED_NOTE}; approval-gate findings use the call-site count heuristic (EMI-99) only, and no data-flow findings were reported.`);
      }
    }
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }

  if (cancelled() && !limitsHit.some((l) => l.startsWith("time cap"))) findings.length = 0;
  return scanResultSchema.parse({
    root,
    mode,
    commitSha,
    branch,
    worktreeDirty,
    filesScanned,
    filesSkipped: skippedCount,
    skipped,
    limitsHit,
    notes,
    findings: findings.sort(order),
    labelCandidates: cancelled() ? [] : labelCandidates,
    scannerVersion: SCANNER_VERSION,
    cancelled: cancelled(),
  });
}
