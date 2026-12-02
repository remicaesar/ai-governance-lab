import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { switchWorkspaceAction } from "@/app/actions/matters";
import { connectTideRepoAction, rotateTideKeyAction, untrackTideRepoAction } from "@/app/actions/tide";
import { addRepoConnectionAction, runRepoScanAction } from "@/app/actions/repo-assessment";
import { getDb, getTideDb } from "@/lib/db";
import { getMatterStore, resolveWorkspace, workspaceByKey } from "@/lib/db/workspace";
import * as ra from "@/lib/services/repo-assessment";
import { authenticateRepositoryKey, listTrackedRepositories, TIDE_KEY, tideDashboard } from "@/lib/services/tide";
import { listAudit } from "@/lib/services/audit";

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
