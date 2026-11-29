import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { setMatterStatusAction } from "@/app/actions/matters";
import { addRepoConnectionAction, confirmRepoCandidateAction, recordRepoEvidenceAction, removeRepoConnectionAction, reviewRepoFindingAction, runRepoScanAction } from "@/app/actions/repo-assessment";
import { getDb } from "@/lib/db";
import { getMatterStore } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { listEvidence } from "@/lib/services/evidence";
import * as ra from "@/lib/services/repo-assessment";

withTempData();

// The acme fixture is fictional; the study workspace's seeded organisation is fictional too.
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const SLUG = "repo-actions";

const ok = (message: RegExp) => ({ kind: "result", result: { ok: true, message: expect.stringMatching(message) } });
const fail = (message: RegExp) => ({ kind: "result", result: { ok: false, message: expect.stringMatching(message) } });

describe("repository assessment server actions with real form data", () => {
  it("connects a local repository from the form, and refuses a relative path with a message and no write", async () => {
    expect(await submit(addRepoConnectionAction, { ws: "study", label: "", localPath: "tests/fixtures", organizationId: "" })).toEqual(fail(/absolute/));
    expect(ra.listConnections(getDb())).toEqual([]);
    const out = await submit(addRepoConnectionAction, { ws: "study", label: "Acme agent", localPath: ACME, organizationId: "" });
    expect(out).toEqual(ok(/Repository connected: Acme agent/));
    expect(ra.listConnections(getDb()).map((x) => x.label)).toEqual(["Acme agent"]);
  });

  it("scans and redirects to the scan page in the same workspace", async () => {
    const conn = ra.listConnections(getDb())[0];
    const out = await submit(runRepoScanAction, { ws: "study", connectionId: String(conn.id) });
    expect(out.kind).toBe("redirect");
    const scan = ra.listScans(getDb(), conn.id)[0];
    expect(scan.status).toBe("completed");
    if (out.kind === "redirect") expect(out.url).toBe(`/compliance/repositories/scans/${scan.id}?ws=study`);
  });

  it("records a review decision, and refuses a rejection without a reason", async () => {
    const conn = ra.listConnections(getDb())[0];
    const scan = ra.listScans(getDb(), conn.id)[0];
    const anthropic = ra.listFindings(getDb(), scan.id).find((f) => f.subject === "anthropic" && f.filePath === "src/agent.ts")!;
    expect(await submit(reviewRepoFindingAction, { ws: "study", findingId: String(anthropic.id), decision: "rejected", note: "" })).toEqual(fail(/reason/));
    expect(await submit(reviewRepoFindingAction, { ws: "study", findingId: String(anthropic.id), decision: "confirmed", note: "" })).toEqual(ok(/F\d+ .*confirmed/i));
    expect(ra.listFindings(getDb(), scan.id).find((f) => f.id === anthropic.id)!.status).toBe("confirmed");
  });

  it("confirms the candidate into the inventory and opens the screening wizard for the new system", async () => {
    const conn = ra.listConnections(getDb())[0];
    const scan = ra.listScans(getDb(), conn.id)[0];
    const org = c.listOrganizations(getDb())[0];
    const fields = { ws: "study", scanId: String(scan.id), organizationId: String(org.id), name: "Acme support agent (action test)", businessPurpose: "", jurisdiction: "UK", provider: "Anthropic (third-party model provider; from repository scan)" };
    expect(await submit(confirmRepoCandidateAction, fields)).toEqual(fail(/businessPurpose/));
    const out = await submit(confirmRepoCandidateAction, { ...fields, businessPurpose: "Answers support tickets (fictional)." });
    expect(out.kind).toBe("redirect");
    const sys = c.listSystems(getDb()).find((x) => x.name === "Acme support agent (action test)")!;
    expect(sys.origin).toBe("repo-scan");
    if (out.kind === "redirect") expect(out.url).toBe(`/compliance/wizard?system=${sys.id}&ws=study`);
  });

  it("records a confirmed oversight finding as technical evidence on a control the person picks, and refuses without a control", async () => {
    const conn = ra.listConnections(getDb())[0];
    const scan = ra.listScans(getDb(), conn.id)[0];
    const sys = c.listSystems(getDb()).find((x) => x.name === "Acme support agent (action test)")!;
    const gate = ra.listFindings(getDb(), scan.id).find((f) => f.subject === "approval-gate:approveRefund")!;
    expect(await submit(reviewRepoFindingAction, { ws: "study", findingId: String(gate.id), decision: "confirmed", note: "" })).toEqual(ok(/confirmed/));
    const fields = { ws: "study", findingId: String(gate.id), systemId: String(sys.id), controlId: "", newControlDescription: "", newControlStatus: "design" };
    expect(await submit(recordRepoEvidenceAction, fields)).toEqual(fail(/Pick a control or describe a new one/));
    expect(listEvidence(getDb(), sys.id)).toEqual([]);
    const control = c.addControl(getDb(), sys.id, { description: "Human approval of refunds", status: "implemented" });
    const out = await submit(recordRepoEvidenceAction, { ...fields, controlId: String(control.id) });
    expect(out).toEqual({ kind: "redirect", url: `/compliance/systems/${sys.id}?tab=evidence&ws=study` });
    const items = listEvidence(getDb(), sys.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ origin: "repo-scan", repoFindingId: gate.id, controlIds: [control.id], locationType: "external" });
  });

  it("keeps a matter's scans in the matter's file and refuses writes once the matter is closed", async () => {
    getMatterStore().create({ slug: SLUG, name: "Repo actions" });
    expect(await submit(addRepoConnectionAction, { ws: SLUG, label: "acme in matter", localPath: ACME, organizationId: "" })).toEqual(ok(/Repository connected/));
    const mdb = getMatterStore().db(SLUG);
    const conn = ra.listConnections(mdb)[0];
    expect(conn.label).toBe("acme in matter");
    expect(ra.listConnections(getDb()).map((x) => x.label)).not.toContain("acme in matter");
    // A finding id from the study workspace is unknown in the matter.
    const studyScan = ra.listScans(getDb(), ra.listConnections(getDb())[0].id)[0];
    const studyFinding = ra.listFindings(getDb(), studyScan.id).at(-1)!;
    expect(await submit(reviewRepoFindingAction, { ws: SLUG, findingId: String(studyFinding.id + 100000), decision: "confirmed", note: "" })).toEqual(fail(/Unknown finding/));

    await submit(setMatterStatusAction, { slug: SLUG, status: "closed" });
    expect(await submit(runRepoScanAction, { ws: SLUG, connectionId: String(conn.id) })).toEqual(fail(/closed/));
    expect(await submit(removeRepoConnectionAction, { ws: SLUG, connectionId: String(conn.id) })).toEqual(fail(/closed/));
    expect(ra.listScans(mdb, conn.id)).toEqual([]);
  });

  it("removes a connection", async () => {
    const conn = ra.listConnections(getDb())[0];
    expect(await submit(removeRepoConnectionAction, { ws: "study", connectionId: String(conn.id) })).toEqual(ok(/removed/));
    expect(ra.listConnections(getDb())).toEqual([]);
  });
});
