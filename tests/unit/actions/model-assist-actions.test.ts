import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { acceptModelSuggestionAction, dismissModelSuggestionAction } from "@/app/actions/model-assist";
import { getDb } from "@/lib/db";
import * as c from "@/lib/services/compliance";
import * as ma from "@/lib/services/model-assist";
import * as ra from "@/lib/services/repo-assessment";

withTempData();

// The acme fixture is fictional.
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const ok = (message: RegExp) => ({ kind: "result", result: { ok: true, message: expect.stringMatching(message) } });
const fail = (message: RegExp) => ({ kind: "result", result: { ok: false, message: expect.stringMatching(message) } });

describe("model suggestion actions with real form data", () => {
  it("accepts a question into the review note and dismisses another; a second decision is refused", async () => {
    const db = getDb();
    const conn = await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null });
    const scan = await ra.runScan(db, conn.id);
    const [f1, f2] = ra.listFindings(db, scan.id);
    const req = ma.buildAssistRequest(db, scan.id, "questions");
    ma.recordAssistRun(db, req, {
      responseModel: "claude-opus-5-5",
      items: [
        { kind: "question", field: null, title: "", text: "Is the gate enforced?", findingIds: [f1.id] },
        { kind: "question", field: null, title: "", text: "Which data is stored?", findingIds: [f2.id] },
      ],
    });
    const [a, b] = ma.listSuggestions(db, scan.id);
    expect(await submit(acceptModelSuggestionAction, { ws: "study", suggestionId: String(a.id) })).toEqual(ok(/S\d+ accepted/));
    expect(ra.getFinding(db, f1.id)!.reviewNote).toContain("Is the gate enforced?");
    expect(ra.getFinding(db, f1.id)!.status).toBe(f1.status);
    expect(await submit(dismissModelSuggestionAction, { ws: "study", suggestionId: String(b.id) })).toEqual(ok(/S\d+ dismissed/));
    expect(ra.getFinding(db, f2.id)!.reviewNote).toBe(f2.reviewNote);
    expect(await submit(acceptModelSuggestionAction, { ws: "study", suggestionId: String(b.id) })).toEqual(fail(/already dismissed/));
    expect(await submit(acceptModelSuggestionAction, { ws: "study", suggestionId: "" })).toEqual(fail(/record id/));
  });

  it("keeps existing inventory text unless the form says mode=replace", async () => {
    const db = getDb();
    const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
    const conn = ra.listConnections(db).find((x) => x.label === "acme") ?? (await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: org.id }));
    const scan = await ra.runScan(db, conn.id);
    const f = ra.listFindings(db, scan.id)[0];
    ra.reviewFinding(db, f.id, { decision: "confirmed", note: "" });
    const { systemId } = ra.confirmCandidate(db, scan.id, { organizationId: org.id, name: "Acme agent", businessPurpose: "Tickets.", jurisdiction: "UK", toolsAndActions: "Reviewer's own text." });
    const req = ma.buildAssistRequest(db, scan.id, "describe");
    ma.recordAssistRun(db, req, { responseModel: "claude-opus-5-5", items: [{ kind: "description", field: "toolsAndActions", title: "", text: "Issues refunds.", findingIds: [f.id] }] });
    const [sg] = ma.listSuggestions(db, scan.id);
    expect(await submit(acceptModelSuggestionAction, { ws: "study", suggestionId: String(sg.id) })).toEqual(fail(/already has text, which was kept/));
    expect(c.getSystem(db, systemId)!.toolsAndActions).toBe("Reviewer's own text.");
    expect(await submit(acceptModelSuggestionAction, { ws: "study", suggestionId: String(sg.id), mode: "replace" })).toEqual(ok(/marked as model-generated/));
    expect(c.getSystem(db, systemId)!.toolsAndActions).toBe("Issues refunds.");
  });
});
