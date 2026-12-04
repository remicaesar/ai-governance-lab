import { createHash } from "node:crypto";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { acceptModelSuggestionAction, dismissModelSuggestionAction, importAssessmentAction } from "@/app/actions/model-assist";
import type { AssessmentReport } from "@/lib/agentic-assessment/schema";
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

  it("imports an assessment report file as pending suggestions on its scan, once", async () => {
    const db = getDb();
    const conn = ra.listConnections(db).find((x) => x.label === "acme") ?? (await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null }));
    const scan = await ra.runScan(db, conn.id);
    const f = ra.listFindings(db, scan.id)[0];
    const request = '{"model":"claude-sonnet-5-5"}';
    const report: AssessmentReport = {
      format: "aigl-assessment/1",
      runId: "20261204-0a1b2c3d",
      createdAt: "2026-12-04T10:00:00.000Z",
      scan: { id: scan.id, commitSha: scan.commitSha, scannerVersion: scan.scannerVersion },
      repository: { headSha: null, worktreeDirty: "unknown", notes: [] },
      model: { requested: "claude-sonnet-5-5", responded: ["claude-sonnet-5-5"] },
      request: { text: request, sha256: createHash("sha256").update(request).digest("hex") },
      budget: { limitUsd: 5, spentUsd: 0.12, maxTurns: 40, turns: 3, toolCalls: 4, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, pricesAsOf: "2026-11-03" },
      status: "submitted",
      statusDetail: "Submitted on turn 3.",
      candidates: [{ id: "K1", name: "Support agent", unit: ".", summary: "", origin: "finding", findingIds: [f.id], fields: [], tools: [] }],
      evidenceMap: [],
      openQuestions: [{ candidateId: "K1", question: "Who approves refunds above the limit?", why: "The gate's owner is not in the code.", findingIds: [f.id] }],
      verification: { checked: 1, kept: 1, dropped: [] },
      toolLog: [],
      notice: "Model-generated draft.",
    };
    const upload = (text: string, name = "scan-report.json") => {
      const fd = new FormData();
      fd.append("ws", "study");
      fd.append("scanId", String(scan.id));
      fd.append("file", new File([text], name, { type: "application/json" }));
      return importAssessmentAction(null, fd);
    };
    expect(await upload(JSON.stringify(report))).toEqual({ ok: true, message: expect.stringMatching(/Imported 1 suggestion\(s\) as run #\d+/) });
    const [sg] = ma.listSuggestions(db, scan.id);
    expect(sg).toMatchObject({ kind: "question", status: "pending", origin: "model", findingIds: [f.id] });
    expect(ma.listAssistRuns(db, scan.id).find((r) => r.id === sg.runId)).toMatchObject({ task: "assess", requestSha256: report.request.sha256 });
    expect(await upload(JSON.stringify(report))).toEqual({ ok: false, message: expect.stringMatching(/already imported/) });
    expect(await upload("{}", "notes.txt")).toEqual({ ok: false, message: expect.stringMatching(/\.json/) });
    expect(await upload("{}")).toEqual({ ok: false, message: expect.stringMatching(/not an aigl-assessment\/1 report/) });
    expect(ma.listSuggestions(db, scan.id)).toHaveLength(1);
  });
});
