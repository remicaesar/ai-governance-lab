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
 * holds the tracked repositories, their pull requests, and the check runs the
 * GitHub Action reports, each with its counts, outcome, commits and change
 * rows.
 *
 * TIDE 2 adds the connect flow (connectRepository: a per-repository intake
 * key, returned once and stored only as its hash; rotateRepositoryKey;
 * untrackRepository revokes it), key authentication for the intake endpoint
 * (authenticateRepositoryKey) and the intake's idempotent write
 * (receiveCheckRun). Nothing here makes a network request.
 *
 * TIDE 3 (lib/services/tide-tracking.ts) adds the owner's decisions on each
 * pull request's changes: recordCheckRun carries the previous check's
 * decisions forward in its transaction, and the dashboard counts a pull
 * request's open high changes as those without an accepted risk.
 *
 * Every write records an audit row in the same transaction. Repository-derived
 * text from a check run is untrusted: it is redacted again, stripped of control
 * characters and cut to its limit before it is stored (evidence to 200
 * characters), as the scanner does for findings.
 */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { SIGNIFICANCES, type ChangeKind, type Significance } from "@/lib/repo-scan/diff";
import { inTransaction, recordAudit } from "@/lib/services/audit";
import * as ra from "@/lib/services/repo-assessment";
import { generateRepositoryKey, hashRepositoryKey, parseRepositoryKey, verifyRepositoryKey } from "@/lib/tide/key";
import { checkRunInputSchema, groundedReviewSchema, isGroundedReview, modelReviewSchema, PR_STATES, pullRequestInputSchema, trackInputSchema, type AnyModelReviewInput, type CheckRunInput, type PullRequestInput, type TrackInput } from "@/lib/tide/schema";
import { recordModelReview } from "@/lib/services/tide-review";
import { assessPullRequest, carryForwardDecisions, NEEDS_DECISION, todayUtc, type ChangeState } from "@/lib/services/tide-tracking";

/** TIDE's workspace key (lib/db/workspace.ts); the underscore keeps it outside MATTER_SLUG_RE, so no matter slug can ever equal it. */
export const TIDE_KEY = "_tide";

export type TideRepoRow = typeof s.tideRepos.$inferSelect;
export type PullRequestRow = typeof s.tidePullRequests.$inferSelect;
export type CheckRunRow = typeof s.tideCheckRuns.$inferSelect;
export type ChangeRow = typeof s.tideChanges.$inferSelect;

// ---------------------------------------------------------------- validation

// The input contract lives in lib/tide/schema.ts (no database import), so the
// Action's checker bundle validates its summary against the same schemas.
export { CHECK_EVENTS, FAIL_ON, FULL_NAME_RE, PR_STATES, checkRunInputSchema, pullRequestInputSchema, type ChangeInput, type CheckRunInput, type PullRequestInput } from "@/lib/tide/schema";

/** A tracked repository as the audit trail records it: never its key hash. */
const auditable = ({ keyHash, ...row }: TideRepoRow) => ({ ...row, hasKey: keyHash !== "" });

// ---------------------------------------------------------------- tracked repositories

export function listTrackedRepositories(db: DB): TideRepoRow[] {
  return db.select().from(s.tideRepos).where(isNull(s.tideRepos.removedAt)).orderBy(asc(s.tideRepos.id)).all();
}

export function getTrackedRepository(db: DB, id: number): TideRepoRow | null {
  const row = db.select().from(s.tideRepos).where(eq(s.tideRepos.id, id)).get();
  return row && !row.removedAt ? row : null;
}

/** Starts tracking owner/repo, without a key (connectRepository issues one). GitHub names are case-insensitive, so a second entry in another case is refused. */
export function trackRepository(db: DB, input: TrackInput): TideRepoRow {
  const v = trackInputSchema.parse(input);
  const dup = listTrackedRepositories(db).find((r) => r.fullName.toLowerCase() === v.fullName.toLowerCase());
  if (dup) throw new Error(`${v.fullName} is already tracked (as "${dup.label}").`);
  if (v.connectionId !== null && !ra.getConnection(db, v.connectionId)) throw new Error("Unknown repository connection.");
  return inTransaction(db, (tx) => {
    const row = tx
      .insert(s.tideRepos)
      .values({ fullName: v.fullName, label: v.label || v.fullName, defaultBranch: v.defaultBranch, connectionId: v.connectionId })
      .returning()
      .get();
    recordAudit(tx, "tide_repo", row.id, "create", null, auditable(row));
    return row;
  });
}

/**
 * TIDE 2's connect flow: tracks owner/repo and issues its intake key, in one
 * transaction. The key is returned this once and never stored (only its
 * hash, lib/tide/key.ts); the caller shows it to the owner and forgets it.
 */
export function connectRepository(db: DB, input: TrackInput): { repo: TideRepoRow; key: string } {
  return inTransaction(db, (tx) => {
    const created = trackRepository(tx, input);
    const key = generateRepositoryKey(created.id);
    const repo = tx.update(s.tideRepos).set({ keyHash: hashRepositoryKey(key), keyIssuedAt: new Date().toISOString() }).where(eq(s.tideRepos.id, created.id)).returning().get();
    recordAudit(tx, "tide_repo", repo.id, "update", auditable(created), auditable(repo));
    return { repo, key };
  });
}

/** Issues a new intake key for a tracked repository; the previous key stops working at once. Returns the new key, this once. */
export function rotateRepositoryKey(db: DB, id: number): string {
  const before = getTrackedRepository(db, id);
  if (!before) throw new Error("Unknown tracked repository.");
  const key = generateRepositoryKey(id);
  inTransaction(db, (tx) => {
    const after = tx.update(s.tideRepos).set({ keyHash: hashRepositoryKey(key), keyIssuedAt: new Date().toISOString() }).where(eq(s.tideRepos.id, id)).returning().get();
    recordAudit(tx, "tide_repo", id, "update", auditable(before), auditable(after));
  });
  return key;
}

/** The tracked repository whose current key this is; null for a malformed, unknown, rotated-out or revoked key. */
export function authenticateRepositoryKey(db: DB, presented: string): TideRepoRow | null {
  const parsed = parseRepositoryKey(presented);
  if (!parsed) return null;
  const repo = getTrackedRepository(db, parsed.repoId);
  return repo && verifyRepositoryKey(presented, repo.keyHash) ? repo : null;
}

/** Stops tracking a repository and revokes its key; its pull requests, check runs and changes are kept for the record. */
export function untrackRepository(db: DB, id: number): boolean {
  const before = getTrackedRepository(db, id);
  if (!before) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.tideRepos).set({ removedAt: new Date().toISOString(), keyHash: "" }).where(eq(s.tideRepos.id, id)).returning().get();
    recordAudit(tx, "tide_repo", id, "delete", auditable(before), auditable(after));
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
 * counted. An errored run (exit code 2) carries no counts or changes. A run of
 * a pull request takes over the decisions of its previous check
 * (carryForwardDecisions, TIDE 3). TIDE 5 and M8: a model review sent with
 * the run (TIDE 5's or the grounded one) is stored with it
 * (lib/services/tide-review.ts); it never changes the run.
 */
export function recordCheckRun(db: DB, repoId: number, input: CheckRunInput, review?: AnyModelReviewInput): { run: CheckRunRow; changes: ChangeRow[] } {
  const v = checkRunInputSchema.parse(input);
  const r = review === undefined ? undefined : isGroundedReview(review) ? groundedReviewSchema.parse(review) : modelReviewSchema.parse(review);
  if (r && r.items.some((i) => i.change >= v.changes.length)) throw new Error(`The model review names a change the run does not list (it lists ${v.changes.length}).`);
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
        .values({ checkRunId: run.id, kind: c.kind, significance: c.significance, rule: c.rule ?? "", reason: c.reason, category: c.category, subject: c.subject, detectorId: c.detectorId, filePath: c.filePath, lineStart: c.lineStart, lineEnd: c.lineEnd, evidence: c.evidence, changedFields: c.changes, context: c.context ?? "" })
        .returning()
        .get(),
    );
    recordAudit(tx, "tide_check_run", run.id, "create", null, { ...run, changeRows: changes.length });
    // TIDE 3: the previous check's decisions, onto the same changes of this one.
    carryForwardDecisions(tx, run, changes);
    // TIDE 5: advisory, stored beside the run; the run's outcome is already written and is not touched.
    if (review !== undefined) recordModelReview(tx, run.id, changes, review);
    return { run, changes };
  });
}

/** The run already stored for (repository, pull request number or none, head commit), preferring a completed one; null if none. */
function storedRunFor(db: DB, repoId: number, prNumber: number | null, headSha: string): CheckRunRow | null {
  let prId: number | null = null;
  if (prNumber !== null) {
    const pr = db.select().from(s.tidePullRequests).where(and(eq(s.tidePullRequests.repoId, repoId), eq(s.tidePullRequests.number, prNumber))).get();
    if (!pr) return null;
    prId = pr.id;
  }
  const runs = db
    .select()
    .from(s.tideCheckRuns)
    .where(and(eq(s.tideCheckRuns.repoId, repoId), prId === null ? isNull(s.tideCheckRuns.pullRequestId) : eq(s.tideCheckRuns.pullRequestId, prId), eq(s.tideCheckRuns.headSha, headSha)))
    .orderBy(desc(s.tideCheckRuns.id))
    .all();
  return runs.find((r) => r.outcome !== "error") ?? runs[0] ?? null;
}

/**
 * The intake's write (TIDE 2): records a check run once per (repository, pull
 * request, head commit). A resubmission of the same head (a re-run job, a
 * retried request, the pull request closing) stores no new run; it still
 * updates the pull request's details and state. The one exception: a
 * completed run (exit code 0 or 1) replaces nothing but is stored when only an
 * errored run exists for that head, so a transient error does not hide the
 * real result. Validated and refused exactly as recordCheckRun. TIDE 5: a
 * model review is stored only with a newly stored run; a resubmission's
 * review is not stored, so the stored run keeps the review it had, or none.
 */
export function receiveCheckRun(db: DB, repoId: number, input: CheckRunInput, review?: AnyModelReviewInput): { run: CheckRunRow; duplicate: boolean } {
  const v = checkRunInputSchema.parse(input);
  return inTransaction(db, (tx) => {
    if (!getTrackedRepository(tx, repoId)) throw new Error("Unknown tracked repository.");
    const stored = storedRunFor(tx, repoId, v.pullRequest?.number ?? null, v.headSha);
    if (stored && (stored.outcome !== "error" || v.exitCode === 2)) {
      if (v.pullRequest) upsertPullRequest(tx, repoId, v.pullRequest);
      return { run: stored, duplicate: true };
    }
    return { run: recordCheckRun(tx, repoId, input, review).run, duplicate: false };
  });
}

export function listCheckRuns(db: DB, repoId: number, limit = 50): CheckRunRow[] {
  return db.select().from(s.tideCheckRuns).where(eq(s.tideCheckRuns.repoId, repoId)).orderBy(desc(s.tideCheckRuns.ranAt), desc(s.tideCheckRuns.id)).limit(limit).all();
}

export function listChanges(db: DB, checkRunId: number): ChangeRow[] {
  return db.select().from(s.tideChanges).where(eq(s.tideChanges.checkRunId, checkRunId)).orderBy(asc(s.tideChanges.id)).all();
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
  | { kind: "check"; checkRunId: number; trackedRepoId: number; pullRequest: { number: number; url: string } | null; runUrl: string };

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
   * requests: the high changes of each open pull request's latest check run
   * that did not error, except those with an accepted risk (TIDE 3).
   */
  openHigh: { total: number; fromScans: number; fromPullRequests: number };
  /** Open pull requests; null for a repository only scanned in the app (not tracked through the Action). */
  openPullRequests: number | null;
  /** A repository tracked through the Action (TIDE 2) that has not reported a check yet. */
  awaitingFirstCheck: boolean;
  /** For a tracked repository: its default branch and when its current key was issued (null: no key; issue one by rotating). */
  tracked: { defaultBranch: string; keyIssuedAt: string | null } | null;
  /** Changes in the feed window, by significance. */
  recent: Record<Significance, number>;
};

/** A high change of an open pull request's latest counted check that still needs the owner's decision (TIDE 3). */
export type AwaitingDecision = {
  repoId: number;
  repoLabel: string;
  prNumber: number;
  prTitle: string;
  changeId: number;
  kind: string;
  subject: string;
  category: string;
  filePath: string;
  lineStart: number;
  lineEnd: number;
  reason: string;
  state: ChangeState;
  at: string;
};

export type TideDashboard = {
  repos: DashboardRepo[];
  feed: Record<Significance, { items: FeedItem[]; total: number }>;
  /** High changes of open pull requests needing a decision: none yet, changed since decided, or an expired acceptance. */
  awaitingDecision: AwaitingDecision[];
  totals: { repos: number; openHigh: number; openPullRequests: number; awaitingDecision: number };
};

/**
 * The dashboard: every tracked repository and every live connection in the
 * TIDE file (a tracked repository and the connection it names form one row),
 * with its latest scan and check, its open high changes, and the recent
 * changes grouped by significance, newest first, and the high changes of open
 * pull requests needing a decision (TIDE 3). Reads only. `today` (YYYY-MM-DD,
 * UTC) decides whether an accepted risk has expired.
 */
export function tideDashboard(db: DB, opts: { today?: string } = {}): TideDashboard {
  const today = opts.today ?? todayUtc();
  const awaitingDecision: AwaitingDecision[] = [];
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
      for (const p of open) {
        const a = assessPullRequest(db, p.id, today);
        fromPullRequests += a.openHigh;
        const ranAt = a.runId !== null ? db.select({ ranAt: s.tideCheckRuns.ranAt }).from(s.tideCheckRuns).where(eq(s.tideCheckRuns.id, a.runId)).get()!.ranAt : "";
        for (const { change: c, state } of a.highs)
          if (NEEDS_DECISION.has(state))
            awaitingDecision.push({ repoId: t.id, repoLabel: label, prNumber: p.number, prTitle: p.title, changeId: c.id, kind: c.kind, subject: c.subject, category: c.category, filePath: c.filePath, lineStart: c.lineStart, lineEnd: c.lineEnd, reason: c.reason, state, at: ranAt });
      }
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
          items.push({ repoKey: key, repoLabel: label, at: r.ranAt, significance: c.significance as Significance, kind: c.kind as FeedItem["kind"], subject: c.subject, category: c.category, filePath: c.filePath, reason: c.reason, source: { kind: "check", checkRunId: r.id, trackedRepoId: t.id, pullRequest: p ? { number: p.number, url: p.url } : null, runUrl: r.runUrl } });
      }
    }

    feed.push(...items);
    const recent = Object.fromEntries(SIGNIFICANCES.map((sig) => [sig, items.filter((x) => x.significance === sig).length])) as Record<Significance, number>;
    const tracked = t ? { defaultBranch: t.defaultBranch, keyIssuedAt: t.keyHash ? t.keyIssuedAt : null } : null;
    return { key, label, fullName: t?.fullName ?? "", trackedRepoId: t?.id ?? null, connectionId: conn?.id ?? null, latestScan, latestCheck, openHigh: { total: fromScans + fromPullRequests, fromScans, fromPullRequests }, openPullRequests, awaitingFirstCheck: t !== null && latestCheck === null, tracked, recent };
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
    awaitingDecision,
    totals: { repos: repos.length, openHigh: repos.reduce((t, r) => t + r.openHigh.total, 0), openPullRequests: repos.reduce((t, r) => t + (r.openPullRequests ?? 0), 0), awaitingDecision: awaitingDecision.length },
  };
}
