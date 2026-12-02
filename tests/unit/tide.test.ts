import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type DB } from "@/lib/db/open";
import { resolveDataLocation } from "@/lib/db/data-dir";
import * as s from "@/lib/db/schema";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import { assertSlug } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";
import * as tide from "@/lib/services/tide";

/**
 * TIDE 1 (EMI-100): the owner's own repositories in their own workspace file
 * (<data>/tide/tide.sqlite), the tables PR results will land in (TIDE 2/3),
 * and the dashboard read model built from the existing repository scans and
 * comparisons. The repository is the fictional acme-support-agent fixture,
 * committed twice in a temporary directory.
 */
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();

let base: string;
let root: string;
let db: DB;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-tide-"));
  root = path.join(base, "acme");
  fs.cpSync(ACME, root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v1");
  db = openDatabase(path.join(base, "data", "tide", "tide.sqlite"), { seed: false });
});
afterEach(() => {
  db.$client.close();
  fs.rmSync(base, { recursive: true, force: true });
});

/** Commit 2: a new model provider, the approval gate deleted, a line moved. */
function secondCommit() {
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  const refunds = path.join(root, "src", "tools", "refunds.ts");
  fs.writeFileSync(refunds, `// Refunds go straight to the payment provider.\n${fs.readFileSync(refunds, "utf8")}`);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v2");
}

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const FAKE_KEY = `sk-ant-api03-${"Xy7".repeat(20)}`;

const change = (over: Partial<tide.ChangeInput> = {}): tide.ChangeInput => ({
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

const run = (over: Partial<tide.CheckRunInput> = {}): tide.CheckRunInput => ({
  event: "pull_request",
  pullRequest: { number: 7, title: "Add a fallback model", author: "owner", url: "https://github.com/owner/acme/pull/7", baseRef: "main", headRef: "fallback", state: "open" },
  headSha: SHA_B,
  baseSha: SHA_A,
  failOn: "high",
  exitCode: 1,
  scannerVersion: "m11.6a",
  counts: { added: 2, removed: 0, changed: 0, unchanged: 10, high: 1, medium: 0, low: 1 },
  limitsHit: [],
  warnings: [],
  error: "",
  changes: [change(), change({ significance: "low", rule: null, reason: "", subject: "model:mistral-small", category: "provider" })],
  ranAt: "2026-12-02T10:00:00.000Z",
  runUrl: "https://github.com/owner/acme/actions/runs/1",
  ...over,
});

describe("TIDE's data home", () => {
  it("is its own file beside the study database, never a matter file", () => {
    const a = resolveDataLocation({ env: { AIGL_DB_PATH: "/x/aigl.sqlite" }, cwd: "/repo" });
    expect(a.tideDbPath).toBe(path.join("/x", "tide", "tide.sqlite"));
    const b = resolveDataLocation({ env: { AIGL_DATA_DIR: "/data" }, cwd: "/repo" });
    expect(b.tideDbPath).toBe(path.join("/data", "tide", "tide.sqlite"));
    expect(path.relative(b.mattersDir, b.tideDbPath).startsWith("..")).toBe(true);
  });

  it("keeps TIDE's workspace key outside the matter slugs, without reserving 'tide'", () => {
    expect(() => assertSlug(tide.TIDE_KEY)).toThrow(/Matter slug/);
    expect(assertSlug("tide")).toBe("tide");
  });

  it("migrates to the shared schema with the TIDE tables, and holds no seed data", () => {
    const tables = (db.$client.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((r) => r.name);
    expect(tables).toEqual(expect.arrayContaining(["tide_repos", "tide_pull_requests", "tide_check_runs", "tide_changes", "repo_connections", "repo_scans", "repo_findings"]));
    expect(db.select().from(s.sources).all()).toEqual([]);
    expect(db.select().from(s.organizations).all()).toEqual([]);
  });

  it("backs up the TIDE tables' rows", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    const { run: r, changes } = tide.recordCheckRun(db, repo.id, run());
    const backup = fullBackup(db).data as Record<string, { id: number }[]>;
    expect(backup.tideRepos.map((x) => x.id)).toEqual([repo.id]);
    expect(backup.tidePullRequests.map((x) => x.id)).toEqual([r.pullRequestId]);
    expect(backup.tideCheckRuns.map((x) => x.id)).toEqual([r.id]);
    expect(backup.tideChanges.map((x) => x.id)).toEqual(changes.map((c) => c.id));
  });
});

describe("tracked repositories, pull requests and check runs (the tables TIDE 2 and 3 fill)", () => {
  it("tracks a repository by owner/repo, refuses a duplicate in any letter case and a malformed name, and audits it", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    expect(repo).toMatchObject({ fullName: "owner/acme", label: "owner/acme", keyHash: "", removedAt: null });
    expect(() => tide.trackRepository(db, { fullName: "Owner/ACME" })).toThrow(/already tracked/);
    expect(() => tide.trackRepository(db, { fullName: "https://github.com/owner/acme" })).toThrow();
    expect(() => tide.trackRepository(db, { fullName: "owner" })).toThrow();
    expect(tide.listTrackedRepositories(db).map((r) => r.id)).toEqual([repo.id]);
    expect(listAudit(db).filter((r) => r.entity === "tide_repo")).toMatchObject([{ entityId: repo.id, action: "create", actor: "owner" }]);

    expect(tide.untrackRepository(db, repo.id)).toBe(true);
    expect(tide.listTrackedRepositories(db)).toEqual([]);
    expect(listAudit(db).filter((r) => r.entity === "tide_repo").map((r) => r.action)).toEqual(["create", "delete"]);
  });

  it("links a tracked repository to a connection in the same file only", async () => {
    const conn = await ra.addConnection(db, { label: "acme", localPath: root });
    expect(tide.trackRepository(db, { fullName: "owner/acme", connectionId: conn.id }).connectionId).toBe(conn.id);
    expect(() => tide.trackRepository(db, { fullName: "owner/other", connectionId: conn.id + 99 })).toThrow(/Unknown repository connection/);
  });

  it("records a pull request once per number and updates it, with an audit row per change", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    const pr = tide.upsertPullRequest(db, repo.id, { number: 7, title: "Add a fallback", author: "owner", url: "https://github.com/owner/acme/pull/7", baseRef: "main", headRef: "fallback", state: "open" });
    const again = tide.upsertPullRequest(db, repo.id, { number: 7, title: "Add a fallback", author: "owner", url: "https://github.com/owner/acme/pull/7", baseRef: "main", headRef: "fallback", state: "merged" });
    expect(again.id).toBe(pr.id);
    expect(again.state).toBe("merged");
    expect(again.closedAt).not.toBeNull();
    expect(tide.listPullRequests(db, repo.id)).toHaveLength(1);
    expect(listAudit(db).filter((r) => r.entity === "tide_pull_request").map((r) => r.action)).toEqual(["create", "update"]);
    expect(() => tide.upsertPullRequest(db, repo.id, { number: 8, title: "x", author: "", url: "javascript:alert(1)", baseRef: "main", headRef: "x", state: "open" })).toThrow();
  });

  it("stores a check run's counts, status, SHAs and change rows; repository text is redacted again and cut to 200 characters", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    const evidence = `const key = "${FAKE_KEY}"; ${"x".repeat(400)}`;
    const { run: r, changes } = tide.recordCheckRun(db, repo.id, run({ changes: [change({ evidence, subject: `mistral\u001b[31m` }), change({ significance: "low", rule: null })] }));
    expect(r).toMatchObject({ repoId: repo.id, outcome: "failed", exitCode: 1, failOn: "high", headSha: SHA_B, baseSha: SHA_A, high: 1, medium: 0, low: 1, added: 2, unchanged: 10, event: "pull_request" });
    expect(r.pullRequestId).toBe(tide.listPullRequests(db, repo.id)[0].id);
    expect(changes).toHaveLength(2);
    expect(changes[0].evidence.length).toBeLessThanOrEqual(200);
    expect(changes[0].evidence).toContain("[REDACTED]");
    expect(changes[0].subject).toBe("mistral[31m");
    expect(JSON.stringify(fullBackup(db))).not.toContain(FAKE_KEY);
    expect(JSON.stringify(listAudit(db))).not.toContain(FAKE_KEY);
    expect(listAudit(db).filter((x) => x.entity === "tide_check_run")).toMatchObject([{ entityId: r.id, action: "create" }]);
    expect(tide.listChanges(db, r.id).map((c) => c.significance)).toEqual(["high", "low"]);
  });

  it("stores each change's context (M1), and an empty context for a summary from a checker that sends none", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    const { changes } = tide.recordCheckRun(db, repo.id, run({ changes: [change(), change({ significance: "low", rule: null, filePath: "tests/fixtures/a.ts", context: "fixture" })] }));
    expect(changes.map((c) => c.context)).toEqual(["", "fixture"]);
    expect(tide.checkRunInputSchema.safeParse(run({ changes: [change({ context: "staging" as never })] })).success).toBe(false);
  });

  it("refuses a check run whose listed high or medium changes do not match its counts, whose exit code contradicts them, or for an untracked repository", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    expect(() => tide.recordCheckRun(db, repo.id, run({ counts: { added: 2, removed: 0, changed: 0, unchanged: 10, high: 2, medium: 0, low: 1 } }))).toThrow(/high/);
    expect(() => tide.recordCheckRun(db, repo.id, run({ exitCode: 0 }))).toThrow(/exit code/);
    expect(() => tide.recordCheckRun(db, repo.id + 99, run())).toThrow(/Unknown tracked repository/);
    expect(() => tide.recordCheckRun(db, repo.id, run({ headSha: "not-a-sha" }))).toThrow();
    tide.untrackRepository(db, repo.id);
    expect(() => tide.recordCheckRun(db, repo.id, run())).toThrow(/Unknown tracked repository/);
    expect(db.select().from(s.tideCheckRuns).all()).toEqual([]);
    expect(db.select().from(s.tideChanges).all()).toEqual([]);
  });

  it("records an errored run (exit code 2) without counts", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    const { run: r, changes } = tide.recordCheckRun(db, repo.id, run({ exitCode: 2, counts: null, changes: [], error: "--base is not a commit" }));
    expect(r).toMatchObject({ outcome: "error", exitCode: 2, high: 0, medium: 0, low: 0, error: "--base is not a commit" });
    expect(changes).toEqual([]);
    expect(() => tide.recordCheckRun(db, repo.id, run({ exitCode: 2, changes: [], error: "--base is not a commit" }))).toThrow(/no counts/);
    expect(tide.listCheckRuns(db, repo.id).map((x) => x.id)).toEqual([r.id]);
  });
});

describe("the dashboard read model", () => {
  it("is empty for an empty workspace", () => {
    const d = tide.tideDashboard(db);
    expect(d.repos).toEqual([]);
    expect(d.totals).toEqual({ repos: 0, openHigh: 0, openPullRequests: 0, awaitingDecision: 0 });
    for (const sig of ["high", "medium", "low"] as const) expect(d.feed[sig]).toEqual({ items: [], total: 0 });
  });

  it("lists a scanned repository with its latest scan, its open high changes and the recent changes by significance", async () => {
    const conn = await ra.addConnection(db, { label: "acme", localPath: root });
    const scan1 = await ra.runScan(db, conn.id);
    let d = tide.tideDashboard(db);
    expect(d.repos).toHaveLength(1);
    expect(d.repos[0]).toMatchObject({ label: "acme", connectionId: conn.id, trackedRepoId: null, openPullRequests: null, latestScan: { id: scan1.id, status: "completed" }, latestCheck: null });
    expect(d.repos[0].openHigh).toEqual({ total: 0, fromScans: 0, fromPullRequests: 0 });

    secondCommit();
    const scan2 = await ra.runScan(db, conn.id);
    const diff = ra.compareWithPrevious(db, scan2.id)!;
    const highs = diff.entries.filter((e) => e.significance === "high");
    expect(highs.length).toBeGreaterThanOrEqual(3);

    d = tide.tideDashboard(db);
    expect(d.repos[0].latestScan?.id).toBe(scan2.id);
    expect(d.repos[0].openHigh).toEqual({ total: highs.length, fromScans: highs.length, fromPullRequests: 0 });
    expect(d.totals.openHigh).toBe(highs.length);
    expect(d.repos[0].recent).toEqual({ high: diff.counts.high, medium: diff.counts.medium, low: diff.counts.low });
    expect(d.feed.high.total).toBe(diff.counts.high);
    expect(d.feed.high.items.map((i) => i.subject)).toEqual(expect.arrayContaining(["approval-gate:approveRefund", "mistral"]));
    const gate = d.feed.high.items.find((i) => i.subject === "approval-gate:approveRefund")!;
    expect(gate).toMatchObject({ kind: "removed", repoLabel: "acme", source: { kind: "scan", connectionId: conn.id, baseScanId: scan1.id, headScanId: scan2.id } });
    expect(d.feed.low.items.some((i) => i.subject === "action:payment" && i.kind === "changed")).toBe(true);
    for (const sig of ["high", "medium", "low"] as const) expect(d.feed[sig].items.every((i) => i.significance === sig)).toBe(true);

    // A person's review of the newer finding closes that change; a removed change stays open until a later comparison.
    const mistral = ra.listFindings(db, scan2.id).find((f) => f.subject === "mistral")!;
    ra.reviewFinding(db, mistral.id, { decision: "confirmed", note: "fallback model, intended" });
    d = tide.tideDashboard(db);
    expect(d.repos[0].openHigh.fromScans).toBe(highs.length - 1);
    ra.reviewFinding(db, mistral.id, { decision: "needs_clarification", note: "who approved the fallback?" });
    expect(tide.tideDashboard(db).repos[0].openHigh.fromScans).toBe(highs.length);

    // The dashboard only reads.
    expect(listAudit(db).filter((r) => r.entity.startsWith("tide_"))).toEqual([]);
  });

  it("merges a tracked repository with its connection and counts high changes in open pull requests' latest checks", async () => {
    const conn = await ra.addConnection(db, { label: "acme", localPath: root });
    const repo = tide.trackRepository(db, { fullName: "owner/acme", connectionId: conn.id });
    tide.recordCheckRun(db, repo.id, run({ ranAt: "2026-12-01T09:00:00.000Z", counts: { added: 3, removed: 0, changed: 0, unchanged: 10, high: 2, medium: 0, low: 1 }, changes: [change(), change({ subject: "tool:refund" }), change({ significance: "low", rule: null })] }));
    const latest = tide.recordCheckRun(db, repo.id, run()).run;
    tide.recordCheckRun(db, repo.id, run({ pullRequest: { number: 9, title: "Old", author: "owner", url: "https://github.com/owner/acme/pull/9", baseRef: "main", headRef: "old", state: "closed" }, ranAt: "2026-11-30T09:00:00.000Z" }));
    tide.trackRepository(db, { fullName: "owner/empty" });

    const d = tide.tideDashboard(db);
    expect(d.repos.map((r) => r.label)).toEqual(["owner/acme", "owner/empty"]);
    const acme = d.repos[0];
    expect(acme).toMatchObject({ trackedRepoId: repo.id, connectionId: conn.id, fullName: "owner/acme", openPullRequests: 1, latestCheck: { id: latest.id, outcome: "failed", headSha: SHA_B, pullRequest: { number: 7 } } });
    // Only PR 7's latest run counts (1 high); PR 9 is closed.
    expect(acme.openHigh).toEqual({ total: 1, fromScans: 0, fromPullRequests: 1 });
    expect(d.repos[1]).toMatchObject({ openPullRequests: 0, latestCheck: null, latestScan: null, openHigh: { total: 0 } });
    expect(d.totals).toEqual({ repos: 2, openHigh: 1, openPullRequests: 1, awaitingDecision: 1 });
    const fromCheck = d.feed.high.items.find((i) => i.source.kind === "check" && i.source.checkRunId === latest.id)!;
    expect(fromCheck).toMatchObject({ subject: "mistral", repoLabel: "owner/acme", source: { pullRequest: { number: 7, url: "https://github.com/owner/acme/pull/7" } } });
    // Newest first within a group.
    const ats = d.feed.high.items.map((i) => i.at);
    expect([...ats].sort().reverse()).toEqual(ats);
  });

  it("keeps counting an open pull request's high changes when a later check errors", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    tide.recordCheckRun(db, repo.id, run({ ranAt: "2026-12-02T10:00:00.000Z" }));
    const errored = tide.recordCheckRun(db, repo.id, run({ ranAt: "2026-12-02T11:00:00.000Z", exitCode: 2, counts: null, changes: [], error: "--base is not a commit" })).run;
    const d = tide.tideDashboard(db);
    expect(d.repos[0].latestCheck).toMatchObject({ id: errored.id, outcome: "error" });
    expect(d.repos[0].openHigh).toEqual({ total: 1, fromScans: 0, fromPullRequests: 1 });
    expect(d.totals.openHigh).toBe(1);
  });
});
