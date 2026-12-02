/**
 * TIDE 3 — tracking pull requests (docs/TIDE.md, "Tracking pull requests").
 *
 * Per change of a pull request's latest check that did not error, the owner
 * accepts the risk (a reason is required, an expiry date optional) or requests
 * a fix, and may link the decision to a control or an evidence item. Controls
 * and evidence belong to an organisation and a system, which live in the study
 * workspace or a client matter, never in TIDE's file; so a link is a
 * reference (workspace key, kind and id), checked through a resolver when it
 * is made and resolved again in that workspace's file when shown; no text of
 * the linked record is stored in TIDE's file. Every decision is audited in TIDE's file (entity tide_decision).
 *
 * Decisions carry forward. When the next check of the same pull request
 * arrives (recordCheckRun calls carryForwardDecisions in its transaction), each
 * decision of the previous check that did not error is copied onto the change
 * with the same fingerprint (detector, subject and path, as the scan
 * comparison matches findings): unchanged (same kind, significance, rule,
 * category, evidence and changed fields; the line may move) it keeps counting;
 * changed, it is marked for re-review and no longer counts until the owner
 * decides again. Changes of one fingerprint are paired one to one, exact
 * matches first. A change with no earlier match starts undecided.
 *
 * A pull request fails while one of its latest counted check's high changes has
 * no accepted risk (a fix request deals with the change but leaves it open; an
 * acceptance that needs re-review or has expired does not count); it passes
 * otherwise. This is TIDE's own view: it never changes the Action's exit code
 * or anything on GitHub (the server makes no outbound requests).
 *
 * Reads and writes only TIDE's `db`; the resolver is the caller's (the app
 * resolves a reference in the named workspace's own file).
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { SIGNIFICANCES, type Significance } from "@/lib/repo-scan/diff";
import { fingerprint } from "@/lib/repo-scan/scan";
import { inTransaction, recordAudit } from "@/lib/services/audit";
import { runReview, type RunReview } from "@/lib/services/tide-review";

type PullRequestRow = typeof s.tidePullRequests.$inferSelect;
type CheckRunRow = typeof s.tideCheckRuns.$inferSelect;
type ChangeRow = typeof s.tideChanges.$inferSelect;
export type DecisionRow = typeof s.tideDecisions.$inferSelect;

// ---------------------------------------------------------------- decisions

export const DECISIONS = ["accept_risk", "request_fix"] as const;
export type Decision = (typeof DECISIONS)[number];
export const DECISION_LABELS: Record<Decision, string> = { accept_risk: "Risk accepted", request_fix: "Fix requested" };

export const LINK_KINDS = ["control", "evidence"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export const LINK_KIND_LABELS: Record<LinkKind, string> = { control: "control", evidence: "evidence item" };

export type LinkRef = { workspace: string; kind: LinkKind; id: number };
/** Whether a reference names a live control or evidence item in its workspace. */
export type LinkResolver = (ref: LinkRef) => boolean;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const decisionInputSchema = z
  .object({
    decision: z.enum(DECISIONS),
    reason: z.string().trim().max(2000).default(""),
    expiresAt: z.string().trim().regex(DATE_RE, "The expiry date is not a valid date (YYYY-MM-DD).").nullable().default(null),
    link: z.object({ workspace: z.string().trim().min(1).max(80), kind: z.enum(LINK_KINDS), id: z.number().int().positive() }).strict().nullable().default(null),
  })
  .strict();
export type DecisionInput = z.input<typeof decisionInputSchema>;

/** Where a change stands: undecided, accepted, fix requested, carried onto a changed change (needs review), or an acceptance past its expiry date. */
export const CHANGE_STATES = ["undecided", "accepted", "fix_requested", "needs_review", "expired"] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];
export const CHANGE_STATE_LABELS: Record<ChangeState, string> = { undecided: "Needs a decision", accepted: "Risk accepted", fix_requested: "Fix requested", needs_review: "Changed since decided: review again", expired: "Acceptance expired" };
/** States in which a change still needs the owner's decision. */
export const NEEDS_DECISION: ReadonlySet<ChangeState> = new Set(["undecided", "needs_review", "expired"]);

/** Today's date in UTC (YYYY-MM-DD): an acceptance counts through its expiry date. */
export const todayUtc = () => new Date().toISOString().slice(0, 10);

export function changeState(d: DecisionRow | null, today: string = todayUtc()): ChangeState {
  if (!d) return "undecided";
  if (d.needsReview) return "needs_review";
  if (d.decision === "request_fix") return "fix_requested";
  return d.expiresAt && d.expiresAt < today ? "expired" : "accepted";
}

/** The change's identity across checks: the scanner's fingerprint (detector, subject and path — not the line). */
export const changeFingerprint = (c: Pick<ChangeRow, "detectorId" | "subject" | "filePath">) => fingerprint(c);

/** What must stay the same for a carried decision to keep counting: everything about the change but its lines. */
const contentHash = (c: ChangeRow) =>
  createHash("sha256")
    .update(JSON.stringify([c.kind, c.significance, c.rule, c.category, c.reason, c.evidence, [...c.changedFields].sort()]))
    .digest("hex");

export function decisionForChange(db: DB, changeId: number): DecisionRow | null {
  return db.select().from(s.tideDecisions).where(eq(s.tideDecisions.changeId, changeId)).get() ?? null;
}

function decisionsForRun(db: DB, checkRunId: number): Map<number, DecisionRow> {
  return new Map(db.select().from(s.tideDecisions).where(eq(s.tideDecisions.checkRunId, checkRunId)).all().map((d) => [d.changeId, d]));
}

function changesOf(db: DB, checkRunId: number): ChangeRow[] {
  return db.select().from(s.tideChanges).where(eq(s.tideChanges.checkRunId, checkRunId)).orderBy(asc(s.tideChanges.id)).all();
}

/** The pull request's latest check that did not error (by run time, then arrival), optionally other than `exceptRunId`. */
export function latestCountedRun(db: DB, pullRequestId: number, exceptRunId?: number): CheckRunRow | null {
  const where = [eq(s.tideCheckRuns.pullRequestId, pullRequestId), ne(s.tideCheckRuns.outcome, "error")];
  if (exceptRunId !== undefined) where.push(ne(s.tideCheckRuns.id, exceptRunId));
  return db.select().from(s.tideCheckRuns).where(and(...where)).orderBy(desc(s.tideCheckRuns.ranAt), desc(s.tideCheckRuns.id)).get() ?? null;
}

const validDate = (x: string) => {
  const d = new Date(`${x}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x;
};

/**
 * Records the owner's decision on one change of a pull request's latest
 * counted check, replacing an earlier decision on the same change (the audit
 * trail keeps both). Refused, with nothing written: an unknown change; a
 * change of a check with no pull request, of a closed or merged pull request,
 * or of a check that is no longer the pull request's latest; an accepted risk without a reason; an expiry date on
 * a fix request, or one that is malformed or in the past; a link the resolver
 * does not find.
 */
export function decideChange(db: DB, changeId: number, input: DecisionInput, opts: { resolveLink: LinkResolver; today?: string }): DecisionRow {
  const v = decisionInputSchema.parse(input);
  const today = opts.today ?? todayUtc();
  const change = db.select().from(s.tideChanges).where(eq(s.tideChanges.id, changeId)).get();
  if (!change) throw new Error("Unknown change; reload the page.");
  const run = db.select().from(s.tideCheckRuns).where(eq(s.tideCheckRuns.id, change.checkRunId)).get()!;
  if (run.pullRequestId === null) throw new Error("Only a pull request's changes take decisions; this check has no pull request.");
  const pr = db.select().from(s.tidePullRequests).where(eq(s.tidePullRequests.id, run.pullRequestId)).get()!;
  if (pr.state !== "open") throw new Error(`Pull request #${pr.number} is ${pr.state}: its decisions are kept for the record and can no longer change.`);
  if (latestCountedRun(db, run.pullRequestId)?.id !== run.id) throw new Error("A newer check of this pull request has arrived: decide on its changes (reload the page).");
  if (v.decision === "accept_risk" && !v.reason) throw new Error("Give a reason to accept the risk.");
  if (v.expiresAt !== null) {
    if (v.decision !== "accept_risk") throw new Error("Only an accepted risk takes an expiry date.");
    if (!validDate(v.expiresAt)) throw new Error("The expiry date is not a valid date (YYYY-MM-DD).");
    if (v.expiresAt < today) throw new Error("The expiry date is in the past.");
  }
  if (v.link && !opts.resolveLink(v.link)) throw new Error(`No live ${LINK_KIND_LABELS[v.link.kind]} #${v.link.id} in workspace "${v.link.workspace}".`);
  const values = {
    decision: v.decision,
    reason: v.reason,
    expiresAt: v.expiresAt,
    linkWorkspace: v.link?.workspace ?? "",
    linkKind: v.link?.kind ?? "",
    linkId: v.link?.id ?? null,
    needsReview: false,
    decidedAt: new Date().toISOString(),
  };
  return inTransaction(db, (tx) => {
    const before = decisionForChange(tx, changeId);
    if (before) {
      const after = tx
        .update(s.tideDecisions)
        .set({ ...values, updatedAt: new Date().toISOString() })
        .where(eq(s.tideDecisions.id, before.id))
        .returning()
        .get();
      recordAudit(tx, "tide_decision", after.id, "update", before, after);
      return after;
    }
    const row = tx
      .insert(s.tideDecisions)
      .values({ ...values, pullRequestId: run.pullRequestId!, checkRunId: run.id, changeId, fingerprint: changeFingerprint(change) })
      .returning()
      .get();
    recordAudit(tx, "tide_decision", row.id, "create", null, row);
    return row;
  });
}

/**
 * Copies the decisions of the pull request's previous counted check onto the
 * matching changes of `run` (see the module comment), each with an audit row
 * naming the decision it was carried from. Called by recordCheckRun inside its
 * transaction; does nothing for a check without a pull request or an errored one.
 */
export function carryForwardDecisions(tx: DB, run: CheckRunRow, changes: ChangeRow[]): DecisionRow[] {
  if (run.pullRequestId === null || run.outcome === "error" || !changes.length) return [];
  const prev = latestCountedRun(tx, run.pullRequestId, run.id);
  if (!prev) return [];
  const prevDecisions = decisionsForRun(tx, prev.id);
  if (!prevDecisions.size) return [];

  const byLine = (a: ChangeRow, b: ChangeRow) => a.lineStart - b.lineStart || a.id - b.id;
  const pool = new Map<string, { change: ChangeRow; decision: DecisionRow; hash: string }[]>();
  for (const c of changesOf(tx, prev.id).sort(byLine)) {
    const d = prevDecisions.get(c.id);
    if (!d) continue;
    const fp = changeFingerprint(c);
    pool.set(fp, [...(pool.get(fp) ?? []), { change: c, decision: d, hash: contentHash(c) }]);
  }

  const carried: DecisionRow[] = [];
  const carry = (c: ChangeRow, from: DecisionRow, changed: boolean) => {
    const kept = { pullRequestId: from.pullRequestId, decision: from.decision, reason: from.reason, expiresAt: from.expiresAt, linkWorkspace: from.linkWorkspace, linkKind: from.linkKind, linkId: from.linkId, decidedAt: from.decidedAt };
    const row = tx
      .insert(s.tideDecisions)
      .values({ ...kept, checkRunId: run.id, changeId: c.id, fingerprint: changeFingerprint(c), needsReview: from.needsReview || changed, carriedFromId: from.id })
      .returning()
      .get();
    recordAudit(tx, "tide_decision", row.id, "create", null, row);
    carried.push(row);
  };

  const byFingerprint = new Map<string, ChangeRow[]>();
  for (const c of [...changes].sort(byLine)) {
    const fp = changeFingerprint(c);
    byFingerprint.set(fp, [...(byFingerprint.get(fp) ?? []), c]);
  }
  for (const [fp, list] of byFingerprint) {
    const candidates = pool.get(fp);
    if (!candidates?.length) continue;
    const left: ChangeRow[] = [];
    for (const c of list) {
      const i = candidates.findIndex((p) => p.hash === contentHash(c));
      if (i === -1) left.push(c);
      else carry(c, candidates.splice(i, 1)[0].decision, false);
    }
    for (const c of left) {
      const p = candidates.shift();
      if (!p) break;
      carry(c, p.decision, true);
    }
  }
  return carried;
}

// ---------------------------------------------------------------- pull request status

export const PR_STATUSES = ["pass", "fail", "pending", "error"] as const;
export type PullRequestStatus = (typeof PR_STATUSES)[number];
export const PR_STATUS_LABELS: Record<PullRequestStatus, string> = { pass: "Pass", fail: "Fail", pending: "No check yet", error: "Check errored" };

export type DecidedChange = { change: ChangeRow; decision: DecisionRow | null; state: ChangeState };

export type PullRequestAssessment = {
  /** fail: a high change of the latest counted check has no accepted risk; pass otherwise; pending: no check yet; error: every check errored. */
  status: PullRequestStatus;
  /** The latest counted check the status is read from, or null. */
  runId: number | null;
  /** High changes without an accepted risk. */
  openHigh: number;
  /** High changes still needing the owner's decision (none yet, changed since decided, or an expired acceptance). */
  needsDecision: number;
  highs: DecidedChange[];
};

function decided(db: DB, runId: number, today: string): DecidedChange[] {
  const decisions = decisionsForRun(db, runId);
  return changesOf(db, runId).map((change) => {
    const decision = decisions.get(change.id) ?? null;
    return { change, decision, state: changeState(decision, today) };
  });
}

export function assessPullRequest(db: DB, pullRequestId: number, today: string = todayUtc()): PullRequestAssessment {
  const counted = latestCountedRun(db, pullRequestId);
  if (!counted) {
    const any = db.select({ id: s.tideCheckRuns.id }).from(s.tideCheckRuns).where(eq(s.tideCheckRuns.pullRequestId, pullRequestId)).get();
    return { status: any ? "error" : "pending", runId: null, openHigh: 0, needsDecision: 0, highs: [] };
  }
  const highs = decided(db, counted.id, today).filter((x) => x.change.significance === "high");
  const openHigh = highs.filter((x) => x.state !== "accepted").length;
  return { status: openHigh ? "fail" : "pass", runId: counted.id, openHigh, needsDecision: highs.filter((x) => NEEDS_DECISION.has(x.state)).length, highs };
}

export function pullRequestStatus(db: DB, pullRequestId: number, today: string = todayUtc()): Omit<PullRequestAssessment, "highs"> {
  const a = assessPullRequest(db, pullRequestId, today);
  return { status: a.status, runId: a.runId, openHigh: a.openHigh, needsDecision: a.needsDecision };
}

// ---------------------------------------------------------------- read models

function runsOf(db: DB, pullRequestId: number): CheckRunRow[] {
  return db.select().from(s.tideCheckRuns).where(eq(s.tideCheckRuns.pullRequestId, pullRequestId)).orderBy(desc(s.tideCheckRuns.ranAt), desc(s.tideCheckRuns.id)).all();
}

export type RunSummary = Pick<CheckRunRow, "id" | "outcome" | "headSha" | "baseSha" | "ranAt" | "high" | "medium" | "low" | "runUrl" | "error">;
const summarize = (r: CheckRunRow): RunSummary => ({ id: r.id, outcome: r.outcome, headSha: r.headSha, baseSha: r.baseSha, ranAt: r.ranAt, high: r.high, medium: r.medium, low: r.low, runUrl: r.runUrl, error: r.error });

export type PullRequestSummary = Pick<PullRequestRow, "id" | "number" | "title" | "author" | "url" | "state" | "baseRef" | "headRef"> & {
  status: PullRequestStatus;
  openHigh: number;
  needsDecision: number;
  /** The latest check of any outcome (an errored one included). */
  latestRun: RunSummary | null;
  runs: number;
  /** The later of the pull request's last report and its latest check. */
  lastUpdate: string;
};

/** A tracked repository's pull requests, open ones first, then by number (newest first). */
export function listPullRequestSummaries(db: DB, repoId: number, today: string = todayUtc()): PullRequestSummary[] {
  const prs = db.select().from(s.tidePullRequests).where(eq(s.tidePullRequests.repoId, repoId)).orderBy(desc(s.tidePullRequests.number)).all();
  return prs
    .map((p) => {
      const runs = runsOf(db, p.id);
      const st = pullRequestStatus(db, p.id, today);
      const latest = runs[0] ?? null;
      const lastUpdate = latest && latest.ranAt > p.updatedAt ? latest.ranAt : p.updatedAt;
      return { id: p.id, number: p.number, title: p.title, author: p.author, url: p.url, state: p.state, baseRef: p.baseRef, headRef: p.headRef, status: st.status, openHigh: st.openHigh, needsDecision: st.needsDecision, latestRun: latest ? summarize(latest) : null, runs: runs.length, lastUpdate };
    })
    .sort((a, b) => Number(b.state === "open") - Number(a.state === "open") || b.number - a.number);
}

export type PullRequestDetail = {
  pr: PullRequestRow;
  status: Omit<PullRequestAssessment, "highs">;
  /** The check shown: the one asked for, else the latest counted one, else the latest of any outcome. */
  run: CheckRunRow | null;
  /** The shown check is the latest counted one: only its changes take decisions. */
  isLatest: boolean;
  /** The latest check of any outcome (newer than `run` when the latest errored). */
  latestRun: CheckRunRow | null;
  groups: Record<Significance, DecidedChange[]>;
  /** Every check of the pull request by head commit, newest first. */
  history: { headSha: string; runs: RunSummary[] }[];
  /** TIDE 5: Claude's review of the shown check, if the Action sent one (model-generated, advisory). */
  review: RunReview | null;
};

/** One pull request of a tracked repository by number, with a check's changes grouped by significance and the history of its checks; null if unknown (or `runId` is not one of its checks). */
export function pullRequestDetail(db: DB, repoId: number, number: number, opts: { today?: string; runId?: number } = {}): PullRequestDetail | null {
  const today = opts.today ?? todayUtc();
  const pr = db.select().from(s.tidePullRequests).where(and(eq(s.tidePullRequests.repoId, repoId), eq(s.tidePullRequests.number, number))).get();
  if (!pr) return null;
  const runs = runsOf(db, pr.id);
  const counted = latestCountedRun(db, pr.id);
  let run: CheckRunRow | null;
  if (opts.runId !== undefined) {
    run = runs.find((r) => r.id === opts.runId) ?? null;
    if (!run) return null;
  } else run = counted ?? runs[0] ?? null;
  const all = run ? decided(db, run.id, today) : [];
  const groups = Object.fromEntries(SIGNIFICANCES.map((sig) => [sig, all.filter((x) => x.change.significance === sig)])) as PullRequestDetail["groups"];
  const history: PullRequestDetail["history"] = [];
  for (const r of runs) {
    const h = history.find((x) => x.headSha === r.headSha);
    if (h) h.runs.push(summarize(r));
    else history.push({ headSha: r.headSha, runs: [summarize(r)] });
  }
  return { pr, status: pullRequestStatus(db, pr.id, today), run, isLatest: run !== null && run.id === counted?.id, latestRun: runs[0] ?? null, groups, history, review: run ? runReview(db, run.id) : null };
}
