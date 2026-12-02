import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { switchWorkspaceAction } from "@/app/actions/matters";
import { addRepoConnectionAction, runRepoScanAction } from "@/app/actions/repo-assessment";
import { getDb, getTideDb } from "@/lib/db";
import { getMatterStore, resolveWorkspace, workspaceByKey } from "@/lib/db/workspace";
import * as ra from "@/lib/services/repo-assessment";
import { tideDashboard } from "@/lib/services/tide";

const temp = withTempData();
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

/**
 * TIDE's workspace (key "tide") is its own file, <data>/tide/tide.sqlite: the
 * existing repository forms write into it when they carry ws=tide, and nothing
 * reaches the study database or a matter.
 */
describe("the TIDE workspace through the existing repository forms", () => {
  it("resolves the key 'tide' to TIDE's own file beside the study database", () => {
    const ws = workspaceByKey("tide");
    expect(ws.kind).toBe("tide");
    expect(ws.readOnly).toBe(false);
    expect(ws.db.$client.name).toBe(path.join(temp.dir(), "tide", "tide.sqlite"));
    expect(ws.db).toBe(getTideDb());
    expect(ws.db).not.toBe(getDb());
  });

  it("connects and scans a repository in TIDE only, and the dashboard lists it", async () => {
    const connected = await submit(addRepoConnectionAction, { ws: "tide", label: "Acme agent", localPath: ACME, organizationId: "" });
    expect(connected).toEqual({ kind: "result", result: { ok: true, message: expect.stringMatching(/Repository connected: Acme agent/) } });
    const conn = ra.listConnections(getTideDb())[0];
    const scanned = await submit(runRepoScanAction, { ws: "tide", connectionId: String(conn.id) });
    const scan = ra.listScans(getTideDb(), conn.id)[0];
    expect(scanned).toEqual({ kind: "redirect", url: `/compliance/repositories/scans/${scan.id}?ws=tide` });
    expect(scan.status).toBe("completed");

    expect(ra.listConnections(getDb())).toEqual([]);
    expect(getMatterStore().list()).toEqual([]);
    expect(tideDashboard(getTideDb()).repos).toMatchObject([{ label: "Acme agent", latestScan: { id: scan.id, status: "completed" } }]);
  });

  it("is never remembered as the active workspace, and no matter can take its key", async () => {
    expect(await submit(switchWorkspaceAction, { ws: "tide" })).toEqual({ kind: "result", result: { ok: false, message: expect.stringMatching(/TIDE is not a matter/) } });
    expect((await resolveWorkspace()).kind).toBe("study");
    expect(() => getMatterStore().create({ slug: "tide", name: "Not allowed" })).toThrow(/reserved/);
    expect(fs.existsSync(path.join(temp.dir(), "matters", "tide"))).toBe(false);
  });
});
