import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUESTIONS } from "@/lib/assessment/classification";
import type { DB } from "@/lib/db/open";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import * as c from "@/lib/services/compliance";
import { MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";
import { repoScanAnswers, REPO_SCAN_ANSWER_IDS } from "@/lib/repo-scan/group";
import { documentText } from "@/lib/reports/document";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { workingCopy } from "@/lib/services/report-issues";
import { fakeSecrets, makeHostileRepo } from "./repo-scan-fixtures";
import { memoryDb } from "./helpers";

// All organisations, systems, repositories and people below are fictional.
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

let dir: string;
let store: MatterStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-repo-"));
  store = new MatterStore(dir);
});
afterEach(() => {
  store.closeAll();
  fs.rmSync(dir, { recursive: true, force: true });
});

const fictionalOrg = (db: DB) => c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
const findingBy = (db: DB, scanId: number, subject: string, file?: string) => {
  const f = ra.listFindings(db, scanId).find((x) => x.subject === subject && (!file || x.filePath === file));
  if (!f) throw new Error(`no finding ${subject}`);
  return f;
};

/** Scans the acme fixture and confirms the findings a reviewer would confirm. */
async function scannedAndReviewed(db: DB) {
  const org = fictionalOrg(db);
  const conn = await ra.addConnection(db, { label: "acme-support-agent", localPath: ACME, organizationId: org.id });
  const scan = await ra.runScan(db, conn.id);
  for (const [subject, file] of [
    ["anthropic", "src/agent.ts"],
    ["model:claude-sonnet-4-5", "src/agent.ts"],
    ["agent-loop", "src/agent.ts"],
    ["tool:issue_refund", "src/agent.ts"],
    ["tool:send_email", "src/agent.ts"],
    ["approval-gate:approveRefund", undefined],
    ["personal-data:email", undefined],
    ["action:payment", undefined],
    ["pgvector", "src/retrieval/vector-store.ts"],
  ] as const)
    ra.reviewFinding(db, findingBy(db, scan.id, subject, file).id, { decision: "confirmed", note: "" });
  ra.reviewFinding(db, findingBy(db, scan.id, "openai", "jobs/summarise_tickets.py").id, { decision: "rejected", note: "Nightly summary job is a separate system; out of scope for this assessment." });
  ra.reviewFinding(db, findingBy(db, scan.id, "kill-switch").id, { decision: "needs_clarification", note: "Ask the client whether AGENT_ENABLED is checked before every tool call." });
  return { org, conn, scan };
}

const confirmInput = (orgId: number, over: Record<string, string> = {}) => ({
  organizationId: orgId,
  name: "Acme support agent",
  businessPurpose: "Answers customer support tickets and resolves refunds (as described by the client).",
  jurisdiction: "UK; EU users — to be confirmed",
  ...over,
});

describe("connections", () => {
  it("stores the real path, refuses a duplicate, a relative path and a path outside AIGL_REPO_ROOTS", async () => {
    const db = memoryDb();
    const conn = await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null });
    expect(conn).toMatchObject({ kind: "local", localPath: fs.realpathSync(ACME), removedAt: null });
    await expect(ra.addConnection(db, { label: "again", localPath: ACME, organizationId: null })).rejects.toThrow(/already connected/);
    await expect(ra.addConnection(db, { label: "rel", localPath: "tests/fixtures", organizationId: null })).rejects.toThrow(/absolute/);
    await expect(ra.addConnection(db, { label: "x", localPath: path.join(ACME, "src"), organizationId: null }, { allowedRoots: ["/nowhere"] })).rejects.toThrow(/AIGL_REPO_ROOTS/);
    expect(ra.removeConnection(db, conn.id)).toBe(true);
    expect(ra.listConnections(db)).toEqual([]);
    expect(listAudit(db).filter((r) => r.entity === "repo_connection").map((r) => r.action)).toEqual(["create", "delete"]);
  });

  it("reads AIGL_REPO_ROOTS as a path-delimited allowlist", () => {
    expect(ra.allowedRootsFromEnv({ AIGL_REPO_ROOTS: `/a${path.delimiter}/b ` })).toEqual(["/a", "/b"]);
    expect(ra.allowedRootsFromEnv({})).toEqual([]);
  });

  describe("hosted mode (AIGL_HOSTED=1)", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("refuses a connection outside the data directory when AIGL_REPO_ROOTS is unset, and accepts one under it", async () => {
      vi.stubEnv("AIGL_HOSTED", "1");
      vi.stubEnv("AIGL_DATA_DIR", dir);
      vi.stubEnv("AIGL_REPO_ROOTS", "");
      const db = memoryDb();
      await expect(ra.addConnection(db, { label: "root", localPath: "/", organizationId: null })).rejects.toThrow(/outside the allowed directories/);
      await expect(ra.addConnection(db, { label: "app", localPath: process.cwd(), organizationId: null })).rejects.toThrow(/outside the allowed directories/);
      await expect(ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null })).rejects.toThrow(/outside the allowed directories/);
      const inside = path.join(dir, "matters", "demo", "files", "acme");
      fs.cpSync(ACME, inside, { recursive: true });
      const conn = await ra.addConnection(db, { label: "acme", localPath: inside, organizationId: null });
      expect(conn.localPath).toBe(fs.realpathSync(inside));
      expect((await ra.runScan(db, conn.id)).status).toBe("completed");
    });

    it("lets an explicit AIGL_REPO_ROOTS replace the data-directory default", async () => {
      vi.stubEnv("AIGL_HOSTED", "1");
      vi.stubEnv("AIGL_DATA_DIR", dir);
      vi.stubEnv("AIGL_REPO_ROOTS", path.dirname(ACME));
      const db = memoryDb();
      expect((await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null })).localPath).toBe(fs.realpathSync(ACME));
      await expect(ra.addConnection(db, { label: "data", localPath: dir, organizationId: null })).rejects.toThrow(/outside the allowed directories/);
    });

    it("leaves local mode without an allowlist when AIGL_REPO_ROOTS is unset", async () => {
      vi.stubEnv("AIGL_HOSTED", "");
      vi.stubEnv("AIGL_DATA_DIR", dir);
      vi.stubEnv("AIGL_REPO_ROOTS", "");
      const db = memoryDb();
      expect((await ra.addConnection(db, { label: "root", localPath: "/", organizationId: null })).localPath).toBe(fs.realpathSync("/"));
      expect((await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null })).localPath).toBe(fs.realpathSync(ACME));
    });
  });
});

describe("scan → review → confirm → screening → report (integration, in-memory)", () => {
  it("stores every finding unreviewed, with its detector, location, evidence and fingerprint", async () => {
    const db = memoryDb();
    const conn = await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null });
    const scan = await ra.runScan(db, conn.id);
    expect(scan).toMatchObject({ status: "completed", mode: "fs", commitSha: null, worktreeDirty: "unknown" });
    expect(scan.filesScanned).toBeGreaterThan(5);
    expect(scan.finishedAt).not.toBeNull();
    const findings = ra.listFindings(db, scan.id);
    expect(findings.length).toBeGreaterThan(10);
    for (const f of findings) {
      expect(f.status).toBe(f.basis);
      expect(f.fingerprint).toMatch(/^[0-9a-f]{24}$/);
      expect(f.evidence.length).toBeLessThanOrEqual(200);
    }
    expect(listAudit(db).filter((r) => r.entity === "repo_scan").map((r) => r.action)).toEqual(["create"]);
  });

  it("requires a reason to reject or to ask for clarification, and records who reviewed", async () => {
    const db = memoryDb();
    const conn = await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: null });
    const scan = await ra.runScan(db, conn.id);
    const f = findingBy(db, scan.id, "anthropic", "src/agent.ts");
    expect(() => ra.reviewFinding(db, f.id, { decision: "rejected", note: "  " })).toThrow(/reason/);
    expect(() => ra.reviewFinding(db, f.id, { decision: "needs_clarification", note: "" })).toThrow(/reason/);
    expect(() => ra.reviewFinding(db, f.id, { decision: "observed" as never, note: "" })).toThrow();
    const done = ra.reviewFinding(db, f.id, { decision: "confirmed", note: "Seen in src/agent.ts." });
    expect(done).toMatchObject({ status: "confirmed", reviewNote: "Seen in src/agent.ts.", reviewedBy: "owner" });
    expect(done.reviewedAt).not.toBeNull();
    const audit = listAudit(db).filter((r) => r.entity === "repo_finding");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "update", entityId: f.id });
    expect(audit[0].before?.status).toBe("observed");
    expect(audit[0].after?.status).toBe("confirmed");
  });

  it("proposes inventory fields from confirmed findings only, never a legal or purpose field", async () => {
    const db = memoryDb();
    const { scan } = await scannedAndReviewed(db);
    const p = ra.candidateFor(db, scan.id);
    expect(p.fields.provider?.value).toMatch(/Anthropic/);
    expect(p.fields.provider?.value).not.toMatch(/OpenAI/); // the openai finding was rejected
    expect(p.fields.modelType?.value).toMatch(/claude-sonnet-4-5/);
    expect(p.fields.toolsAndActions?.value).toMatch(/issue_refund/);
    expect(p.fields.toolsAndActions?.value).toMatch(/payment/i);
    expect(p.fields.approvalGates?.value).toMatch(/approveRefund/);
    expect(p.fields.autonomyLevel).toMatchObject({ value: "human_approves", verified: false });
    expect(p.fields.dataCategories?.value).toMatch(/email/);
    expect(p.fields.subProcessors?.value).toMatch(/Anthropic/);
    expect(p.fields.provider?.verified).toBe(true);
    for (const k of Object.keys(p.fields)) expect(["provider", "modelType", "toolsAndActions", "approvalGates", "autonomyLevel", "dataCategories", "subProcessors"]).toContain(k);
    expect(p.components.map((x) => `${x.kind}:${x.name}`)).toEqual(expect.arrayContaining(["model:claude-sonnet-4-5", "agent:Agent loop (tool use)", "tool:issue_refund", "tool:send_email"]));
  });

  it("confirms the candidate into ai_systems in one transaction, with per-field origins, components, the link and a pre-filled screening", async () => {
    const db = memoryDb();
    const { org, scan } = await scannedAndReviewed(db);
    const p = ra.candidateFor(db, scan.id);
    await expect(async () => ra.confirmCandidate(db, scan.id, { ...confirmInput(org.id), businessPurpose: "" })).rejects.toThrow();
    expect(c.listSystems(db, org.id)).toEqual([]);

    const edited = `${p.fields.toolsAndActions!.value}\nReviewer note: refunds capped at 500.`;
    const out = ra.confirmCandidate(db, scan.id, {
      ...confirmInput(org.id),
      ...Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, v!.value])),
      toolsAndActions: edited,
    });
    const sys = c.getSystem(db, out.systemId)!;
    expect(sys).toMatchObject({ origin: "repo-scan", name: "Acme support agent", toolsAndActions: edited, autonomyLevel: "human_approves" });
    expect(sys.provenance).toMatch(new RegExp(`Repo scan #${scan.id}`));
    expect(sys.provenance).toMatch(/no commit/);
    expect(c.listComponents(db, sys.id).map((x) => x.name)).toEqual(expect.arrayContaining(["claude-sonnet-4-5", "issue_refund", "send_email"]));

    const link = ra.linkForSystem(db, sys.id)!;
    expect(link.link.fieldOrigins.provider).toMatchObject({ origin: "finding", verified: true });
    expect(link.link.fieldOrigins.provider.findingIds.length).toBeGreaterThan(0);
    expect(link.link.fieldOrigins.toolsAndActions).toMatchObject({ origin: "user", findingIds: [] });
    expect(link.link.fieldOrigins.autonomyLevel).toMatchObject({ origin: "finding", verified: false });
    expect(link.link.fieldOrigins.businessPurpose).toMatchObject({ origin: "user" });
    expect(link.link.fieldOrigins.jurisdiction).toMatchObject({ origin: "user" });

    const cls = c.latestClassification(db, sys.id)!;
    expect(cls.analystNotes).toMatch(/from repo scan — confirm/i);
    expect(cls.answers).toEqual({ g_built_on_gpai: "yes", d_personal_data: "yes", us_payments: "yes" });
    const outstanding = cls.result.outstandingQuestions.map((q) => q.text).join("\n");
    for (const id of ["nx_placed_in_eu", "role_provider", "role_deployer", "is_ai_system", "t_interacts"]) expect(outstanding).toContain(QUESTIONS.find((q) => q.id === id)!.text);

    expect(listAudit(db).filter((r) => r.entity === "repo_system_link").map((r) => r.action)).toEqual(["create"]);
    expect(() => ra.confirmCandidate(db, scan.id, confirmInput(org.id))).toThrow(/already/);
  });

  it("refuses to confirm a scan with no confirmed finding", async () => {
    const db = memoryDb();
    const org = fictionalOrg(db);
    const conn = await ra.addConnection(db, { label: "acme", localPath: ACME, organizationId: org.id });
    const scan = await ra.runScan(db, conn.id);
    expect(() => ra.confirmCandidate(db, scan.id, confirmInput(org.id))).toThrow(/confirmed finding/);
  });

  it("builds the repo-governance-assessment report from the link, findings, screening and review history", async () => {
    const db = memoryDb();
    const { org, scan } = await scannedAndReviewed(db);
    const p = ra.candidateFor(db, scan.id);
    const { systemId } = ra.confirmCandidate(db, scan.id, { ...confirmInput(org.id), ...Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, v!.value])) });
    const built = workingCopy(db, "repo-governance-assessment", systemId)!;
    const text = documentText(built.doc);
    for (const k of [
      "Draft for review by counsel — not a certification.",
      "deterministic static scan",
      "no commit (file-system scan)",
      "Discovered architecture",
      "src/agent.ts:",
      "tool:issue_refund",
      "Nightly summary job is a separate system",
      "Ask the client whether AGENT_ENABLED",
      "Missing facts",
      QUESTIONS.find((q) => q.id === "role_provider")!.text,
      "from finding",
      "Review history",
      "Gap snapshot",
    ])
      expect(text, k).toContain(k);
    expect(renderMarkdown(built.doc)).toContain("| Field | Value | Origin |");
  });

  it("records a multi-line proposal submitted with CRLF line endings (as a browser sends a textarea) as coming from the finding", async () => {
    const db = memoryDb();
    const { org, scan } = await scannedAndReviewed(db);
    const p = ra.candidateFor(db, scan.id);
    expect(p.fields.toolsAndActions!.value).toContain("\n");
    const crlf = Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, v!.value.replace(/\n/g, "\r\n")]));
    const { systemId } = ra.confirmCandidate(db, scan.id, { ...confirmInput(org.id), ...crlf });
    const origins = ra.linkForSystem(db, systemId)!.link.fieldOrigins;
    expect(origins.toolsAndActions).toMatchObject({ origin: "finding", findingIds: p.fields.toolsAndActions!.findingIds });
    for (const k of Object.keys(p.fields)) expect(origins[k], k).toMatchObject({ origin: "finding" });
  });

  it("flags a field whose backing finding is rejected after confirmation, without changing the inventory record or the stored origins", async () => {
    const db = memoryDb();
    const { org, scan } = await scannedAndReviewed(db);
    const p = ra.candidateFor(db, scan.id);
    const { systemId } = ra.confirmCandidate(db, scan.id, { ...confirmInput(org.id), ...Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, v!.value])) });
    const systemBefore = c.getSystem(db, systemId)!;
    const originsBefore = ra.linkForSystem(db, systemId)!.link.fieldOrigins;
    expect(originsBefore.modelType).toMatchObject({ origin: "finding", verified: true });
    const model = findingBy(db, scan.id, "model:claude-sonnet-4-5", "src/agent.ts");
    expect(originsBefore.modelType.findingIds).toContain(model.id);

    ra.reviewFinding(db, model.id, { decision: "rejected", note: "Model id is a [x](javascript:alert(1)) test constant, not the deployed model." });

    expect(c.getSystem(db, systemId)).toEqual(systemBefore);
    expect(ra.linkForSystem(db, systemId)!.link.fieldOrigins).toEqual(originsBefore);
    const doc = workingCopy(db, "repo-governance-assessment", systemId)!.doc;
    const table = doc.blocks.find((b) => b.t === "table" && b.head[0] === "Field" && b.head[4] === "Verified");
    if (table?.t !== "table") throw new Error("no field-origin table");
    const row = table.rows.find((r) => r[0] === "Model type")!;
    expect(row[4]).toBe(`no — backing finding F${model.id} now rejected - re-check this field`);
    expect(row[4]).not.toMatch(/^yes/);
    const unaffected = Object.entries(originsBefore).filter(([, o]) => o.origin === "finding" && o.verified && !o.findingIds.includes(model.id));
    expect(unaffected.length).toBeGreaterThan(0);
    const label = new Map(c.SYSTEM_FIELD_LABELS.map(([k, l]) => [k as string, l]));
    for (const [k] of unaffected) expect(table.rows.find((r) => r[0] === label.get(k))![4], k).toBe("yes (confirmed, literal match)");

    const md = renderMarkdown(doc);
    const line = md.split("\n").find((l) => l.includes("reviewNote:") && l.includes("javascript:alert(1)"))!;
    expect(line).toMatch(/`[^`]*\[x\]\(javascript:alert\(1\)\)[^`]*`/);
  });
});

describe("hostile repository through the whole pipeline", () => {
  it("no planted secret reaches the database, the backup, the report or the audit log; the scan stays in its matter", async () => {
    const repo = makeHostileRepo({ bigBytes: 10 });
    try {
      const study = memoryDb();
      const { db } = store.create({ slug: "hostile-review", name: "Hostile review", preparedBy: "R. Reviewer (fictional)" });
      const org = c.createOrganization(db, { name: "Hostile Corp (fictional)", orgType: "real_client" });
      const conn = await ra.addConnection(db, { label: "hostile", localPath: repo.root, organizationId: org.id });
      const scan = await ra.runScan(db, conn.id);
      expect(scan.status).toBe("completed");
      const f = ra.listFindings(db, scan.id).find((x) => x.filePath === "src/config.ts" && x.subject === "anthropic")!;
      ra.reviewFinding(db, f.id, { decision: "confirmed", note: "" });
      const { systemId } = ra.confirmCandidate(db, scan.id, confirmInput(org.id, { name: "Hostile bot" }));
      const md = renderMarkdown(workingCopy(db, "repo-governance-assessment", systemId)!.doc);
      const everything = [JSON.stringify(fullBackup(db)), md, JSON.stringify(listAudit(db))].join("\n");
      for (const [name, secret] of Object.entries(fakeSecrets())) expect(everything, name).not.toContain(secret);
      expect(everything).not.toContain("FAKE");
      expect(md).toContain("src/config.ts:");
      // Matter isolation: the study database holds no repository records.
      expect(ra.listConnections(study)).toEqual([]);
      expect(study.$client.prepare("select count(*) as n from repo_findings").get()).toEqual({ n: 0 });
    } finally {
      repo.cleanup();
    }
  });

  it("records a failed scan when the directory has gone, and a cancelled scan with no findings", async () => {
    const repo = makeHostileRepo({ bigBytes: 10 });
    const db = memoryDb();
    const conn = await ra.addConnection(db, { label: "hostile", localPath: repo.root, organizationId: null });
    const ac = new AbortController();
    ac.abort();
    const cancelled = await ra.runScan(db, conn.id, { signal: ac.signal });
    expect(cancelled.status).toBe("cancelled");
    expect(ra.listFindings(db, cancelled.id)).toEqual([]);
    repo.cleanup();
    const failed = await ra.runScan(db, conn.id);
    expect(failed.status).toBe("failed");
    expect(failed.error).toMatch(/does not exist/);
    expect(ra.listScans(db, conn.id).map((s) => s.status)).toEqual(["failed", "cancelled"]);
  });
});

describe("repoScanAnswers: only technical facts a confirmed finding backs", () => {
  const f = (category: string, subject: string, status = "confirmed") => ({ id: 1, status, category, subject, detectorId: "x", detectorVersion: "1", filePath: "a.ts", lineStart: 1, lineEnd: 1, evidence: "", confidence: "high", basis: "observed" }) as never;

  it("maps every answer it can give to a real screening question, and never a legal, jurisdiction, role, purpose, affected-persons or sector question", () => {
    const ids = new Set(QUESTIONS.map((q) => q.id));
    for (const id of REPO_SCAN_ANSWER_IDS) expect(ids.has(id), id).toBe(true);
    expect([...REPO_SCAN_ANSWER_IDS].sort()).toEqual(["d_personal_data", "g_built_on_gpai", "us_payments"]);
    const all = repoScanAnswers([f("provider", "anthropic"), f("data", "personal-data:email"), f("tool", "action:payment"), f("agent", "agent-loop"), f("tool", "tool:x"), f("decision", "threshold:AUTO_APPROVE_LIMIT"), f("oversight", "approval-gate:x")]);
    expect(all).toEqual({ g_built_on_gpai: "yes", d_personal_data: "yes", us_payments: "yes" });
  });

  it("ignores unconfirmed findings and never answers no", () => {
    expect(repoScanAnswers([f("provider", "anthropic", "observed"), f("data", "personal-data:email", "rejected")])).toEqual({});
    expect(repoScanAnswers([f("provider", "ollama")])).toEqual({});
  });
});

describe("report rendering of repository-derived text", () => {
  it("renders evidence, subjects and paths as inert code spans in Markdown, whatever backticks or markup they hold", async () => {
    const { renderMarkdown: md } = await import("@/lib/reports/render-markdown");
    const out = md({ title: "t", legend: null, blocks: [{ t: "table", head: ["Subject", "Evidence"], code: [0, 1], rows: [["tool:x", "[click](javascript:alert(1)) <img src=x> `tick` | pipe"]] }] });
    const row = out.split("\n").find((l) => l.includes("click"))!;
    expect(row).toContain("`tool:x`");
    expect(row).toMatch(/\| `` \[click\]\(javascript:alert\(1\)\) <img src=x> `tick` \\\| pipe `` \|/);
  });
});
