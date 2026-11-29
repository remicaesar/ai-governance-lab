import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as schema from "@/lib/db/schema";
import { listAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { systemProposals } from "@/lib/services/obligation-catalogue";
import { systemProgress } from "@/lib/services/matter-progress";
import * as ra from "@/lib/services/repo-assessment";
import { documentText } from "@/lib/reports/document";
import { workingCopy } from "@/lib/services/report-issues";
import { memoryDb } from "./helpers";

/**
 * M11.2 rescan and diff on a real git repository: the fictional
 * acme-support-agent fixture committed in a temp directory, then changed in a
 * second commit (a new model provider, the approval gate removed, a line
 * moved). All names are fictional.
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
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-rescan-"));
  root = path.join(base, "acme");
  fs.cpSync(ACME, root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v1");
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

/** Commit 2: add a Mistral fallback (new provider), delete the approval gate, insert a line above the refund call. */
function secondCommit(): string {
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  const refunds = path.join(root, "src", "tools", "refunds.ts");
  fs.writeFileSync(refunds, `// Refunds go straight to the payment provider.\n${fs.readFileSync(refunds, "utf8")}`);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v2");
  return git(root, "rev-parse", "HEAD").trim();
}

const findingBy = (db: DB, scanId: number, subject: string, file?: string) => {
  const f = ra.listFindings(db, scanId).find((x) => x.subject === subject && (!file || x.filePath === file));
  if (!f) throw new Error(`no finding ${subject} in scan ${scanId}`);
  return f;
};

async function confirmedFromFirstScan(db: DB, without: string[] = []) {
  const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
  const conn = await ra.addConnection(db, { label: "acme", localPath: root, organizationId: org.id });
  const scan1 = await ra.runScan(db, conn.id);
  expect(scan1).toMatchObject({ status: "completed", mode: "git" });
  for (const [subject, file] of [
    ["anthropic", "src/agent.ts"],
    ["model:claude-sonnet-4-5", "src/agent.ts"],
    ["tool:issue_refund", "src/agent.ts"],
    ["approval-gate:approveRefund", "src/oversight/approval.ts"],
    ["action:payment", "src/tools/refunds.ts"],
    ["personal-data:email", "db/schema.sql"],
  ] as const)
    if (!without.includes(subject)) ra.reviewFinding(db, findingBy(db, scan1.id, subject, file).id, { decision: "confirmed", note: `checked ${subject}` });
  ra.reviewFinding(db, findingBy(db, scan1.id, "openai", "jobs/summarise_tickets.py").id, { decision: "rejected", note: "Separate nightly job; out of scope." });
  const p = ra.candidateFor(db, scan1.id);
  const { systemId } = ra.confirmCandidate(db, scan1.id, {
    organizationId: org.id,
    name: "Acme support agent",
    businessPurpose: "Answers customer support tickets (fictional).",
    jurisdiction: "UK",
    ...Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, v!.value])),
  });
  return { org, conn, scan1, systemId };
}

describe("rescan and diff across commits (M11.2)", () => {
  it("classifies the differences, carries reviews to unchanged findings only, marks vanished and changed findings stale and leaves the inventory untouched", async () => {
    const db = memoryDb();
    const { conn, scan1, systemId } = await confirmedFromFirstScan(db);
    const systemBefore = c.getSystem(db, systemId);
    const componentsBefore = c.listComponents(db, systemId);
    const linkBefore = ra.linkForSystem(db, systemId)!.link;
    const scan1Before = ra.listFindings(db, scan1.id);
    const sha2 = secondCommit();

    const scan2 = await ra.runScan(db, conn.id);
    expect(scan2).toMatchObject({ status: "completed", commitSha: sha2 });
    expect(scan2.commitSha).not.toBe(scan1.commitSha);
    expect(ra.previousCompletedScan(db, scan2.id)?.id).toBe(scan1.id);

    // Classification.
    const diff = ra.compareWithPrevious(db, scan2.id)!;
    expect(diff.base.id).toBe(scan1.id);
    expect(diff.head.id).toBe(scan2.id);
    const e = (subject: string, kind?: string) => diff.entries.find((x) => (x.after ?? x.before)!.subject === subject && (!kind || x.kind === kind))!;
    expect(e("approval-gate:approveRefund")).toMatchObject({ kind: "removed", significance: "high", rule: "oversight-removed" });
    expect(e("kill-switch")).toMatchObject({ kind: "removed", significance: "high" });
    expect(e("mistral")).toMatchObject({ kind: "added", significance: "high", rule: "provider-new" });
    expect(e("action:payment")).toMatchObject({ kind: "changed", changes: ["line"] });
    expect(e("anthropic").kind).toBe("unchanged");
    expect(diff.counts.added).toBeGreaterThan(0);
    expect(diff.counts.high).toBeGreaterThanOrEqual(3);

    // Reviews carried to unchanged findings, labelled; never across a changed one.
    const anthropic2 = findingBy(db, scan2.id, "anthropic", "src/agent.ts");
    const anthropic1 = findingBy(db, scan1.id, "anthropic", "src/agent.ts");
    expect(anthropic2).toMatchObject({ status: "confirmed", reviewNote: "checked anthropic", reviewedBy: anthropic1.reviewedBy, reviewedAt: anthropic1.reviewedAt, carriedFromFindingId: anthropic1.id });
    expect(ra.carriedReviews(db, scan2.id).get(anthropic2.id)).toEqual({ scanId: scan1.id, findingId: anthropic1.id, label: `carried from scan #${scan1.id}` });
    expect(findingBy(db, scan2.id, "openai", "jobs/summarise_tickets.py")).toMatchObject({ status: "rejected", reviewNote: "Separate nightly job; out of scope." });
    expect(findingBy(db, scan2.id, "personal-data:email", "db/schema.sql").status).toBe("confirmed");
    const payment2 = findingBy(db, scan2.id, "action:payment", "src/tools/refunds.ts");
    expect(payment2).toMatchObject({ status: "observed", carriedFromFindingId: null, reviewedAt: null });
    expect(ra.carriedReviews(db, scan2.id).has(payment2.id)).toBe(false);
    expect(findingBy(db, scan2.id, "mistral").status).toBe("observed");

    // Stale in the old scan's view, computed: the stored review is not overwritten.
    const stale = ra.staleFindings(db, scan1.id);
    const gate1 = findingBy(db, scan1.id, "approval-gate:approveRefund");
    expect(stale.get(gate1.id)).toEqual({ laterScanId: scan2.id, reason: `not seen in scan #${scan2.id}` });
    expect(stale.has(anthropic1.id)).toBe(false);
    expect(stale.get(findingBy(db, scan1.id, "action:payment").id)).toEqual({ laterScanId: scan2.id, reason: `changed in scan #${scan2.id}` }); // moved line
    expect(ra.staleFindings(db, scan2.id).size).toBe(0);
    expect(ra.listFindings(db, scan1.id)).toEqual(scan1Before);

    // Confirmed data on the linked inventory record is never modified.
    expect(c.getSystem(db, systemId)).toEqual(systemBefore);
    expect(c.listComponents(db, systemId)).toEqual(componentsBefore);
    expect(ra.linkForSystem(db, systemId)!.link).toEqual(linkBefore);
    expect(listAudit(db).filter((r) => r.entity === "system" && r.action !== "create")).toEqual([]);
    expect(listAudit(db).filter((r) => r.entity === "repo_scan").map((r) => [r.entityId, r.action])).toEqual([
      [scan1.id, "create"],
      [scan2.id, "create"],
    ]);
  });

  it("proposes a reassessment on the linked system and through the rescreen flow, until a person re-runs the screening", async () => {
    const db = memoryDb();
    const { conn, scan1, systemId } = await confirmedFromFirstScan(db);
    expect(ra.reassessmentForSystem(db, systemId)).toBeNull();
    expect(systemProposals(db, systemId).rescreen).toEqual([]);

    secondCommit();
    const scan2 = await ra.runScan(db, conn.id);

    const r = ra.reassessmentForSystem(db, systemId)!;
    expect(r).toMatchObject({ open: true, base: { id: scan1.id }, head: { id: scan2.id } });
    expect(r.changes.every((x) => x.significance === "high" || x.significance === "medium")).toBe(true);
    const subjects = r.changes.map((x) => `${x.kind}:${(x.after ?? x.before)!.subject}`);
    expect(subjects).toEqual(expect.arrayContaining(["removed:approval-gate:approveRefund", "added:mistral"]));
    expect(subjects).not.toContain("unchanged:anthropic");
    expect(subjects).not.toContain("changed:action:payment"); // a moved line is low

    const reasons = systemProposals(db, systemId).rescreen;
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(new RegExp(`scan #${scan2.id}`));
    expect(reasons[0]).toMatch(/governance-significant change/);
    expect(systemProgress(db, systemId)!.screening.state).toBe("outdated");
    expect(ra.reassessmentsForScan(db, scan2.id).map((x) => x.systemId)).toEqual([systemId]);
    expect(ra.reassessmentsForScan(db, scan1.id).map((x) => x.systemId)).toEqual([systemId]);

    // A proposal only: the person decides by re-running (re-saving) the screening.
    const cls = c.latestClassification(db, systemId)!;
    c.saveClassification(db, systemId, cls.answers, "Re-screened after reviewing scan changes.");
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: false });
    expect(systemProposals(db, systemId).rescreen).toEqual([]);
  });

  it("does not reopen a considered reassessment when a later scan finds no further significant change", async () => {
    const db = memoryDb();
    const { conn, systemId } = await confirmedFromFirstScan(db);
    secondCommit();
    await ra.runScan(db, conn.id);
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: true });
    const cls = c.latestClassification(db, systemId)!;
    c.saveClassification(db, systemId, cls.answers, "Re-screened after reviewing scan changes.");
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: false });

    const scan3 = await ra.runScan(db, conn.id); // identical code
    expect(scan3.status).toBe("completed");
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: false, head: { id: scan3.id } });
    expect(ra.repoRescreenReasons(db, systemId)).toEqual([]);
    expect(systemProposals(db, systemId).rescreen).toEqual([]);

    // A further significant change after the re-screen reopens it.
    fs.writeFileSync(path.join(root, "src", "extra.ts"), 'import { GoogleGenerativeAI } from "@google/generative-ai";\nexport const g = new GoogleGenerativeAI("k");\n');
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "v3");
    await ra.runScan(db, conn.id);
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: true });
    expect(ra.repoRescreenReasons(db, systemId)).toHaveLength(1);
  });

  it("lists the changes since the screening was last saved, the same range that reopens the proposal", async () => {
    const approval = path.join(root, "src", "oversight", "approval.ts");
    const gateSource = fs.readFileSync(approval, "utf8");
    fs.rmSync(approval);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "v0 without the gate");
    const db = memoryDb();
    const { conn, scan1, systemId } = await confirmedFromFirstScan(db, ["approval-gate:approveRefund"]);
    expect(ra.listFindings(db, scan1.id).some((f) => f.subject === "approval-gate:approveRefund")).toBe(false);

    fs.writeFileSync(approval, gateSource);
    fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "v1 adds a provider and the gate");
    const scan2 = await ra.runScan(db, conn.id);
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: true, from: { id: scan1.id } });
    const cls = c.latestClassification(db, systemId)!;
    c.saveClassification(db, systemId, cls.answers, "Re-screened after reviewing scan changes.");

    fs.rmSync(approval);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "v2 removes the gate");
    const scan3 = await ra.runScan(db, conn.id);

    const r = ra.reassessmentForSystem(db, systemId)!;
    expect(r).toMatchObject({ open: true, base: { id: scan1.id }, from: { id: scan2.id }, head: { id: scan3.id } });
    const subjects = r.changes.map((x) => `${x.kind}:${(x.after ?? x.before)!.subject}`);
    expect(subjects).toContain("removed:approval-gate:approveRefund");
    expect(subjects).not.toContain("added:mistral");
    const reasons = ra.repoRescreenReasons(db, systemId);
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("approval-gate:approveRefund");
    expect(reasons[0]).not.toContain("mistral");
    expect(reasons[0]).toContain(`since scan #${scan2.id}`);
    expect(systemProposals(db, systemId).rescreen).toEqual(reasons);
    const text = documentText(workingCopy(db, "repo-governance-assessment", systemId)!.doc);
    const para = text.split("\n").find((l) => l.startsWith("Reassessment proposed"))!;
    expect(para).toContain("approval-gate:approveRefund");
    expect(para).not.toContain("mistral");
  });

  it("gives no repository re-screen reason for a system without a screening", async () => {
    const db = memoryDb();
    const { conn, systemId } = await confirmedFromFirstScan(db);
    secondCommit();
    await ra.runScan(db, conn.id);
    expect(ra.repoRescreenReasons(db, systemId)).toHaveLength(1);
    db.delete(schema.classifications).where(eq(schema.classifications.systemId, systemId)).run();
    expect(c.latestClassification(db, systemId)).toBeNull();
    expect(ra.reassessmentForSystem(db, systemId)).toMatchObject({ open: false, screenedOn: null });
    expect(ra.repoRescreenReasons(db, systemId)).toEqual([]);
  });

  it("adds 'Changes since previous scan' to the repository governance assessment", async () => {
    const db = memoryDb();
    const { conn, systemId } = await confirmedFromFirstScan(db);
    expect(documentText(workingCopy(db, "repo-governance-assessment", systemId)!.doc)).not.toContain("Changes since previous scan");
    secondCommit();
    const scan2 = await ra.runScan(db, conn.id);
    const text = documentText(workingCopy(db, "repo-governance-assessment", systemId)!.doc);
    for (const k of ["Changes since previous scan", `scan #${scan2.id}`, "approval-gate:approveRefund", "mistral", "Reassessment proposed", "high"]) expect(text, k).toContain(k);
  });

  it("does not carry a review into a scan of a different connection, nor compare with a failed scan", async () => {
    const db = memoryDb();
    const { conn, scan1 } = await confirmedFromFirstScan(db);
    const other = path.join(base, "copy");
    fs.cpSync(ACME, other, { recursive: true });
    const conn2 = await ra.addConnection(db, { label: "copy", localPath: other, organizationId: null });
    const scanOther = await ra.runScan(db, conn2.id);
    expect(ra.previousCompletedScan(db, scanOther.id)).toBeNull();
    expect(ra.listFindings(db, scanOther.id).every((f) => f.carriedFromFindingId === null && (f.status === "observed" || f.status === "inferred"))).toBe(true);
    expect(ra.compareWithPrevious(db, scanOther.id)).toBeNull();
    expect(() => ra.compareScans(db, scan1.id, scanOther.id)).toThrow(/same repository/);

    fs.rmSync(root, { recursive: true, force: true }); // the next scan of conn fails
    const failed = await ra.runScan(db, conn.id);
    expect(failed.status).toBe("failed");
    expect(() => ra.compareScans(db, scan1.id, failed.id)).toThrow(/completed/);
    expect(ra.staleFindings(db, scan1.id).size).toBe(0);
  });
});
