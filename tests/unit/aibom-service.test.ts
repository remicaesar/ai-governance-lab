import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withTempData } from "./actions/harness";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", async () => (await import("./actions/harness")).nextHeadersMock);

import { getTideDb } from "@/lib/db";
import { openDatabase, type DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { pullRequestAibom, scanAibom, tideRepositoryScan } from "@/lib/services/aibom";
import * as ra from "@/lib/services/repo-assessment";
import * as tide from "@/lib/services/tide";
import { GET as scanRoute } from "@/app/api/export/aibom/scan/[id]/route";
import { GET as pullRoute } from "@/app/api/tide/repos/[id]/pulls/[number]/aibom/route";
import { cyclonedxErrors } from "./aibom-schema";

/**
 * M5 AI-BOM downloads from the app (docs/AIBOM.md): a scan's reviewed
 * findings and a TIDE pull request's latest check, each valid CycloneDX 1.6.
 * The repository is the fictional acme-support-agent fixture.
 */
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const AT = new Date("2026-12-03T10:00:00Z");
const SHA_BASE = "a".repeat(40);
const SHA_HEAD = "b".repeat(40);

const props = (x: { properties?: { name: string; value: string }[] } | undefined, name: string) => (x?.properties ?? []).filter((p) => p.name === name).map((p) => p.value);
const parse = (r: ReturnType<typeof scanAibom>) => {
  if (!r.ok) throw new Error(r.message);
  return JSON.parse(r.download.text);
};

const change = (over: Partial<tide.ChangeInput>): tide.ChangeInput => ({ kind: "added", significance: "high", rule: "provider-new", reason: "a new model provider", category: "provider", subject: "mistral", filePath: "src/fallback.ts", lineStart: 1, lineEnd: 1, evidence: 'import { Mistral } from "@mistralai/mistralai";', detectorId: "imports.js", changes: [], ...over });
const CHANGES: tide.ChangeInput[] = [
  change({}),
  change({ significance: "low", rule: null, subject: "model:mistral-small", lineStart: 2, lineEnd: 2, evidence: 'model: "mistral-small"', detectorId: "models.id" }),
  change({ kind: "removed", rule: "oversight-removed", category: "oversight", subject: "approval-gate:approveRefund", filePath: "src/oversight/approval.ts", evidence: "export async function approveRefund(", detectorId: "oversight.approval" }),
  change({ kind: "removed", significance: "medium", rule: "provider-removed", subject: "cohere", filePath: "src/rerank.ts", detectorId: "imports.js" }),
];
const checkRun = (over: Partial<tide.CheckRunInput> = {}): tide.CheckRunInput => ({
  event: "pull_request",
  pullRequest: { number: 7, title: "Add a fallback model", author: "owner", url: "https://github.com/owner/acme/pull/7", baseRef: "main", headRef: "fallback", state: "open" },
  headSha: SHA_HEAD,
  baseSha: SHA_BASE,
  failOn: "high",
  exitCode: 1,
  scannerVersion: "repo-scan-0.5.0",
  counts: { added: 2, removed: 2, changed: 0, unchanged: 8, high: 2, medium: 1, low: 1 },
  changes: CHANGES,
  ranAt: "2026-12-02T10:00:00.000Z",
  runUrl: "https://github.com/owner/acme/actions/runs/1",
  ...over,
});

describe("scanAibom and pullRequestAibom", () => {
  let dir: string;
  let db: DB;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-aibom-svc-"));
    db = openDatabase(path.join(dir, "tide", "tide.sqlite"), { seed: false });
  });
  afterEach(() => {
    db.$client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const scanned = async () => {
    const conn = await ra.addConnection(db, { label: "Acme Support Agent", localPath: ACME }, { allowedRoots: [path.dirname(ACME)] });
    return { conn, scan: await ra.runScan(db, conn.id) };
  };
  const review = (scanId: number, subject: string, decision: "confirmed" | "rejected", note = "") => {
    for (const f of ra.listFindings(db, scanId).filter((x) => x.subject === subject)) ra.reviewFinding(db, f.id, { decision, note });
  };

  it("builds from confirmed findings, labelled confirmed, valid CycloneDX 1.6", async () => {
    const { scan } = await scanned();
    expect(parse(scanAibom(db, scan.id, { timestamp: AT })).components).toEqual([]);
    review(scan.id, "model:claude-sonnet-4-5", "confirmed");
    review(scan.id, "agent-loop", "confirmed");
    const r = scanAibom(db, scan.id, { timestamp: AT });
    const bom = parse(r);
    expect(cyclonedxErrors(bom)).toEqual([]);
    expect(bom.components.map((c: { "bom-ref": string }) => c["bom-ref"]).sort()).toEqual(["agent", "model:api:claude-sonnet-4-5"]);
    // The model's provider API is implied by the model id, marked inferred.
    expect(bom.services.map((x: { "bom-ref": string }) => x["bom-ref"])).toEqual(["service:anthropic"]);
    expect(props(bom.components[0], "aigl:review-status")).toEqual(["confirmed"]);
    expect(props(bom.metadata, "aigl:selection")[0]).toMatch(/^confirmed findings only of scan #\d+$/);
    expect(props(bom.metadata, "aigl:review-scope")[0]).toMatch(/^confirmed:/);
    expect(props(bom.metadata, "aigl:scanner-version")).toEqual([scan.scannerVersion]);
    expect(bom.metadata.component.name).toBe("Acme Support Agent");
    expect(r.ok && r.download.filename).toBe(`aibom-acme-support-agent-scan-${scan.id}-confirmed.cdx.json`);
  });

  it("leaves out rejected, needing-clarification and unreviewed findings", async () => {
    const { scan } = await scanned();
    review(scan.id, "agent-loop", "confirmed");
    review(scan.id, "pgvector", "rejected", "not used in production");
    for (const f of ra.listFindings(db, scan.id).filter((x) => x.subject === "model:claude-sonnet-4-5")) ra.reviewFinding(db, f.id, { decision: "needs_clarification", note: "which deployment?" });
    const bom = parse(scanAibom(db, scan.id, { timestamp: AT }));
    expect(cyclonedxErrors(bom)).toEqual([]);
    expect(bom.components.map((c: { "bom-ref": string }) => c["bom-ref"])).toEqual(["agent"]);
    const statuses = bom.components.flatMap((c: { properties: { name: string; value: string }[] }) => props(c, "aigl:review-status"));
    expect(statuses).toEqual(["confirmed"]);
  });

  it("is deterministic for a given timestamp, and keeps the label out of the file name under heightened confidentiality", async () => {
    const { conn, scan } = await scanned();
    review(scan.id, "agent-loop", "confirmed");
    const a = scanAibom(db, scan.id, { timestamp: AT });
    const b = scanAibom(db, scan.id, { timestamp: AT });
    expect(a.ok && b.ok && a.download.text === b.download.text).toBe(true);
    const h = scanAibom(db, scan.id, { timestamp: AT, heightened: true, filenamePrefix: "acme-matter-" });
    expect(h.ok && h.download.filename).toBe(`acme-matter-aibom-connection-${conn.id}-scan-${scan.id}-confirmed.cdx.json`);
  });

  it("refuses an unknown scan and one that did not complete", async () => {
    const { scan } = await scanned();
    expect(scanAibom(db, 9999)).toMatchObject({ ok: false, status: 404 });
    db.update(s.repoScans).set({ status: "failed" }).where(eq(s.repoScans.id, scan.id)).run();
    expect(scanAibom(db, scan.id)).toMatchObject({ ok: false, status: 409 });
  });

  it("a TIDE repository offers the latest completed scan of its linked connection", async () => {
    const { conn, scan } = await scanned();
    const plain = tide.trackRepository(db, { fullName: "owner/plain" });
    const linked = tide.trackRepository(db, { fullName: "owner/acme", connectionId: conn.id });
    expect(tideRepositoryScan(db, plain.id)).toBeNull();
    expect(tideRepositoryScan(db, linked.id)?.id).toBe(scan.id);
  });

  it("a pull request: what its latest check adds or changes, unreviewed, removed ones left out and said so", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    tide.recordCheckRun(db, repo.id, checkRun());
    const r = pullRequestAibom(db, repo.id, 7, { timestamp: AT });
    const bom = parse(r);
    expect(cyclonedxErrors(bom)).toEqual([]);
    expect(bom.services.map((x: { "bom-ref": string }) => x["bom-ref"])).toEqual(["service:mistral"]);
    expect(bom.components.map((c: { "bom-ref": string }) => c["bom-ref"])).toEqual(["model:api:mistral-small"]);
    expect(bom.metadata.component).toMatchObject({ name: "owner/acme", version: SHA_HEAD, externalReferences: [{ type: "vcs", url: "https://github.com/owner/acme" }] });
    const selection = props(bom.metadata, "aigl:selection")[0];
    expect(selection).toContain("pull request #7");
    expect(selection).toContain("2 removed one(s) are left out");
    expect(props(bom.components[0], "aigl:review-status")).toEqual(["unreviewed"]);
    expect(props(bom.metadata, "aigl:review-scope")).toEqual(["unreviewed: TIDE check changes only (the pull request's added and changed findings, not the whole repository)"]);
    expect(r.ok && r.download.filename).toMatch(/^aibom-owner-acme-pr-7-check-\d+\.cdx\.json$/);
    expect(r.ok && r.download.text).not.toContain("@mistralai/mistralai");
  });

  it("a pull request with no completed check, or an unknown one, is refused", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    expect(pullRequestAibom(db, repo.id, 7)).toMatchObject({ ok: false, status: 404 });
    tide.recordCheckRun(db, repo.id, { ...checkRun(), changes: [], counts: null, exitCode: 2, error: "runner lost" });
    expect(pullRequestAibom(db, repo.id, 7)).toMatchObject({ ok: false, status: 409 });
  });
});

describe("AI-BOM routes", () => {
  withTempData();

  it("GET /api/export/aibom/scan/[id]?ws=_tide downloads a scan's AI-BOM of confirmed findings only, whatever the query asks", async () => {
    const db = getTideDb();
    const conn = await ra.addConnection(db, { label: "acme", localPath: ACME }, { allowedRoots: [path.dirname(ACME)] });
    const scan = await ra.runScan(db, conn.id);
    const res = await scanRoute(new Request(`http://x/api/export/aibom/scan/${scan.id}?ws=_tide&include=unrejected`), { params: Promise.resolve({ id: String(scan.id) }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.cyclonedx+json; version=1.6");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="aibom-acme-scan-${scan.id}-confirmed.cdx.json"`);
    const bom = JSON.parse(await res.text());
    expect(cyclonedxErrors(bom)).toEqual([]);
    expect(bom.components).toEqual([]);
    const missing = await scanRoute(new Request("http://x/api/export/aibom/scan/999?ws=_tide"), { params: Promise.resolve({ id: "999" }) });
    expect(missing.status).toBe(404);
    const ws = await scanRoute(new Request(`http://x/api/export/aibom/scan/${scan.id}?ws=no-such-matter`), { params: Promise.resolve({ id: String(scan.id) }) });
    expect(ws.status).toBe(404);
  });

  it("GET /api/tide/repos/[id]/pulls/[number]/aibom downloads a pull request's AI-BOM", async () => {
    const db = getTideDb();
    const repo = tide.trackRepository(db, { fullName: "owner/route-aibom" });
    tide.recordCheckRun(db, repo.id, checkRun());
    const res = await pullRoute(new Request(`http://x/api/tide/repos/${repo.id}/pulls/7/aibom`), { params: Promise.resolve({ id: String(repo.id), number: "7" }) });
    expect(res.status).toBe(200);
    expect(cyclonedxErrors(JSON.parse(await res.text()))).toEqual([]);
    const none = await pullRoute(new Request(`http://x/api/tide/repos/${repo.id}/pulls/8/aibom`), { params: Promise.resolve({ id: String(repo.id), number: "8" }) });
    expect(none.status).toBe(404);
    const junk = await pullRoute(new Request(`http://x/api/tide/repos/abc/pulls/7/aibom`), { params: Promise.resolve({ id: "abc", number: "7" }) });
    expect(junk.status).toBe(404);
  });
});
