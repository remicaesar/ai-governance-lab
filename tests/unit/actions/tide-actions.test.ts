import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { switchWorkspaceAction } from "@/app/actions/matters";
import { connectTideRepoAction, decideTideChangeAction, rotateTideKeyAction, untrackTideRepoAction } from "@/app/actions/tide";
import * as c from "@/lib/services/compliance";
import * as s from "@/lib/db/schema";
import * as tide from "@/lib/services/tide";
import * as tt from "@/lib/services/tide-tracking";
import { addRepoConnectionAction, runRepoScanAction } from "@/app/actions/repo-assessment";
import { getDb, getTideDb } from "@/lib/db";
import { getMatterStore, resolveWorkspace, workspaceByKey } from "@/lib/db/workspace";
import * as ra from "@/lib/services/repo-assessment";
import { authenticateRepositoryKey, listTrackedRepositories, TIDE_KEY, tideDashboard } from "@/lib/services/tide";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";

const temp = withTempData();
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

/**
 * TIDE's workspace (key "_tide") is its own file, <data>/tide/tide.sqlite: the
 * existing repository forms write into it when they carry ws=_tide, and nothing
 * reaches the study database or a matter.
 */
describe("the TIDE workspace through the existing repository forms", () => {
  it("resolves TIDE's key to TIDE's own file beside the study database", () => {
    const ws = workspaceByKey(TIDE_KEY);
    expect(ws.kind).toBe("tide");
    expect(ws.readOnly).toBe(false);
    expect(ws.db.$client.name).toBe(path.join(temp.dir(), "tide", "tide.sqlite"));
    expect(ws.db).toBe(getTideDb());
    expect(ws.db).not.toBe(getDb());
  });

  it("connects and scans a repository in TIDE only, and the dashboard lists it", async () => {
    const connected = await submit(addRepoConnectionAction, { ws: TIDE_KEY, label: "Acme agent", localPath: ACME, organizationId: "" });
    expect(connected).toEqual({ kind: "result", result: { ok: true, message: expect.stringMatching(/Repository connected: Acme agent/) } });
    const conn = ra.listConnections(getTideDb())[0];
    const scanned = await submit(runRepoScanAction, { ws: TIDE_KEY, connectionId: String(conn.id) });
    const scan = ra.listScans(getTideDb(), conn.id)[0];
    expect(scanned).toEqual({ kind: "redirect", url: `/compliance/repositories/scans/${scan.id}?ws=_tide` });
    expect(scan.status).toBe("completed");

    expect(ra.listConnections(getDb())).toEqual([]);
    expect(getMatterStore().list()).toEqual([]);
    expect(tideDashboard(getTideDb()).repos).toMatchObject([{ label: "Acme agent", latestScan: { id: scan.id, status: "completed" } }]);
  });

  it("is never remembered as the active workspace", async () => {
    expect(await submit(switchWorkspaceAction, { ws: TIDE_KEY })).toEqual({ kind: "result", result: { ok: false, message: expect.stringMatching(/TIDE is not a matter/) } });
    expect((await resolveWorkspace()).kind).toBe("study");
  });

  it("leaves a matter named 'tide' a matter: listed, opened by its key and made active", async () => {
    getMatterStore().create({ slug: "tide", name: "Tide client (fictional)" });
    expect(getMatterStore().list().map((m) => m.slug)).toEqual(["tide"]);
    expect(workspaceByKey("tide")).toMatchObject({ kind: "matter", key: "tide" });
    expect(workspaceByKey(TIDE_KEY).db).toBe(getTideDb());
    expect(await submit(switchWorkspaceAction, { ws: "tide" })).toEqual({ kind: "redirect", url: "/compliance" });
    expect(await resolveWorkspace()).toMatchObject({ kind: "matter", key: "tide" });
    expect(fs.existsSync(path.join(temp.dir(), "matters", "tide", "matter.sqlite"))).toBe(true);
  });
});

/**
 * TIDE 2's connect flow on the dashboard: connecting returns the repository's
 * key in the action's result, once; only its hash is stored, in TIDE's file.
 * Rotating issues a new key and voids the old one; untracking revokes it.
 */
/** The key in a connect or rotate result (the action returns it once). */
const keyOf = (o: Awaited<ReturnType<typeof submit>>) => {
  if (o.kind !== "result" || !("key" in o.result) || typeof o.result.key !== "string") throw new Error(`No key in ${JSON.stringify(o)}`);
  return o.result.key;
};

describe("connecting, rotating and untracking a GitHub repository", () => {
  it("connects owner/repo in TIDE's file only and returns its key once", async () => {
    const out = await submit(connectTideRepoAction, { fullName: "owner/connected", defaultBranch: "trunk", label: "" });
    expect(out).toMatchObject({ kind: "result", result: { ok: true, fullName: "owner/connected", key: expect.stringMatching(/^tide_\d+_/) } });
    const key = keyOf(out);
    const repo = listTrackedRepositories(getTideDb()).find((r) => r.fullName === "owner/connected")!;
    expect(repo).toMatchObject({ defaultBranch: "trunk", label: "owner/connected" });
    expect(authenticateRepositoryKey(getTideDb(), key)?.id).toBe(repo.id);
    expect(JSON.stringify([listTrackedRepositories(getTideDb()), listAudit(getTideDb())])).not.toContain(key);
    expect(listTrackedRepositories(getDb())).toEqual([]);
    expect(tideDashboard(getTideDb()).repos.find((r) => r.trackedRepoId === repo.id)).toMatchObject({ awaitingFirstCheck: true, tracked: { defaultBranch: "trunk" } });

    // The same repository again, in any letter case, is refused without a key.
    expect(await submit(connectTideRepoAction, { fullName: "OWNER/connected", defaultBranch: "", label: "" })).toEqual({ kind: "result", result: { ok: false, message: expect.stringMatching(/already tracked/) } });
    expect(await submit(connectTideRepoAction, { fullName: "not a repo", defaultBranch: "", label: "" })).toMatchObject({ kind: "result", result: { ok: false } });
  });

  it("rotates the key: the new one works, the old one stops", async () => {
    const first = keyOf(await submit(connectTideRepoAction, { fullName: "owner/rotated", defaultBranch: "main", label: "" }));
    const repo = listTrackedRepositories(getTideDb()).find((r) => r.fullName === "owner/rotated")!;
    const rotated = await submit(rotateTideKeyAction, { repoId: String(repo.id) });
    expect(rotated).toMatchObject({ kind: "result", result: { ok: true, key: expect.stringMatching(/^tide_/) } });
    const key = keyOf(rotated);
    expect(key).not.toBe(first);
    expect(authenticateRepositoryKey(getTideDb(), first)).toBeNull();
    expect(authenticateRepositoryKey(getTideDb(), key)?.id).toBe(repo.id);
    expect(await submit(rotateTideKeyAction, { repoId: "" })).toMatchObject({ kind: "result", result: { ok: false } });
  });

  it("untracks only with the confirmation ticked, and revokes the key", async () => {
    const key = keyOf(await submit(connectTideRepoAction, { fullName: "owner/untracked", defaultBranch: "main", label: "" }));
    const repo = listTrackedRepositories(getTideDb()).find((r) => r.fullName === "owner/untracked")!;
    expect(await submit(untrackTideRepoAction, { repoId: String(repo.id) })).toMatchObject({ kind: "result", result: { ok: false, message: expect.stringMatching(/confirm/) } });
    expect(authenticateRepositoryKey(getTideDb(), key)?.id).toBe(repo.id);
    expect(await submit(untrackTideRepoAction, { repoId: String(repo.id), confirm: "yes" })).toEqual({ kind: "redirect", url: "/tide?untracked=owner%2Funtracked" });
    expect(authenticateRepositoryKey(getTideDb(), key)).toBeNull();
    expect(listTrackedRepositories(getTideDb()).some((r) => r.id === repo.id)).toBe(false);
  });
});

describe("deciding on a pull request's change (TIDE 3)", () => {
  const prRun = (repoId: number) =>
    tide.recordCheckRun(getTideDb(), repoId, {
      event: "pull_request",
      pullRequest: { number: 4, title: "Fallback model", url: "https://github.com/owner/decide/pull/4" },
      headSha: "b".repeat(40),
      baseSha: "a".repeat(40),
      failOn: "high",
      exitCode: 1,
      counts: { added: 1, removed: 0, changed: 0, unchanged: 3, high: 1, medium: 0, low: 0 },
      changes: [{ kind: "added", significance: "high", rule: "provider-new", reason: "a new model provider", category: "provider", subject: "mistral", filePath: "src/fallback.ts", lineStart: 1, lineEnd: 1, evidence: "import mistral", detectorId: "providers" }],
      ranAt: "2026-12-02T10:00:00.000Z",
    });

  it("records an accepted risk linked to a control in a matter's own file, by reference, and audits it in TIDE's file only", async () => {
    const { db: matter } = getMatterStore().create({ slug: "own-co", name: "Own company (fictional)" });
    const org = c.createOrganization(matter, { name: "Own Co" });
    const sys = c.createSystem(matter, { organizationId: org.id, name: "Support agent", businessPurpose: "Answers customers", jurisdiction: "EU" });
    const ctl = c.addControl(matter, sys.id, { description: "Vendor review before a new model provider", testingMethod: "t" });
    const repo = tide.trackRepository(getTideDb(), { fullName: "owner/decide" });
    const change = prRun(repo.id).changes[0];
    const matterAuditBefore = listAudit(matter).length;

    expect(await submit(decideTideChangeAction, { changeId: String(change.id), decision: "accept_risk", reason: "", expiresAt: "", link: "" })).toEqual({ kind: "result", result: { ok: false, message: "Give a reason to accept the risk." } });
    expect(await submit(decideTideChangeAction, { changeId: String(change.id), decision: "accept_risk", reason: "Reviewed", expiresAt: "", link: `own-co|control|${ctl.id + 100}` })).toEqual({ kind: "result", result: { ok: false, message: `No live control #${ctl.id + 100} in workspace "own-co".` } });
    expect(await submit(decideTideChangeAction, { changeId: String(change.id), decision: "accept_risk", reason: "Reviewed", expiresAt: "", link: `${TIDE_KEY}|control|1` })).toMatchObject({ result: { ok: false } });
    expect(await submit(decideTideChangeAction, { changeId: String(change.id), decision: "maybe", reason: "x", expiresAt: "", link: "" })).toMatchObject({ result: { ok: false, message: "Choose: accept the risk, or request a fix." } });

    const ok = await submit(decideTideChangeAction, { changeId: String(change.id), decision: "accept_risk", reason: "Vendor reviewed", expiresAt: "2099-12-31", link: `own-co|control|${ctl.id}` });
    expect(ok).toEqual({ kind: "result", result: { ok: true, message: expect.stringMatching(/^Risk accepted until 2099-12-31, linked to Matter: Own company \(fictional\) · Control #\d+: Vendor review before a new model provider \(Support agent\)\. Recorded in TIDE's audit trail\.$/) } });
    expect(tt.decisionForChange(getTideDb(), change.id)).toMatchObject({ decision: "accept_risk", linkWorkspace: "own-co", linkKind: "control", linkId: ctl.id });
    expect(listAudit(getTideDb()).filter((a) => a.entity === "tide_decision")).toHaveLength(1);
    // The matter is read, never written.
    expect(listAudit(matter)).toHaveLength(matterAuditBefore);
    expect(listAudit(getDb()).filter((a) => a.entity === "tide_decision")).toEqual([]);
  });

  it("keeps only the reference to a client matter's control in TIDE's file: no matter name, control or system text, after a carried-forward check too", async () => {
    const MATTER = "Zephyrine Holdings Confidential";
    const CONTROL = "Quarantine review by the Obsidian panel";
    const SYSTEM = "Halcyon triage engine";
    const { db: matter } = getMatterStore().create({ slug: "zeph", name: MATTER });
    const org = c.createOrganization(matter, { name: "Zephyrine" });
    const sys = c.createSystem(matter, { organizationId: org.id, name: SYSTEM, businessPurpose: "Triage", jurisdiction: "EU" });
    const ctl = c.addControl(matter, sys.id, { description: CONTROL, testingMethod: "t" });
    const repo = tide.trackRepository(getTideDb(), { fullName: "owner/private" });
    const change = prRun(repo.id).changes[0];

    const ok = await submit(decideTideChangeAction, { changeId: String(change.id), decision: "accept_risk", reason: "Reviewed", expiresAt: "", link: `zeph|control|${ctl.id}` });
    // The answer to the browser may name the record; it is not stored.
    expect(ok).toMatchObject({ result: { ok: true, message: expect.stringContaining(CONTROL) } });

    const next = tide.recordCheckRun(getTideDb(), repo.id, {
      event: "pull_request",
      pullRequest: { number: 4, title: "Fallback model", url: "https://github.com/owner/private/pull/4" },
      headSha: "c".repeat(40),
      baseSha: "a".repeat(40),
      failOn: "high",
      exitCode: 1,
      counts: { added: 1, removed: 0, changed: 0, unchanged: 3, high: 1, medium: 0, low: 0 },
      changes: [{ kind: "added", significance: "high", rule: "provider-new", reason: "a new model provider", category: "provider", subject: "mistral", filePath: "src/fallback.ts", lineStart: 2, lineEnd: 2, evidence: "import mistral", detectorId: "providers" }],
      ranAt: "2026-12-02T11:00:00.000Z",
    });
    expect(tt.decisionForChange(getTideDb(), next.changes[0].id)).toMatchObject({ linkWorkspace: "zeph", linkKind: "control", linkId: ctl.id, carriedFromId: expect.any(Number) });

    const tideDb = getTideDb();
    const stored = [JSON.stringify(tideDb.select().from(s.tideDecisions).all()), JSON.stringify(listAudit(tideDb)), JSON.stringify(fullBackup(tideDb))];
    const mine = tideDb.select().from(s.tideDecisions).all().filter((d) => d.linkWorkspace === "zeph");
    expect(mine).toHaveLength(2);
    expect(listAudit(tideDb).filter((a) => a.entity === "tide_decision" && mine.some((d) => d.id === a.entityId))).toHaveLength(2);
    for (const text of stored) for (const secret of [MATTER, CONTROL, SYSTEM]) expect(text).not.toContain(secret);
  });
});

