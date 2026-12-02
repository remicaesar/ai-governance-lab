/**
 * TIDE — PR governance dashboard (docs/TIDE.md).
 *
 * TIDE tracks the owner's own repositories in its own workspace file
 * (<data>/tide/tide.sqlite, lib/db/data-dir.ts), never in the study database or
 * a client matter. Every function takes that file's `db`.
 *
 * TIDE 1 (this file's dashboard) is built from the existing repository
 * assessment data in the same file: connections, scans, findings and their
 * reviews (lib/services/repo-assessment.ts), compared with the M11.2 diff and
 * graded by the unchanged SIGNIFICANCE_RULES (lib/repo-scan/diff.ts). It also
 * defines the tables and writes TIDE 2 and 3 build on: a tracked repository,
 * its pull requests, and the check runs the GitHub Action reports, each with
 * its counts, outcome, commits and change rows. TIDE 1 has no intake endpoint
 * and no connect flow; nothing here makes a network request.
 *
 * Every write records an audit row in the same transaction. Repository-derived
 * text from a check run is untrusted: it is redacted again, stripped of control
 * characters and cut to its limit before it is stored (evidence to 200
 * characters), as the scanner does for findings.
 */
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { CHANGE_FIELD_LABELS, SIGNIFICANCES, type ChangeKind, type Significance } from "@/lib/repo-scan/diff";
import { redact, snippet } from "@/lib/repo-scan/redact";
import { inTransaction, recordAudit } from "@/lib/services/audit";
import * as ra from "@/lib/services/repo-assessment";

/** TIDE's workspace key (lib/db/workspace.ts); the underscore keeps it outside MATTER_SLUG_RE, so no matter slug can ever equal it. */
export const TIDE_KEY = "_tide";

export type TideRepoRow = typeof s.tideRepos.$inferSelect;
export type PullRequestRow = typeof s.tidePullRequests.$inferSelect;
export type CheckRunRow = typeof s.tideCheckRuns.$inferSelect;
export type ChangeRow = typeof s.tideChanges.$inferSelect;

// ---------------------------------------------------------------- validation

/** Control characters removed, secrets redacted, cut to `max`. */
const text = (max: number) => z.string().transform((x) => redact(x).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max));
const plain = (max: number) => z.string().trim().max(max).transform((x) => x.replace(/[\u0000-\u001f\u007f]/g, ""));

/** owner/repo as GitHub allows it. */
export const FULL_NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const sha = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/, "A commit SHA is 40 (or 64) lowercase hexadecimal characters.");
const githubLink = (re: RegExp, what: string) =>
  z
    .string()
    .trim()
    .max(500)
    .refine((x) => x === "" || re.test(x), `${what} must be an https://github.com link.`)
    .default("");
const PR_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/pull\/\d+$/;
const RUN_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/actions\/runs\/\d+(?:\/attempts\/\d+)?$/;

const trackInput = z.object({
  fullName: z.string().trim().regex(FULL_NAME_RE, "Give the repository as owner/repo."),
  label: plain(200).default(""),
  defaultBranch: plain(255).default(""),
  connectionId: z.number().int().positive().nullable().default(null),
});

export const PR_STATES = ["open", "closed", "merged"] as const;
export const pullRequestInputSchema = z
  .object({
    number: z.number().int().positive(),
    title: text(300).default(""),
    author: plain(100).default(""),
    url: githubLink(PR_URL_RE, "A pull request URL"),
    baseRef: plain(255).default(""),
    headRef: plain(255).default(""),
    state: z.enum(PR_STATES).default("open"),
  })
  .strict();
export type PullRequestInput = z.input<typeof pullRequestInputSchema>;

const count = z.number().int().min(0);
const changeInput = z
  .object({
    kind: z.enum(["added", "removed", "changed"]),
    significance: z.enum(SIGNIFICANCES),
    rule: plain(60).nullable().default(null),
    reason: text(300).default(""),
    category: plain(40),
    subject: text(300),
    filePath: text(1000),
    lineStart: count,
    lineEnd: count,
    /** Redacted again and cut to 200 characters (lib/repo-scan/redact.ts snippet). */
    evidence: z.string().max(8000).default("").transform(snippet),
    detectorId: plain(80).default(""),
    changes: z.array(z.enum(Object.keys(CHANGE_FIELD_LABELS) as [keyof typeof CHANGE_FIELD_LABELS, ...(keyof typeof CHANGE_FIELD_LABELS)[]])).max(5).default([]),
  })
  .strict();

export type ChangeInput = z.input<typeof changeInput>;

export const CHECK_EVENTS = ["pull_request", "push", "manual"] as const;
export const FAIL_ON = ["high", "medium", "low"] as const;

/** One `npm run repo:check` result as TIDE stores it (TIDE 2's intake builds this from the Action's summary). */
export const checkRunInputSchema = z
  .object({
    event: z.enum(CHECK_EVENTS).default("pull_request"),
    pullRequest: pullRequestInputSchema.nullable().default(null),
    headSha: sha,
    baseSha: sha.nullable().default(null),
    failOn: z.enum(FAIL_ON).default("high"),
    exitCode: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    scannerVersion: plain(40).default(""),
    counts: z.object({ added: count, removed: count, changed: count, unchanged: count, high: count, medium: count, low: count }).strict().nullable().default(null),
    limitsHit: z.array(text(200)).max(20).default([]),
    warnings: z.array(text(500)).max(50).default([]),
    error: text(1000).default(""),
    changes: z.array(changeInput).max(2000).default([]),
    ranAt: z.iso.datetime(),
    runUrl: githubLink(RUN_URL_RE, "A run URL"),
  })
  .strict();
export type CheckRunInput = z.input<typeof checkRunInputSchema>;

// ---------------------------------------------------------------- tracked repositories

export function listTrackedRepositories(db: DB): TideRepoRow[] {
  return db.select().from(s.tideRepos).where(isNull(s.tideRepos.removedAt)).orderBy(asc(s.tideRepos.id)).all();
}

export function getTrackedRepository(db: DB, id: number): TideRepoRow | null {
  const row = db.select().from(s.tideRepos).where(eq(s.tideRepos.id, id)).get();
  return row && !row.removedAt ? row : null;
}

/** Starts tracking owner/repo (TIDE 2's connect flow calls this). GitHub names are case-insensitive, so a second entry in another case is refused. */
export function trackRepository(db: DB, input: z.input<typeof trackInput>): TideRepoRow {
  const v = trackInput.parse(input);
  const dup = listTrackedRepositories(db).find((r) => r.fullName.toLowerCase() === v.fullName.toLowerCase());
  if (dup) throw new Error(`${v.fullName} is already tracked (as "${dup.label}").`);
  if (v.connectionId !== null && !ra.getConnection(db, v.connectionId)) throw new Error("Unknown repository connection.");
  return inTransaction(db, (tx) => {
    const row = tx
      .insert(s.tideRepos)
      .values({ fullName: v.fullName, label: v.label || v.fullName, defaultBranch: v.defaultBranch, connectionId: v.connectionId })
      .returning()
      .get();
    recordAudit(tx, "tide_repo", row.id, "create", null, row);
    return row;
  });
}

/** Stops tracking a repository; its pull requests, check runs and changes are kept for the record. */
export function untrackRepository(db: DB, id: number): boolean {
  const before = getTrackedRepository(db, id);
  if (!before) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.tideRepos).set({ removedAt: new Date().toISOString() }).where(eq(s.tideRepos.id, id)).returning().get();
    recordAudit(tx, "tide_repo", id, "delete", before, after);
    return true;
  });
}

// ---------------------------------------------------------------- pull requests

export function listPullRequests(db: DB, repoId: number, opts: { state?: (typeof PR_STATES)[number] } = {}): PullRequestRow[] {
  const where = opts.state ? and(eq(s.tidePullRequests.repoId, repoId), eq(s.tidePullRequests.state, opts.state)) : eq(s.tidePullRequests.repoId, repoId);
  return db.select().from(s.tidePullRequests).where(where).orderBy(desc(s.tidePullRequests.number)).all();
}

/** Records a pull request once per (repository, number) and updates it when the Action reports it again. */
export function upsertPullRequest(db: DB, repoId: number, input: PullRequestInput): PullRequestRow {
  const v = pullRequestInputSchema.parse(input);
  if (!getTrackedRepository(db, repoId)) throw new Error("Unknown tracked repository.");
  return inTransaction(db, (tx) => {
    const before = tx.select().from(s.tidePullRequests).where(and(eq(s.tidePullRequests.repoId, repoId), eq(s.tidePullRequests.number, v.number))).get();
    if (!before) {
      const row = tx
        .insert(s.tidePullRequests)
        .values({ repoId, ...v, closedAt: v.state === "open" ? null : new Date().toISOString() })
        .returning()
        .get();
      recordAudit(tx, "tide_pull_request", row.id, "create", null, row);
      return row;
    }
    const same = (["title", "author", "url", "baseRef", "headRef", "state"] as const).every((k) => before[k] === v[k]);
    if (same) return before;
    const closedAt = v.state === "open" ? null : (before.closedAt ?? new Date().toISOString());
    const after = tx
      .update(s.tidePullRequests)
      .set({ ...v, closedAt, updatedAt: new Date().toISOString() })
      .where(eq(s.tidePullRequests.id, before.id))
      .returning()
      .get();
    recordAudit(tx, "tide_pull_request", before.id, "update", before, after);
    return after;
  });
}

// ---------------------------------------------------------------- check runs

const OUTCOME = { 0: "passed", 1: "failed", 2: "error" } as const;
export const CHECK_OUTCOME_LABELS: Record<string, string> = { passed: "Passed", failed: "Failed", error: "Error" };
const atOrAbove = (sig: Significance, failOn: Significance) => SIGNIFICANCES.indexOf(sig) <= SIGNIFICANCES.indexOf(failOn);

/**
 * Stores one check run with its change rows (and its pull request, created or
 * updated), in one transaction. Refused, with nothing stored, when the
 * repository is not tracked, or when the run contradicts itself: an exit code
 * that does not match the counts and the threshold, high or medium changes
 * listed that do not match their counts, or more low changes listed than
 * counted. An errored run (exit code 2) carries no counts or changes.
 */
export function recordCheckRun(db: DB, repoId: number, input: CheckRunInput): { run: CheckRunRow; changes: ChangeRow[] } {
  const v = checkRunInputSchema.parse(input);
  if (!getTrackedRepository(db, repoId)) throw new Error("Unknown tracked repository.");
  const n = v.counts;
  if (v.exitCode === 2) {
    if (n || v.changes.length) throw new Error("An errored run (exit code 2) carries no counts or changes.");
  } else {
    if (!n || !v.baseSha) throw new Error("A completed check (exit code 0 or 1) needs its base commit and its counts.");
    const failing = SIGNIFICANCES.filter((sig) => atOrAbove(sig, v.failOn)).reduce((t, sig) => t + n[sig], 0);
    if ((failing > 0) !== (v.exitCode === 1)) throw new Error(`The exit code (${v.exitCode}) contradicts the counts: ${failing} change(s) at or above ${v.failOn}.`);
    const listed = (sig: Significance) => v.changes.filter((c) => c.significance === sig).length;
    for (const sig of ["high", "medium"] as const) if (listed(sig) !== n[sig]) throw new Error(`The run lists ${listed(sig)} ${sig}-significance change(s) but counts ${n[sig]}.`);
    if (listed("low") > n.low) throw new Error(`The run lists ${listed("low")} low-significance change(s) but counts ${n.low}.`);
  }
  return inTransaction(db, (tx) => {
    const pr = v.pullRequest ? upsertPullRequest(tx, repoId, v.pullRequest) : null;
    const run = tx
      .insert(s.tideCheckRuns)
      .values({
        repoId,
        pullRequestId: pr?.id ?? null,
        event: v.event,
        headSha: v.headSha,
        baseSha: v.baseSha,
        failOn: v.failOn,
        exitCode: v.exitCode,
        outcome: OUTCOME[v.exitCode],
        ...(n ?? {}),
        limitsHit: v.limitsHit,
        warnings: v.warnings,
        error: v.error,
        scannerVersion: v.scannerVersion,
        ranAt: v.ranAt,
        runUrl: v.runUrl,
      })
      .returning()
      .get();
    const changes = v.changes.map((c) =>
      tx
        .insert(s.tideChanges)
        .values({ checkRunId: run.id, kind: c.kind, significance: c.significance, rule: c.rule ?? "", reason: c.reason, category: c.category, subject: c.subject, detectorId: c.detectorId, filePath: c.filePath, lineStart: c.lineStart, lineEnd: c.lineEnd, evidence: c.evidence, changedFields: c.changes })
        .returning()
        .get(),
    );
    recordAudit(tx, "tide_check_run", run.id, "create", null, { ...run, changeRows: changes.length });
    return { run, changes };
  });
}

export function listCheckRuns(db: DB, repoId: number, limit = 50): CheckRunRow[] {
  return db.select().from(s.tideCheckRuns).where(eq(s.tideCheckRuns.repoId, repoId)).orderBy(desc(s.tideCheckRuns.ranAt), desc(s.tideCheckRuns.id)).limit(limit).all();
}

export function listChanges(db: DB, checkRunId: number): ChangeRow[] {
  return db.select().from(s.tideChanges).where(eq(s.tideChanges.checkRunId, checkRunId)).orderBy(asc(s.tideChanges.id)).all();
}

function latestCountedRunForPullRequest(db: DB, pullRequestId: number): CheckRunRow | null {
  return db.select().from(s.tideCheckRuns).where(and(eq(s.tideCheckRuns.pullRequestId, pullRequestId), ne(s.tideCheckRuns.outcome, "error"))).orderBy(desc(s.tideCheckRuns.ranAt), desc(s.tideCheckRuns.id)).get() ?? null;
}

// ---------------------------------------------------------------- dashboard (read only)

/** How far back the changes feed looks: the latest comparisons of each connection's scans, and the latest check runs of each tracked repository. */
export const FEED_COMPARISONS_PER_REPO = 5;
export const FEED_RUNS_PER_REPO = 10;
/** Items shown per significance group; the total is always given. */
export const FEED_ITEMS_PER_GROUP = 25;

/** Review decisions that close a scan change for the dashboard: a person confirmed the newer finding or rejected it. */
const CLOSING_REVIEWS = new Set(["confirmed", "rejected"]);

export type FeedSource =
  | { kind: "scan"; connectionId: number; baseScanId: number; headScanId: number; findingId: number }
  | { kind: "check"; checkRunId: number; pullRequest: { number: number; url: string } | null; runUrl: string };

export type FeedItem = {
  repoKey: string;
  repoLabel: string;
  at: string;
  significance: Significance;
  kind: Exclude<ChangeKind, "unchanged">;
  subject: string;
  category: string;
  filePath: string;
  reason: string;
  source: FeedSource;
};

export type DashboardRepo = {
  key: string;
  label: string;
  /** owner/repo when tracked through the GitHub Action (TIDE 2), else "". */
  fullName: string;
  trackedRepoId: number | null;
  connectionId: number | null;
  latestScan: { id: number; status: string; commitSha: string | null; at: string; findings: number; error: string } | null;
  latestCheck: { id: number; outcome: string; headSha: string; baseSha: string | null; at: string; high: number; medium: number; low: number; runUrl: string; pullRequest: { number: number; url: string; title: string } | null } | null;
  /**
   * High-significance changes nobody has dealt with yet. From scans: the high
   * changes between the connection's two latest completed scans, except an
   * added or changed one whose newer finding a person has confirmed or
   * rejected (a removed one stays open until a later comparison). From pull
   * requests: the high count of each open pull request's latest check run that did not error.
   */
  openHigh: { total: number; fromScans: number; fromPullRequests: number };
  /** Open pull requests; null for a repository only scanned in the app (not tracked through the Action). */
  openPullRequests: number | null;
  /** Changes in the feed window, by significance. */
  recent: Record<Significance, number>;
};

export type TideDashboard = {
  repos: DashboardRepo[];
  feed: Record<Significance, { items: FeedItem[]; total: number }>;
  totals: { repos: number; openHigh: number; openPullRequests: number };
};

/**
 * The dashboard: every tracked repository and every live connection in the
 * TIDE file (a tracked repository and the connection it names form one row),
 * with its latest scan and check, its open high changes, and the recent
 * changes grouped by significance, newest first. Reads only.
 */
export function tideDashboard(db: DB): TideDashboard {
  const connections = ra.listConnections(db);
  const tracked = listTrackedRepositories(db);
  const claimed = new Set(tracked.map((t) => t.connectionId).filter((x): x is number => x !== null));
  const rows = [
    ...tracked.map((t) => ({ t, conn: connections.find((c) => c.id === t.connectionId) ?? null })),
    ...connections.filter((c) => !claimed.has(c.id)).map((conn) => ({ t: null, conn })),
  ];

  const feed: FeedItem[] = [];
  const repos: DashboardRepo[] = rows.map(({ t, conn }) => {
    const key = t ? `repo-${t.id}` : `conn-${conn!.id}`;
    const label = t?.label ?? conn!.label;
    const items: FeedItem[] = [];
    let fromScans = 0;
    let latestScan: DashboardRepo["latestScan"] = null;
    if (conn) {
      const scans = ra.listScans(db, conn.id);
      const sc = scans[0];
      if (sc) latestScan = { id: sc.id, status: sc.status, commitSha: sc.commitSha, at: sc.finishedAt ?? sc.startedAt, findings: ra.listFindings(db, sc.id).length, error: sc.error };
      const completed = scans.filter((x) => x.status === "completed");
      for (let i = 0; i < Math.min(FEED_COMPARISONS_PER_REPO, completed.length - 1); i++) {
        const diff = ra.compareScans(db, completed[i + 1].id, completed[i].id);
        for (const e of diff.entries) {
          if (e.kind === "unchanged" || !e.significance) continue;
          const f = (e.after ?? e.before)!;
          items.push({ repoKey: key, repoLabel: label, at: diff.head.finishedAt ?? diff.head.startedAt, significance: e.significance, kind: e.kind, subject: f.subject, category: f.category, filePath: f.filePath, reason: e.reason ?? "", source: { kind: "scan", connectionId: conn.id, baseScanId: diff.base.id, headScanId: diff.head.id, findingId: f.id } });
          if (i === 0 && e.significance === "high" && (e.kind === "removed" || !CLOSING_REVIEWS.has(e.after!.status))) fromScans++;
        }
      }
    }

    let fromPullRequests = 0;
    let openPullRequests: number | null = null;
    let latestCheck: DashboardRepo["latestCheck"] = null;
    if (t) {
      const prs = listPullRequests(db, t.id);
      const prById = new Map(prs.map((p) => [p.id, p]));
      const open = prs.filter((p) => p.state === "open");
      openPullRequests = open.length;
      for (const p of open) fromPullRequests += latestCountedRunForPullRequest(db, p.id)?.high ?? 0;
      const runs = listCheckRuns(db, t.id, FEED_RUNS_PER_REPO);
      const prOf = (r: CheckRunRow) => (r.pullRequestId !== null ? (prById.get(r.pullRequestId) ?? null) : null);
      if (runs[0]) {
        const r = runs[0];
        const p = prOf(r);
        latestCheck = { id: r.id, outcome: r.outcome, headSha: r.headSha, baseSha: r.baseSha, at: r.ranAt, high: r.high, medium: r.medium, low: r.low, runUrl: r.runUrl, pullRequest: p ? { number: p.number, url: p.url, title: p.title } : null };
      }
      for (const r of runs) {
        const p = prOf(r);
        for (const c of listChanges(db, r.id))
          items.push({ repoKey: key, repoLabel: label, at: r.ranAt, significance: c.significance as Significance, kind: c.kind as FeedItem["kind"], subject: c.subject, category: c.category, filePath: c.filePath, reason: c.reason, source: { kind: "check", checkRunId: r.id, pullRequest: p ? { number: p.number, url: p.url } : null, runUrl: r.runUrl } });
      }
    }

    feed.push(...items);
    const recent = Object.fromEntries(SIGNIFICANCES.map((sig) => [sig, items.filter((x) => x.significance === sig).length])) as Record<Significance, number>;
    return { key, label, fullName: t?.fullName ?? "", trackedRepoId: t?.id ?? null, connectionId: conn?.id ?? null, latestScan, latestCheck, openHigh: { total: fromScans + fromPullRequests, fromScans, fromPullRequests }, openPullRequests, recent };
  });

  repos.sort((a, b) => b.openHigh.total - a.openHigh.total || a.label.localeCompare(b.label));
  const newestFirst = [...feed].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const grouped = Object.fromEntries(
    SIGNIFICANCES.map((sig) => {
      const all = newestFirst.filter((x) => x.significance === sig);
      return [sig, { items: all.slice(0, FEED_ITEMS_PER_GROUP), total: all.length }];
    }),
  ) as TideDashboard["feed"];
  return {
    repos,
    feed: grouped,
    totals: { repos: repos.length, openHigh: repos.reduce((t, r) => t + r.openHigh.total, 0), openPullRequests: repos.reduce((t, r) => t + (r.openPullRequests ?? 0), 0) },
  };
}
