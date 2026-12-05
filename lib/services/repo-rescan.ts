/**
 * Scheduled scans (M11.6; docs/REPO_ASSESSMENT.md, "Scheduled rescans"):
 * rescan every repository connection of one workspace and summarise the
 * governance-significant changes since each connection's previous completed
 * scan. Run by `npm run repo:rescan-all` (scripts/repo-rescan-all.ts), which
 * the owner schedules with launchd or cron; the app server has no timer and
 * never calls this.
 *
 * Each rescan is an ordinary runScan (M11.2): a new scan row, reviews carried
 * to unchanged findings only, the diff recomputed on read with the same
 * SIGNIFICANCE_RULES. Nothing here reviews a finding, changes the inventory or
 * a screening: an open reassessment proposal is only pointed at. A GitHub
 * connection's cached copy is rescanned only when the caller says so (the
 * command does after refreshing it with repo:fetch's own code, on --fetch);
 * this module never fetches and never imports lib/repo-fetch.
 */
import type { DB } from "@/lib/db/open";
import { clean, mdCode } from "@/lib/repo-scan/check";
import type { DiffEntry } from "@/lib/repo-scan/diff";
import { SCANNER_VERSION, contextOf } from "@/lib/repo-scan/types";
import * as ra from "@/lib/services/repo-assessment";

export type RescanOutcome = "scanned" | "skipped" | "failed";

export type RescanResult = {
  connection: ra.ConnectionRow;
  outcome: RescanOutcome;
  /** Why the connection was skipped (no scan row is written for a skipped connection). */
  skipReason: string | null;
  /** The new scan; its status is completed, or failed / cancelled with its error. */
  scan: ra.ScanRow | null;
  /** The comparison with the connection's previous completed scan; null for a first scan or a scan that did not complete. */
  diff: ra.ScanDiff | null;
  /** High- and medium-significance changes since the previous completed scan, most significant first. */
  significant: DiffEntry<ra.FindingRow>[];
  /** Open reassessment proposals for inventory records confirmed from this repository that this scan is part of. */
  reassessments: ra.Reassessment[];
};

export type RescanSummary = {
  startedAt: string;
  finishedAt: string;
  results: RescanResult[];
  totals: { connections: number; scanned: number; skipped: number; failed: number; high: number; medium: number; low: number; reassessments: number };
};

export type RescanOptions = {
  /**
   * Whether a github connection's cached copy is rescanned, and if not, why.
   * Return true to rescan it, or a reason to skip it. Default: skipped, since
   * rescanning a copy nobody refreshed shows nothing new.
   */
  github?: (conn: ra.ConnectionRow) => true | string;
  signal?: AbortSignal;
};

export const GITHUB_SKIP_REASON = "GitHub cached copy not refreshed: run with --fetch to fetch it from GitHub and rescan it";

/** Rescans every listed (not removed) connection of the workspace, one after another; a failure is recorded and the next one still runs. */
export async function rescanAll(db: DB, opts: RescanOptions = {}): Promise<RescanSummary> {
  const startedAt = new Date().toISOString();
  const results: RescanResult[] = [];
  for (const connection of ra.listConnections(db)) {
    const base = { connection, skipReason: null, scan: null, diff: null, significant: [], reassessments: [] };
    if (connection.kind === "github") {
      const decision = opts.github ? opts.github(connection) : GITHUB_SKIP_REASON;
      if (decision !== true) {
        results.push({ ...base, outcome: "skipped", skipReason: decision });
        continue;
      }
    }
    const scan = await ra.runScan(db, connection.id, { signal: opts.signal });
    if (scan.status !== "completed") {
      results.push({ ...base, outcome: "failed", scan });
      continue;
    }
    const diff = ra.compareWithPrevious(db, scan.id);
    const significant = (diff?.entries ?? []).filter((e) => e.significance === "high" || e.significance === "medium");
    const reassessments = ra.reassessmentsForScan(db, scan.id).filter((r) => r.open && r.head.id === scan.id);
    results.push({ ...base, outcome: "scanned", scan, diff, significant, reassessments });
  }
  const sum = (f: (r: RescanResult) => number) => results.reduce((n, r) => n + f(r), 0);
  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    results,
    totals: {
      connections: results.length,
      scanned: results.filter((r) => r.outcome === "scanned").length,
      skipped: results.filter((r) => r.outcome === "skipped").length,
      failed: results.filter((r) => r.outcome === "failed").length,
      high: sum((r) => r.diff?.counts.high ?? 0),
      medium: sum((r) => r.diff?.counts.medium ?? 0),
      low: sum((r) => r.diff?.counts.low ?? 0),
      reassessments: sum((r) => r.reassessments.length),
    },
  };
}

// ---------------------------------------------------------------- output (repository-derived text always through clean / mdCode)

export const RESCAN_CAVEAT = "Deterministic static scans: signals for review, not a compliance determination or a certification. Absence of a finding proves nothing.";

const short = (sha: string | null) => (sha ? sha.slice(0, 12) : "no commit");
const at = (e: DiffEntry<ra.FindingRow>) => (e.after ?? e.before)!;
const loc = (f: ra.FindingRow) => `${f.filePath}:${f.lineStart === f.lineEnd ? f.lineStart : `${f.lineStart}-${f.lineEnd}`}`;
const kindLabel = (c: ra.ConnectionRow) => (c.kind === "github" ? "GitHub" : "local");

function statusLine(r: RescanResult): string {
  if (r.outcome === "skipped") return `skipped: ${clean(r.skipReason ?? "")}`;
  const s = r.scan!;
  if (r.outcome === "failed") return `scan #${s.id} ${s.status}: ${clean(s.error ?? "no error recorded")}`;
  const head = `scan #${s.id} at commit ${short(s.commitSha)}${s.worktreeDirty === "yes" ? " (uncommitted changes)" : ""}, ${s.filesScanned} files read`;
  if (!r.diff) return `${head}; first scan of this repository, nothing to compare`;
  const c = r.diff.counts;
  return `${head}; since scan #${r.diff.base.id}: ${c.added} added, ${c.removed} removed, ${c.changed} changed (High ${c.high}, Medium ${c.medium}, Low ${c.low})`;
}

const reassessLine = (x: ra.Reassessment) => `reassessment proposed for "${clean(x.systemName)}" (system #${x.systemId}): ${x.changes.length} high/medium change(s) ${ra.changesSinceText(x)}; review them and re-run the screening if they affect it`;

export function formatRescanText(s: RescanSummary, workspace = "the study database"): string {
  const t = s.totals;
  const out = [
    `AI Governance Lab repo:rescan-all (${SCANNER_VERSION}) — ${workspace}`,
    `${t.connections} connection(s): ${t.scanned} scanned, ${t.skipped} skipped, ${t.failed} failed; High ${t.high}, Medium ${t.medium}, Low ${t.low}; ${t.reassessments} reassessment proposal(s)`,
  ];
  if (!s.results.length) out.push("", "No repository connections in this workspace.");
  for (const r of s.results) {
    out.push("", `#${r.connection.id} ${clean(r.connection.label)} (${kindLabel(r.connection)}): ${statusLine(r)}`);
    if (r.outcome !== "scanned" || !r.diff) continue;
    if (!r.significant.length) out.push("  no governance-significant change");
    for (const e of r.significant) {
      const f = at(e);
      out.push(`  ${e.significance!.toUpperCase().padEnd(6)} ${e.kind.padEnd(7)} ${clean(f.subject)}  ${clean(loc(f))}  [${e.rule}] ${e.reason}`);
    }
    for (const x of r.reassessments) out.push(`  ${reassessLine(x)}`);
  }
  out.push("", `${RESCAN_CAVEAT} Nothing was sent anywhere.`);
  return out.join("\n");
}

export function formatRescanMarkdown(s: RescanSummary, workspace = "the study database"): string {
  const t = s.totals;
  const out = [
    "<!-- aigl-repo-rescan -->",
    `## Repository rescan — ${workspace}`,
    "",
    `${s.finishedAt.slice(0, 16).replace("T", " ")} UTC. ${t.connections} connection(s): ${t.scanned} scanned, ${t.skipped} skipped, ${t.failed} failed.`,
    "",
    "| Repository | Outcome | High | Medium | Low |",
    "|---|---|---|---|---|",
    ...s.results.map((r) => `| #${r.connection.id} ${mdCode(r.connection.label).replace(/\|/g, "\\|")} | ${r.outcome}${r.outcome === "scanned" && !r.diff ? " (first scan)" : ""} | ${r.diff?.counts.high ?? "–"} | ${r.diff?.counts.medium ?? "–"} | ${r.diff?.counts.low ?? "–"} |`),
  ];
  for (const r of s.results) {
    out.push("", `### #${r.connection.id} ${mdCode(r.connection.label)} (${kindLabel(r.connection)})`, "", statusLine(r).replace(/`/g, "'"));
    if (r.outcome !== "scanned" || !r.diff) continue;
    out.push("");
    if (!r.significant.length) out.push("No governance-significant change.");
    for (const e of r.significant) {
      const f = at(e);
      out.push(`- **${e.significance}** ${e.kind} ${mdCode(f.subject)} in ${mdCode(loc(f))} — ${e.reason} (${mdCode(e.rule ?? "")})`);
    }
    for (const x of r.reassessments) out.push(`- **Reassessment proposed** for ${mdCode(x.systemName)} (system #${x.systemId}): ${x.changes.length} high/medium change(s) ${ra.changesSinceText(x)}.`);
  }
  out.push("", `<sub>${RESCAN_CAVEAT} Scanner ${mdCode(SCANNER_VERSION)}; nothing was sent anywhere.</sub>`, "");
  return out.join("\n");
}

export function rescanJson(s: RescanSummary, workspace = "study") {
  return {
    tool: "aigl-repo-rescan",
    scannerVersion: SCANNER_VERSION,
    workspace,
    startedAt: s.startedAt,
    finishedAt: s.finishedAt,
    totals: s.totals,
    results: s.results.map((r) => ({
      connectionId: r.connection.id,
      label: clean(r.connection.label),
      kind: r.connection.kind,
      outcome: r.outcome,
      skipReason: r.skipReason === null ? null : clean(r.skipReason),
      scan: r.scan
        ? { id: r.scan.id, status: r.scan.status, commitSha: r.scan.commitSha, worktreeDirty: r.scan.worktreeDirty, filesScanned: r.scan.filesScanned, limitsHit: r.scan.limitsHit, error: r.scan.error === null ? null : clean(r.scan.error) }
        : null,
      previousScanId: r.diff?.base.id ?? null,
      counts: r.diff?.counts ?? null,
      changes: r.significant.map((e) => {
        const f = at(e);
        return { kind: e.kind, significance: e.significance, rule: e.rule, reason: e.reason, signals: e.signals, category: f.category, subject: clean(f.subject), filePath: clean(f.filePath), lineStart: f.lineStart, lineEnd: f.lineEnd, context: contextOf(f.filePath) };
      }),
      reassessments: r.reassessments.map((x) => ({ systemId: x.systemId, systemName: clean(x.systemName), fromScanId: x.from.id, changes: x.changes.length })),
    })),
    caveat: RESCAN_CAVEAT,
  };
}
