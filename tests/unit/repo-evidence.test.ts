import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/open";
import { listAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import * as ev from "@/lib/services/evidence";
import * as ra from "@/lib/services/repo-assessment";
import { buildRepoAssessment } from "@/lib/reports/repo-assessment-report";
import { documentText } from "@/lib/reports/document";
import { memoryDb } from "./helpers";

/**
 * M11.3: a confirmed oversight, logging or retention finding recorded as an
 * evidence item on a control, by a person's choice. The evidence is technical
 * presence only; rejecting the finding, or a rescan that no longer sees it,
 * flags the item for re-check and never deletes it. The fixture (the
 * fictional acme-support-agent) is committed in a temp git repository.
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
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-repo-evidence-"));
  root = path.join(base, "acme");
  fs.cpSync(ACME, root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v1");
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

const CAVEAT = "Technical presence observed in source at this commit; operational effectiveness and legal sufficiency not established";

const findingBy = (db: DB, scanId: number, subject: string, file?: string) => {
  const f = ra.listFindings(db, scanId).find((x) => x.subject === subject && (!file || x.filePath === file));
  if (!f) throw new Error(`no finding ${subject} in scan ${scanId}`);
  return f;
};

async function confirmedSystem(db: DB) {
  const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
  const conn = await ra.addConnection(db, { label: "acme", localPath: root, organizationId: org.id });
  const scan = await ra.runScan(db, conn.id);
  expect(scan).toMatchObject({ status: "completed", mode: "git" });
  for (const subject of ["anthropic", "approval-gate:approveRefund", "kill-switch"]) ra.reviewFinding(db, findingBy(db, scan.id, subject).id, { decision: "confirmed", note: `checked ${subject}` });
  const p = ra.candidateFor(db, scan.id);
  const { systemId } = ra.confirmCandidate(db, scan.id, {
    organizationId: org.id,
    name: "Acme support agent",
    businessPurpose: "Answers customer support tickets (fictional).",
    jurisdiction: "UK",
    ...Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k, v!.value])),
  });
  const obligation = c.addObligation(db, systemId, { sourceId: "", provision: "Art. 14(1)", actor: "provider", obligation: "Design for human oversight of refunds", controlOwner: "Ops lead" });
  const control = c.addControl(db, systemId, { description: "Human approval of every refund", status: "implemented", testingMethod: "Quarterly sample", obligationIds: [obligation.id] });
  return { org, conn, scan, systemId, control, obligation };
}

describe("record a confirmed control finding as technical evidence (M11.3)", () => {
  it("confirm finding → record as evidence → link control → reject finding → flagged for re-check, never deleted", async () => {
    const db = memoryDb();
    const { conn, scan, systemId, control } = await confirmedSystem(db);
    const gate = findingBy(db, scan.id, "approval-gate:approveRefund");
    expect(ra.isControlObservation(gate)).toBe(true);
    expect(ra.isControlObservation(findingBy(db, scan.id, "anthropic"))).toBe(false);

    // Before: an operating control without evidence raises "no evidence".
    expect(c.systemGapView(db, systemId).gaps.some((g) => g.kind === "no_evidence")).toBe(true);

    const item = ra.recordFindingAsEvidence(db, gate.id, { systemId, controlId: control.id });
    expect(item).toMatchObject({
      systemId,
      locationType: "external",
      location: `repo:${conn.id}@${scan.commitSha}:${gate.filePath}#L${gate.lineStart}-L${gate.lineEnd}`,
      origin: "repo-scan",
      repoScanId: scan.id,
      repoFindingId: gate.id,
      controlIds: [control.id],
    });
    expect(scan.commitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(ra.repoEvidenceSources(db, [item]).get(item.id)).toBe(`acme @ ${scan.commitSha!.slice(0, 12)}`);
    expect(item.description.startsWith(CAVEAT)).toBe(true);
    expect(item.description).toContain(`F${gate.id}`);
    expect(ev.listEvidence(db, systemId).map((x) => x.id)).toEqual([item.id]);
    expect(c.listControlsInScope(db, systemId).find((x) => x.id === control.id)!.evidenceItemIds).toEqual([item.id]);

    // The audit row records the provenance with the item.
    const audit = listAudit(db).find((r) => r.entity === "evidence" && r.entityId === item.id && r.action === "create")!;
    expect(audit.after).toMatchObject({ origin: "repo-scan", repoScanId: scan.id, repoFindingId: gate.id, controlIds: [control.id] });

    // Gap analysis: it counts as evidence, labelled technical-only; nothing flagged yet.
    let gaps = c.systemGapView(db, systemId).gaps;
    expect(gaps.some((g) => g.kind === "no_evidence")).toBe(false);
    expect(gaps.find((g) => g.kind === "evidence_technical_only")).toMatchObject({ controlId: control.id, category: "substantive", severity: "low" });
    expect(gaps.some((g) => g.kind === "evidence_recheck")).toBe(false);
    expect(ra.evidenceRecheck(db, ev.listEvidence(db, systemId)).get(item.id) ?? []).toEqual([]);

    // Recording the same finding twice for the system is refused.
    expect(() => ra.recordFindingAsEvidence(db, gate.id, { systemId, controlId: control.id })).toThrow(/already recorded/);

    // The person later rejects the finding: the item is flagged, not deleted.
    ra.reviewFinding(db, gate.id, { decision: "rejected", note: "Gate is dead code; never called." });
    expect(ev.listEvidence(db, systemId).map((x) => x.id)).toEqual([item.id]);
    expect(ra.evidenceRecheck(db, ev.listEvidence(db, systemId)).get(item.id)).toEqual([`backing finding F${gate.id} now rejected`]);
    gaps = c.systemGapView(db, systemId).gaps;
    const recheck = gaps.find((g) => g.kind === "evidence_recheck")!;
    expect(recheck).toMatchObject({ controlId: control.id, category: "substantive", severity: "medium" });
    expect(recheck.message).toContain(`F${gate.id} now rejected`);
    expect(listAudit(db).filter((r) => r.entity === "evidence" && r.action !== "create")).toEqual([]);

    // The repository assessment lists it under technical control observations, with the caveat.
    const doc = buildRepoAssessment(db, systemId, "2026-11-29")!;
    const text = documentText(doc);
    expect(text).toContain("Technical control observations");
    expect(text).toContain(item.location);
    expect(text).toContain(`acme @ ${scan.commitSha!.slice(0, 12)}`);
    expect(text).toContain("Human approval of every refund");
    expect(text).toContain(`re-check: backing finding F${gate.id} now rejected`);
    expect(text).toContain("operational effectiveness and legal sufficiency not established");
  });

  it("stores the connection id and full SHA, so a shared or odd label does not change or blur the location", async () => {
    const db = memoryDb();
    const { conn, scan, systemId, control } = await confirmedSystem(db);
    const gate = findingBy(db, scan.id, "approval-gate:approveRefund");
    const twin = { id: conn.id + 1, label: conn.label };
    expect(ra.repoEvidenceLocation(conn, scan, gate)).not.toBe(ra.repoEvidenceLocation(twin, scan, gate));
    const odd = { id: conn.id, label: "acme@main:v2 checkout" };
    expect(ra.repoEvidenceLocation(odd, scan, gate)).toBe(ra.repoEvidenceLocation(conn, scan, gate));
    expect(ra.repoEvidenceLocation(conn, { commitSha: null }, gate)).toBe(`repo:${conn.id}@nogit:${gate.filePath}#L${gate.lineStart}-L${gate.lineEnd}`);

    const copy = path.join(base, "acme-copy");
    fs.cpSync(root, copy, { recursive: true });
    const second = await ra.addConnection(db, { label: "acme", localPath: copy, organizationId: c.getSystem(db, systemId)!.organizationId });
    const scan2 = await ra.runScan(db, second.id);
    const gate2 = findingBy(db, scan2.id, "approval-gate:approveRefund");
    expect(scan2.commitSha).toBe(scan.commitSha);
    expect(ra.repoEvidenceLocation(second, scan2, gate2)).not.toBe(ra.repoEvidenceLocation(conn, scan, gate));
    const item = ra.recordFindingAsEvidence(db, gate.id, { systemId, controlId: control.id });
    expect(item.location).toBe(`repo:${conn.id}@${scan.commitSha}:${gate.filePath}#L${gate.lineStart}-L${gate.lineEnd}`);
  });

  it("emits one re-check finding per control and obligation, listing every flagged item, capped at low under a voluntary obligation", async () => {
    const db = memoryDb();
    const { scan, systemId, obligation } = await confirmedSystem(db);
    const voluntary = c.addObligation(db, systemId, { sourceId: "", provision: "Code of conduct §3", actor: "provider", obligation: "Keep a kill switch", controlOwner: "Ops lead", voluntary: true });
    const both = c.addControl(db, systemId, { description: "Refund gate and kill switch", status: "implemented", testingMethod: "Quarterly sample", obligationIds: [obligation.id, voluntary.id] });
    const gate = findingBy(db, scan.id, "approval-gate:approveRefund");
    const kill = findingBy(db, scan.id, "kill-switch");
    ra.recordFindingAsEvidence(db, gate.id, { systemId, controlId: both.id });
    ra.recordFindingAsEvidence(db, kill.id, { systemId, controlId: both.id });

    const technical = c.systemGapView(db, systemId).gaps.filter((g) => g.kind === "evidence_technical_only");
    expect(technical.find((g) => g.obligationId === voluntary.id)).toMatchObject({ severity: "low", voluntary: true });
    expect(technical.find((g) => g.obligationId === voluntary.id)!.message.startsWith("Voluntary commitment, not a legal gap (it is marked as a voluntary commitment).")).toBe(true);

    ra.reviewFinding(db, gate.id, { decision: "rejected", note: "dead code" });
    ra.reviewFinding(db, kill.id, { decision: "rejected", note: "dead code" });
    const rechecks = c.systemGapView(db, systemId).gaps.filter((g) => g.kind === "evidence_recheck");
    expect(rechecks.map((g) => g.obligationId).sort()).toEqual([obligation.id, voluntary.id].sort());
    const legal = rechecks.find((g) => g.obligationId === obligation.id)!;
    expect(legal).toMatchObject({ controlId: both.id, severity: "medium" });
    expect(legal.voluntary).toBeUndefined();
    expect(legal.message).toContain(`F${gate.id} now rejected`);
    expect(legal.message).toContain(`F${kill.id} now rejected`);
    const vol = rechecks.find((g) => g.obligationId === voluntary.id)!;
    expect(vol).toMatchObject({ controlId: both.id, severity: "low", voluntary: true });
    expect(vol.message.startsWith("Voluntary commitment, not a legal gap (it is marked as a voluntary commitment).")).toBe(true);
  });

  it("flags the item when a rescan no longer sees the finding, and creates a control through addControl when asked", async () => {
    const db = memoryDb();
    const { conn, scan, systemId } = await confirmedSystem(db);
    const gate = findingBy(db, scan.id, "approval-gate:approveRefund");
    const before = c.listControlsInScope(db, systemId).length;
    const item = ra.recordFindingAsEvidence(db, gate.id, { systemId, newControl: { description: "Refund approval gate in code", status: "implemented" } });
    const controls = c.listControlsInScope(db, systemId);
    expect(controls.length).toBe(before + 1);
    const created = controls.find((x) => x.description === "Refund approval gate in code")!;
    expect(item.controlIds).toEqual([created.id]);
    expect(listAudit(db).some((r) => r.entity === "control" && r.entityId === created.id && r.action === "create")).toBe(true);

    fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "v2");
    const scan2 = await ra.runScan(db, conn.id);
    expect(scan2.status).toBe("completed");
    expect(ra.evidenceRecheck(db, ev.listEvidence(db, systemId)).get(item.id)).toEqual([`backing finding F${gate.id} not seen in scan #${scan2.id}`]);
    expect(c.systemGapView(db, systemId).gaps.find((g) => g.kind === "evidence_recheck")?.controlId).toBe(created.id);
    expect(ev.listEvidence(db, systemId).map((x) => x.id)).toEqual([item.id]);
  });

  it("refuses an unconfirmed or ineligible finding, a system not confirmed from the repository, a control outside the system, and no control at all", async () => {
    const db = memoryDb();
    const { scan, systemId, control, org } = await confirmedSystem(db);
    const killSwitch = findingBy(db, scan.id, "kill-switch");
    const anthropic = findingBy(db, scan.id, "anthropic");
    const unreviewed = ra.listFindings(db, scan.id).find((f) => ra.isControlObservation(f) && f.status !== "confirmed")!;
    expect(() => ra.recordFindingAsEvidence(db, unreviewed.id, { systemId, controlId: control.id })).toThrow(/Confirm the finding/);
    expect(() => ra.recordFindingAsEvidence(db, anthropic.id, { systemId, controlId: control.id })).toThrow(/oversight, logging or retention/);
    const other = c.createSystem(db, { organizationId: org.id, name: "Other system", businessPurpose: "Unrelated (fictional).", jurisdiction: "UK" });
    expect(() => ra.recordFindingAsEvidence(db, killSwitch.id, { systemId: other.id, controlId: control.id })).toThrow(/not confirmed from this repository/);
    const foreign = c.addControl(db, other.id, { description: "Other system's control" });
    expect(() => ra.recordFindingAsEvidence(db, killSwitch.id, { systemId, controlId: foreign.id })).toThrow(/control/);
    expect(() => ra.recordFindingAsEvidence(db, killSwitch.id, { systemId })).toThrow(/Pick a control or describe a new one/);
    expect(ev.listEvidence(db, systemId)).toEqual([]);
  });
});
