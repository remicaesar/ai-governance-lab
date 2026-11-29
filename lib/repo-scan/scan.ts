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
import { DETECTORS, detectorsFor } from "./detectors/registry";
import { readGitInfo } from "./git";
import { snippet } from "./redact";
import { DEFAULT_LIMITS, SCANNER_VERSION, rawFindingSchema, scanResultSchema, type Detector, type RawFinding, type ScanLimits, type ScanResult, type SkippedFile } from "./types";
import { checkPath, isExcludedPath, isSecretFile, resolveRoot, walkFs } from "./walk";

export type ScanOptions = {
  limits?: Partial<ScanLimits>;
  signal?: AbortSignal;
  allowedRoots?: string[];
  detectors?: Detector[];
  /** Root-relative files to scan instead of listing the root (the base commit's extracted files); checked and capped like git-listed files. */
  files?: string[];
};

/** How many skipped paths a result lists (the count is always complete). */
export const SKIPPED_LISTED = 200;
/** Per detector and file, at most this many findings are kept. */
export const PER_FILE_DETECTOR_CAP = 25;

/** Stable identity of a finding across scans: detector, subject and file (not the line, which moves). */
export function fingerprint(f: { detectorId: string; subject: string; filePath: string }): string {
  return createHash("sha256").update(`${f.detectorId}\u0000${f.subject}\u0000${f.filePath}`).digest("hex").slice(0, 24);
}

const order = (a: RawFinding, b: RawFinding) =>
  a.filePath.localeCompare(b.filePath) || a.lineStart - b.lineStart || a.detectorId.localeCompare(b.detectorId) || a.subject.localeCompare(b.subject);

/** Runs the matching detectors over one text file and returns finished (redacted, validated) findings. */
/** Detectors see at most this many characters of a line (a snippet keeps 200), which bounds the regex work on minified or hostile files. */
export const MAX_LINE_CHARS = 4000;

export function detectFile(path: string, text: string, detectors: Detector[] = DETECTORS): RawFinding[] {
  const file = { path, text, lines: text.split(/\r?\n/).map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS) : l)) };
  const out: RawFinding[] = [];
  const seen = new Set<string>();
  for (const d of detectorsFor(path, detectors)) {
    let hits;
    try {
      hits = d.detect(file);
    } catch {
      continue; // a detector failing on odd input never fails the scan
    }
    let n = 0;
    for (const h of hits) {
      if (n >= PER_FILE_DETECTOR_CAP) break;
      const f: RawFinding = {
        detectorId: d.id,
        detectorVersion: d.version,
        category: h.category,
        subject: h.subject.slice(0, 200),
        filePath: path,
        lineStart: h.lineStart,
        lineEnd: Math.max(h.lineStart, h.lineEnd ?? h.lineStart),
        evidence: snippet(h.evidence),
        confidence: h.confidence,
        basis: h.basis,
      };
      const key = `${f.detectorId}|${f.subject}|${f.lineStart}`;
      if (seen.has(key) || !rawFindingSchema.safeParse(f).success) continue;
      seen.add(key);
      out.push(f);
      n++;
    }
  }
  return out.sort(order);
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
      if (ok.size > limits.maxFileBytes) {
        skip(rel, "too_large");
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
        continue;
      }
      totalBytes += buf.length;
      if (isBinary(buf)) {
        skip(rel, "binary");
        continue;
      }
      filesScanned++;
      const found = detectFile(rel, buf.toString("utf8"), detectors);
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
    scannerVersion: SCANNER_VERSION,
    cancelled: cancelled(),
  });
}
