import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import * as tide from "@/lib/services/tide";
import * as tt from "@/lib/services/tide-tracking";

/**
 * TIDE 3 (EMI-102): tracking pull requests. Per change of a pull request's
 * latest check, the owner accepts the risk (a reason is required, an expiry
 * optional) or requests a fix, optionally linked to a control or evidence item
 * in another workspace (by reference, resolved through a resolver). Every
 * decision is audited in TIDE's file. Decisions carry forward to the next
 * check of the same pull request by fingerprint: an unchanged change keeps its
 * decision, a changed one is marked for re-review. A pull request fails while
 * one of its latest check's high changes has no accepted risk.
 */
let base: string;
let db: DB;
let repoId: number;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-tide3-"));
  db = openDatabase(path.join(base, "tide", "tide.sqlite"), { seed: false });
  repoId = tide.trackRepository(db, { fullName: "owner/acme", defaultBranch: "main" }).id;
});
afterEach(() => {
  db.$client.close();
  fs.rmSync(base, { recursive: true, force: true });
});

const SHA_BASE = "a".repeat(40);
const SHA_1 = "b".repeat(40);
const SHA_2 = "c".repeat(40);
const SHA_3 = "d".repeat(40);
const TODAY = "2026-12-02";

const provider = (over: Partial<tide.ChangeInput> = {}): tide.ChangeInput => ({
  kind: "added",
  significance: "high",
  rule: "provider-new",
  reason: "a new model provider",
  category: "provider",
  subject: "mistral",
  filePath: "src/fallback.ts",
  lineStart: 1,
  lineEnd: 1,
  evidence: 'import { Mistral } from "@mistralai/mistralai";',
  detectorId: "providers",
  changes: [],
  ...over,
});
const gateRemoved = (over: Partial<tide.ChangeInput> = {}): tide.ChangeInput => ({
  kind: "removed",
  significance: "high",
  rule: "oversight-removed",
  reason: "an approval gate or kill switch was removed",
  category: "oversight",
  subject: "approval-gate:approveRefund",
  filePath: "src/oversight/approval.ts",
  lineStart: 4,
  lineEnd: 9,
  evidence: "export async function approveRefund(",
  detectorId: "oversight",
  changes: [],
  ...over,
});
const lowModel = (over: Partial<tide.ChangeInput> = {}): tide.ChangeInput => ({
  kind: "added",
  significance: "low",
  rule: null,
  reason: "",
  category: "provider",
  subject: "model:mistral-small",
  filePath: "src/fallback.ts",
  lineStart: 2,
  lineEnd: 2,
  evidence: 'model: "mistral-small"',
  detectorId: "models",
  changes: [],
  ...over,
});

const counts = (changes: tide.ChangeInput[]) => ({
  added: changes.filter((c) => c.kind === "added").length,
  removed: changes.filter((c) => c.kind === "removed").length,
  changed: changes.filter((c) => c.kind === "changed").length,
  unchanged: 8,
  high: changes.filter((c) => c.significance === "high").length,
  medium: changes.filter((c) => c.significance === "medium").length,
  low: changes.filter((c) => c.significance === "low").length,
});

/** A check run of pull request 7 at `headSha` listing `changes`. */
const run = (headSha: string, changes: tide.ChangeInput[], over: Partial<tide.CheckRunInput> = {}): tide.CheckRunInput => ({
  event: "pull_request",
  pullRequest: { number: 7, title: "Add a fallback model", author: "owner", url: "https://github.com/owner/acme/pull/7", baseRef: "main", headRef: "fallback", state: "open" },
  headSha,
  baseSha: SHA_BASE,
  failOn: "high",
  exitCode: changes.some((c) => c.significance === "high") ? 1 : 0,
  scannerVersion: "m11.6a",
  counts: counts(changes),
  changes,
  ranAt: `2026-12-02T1${["b", "c", "d"].indexOf(headSha[0])}:00:00.000Z`,
  runUrl: "https://github.com/owner/acme/actions/runs/1",
  ...over,
});

/** A resolver that knows control 3 and evidence item 5 in the "acme-own" workspace. */
const resolveLink: tt.LinkResolver = (ref) => {
  if (ref.workspace === "acme-own" && ref.kind === "control" && ref.id === 3) return { label: "Control #3: Human approval of refunds over 500 EUR" };
  if (ref.workspace === "acme-own" && ref.kind === "evidence" && ref.id === 5) return { label: "Evidence #5: Refund approval log, November" };
  return null;
};
const opts = { resolveLink, today: TODAY };

const first = () => tide.recordCheckRun(db, repoId, run(SHA_1, [provider(), gateRemoved(), lowModel()]));
const bySubject = (changes: tide.ChangeRow[], subject: string) => changes.find((c) => c.subject === subject)!;
const decisionAudit = () => listAudit(db).filter((a) => a.entity === "tide_decision");

describe("deciding on a change", () => {
  it("refuses to accept a risk without a reason, and writes nothing", () => {
    const { changes } = first();
    const c = bySubject(changes, "mistral");
    expect(() => tt.decideChange(db, c.id, { decision: "accept_risk", reason: "   " }, opts)).toThrow(/reason/i);
    expect(db.select().from(s.tideDecisions).all()).toEqual([]);
    expect(decisionAudit()).toEqual([]);
  });

  it("accepts a risk with a reason, an expiry and a linked control, and audits it in TIDE's file", () => {
    const { changes } = first();
    const c = bySubject(changes, "mistral");
    const d = tt.decideChange(db, c.id, { decision: "accept_risk", reason: "Fallback only, covered by the vendor DPA", expiresAt: "2027-03-31", link: { workspace: "acme-own", kind: "control", id: 3 } }, opts);
    expect(d).toMatchObject({ changeId: c.id, decision: "accept_risk", reason: "Fallback only, covered by the vendor DPA", expiresAt: "2027-03-31", linkWorkspace: "acme-own", linkKind: "control", linkId: 3, linkLabel: "Control #3: Human approval of refunds over 500 EUR", needsReview: false, carriedFromId: null });
    expect(d.fingerprint).toBe(tt.changeFingerprint(c));
    const audit = decisionAudit();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entityId: d.id, action: "create", actor: "owner" });
    expect(audit[0].after).toMatchObject({ decision: "accept_risk", reason: "Fallback only, covered by the vendor DPA", linkWorkspace: "acme-own", linkKind: "control", linkId: 3 });
  });

  it("requests a fix (a note is optional) and links an evidence item", () => {
    const { changes } = first();
    const c = bySubject(changes, "approval-gate:approveRefund");
    const d = tt.decideChange(db, c.id, { decision: "request_fix", reason: "", link: { workspace: "acme-own", kind: "evidence", id: 5 } }, opts);
    expect(d).toMatchObject({ decision: "request_fix", reason: "", expiresAt: null, linkKind: "evidence", linkId: 5 });
    expect(tt.changeState(d, TODAY)).toBe("fix_requested");
  });

  it("refuses a link the resolver does not know, an expiry on a fix request, a past or malformed expiry, and an unknown change", () => {
    const { changes } = first();
    const c = bySubject(changes, "mistral");
    expect(() => tt.decideChange(db, c.id, { decision: "accept_risk", reason: "ok", link: { workspace: "acme-own", kind: "control", id: 99 } }, opts)).toThrow(/control #99/i);
    expect(() => tt.decideChange(db, c.id, { decision: "accept_risk", reason: "ok", link: { workspace: "acme-own", kind: "risk" as "control", id: 3 } }, opts)).toThrow();
    expect(() => tt.decideChange(db, c.id, { decision: "request_fix", reason: "", expiresAt: "2027-01-01" }, opts)).toThrow(/expiry/i);
    expect(() => tt.decideChange(db, c.id, { decision: "accept_risk", reason: "ok", expiresAt: "2026-12-01" }, opts)).toThrow(/past/i);
    expect(() => tt.decideChange(db, c.id, { decision: "accept_risk", reason: "ok", expiresAt: "2026-02-30" }, opts)).toThrow(/date/i);
    expect(() => tt.decideChange(db, 999_999, { decision: "request_fix", reason: "" }, opts)).toThrow(/unknown change/i);
    expect(db.select().from(s.tideDecisions).all()).toEqual([]);
    expect(decisionAudit()).toEqual([]);
  });

  it("refuses a decision on a change from a check that is no longer the pull request's latest, or from a run with no pull request", () => {
    const { changes } = first();
    tide.recordCheckRun(db, repoId, run(SHA_2, [provider(), gateRemoved(), lowModel()]));
    expect(() => tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "request_fix", reason: "" }, opts)).toThrow(/newer check/i);
    const push = tide.recordCheckRun(db, repoId, run(SHA_3, [provider()], { event: "push", pullRequest: null }));
    expect(() => tt.decideChange(db, push.changes[0].id, { decision: "request_fix", reason: "" }, opts)).toThrow(/pull request/i);
  });

  it("refuses a decision once the pull request is closed or merged: its decisions stay as they were", () => {
    const { changes } = first();
    tide.upsertPullRequest(db, repoId, { ...run(SHA_1, []).pullRequest!, state: "merged" });
    expect(() => tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "late" }, opts)).toThrow(/merged/i);
    expect(db.select().from(s.tideDecisions).all()).toEqual([]);
  });

  it("re-deciding replaces the change's decision and audits the update with what it was before", () => {
    const { changes } = first();
    const c = bySubject(changes, "mistral");
    const a = tt.decideChange(db, c.id, { decision: "request_fix", reason: "Remove the fallback" }, opts);
    const b = tt.decideChange(db, c.id, { decision: "accept_risk", reason: "Kept after review" }, opts);
    expect(b.id).toBe(a.id);
    expect(db.select().from(s.tideDecisions).all()).toHaveLength(1);
    const [, update] = decisionAudit();
    expect(update).toMatchObject({ action: "update", entityId: a.id });
    expect(update.before).toMatchObject({ decision: "request_fix", reason: "Remove the fallback" });
    expect(update.after).toMatchObject({ decision: "accept_risk", reason: "Kept after review" });
  });
});

describe("pull request status", () => {
  it("fails while a high change of the latest check has no accepted risk, and passes once every high change has one", () => {
    const { run: r, changes } = first();
    const pr = tide.listPullRequests(db, repoId)[0];
    expect(tt.pullRequestStatus(db, pr.id, TODAY)).toMatchObject({ status: "fail", runId: r.id, openHigh: 2, needsDecision: 2 });
    tt.decideChange(db, bySubject(changes, "approval-gate:approveRefund").id, { decision: "request_fix", reason: "" }, opts);
    // A fix request deals with the change but leaves it open.
    expect(tt.pullRequestStatus(db, pr.id, TODAY)).toMatchObject({ status: "fail", openHigh: 2, needsDecision: 1 });
    tt.decideChange(db, bySubject(changes, "approval-gate:approveRefund").id, { decision: "accept_risk", reason: "Gate moved to the payment service" }, opts);
    tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "Fallback only", expiresAt: "2026-12-31" }, opts);
    expect(tt.pullRequestStatus(db, pr.id, TODAY)).toMatchObject({ status: "pass", openHigh: 0, needsDecision: 0 });
    // An expired acceptance no longer counts.
    expect(tt.pullRequestStatus(db, pr.id, "2027-01-01")).toMatchObject({ status: "fail", openHigh: 1, needsDecision: 1 });
    expect(tt.changeState(tt.decisionForChange(db, bySubject(changes, "mistral").id), "2027-01-01")).toBe("expired");
  });

  it("is pending before any check and error when every check errored; it passes on a check without high changes", () => {
    tide.upsertPullRequest(db, repoId, { number: 8, title: "Docs" });
    const pr8 = tide.listPullRequests(db, repoId).find((p) => p.number === 8)!;
    expect(tt.pullRequestStatus(db, pr8.id, TODAY)).toMatchObject({ status: "pending", runId: null, openHigh: 0 });
    tide.recordCheckRun(db, repoId, { ...run(SHA_1, []), pullRequest: { number: 8, title: "Docs" }, exitCode: 2, counts: null, error: "git failed" });
    expect(tt.pullRequestStatus(db, pr8.id, TODAY)).toMatchObject({ status: "error", runId: null });
    tide.recordCheckRun(db, repoId, { ...run(SHA_2, [lowModel()]), pullRequest: { number: 8, title: "Docs" } });
    expect(tt.pullRequestStatus(db, pr8.id, TODAY)).toMatchObject({ status: "pass", openHigh: 0, needsDecision: 0 });
  });
});

describe("decisions carry forward to the next check of the same pull request", () => {
  it("keeps the decision of an unchanged change (a moved line too), marks a changed one for re-review, and leaves a new one undecided", () => {
    const { changes } = first();
    const accepted = tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "Fallback only", link: { workspace: "acme-own", kind: "control", id: 3 } }, opts);
    const fix = tt.decideChange(db, bySubject(changes, "approval-gate:approveRefund").id, { decision: "request_fix", reason: "Restore the gate" }, opts);
    tt.decideChange(db, bySubject(changes, "model:mistral-small").id, { decision: "accept_risk", reason: "Model choice is fine" }, opts);

    // Next push: the provider moved two lines down (unchanged otherwise), the gate's evidence changed, the low change is gone, a new high appeared.
    const second = tide.recordCheckRun(db, repoId, run(SHA_2, [provider({ lineStart: 3, lineEnd: 3 }), gateRemoved({ evidence: "export async function approveRefundV2(" }), provider({ subject: "cohere", evidence: 'import { CohereClient } from "cohere-ai";', filePath: "src/rerank.ts" })]));
    const moved = tt.decisionForChange(db, bySubject(second.changes, "mistral").id)!;
    expect(moved).toMatchObject({ decision: "accept_risk", reason: "Fallback only", linkLabel: "Control #3: Human approval of refunds over 500 EUR", needsReview: false, carriedFromId: accepted.id, decidedAt: accepted.decidedAt });
    expect(tt.changeState(moved, TODAY)).toBe("accepted");
    const changed = tt.decisionForChange(db, bySubject(second.changes, "approval-gate:approveRefund").id)!;
    expect(changed).toMatchObject({ decision: "request_fix", reason: "Restore the gate", needsReview: true, carriedFromId: fix.id });
    expect(tt.changeState(changed, TODAY)).toBe("needs_review");
    expect(tt.decisionForChange(db, bySubject(second.changes, "cohere").id)).toBeNull();

    // Each carried decision is in the audit trail, naming the decision it was carried from.
    const carried = decisionAudit().filter((a) => a.action === "create" && (a.after as { carriedFromId: number | null }).carriedFromId !== null);
    expect(carried.map((a) => (a.after as { carriedFromId: number }).carriedFromId).sort()).toEqual([accepted.id, fix.id].sort());

    const pr = tide.listPullRequests(db, repoId)[0];
    expect(tt.pullRequestStatus(db, pr.id, TODAY)).toMatchObject({ status: "fail", runId: second.run.id, openHigh: 2, needsDecision: 2 });
    // Confirming the re-review clears the mark.
    const confirmed = tt.decideChange(db, bySubject(second.changes, "approval-gate:approveRefund").id, { decision: "accept_risk", reason: "V2 gate reviewed" }, opts);
    expect(confirmed).toMatchObject({ needsReview: false, carriedFromId: fix.id });
  });

  it("pairs repeated changes of one fingerprint one to one, skips an errored check in between, and never carries into another pull request", () => {
    const call = (line: number, evidence = "await approveRefund(id)") => provider({ kind: "removed", rule: "approval-bypass", category: "oversight", subject: "approval-call:approveRefund", filePath: "src/tools/refunds.ts", lineStart: line, lineEnd: line, evidence, detectorId: "oversight" });
    const one = tide.recordCheckRun(db, repoId, run(SHA_1, [call(10), call(20)]));
    for (const c of one.changes) tt.decideChange(db, c.id, { decision: "accept_risk", reason: `line ${c.lineStart}` }, opts);
    tide.recordCheckRun(db, repoId, { ...run(SHA_2, []), exitCode: 2, counts: null, error: "runner lost" });
    const three = tide.recordCheckRun(db, repoId, run(SHA_3, [call(12), call(22), call(30)]));
    const states = three.changes.map((c) => tt.changeState(tt.decisionForChange(db, c.id), TODAY));
    expect(states).toEqual(["accepted", "accepted", "undecided"]);
    expect(three.changes.slice(0, 2).map((c) => tt.decisionForChange(db, c.id)!.reason)).toEqual(["line 10", "line 20"]);

    const other = tide.recordCheckRun(db, repoId, { ...run(SHA_1, [call(10)]), pullRequest: { number: 9, title: "Another" } });
    expect(tt.decisionForChange(db, other.changes[0].id)).toBeNull();
  });

  it("does not duplicate decisions when the same head is reported again", () => {
    const { changes } = first();
    tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "Fallback only" }, opts);
    const again = tide.receiveCheckRun(db, repoId, run(SHA_1, [provider(), gateRemoved(), lowModel()]));
    expect(again.duplicate).toBe(true);
    expect(db.select().from(s.tideDecisions).all()).toHaveLength(1);
  });
});

describe("read models", () => {
  it("lists a repository's pull requests with status, open high changes and last update", () => {
    const { changes } = first();
    tide.recordCheckRun(db, repoId, { ...run(SHA_2, [lowModel()]), pullRequest: { number: 3, title: "Small model", state: "merged" }, ranAt: "2026-12-01T09:00:00.000Z" });
    tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "Fallback only" }, opts);
    const list = tt.listPullRequestSummaries(db, repoId, TODAY);
    expect(list.map((p) => [p.number, p.state, p.status, p.openHigh, p.needsDecision])).toEqual([
      [7, "open", "fail", 1, 1],
      [3, "merged", "pass", 0, 0],
    ]);
    expect(list[0].lastUpdate >= "2026-12-02T10:00:00.000Z").toBe(true);
    expect(list[0].latestRun).toMatchObject({ outcome: "failed", headSha: SHA_1, high: 2 });
  });

  it("shows a pull request's changes grouped by significance with file and line, and its runs by head commit", () => {
    first();
    tide.recordCheckRun(db, repoId, { ...run(SHA_2, []), exitCode: 2, counts: null, error: "runner lost" });
    const second = tide.recordCheckRun(db, repoId, run(SHA_3, [provider(), lowModel()]));
    const d = tt.pullRequestDetail(db, repoId, 7, { today: TODAY })!;
    expect(d.pr.number).toBe(7);
    expect(d.run!.id).toBe(second.run.id);
    expect(d.isLatest).toBe(true);
    expect(d.groups.high.map((x) => [x.change.subject, x.change.filePath, x.change.lineStart, x.state])).toEqual([["mistral", "src/fallback.ts", 1, "undecided"]]);
    expect(d.groups.medium).toEqual([]);
    expect(d.groups.low.map((x) => x.change.subject)).toEqual(["model:mistral-small"]);
    expect(d.history.map((h) => [h.headSha, h.runs.map((r) => r.outcome)])).toEqual([
      [SHA_3, ["failed"]],
      [SHA_2, ["error"]],
      [SHA_1, ["failed"]],
    ]);
    // An earlier run, read only.
    const old = tt.pullRequestDetail(db, repoId, 7, { today: TODAY, runId: d.history[2].runs[0].id })!;
    expect(old.isLatest).toBe(false);
    expect(old.groups.high).toHaveLength(2);
    expect(tt.pullRequestDetail(db, repoId, 404, { today: TODAY })).toBeNull();
  });

  it("feeds the dashboard: open high from pull requests counts only unaccepted risks, and lists the high changes needing a decision", () => {
    const { changes } = first();
    let d = tide.tideDashboard(db, { today: TODAY });
    expect(d.repos[0].openHigh).toEqual({ total: 2, fromScans: 0, fromPullRequests: 2 });
    expect(d.totals).toMatchObject({ openHigh: 2, awaitingDecision: 2 });
    expect(d.awaitingDecision.map((x) => [x.repoId, x.prNumber, x.subject, x.filePath, x.lineStart, x.state])).toEqual([
      [repoId, 7, "mistral", "src/fallback.ts", 1, "undecided"],
      [repoId, 7, "approval-gate:approveRefund", "src/oversight/approval.ts", 4, "undecided"],
    ]);
    tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "Fallback only" }, opts);
    tt.decideChange(db, bySubject(changes, "approval-gate:approveRefund").id, { decision: "request_fix", reason: "" }, opts);
    d = tide.tideDashboard(db, { today: TODAY });
    expect(d.repos[0].openHigh).toEqual({ total: 1, fromScans: 0, fromPullRequests: 1 });
    expect(d.totals).toMatchObject({ openHigh: 1, awaitingDecision: 0 });
    // A closed pull request's changes do not count.
    tide.upsertPullRequest(db, repoId, { ...run(SHA_1, []).pullRequest!, state: "closed" });
    expect(tide.tideDashboard(db, { today: TODAY }).totals).toMatchObject({ openHigh: 0, awaitingDecision: 0 });
  });

  it("puts the decisions in the JSON backup", () => {
    const { changes } = first();
    tt.decideChange(db, bySubject(changes, "mistral").id, { decision: "accept_risk", reason: "Fallback only" }, opts);
    expect(fullBackup(db).data.tideDecisions).toHaveLength(1);
  });
});
