/**
 * `npm run repo:check` (M11.6a; docs/REPO_ASSESSMENT.md, "Command-line check
 * for pull requests"): scan a repository with the deterministic scanner,
 * optionally scan a base commit too and compare the two with the M11.2 diff
 * and its governance-significance table, and decide the exit code.
 *
 * No database, no network, no posting: the result is printed or written to a
 * file the caller names. Everything repository-derived (paths, subjects,
 * evidence) is untrusted text: it is redacted again and stripped of control
 * characters before it is printed, and rendered as inert code spans in
 * Markdown.
 */
import { BaseCheckoutError, resolveBaseCommit, scanBaseCommit } from "./base";
import { countDiff, diffFindings, SIGNIFICANCES, type DiffCounts, type DiffEntry, type Significance } from "./diff";
import { hasGitDir } from "./git";
import { redact } from "./redact";
import { scanRepository, type ScanOptions } from "./scan";
import { SCANNER_VERSION, categoryLabel, listedCategories, type RawFinding, type ScanResult } from "./types";
import { resolveRoot } from "./walk";

export const FAIL_ON = ["high", "medium", "low"] as const;
export type FailOn = (typeof FAIL_ON)[number];

export type RepoCheckOptions = { path: string; base?: string; failOn?: FailOn; scan?: Omit<ScanOptions, "allowedRoots" | "files"> };

export type RepoCheckResult = {
  head: ScanResult;
  base: ScanResult | null;
  /** The revision as given and the commit it resolved to. */
  baseRev: string | null;
  entries: DiffEntry<RawFinding>[] | null;
  counts: DiffCounts | null;
  failOn: FailOn;
  /** Changes at or above failOn. */
  failing: number;
  exitCode: 0 | 1;
  warnings: string[];
};

export class RepoCheckError extends Error {}

const atOrAbove = (s: Significance | null, failOn: FailOn) => s !== null && SIGNIFICANCES.indexOf(s) <= SIGNIFICANCES.indexOf(failOn);

function scanWarnings(label: string, s: ScanResult): string[] {
  const out: string[] = [];
  for (const l of s.limitsHit) out.push(`${label} scan: ${l} — findings are incomplete, so the comparison can show changes that are not real.`);
  if (s.worktreeDirty === "yes" && label === "Head") out.push("Head scan: the working tree has uncommitted changes; the scanner reads the working tree, so they are included.");
  return out;
}

export async function runRepoCheck(opts: RepoCheckOptions): Promise<RepoCheckResult> {
  const failOn = opts.failOn ?? "high";
  let root: string;
  try {
    root = await resolveRoot(opts.path);
  } catch (e) {
    throw new RepoCheckError(e instanceof Error ? e.message : String(e));
  }
  if (opts.base !== undefined && !(await hasGitDir(root))) throw new RepoCheckError("--base needs a git repository: the path has no .git of its own.");

  const head = await scanRepository(root, opts.scan);
  if (head.cancelled) throw new RepoCheckError("The head scan was cancelled.");
  const warnings = scanWarnings("Head", head);
  if (opts.base === undefined) return { head, base: null, baseRev: null, entries: null, counts: null, failOn, failing: 0, exitCode: 0, warnings };

  if (head.mode !== "git") throw new RepoCheckError("--base needs a git repository: git could not read the path.");
  let sha: string;
  let base: ScanResult;
  try {
    sha = await resolveBaseCommit(root, opts.base, opts.scan?.signal);
    base = await scanBaseCommit(root, sha, opts.scan);
  } catch (e) {
    if (e instanceof BaseCheckoutError) throw new RepoCheckError(e.message);
    throw e;
  }
  if (base.cancelled) throw new RepoCheckError("The base scan was cancelled.");
  warnings.push(...scanWarnings("Base", base));
  const entries = diffFindings(base.findings, head.findings, { beforeScan: base });
  const counts = countDiff(entries);
  const failing = entries.filter((e) => atOrAbove(e.significance, failOn)).length;
  return { head, base, baseRev: opts.base, entries, counts, failOn, failing, exitCode: failing ? 1 : 0, warnings };
}

// ---------------------------------------------------------------------------
// Output. Repository-derived strings go through clean() before any output.

/** Redacts and removes control characters (no terminal escapes, no line breaks) from untrusted text. */
export function clean(s: string): string {
  return redact(s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ");
}

/** An inert Markdown code span for untrusted text (for lists and prose; not escaped for table cells). */
export function mdCode(s: string): string {
  const t = clean(s);
  if (!t.trim()) return "` `";
  const longest = Math.max(0, ...(t.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(longest + 1);
  const pad = t.startsWith("`") || t.endsWith("`") ? " " : "";
  return `${fence}${pad}${t}${pad}${fence}`;
}

const short = (sha: string | null) => (sha ? sha.slice(0, 12) : "no commit");
const loc = (f: RawFinding) => `${f.filePath}:${f.lineStart === f.lineEnd ? f.lineStart : `${f.lineStart}-${f.lineEnd}`}`;
const at = (e: DiffEntry<RawFinding>) => (e.after ?? e.before)!;
const changedOnly = (r: RepoCheckResult) => (r.entries ?? []).filter((e) => e.kind !== "unchanged");
const scanLine = (label: string, s: ScanResult) =>
  `${label}: commit ${short(s.commitSha)}${s.branch && s.branch !== "(detached)" ? ` (${clean(s.branch)})` : ""}, ${s.mode === "git" ? "git" : "file-system walk"}, ${s.filesScanned} files read, ${s.filesSkipped} skipped, ${s.findings.length} findings${s.worktreeDirty === "yes" ? ", uncommitted changes" : ""}`;

const CAVEAT = "Deterministic static scan: a signal for review, not a compliance determination or a certification. Absence of a finding proves nothing.";

export function formatText(r: RepoCheckResult): string {
  const out: string[] = [`AI Governance Lab repo:check (${SCANNER_VERSION})`, scanLine("Head", r.head)];
  if (!r.base || !r.entries || !r.counts) {
    out.push("", "No --base given: the scan only, no comparison.", "");
    for (const cat of listedCategories(r.head.findings.map((f) => f.category))) {
      const fs = r.head.findings.filter((f) => f.category === cat);
      if (!fs.length) continue;
      out.push(`${categoryLabel(cat)} (${fs.length})`);
      for (const f of fs) out.push(`  ${clean(f.subject)}  ${clean(loc(f))}  [${f.basis}, ${f.confidence}${f.context === "production" ? "" : `, ${f.context}`}]  ${clean(f.evidence)}`);
    }
  } else {
    out.push(scanLine(`Base ${clean(r.baseRev ?? "")}`, r.base));
    const c = r.counts;
    out.push("", `Changes: ${c.added} added, ${c.removed} removed, ${c.changed} changed, ${c.unchanged} unchanged`, `Significance: High: ${c.high}, Medium: ${c.medium}, Low: ${c.low}`);
    for (const level of SIGNIFICANCES) {
      const es = changedOnly(r).filter((e) => e.significance === level);
      if (!es.length) continue;
      out.push("", `${level.toUpperCase()} (${es.length})`);
      for (const e of es) {
        const f = at(e);
        out.push(`  ${e.kind.padEnd(7)} ${clean(f.subject)}  ${clean(loc(f))}  [${e.rule}] ${e.reason}${e.changes.length ? ` (${e.changes.join(", ")})` : ""}`);
        if (f.evidence) out.push(`          ${clean(f.evidence)}`);
      }
    }
    out.push("", r.failing ? `FAIL: ${r.failing} change(s) at or above ${r.failOn} significance.` : r.failOn === "high" ? "OK: no high-significance change." : `OK: no change at or above ${r.failOn} significance.`);
  }
  for (const w of r.warnings) out.push(`Warning: ${w}`);
  for (const n of [...r.head.notes, ...(r.base?.notes ?? [])]) out.push(`Note: ${clean(n)}`);
  out.push(CAVEAT);
  return out.join("\n");
}

/** At most this many low-significance changes are listed in the Markdown (all high and medium ones are). */
export const MD_LOW_LISTED = 50;

export function formatMarkdown(r: RepoCheckResult): string {
  const out: string[] = ["<!-- aigl-repo-check -->", "## AI governance check", ""];
  const scanMd = (label: string, s: ScanResult) => `- **${label}**: commit ${mdCode(short(s.commitSha))}, ${s.filesScanned} files read, ${s.findings.length} findings${s.limitsHit.length ? ` — **limits hit**: ${s.limitsHit.map(mdCode).join("; ")}` : ""}`;
  out.push(scanMd("Head", r.head));
  if (!r.base || !r.entries || !r.counts) {
    out.push("", "No base commit given: findings by category, no comparison.", "");
    for (const cat of listedCategories(r.head.findings.map((f) => f.category))) {
      const n = r.head.findings.filter((f) => f.category === cat).length;
      if (n) out.push(`- ${categoryLabel(cat)}: ${n}`);
    }
  } else {
    out.push(scanMd(`Base (${mdCode(r.baseRev ?? "")})`, r.base));
    const c = r.counts;
    const verdict = r.failing ? `**${r.failing} change(s) at or above ${r.failOn} significance** — governance review needed.` : `No change at or above ${r.failOn} significance.`;
    out.push("", verdict, "", `| High | Medium | Low | Added | Removed | Changed | Unchanged |`, `|---|---|---|---|---|---|---|`, `| ${c.high} | ${c.medium} | ${c.low} | ${c.added} | ${c.removed} | ${c.changed} | ${c.unchanged} |`);
    for (const level of SIGNIFICANCES) {
      const es = changedOnly(r).filter((e) => e.significance === level);
      if (!es.length) continue;
      const listed = level === "low" ? es.slice(0, MD_LOW_LISTED) : es;
      out.push("", `### ${level[0].toUpperCase()}${level.slice(1)} (${es.length})`, "");
      for (const e of listed) {
        const f = at(e);
        out.push(`- **${e.kind}** ${mdCode(f.subject)} in ${mdCode(loc(f))} — ${e.reason} (${mdCode(e.rule ?? "")})${e.changes.length ? `; ${e.changes.join(", ")}` : ""}${f.evidence ? `<br>${mdCode(f.evidence)}` : ""}`);
      }
      if (listed.length < es.length) out.push(`- … and ${es.length - listed.length} more low-significance change(s) (run with --json for all).`);
    }
  }
  if (r.warnings.length) out.push("", ...r.warnings.map((w) => `> **Warning:** ${clean(w)}`));
  out.push("", `<sub>${CAVEAT} Scanner ${mdCode(SCANNER_VERSION)}; nothing was sent anywhere.</sub>`, "");
  return out.join("\n");
}

export function toJson(r: RepoCheckResult) {
  const scan = (s: ScanResult) => ({
    commitSha: s.commitSha,
    branch: clean(s.branch),
    mode: s.mode,
    worktreeDirty: s.worktreeDirty,
    filesScanned: s.filesScanned,
    filesSkipped: s.filesSkipped,
    findings: s.findings.length,
    limitsHit: s.limitsHit,
    notes: s.notes.map(clean),
  });
  const finding = (f: RawFinding) => ({ detectorId: f.detectorId, detectorVersion: f.detectorVersion, category: f.category, subject: clean(f.subject), filePath: clean(f.filePath), lineStart: f.lineStart, lineEnd: f.lineEnd, evidence: clean(f.evidence), basis: f.basis, confidence: f.confidence, context: f.context });
  return {
    tool: "aigl-repo-check",
    scannerVersion: SCANNER_VERSION,
    failOn: r.failOn,
    exitCode: r.exitCode,
    head: scan(r.head),
    base: r.base ? { rev: clean(r.baseRev ?? ""), ...scan(r.base) } : null,
    counts: r.counts,
    failing: r.failing,
    changes: changedOnly(r).map((e) => ({ kind: e.kind, significance: e.significance, rule: e.rule, reason: e.reason, signals: e.signals, changes: e.changes, ...finding(at(e)) })),
    findings: r.base ? undefined : r.head.findings.map(finding),
    warnings: r.warnings.map(clean),
    caveat: CAVEAT,
  };
}
