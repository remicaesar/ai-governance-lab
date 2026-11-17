/**
 * The discovery run (`npm run sources:discover`): polls each adapter against
 * its official endpoint and queues what it finds as candidates
 * (development_candidates). It never creates or changes a regulatory
 * development, a source or a verification: a person accepts or dismisses
 * each candidate in the Policy Observatory.
 *
 * Each adapter reads documents dated since its last run, oldest first, or
 * since `--since` (which applies to every adapter in the run), or the last
 * 30 days on the first run. A run whose requests all succeeded moves the
 * adapter's last-run date to today, or, when a read cap stopped it before the
 * end of its window, to the date it read through, so a backlog drains over
 * successive runs. A failed or blocked request leaves the date where it was. CLI only: the Next.js server never imports this module.
 */
import fs from "node:fs";
import path from "node:path";
import type { DB } from "@/lib/db/open";
import { celexWatchList, lastDiscoveryRun, queueCandidates, setLastDiscoveryRun, type CandidateRow } from "@/lib/services/monitoring";
import type { Http } from "@/lib/sources/http-types";
import { ADAPTERS } from "./adapters";
import { daysBefore, isIsoDate } from "./adapters/common";
import type { AdapterId, AdapterRequest } from "./types";

/** Days looked back on an adapter's first run. */
export const FIRST_RUN_DAYS = 30;

export type DiscoverOptions = {
  http: Http;
  /** Only these adapters (default: all). */
  adapters?: AdapterId[];
  /** Look back to this date (YYYY-MM-DD) instead of each adapter's last run; applies to every adapter in the run. */
  since?: string;
  now?: () => Date;
  log?: (line: string) => void;
};

export type AdapterRun = {
  id: AdapterId;
  label: string;
  since: string;
  requests: AdapterRequest[];
  problems: string[];
  notes: string[];
  found: number;
  queued: number;
  alreadyKnown: number;
  /** False when a request failed or was blocked (the last-run date is then not advanced), or a read cap stopped the adapter (see readThrough). */
  complete: boolean;
  /** Set when a read cap stopped the adapter: its last-run date moved only to this date. */
  readThrough: string | null;
};

export type DiscoveryRun = { runId: string; startedAt: string; finishedAt: string; adapters: AdapterRun[]; queued: CandidateRow[] };

export async function discover(db: DB, opts: DiscoverOptions): Promise<DiscoveryRun> {
  const now = opts.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const today = startedAt.slice(0, 10);
  const log = opts.log ?? (() => {});
  const wanted = opts.adapters?.length ? new Set(opts.adapters) : null;
  if (opts.since !== undefined && !isIsoDate(opts.since)) throw new Error("--since must be a date (YYYY-MM-DD).");
  const { watched, knownCelex } = celexWatchList(db);
  const run: DiscoveryRun = { runId: startedAt, startedAt, finishedAt: startedAt, adapters: [], queued: [] };

  for (const adapter of ADAPTERS) {
    if (wanted && !wanted.has(adapter.id)) continue;
    const since = opts.since ?? lastDiscoveryRun(db, adapter.id) ?? daysBefore(today, FIRST_RUN_DAYS);
    log(`… ${adapter.id} since ${since}`);
    let result;
    try {
      result = await adapter.poll({ http: opts.http, since, today, now, knownCelex, watched });
    } catch (e) {
      result = { candidates: [], requests: [], problems: [`adapter error: ${(e as Error).message}`], notes: [] };
    }
    const { queued, alreadyKnown } = queueCandidates(db, result.candidates, run.runId);
    const ok = result.problems.length === 0;
    const readThrough = ok ? (result.readThrough ?? null) : null;
    if (ok) setLastDiscoveryRun(db, adapter.id, readThrough ?? today);
    const complete = ok && !readThrough;
    run.queued.push(...queued);
    run.adapters.push({ id: adapter.id, label: adapter.label, since, requests: result.requests, problems: result.problems, notes: result.notes, found: result.candidates.length, queued: queued.length, alreadyKnown, complete, readThrough });
    log(`  ${result.candidates.length} found, ${queued.length} new${alreadyKnown ? `, ${alreadyKnown} already queued` : ""}${ok ? (readThrough ? ` — read through ${readThrough}; the next run continues from there` : "") : ` — INCOMPLETE: ${result.problems.join("; ")}`}`);
  }
  run.finishedAt = now().toISOString();
  return run;
}

// ---------------------------------------------------------------- run report

const cell = (v: unknown) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

export function discoveryReportMarkdown(run: DiscoveryRun): string {
  const lines = [
    `# Discovery run ${run.runId}`,
    "",
    `Started ${run.startedAt}, finished ${run.finishedAt}. ${run.queued.length} new candidate(s) queued. Nothing was added to the developments or the library: accept or dismiss each candidate under Policy Observatory → Discovery queue.`,
    "",
    "| Adapter | Since | Requests | Found | New | Already queued | Complete | Problems and notes |",
    "|---|---|---|---|---|---|---|---|",
    ...run.adapters.map((a) => `| ${a.id} | ${a.since} | ${a.requests.length} (${a.requests.filter((r) => !r.problem).length} ok) | ${a.found} | ${a.queued} | ${a.alreadyKnown} | ${a.complete ? "yes" : a.readThrough ? `through ${a.readThrough}` : "**no**"} | ${cell([...a.problems, ...a.notes].join("; ").slice(0, 600))} |`),
  ];
  if (run.queued.length) {
    lines.push("", "## New candidates", "", "| Adapter | Date | Type | Title | URL |", "|---|---|---|---|---|");
    for (const c of run.queued) lines.push(`| ${c.adapter} | ${c.eventDate} | ${c.eventType} | ${cell(c.title.slice(0, 160))} | ${cell(c.url)} |`);
  }
  return lines.join("\n") + "\n";
}

/** Writes report.md and report.json under `<dir>/<run timestamp>/`; returns the folder. */
export function writeDiscoveryReport(dir: string, run: DiscoveryRun): string {
  const folder = path.join(dir, run.runId.replace(/[:.]/g, "-"));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "report.md"), discoveryReportMarkdown(run), "utf8");
  fs.writeFileSync(path.join(folder, "report.json"), JSON.stringify(run, null, 2) + "\n", "utf8");
  return folder;
}
