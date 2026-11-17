import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as c from "@/lib/services/compliance";
import * as ev from "@/lib/services/evidence";
import * as ia from "@/lib/services/impact";
import * as rm from "@/lib/services/remediation";
import { listAudit } from "@/lib/services/audit";
import { MatterStore } from "@/lib/services/matters";
import { documentText } from "@/lib/reports/document";
import { systemReport } from "@/lib/reports/compliance-report";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { memoryDb } from "./helpers";

/** A fresh fictional organisation with one system, so the seeded case does not affect counts. */
function setup() {
  const db = memoryDb();
  const org = c.createOrganization(db, { name: "Registers Test Org (fictional)" });
  const sys = c.createSystem(db, { organizationId: org.id, name: "REG-SYSTEM", businessPurpose: "Scores loan applications", jurisdiction: "EU" });
  const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 26(1)", obligation: "REG-OBLIGATION use the system per instructions", actor: "deployer", controlOwner: "Head of Risk" });
  const ctl = c.addControl(db, sys.id, { description: "REG-CONTROL monthly model monitoring", obligationIds: [ob.id], status: "implemented", testingMethod: "Quarterly sample review" });
  return { db, org, sys, ob, ctl };
}

const risk = (over: Partial<ia.RiskInput> = {}): ia.RiskInput => ({
  category: "discrimination",
  description: "REG-RISK approval rates differ by postcode proxy",
  affectedPersons: "Applicants",
  likelihood: "3",
  severity: "4",
  residualLikelihood: "2",
  residualSeverity: "4",
  owner: "Model owner",
  status: "open",
  controlIds: [],
  ...over,
});

describe("risk register", () => {
  it("adds a risk with scores and a linked control, creating the impact assessment, and prints it in the report", () => {
    const { db, sys, ctl } = setup();
    expect(c.getImpactAssessment(db, sys.id)).toBeNull();
    const r = ia.addRisk(db, sys.id, risk({ controlIds: [String(ctl.id)] }));
    expect(c.getImpactAssessment(db, sys.id)?.reviewStatus).toBe("draft");
    expect(ia.listRisks(db, sys.id)).toEqual([expect.objectContaining({ id: r.id, likelihood: 3, severity: 4, residualLikelihood: 2, residualSeverity: 4, controlIds: [ctl.id] })]);

    const text = documentText(systemReport(db, sys.id)!);
    expect(text).toContain("REG-RISK approval rates differ by postcode proxy");
    expect(text).toContain("12 (high; L3 × S4)");
    expect(text).toContain("8 (medium; L2 × S4)");
    expect(text).toContain("REG-CONTROL monthly model monitoring");
    // The matrix: R1 sits at severity 4, likelihood 3 (inherent) and likelihood 2 (residual).
    const md = renderMarkdown(systemReport(db, sys.id)!);
    expect(md).toMatch(/Likelihood × severity matrix \(inherent\)[\s\S]*\| 4 Major \| — \| — \| R1 \| — \| — \|/);
    expect(md).toMatch(/Likelihood × severity matrix \(residual\)[\s\S]*\| 4 Major \| — \| R1 \| — \| — \| — \|/);
    // The narrative fields are still printed.
    expect(text).toContain("Risks to fundamental rights");
  });

  it("validates scores, pairs and control links", () => {
    const { db, sys } = setup();
    expect(() => ia.addRisk(db, sys.id, risk({ severity: "" }))).toThrow(/both likelihood and severity/);
    expect(() => ia.addRisk(db, sys.id, risk({ residualLikelihood: "" }))).toThrow(/both residual likelihood/);
    expect(() => ia.addRisk(db, sys.id, risk({ likelihood: "6" }))).toThrow(/1 to 5/);
    expect(() => ia.addRisk(db, sys.id, risk({ category: "made_up" as never }))).toThrow();
    // A control of another organisation's system cannot be linked.
    const other = setup();
    const foreign = c.addControl(db, c.createSystem(db, { organizationId: c.createOrganization(db, { name: "Other (fictional)" }).id, name: "X", businessPurpose: "x", jurisdiction: "EU" }).id, { description: "foreign" });
    expect(() => ia.addRisk(db, sys.id, risk({ controlIds: [String(foreign.id)] }))).toThrow(/does not belong/);
    expect(other).toBeTruthy();
  });

  it("edits, keeps a link to a control deleted since, and removes with an audit trail", () => {
    const { db, sys, ctl } = setup();
    const r = ia.addRisk(db, sys.id, risk({ controlIds: [String(ctl.id)] }));
    expect(ia.updateRisk(db, sys.id, r.id, risk({ controlIds: [String(ctl.id)] }))).toBe(false);
    expect(ia.updateRisk(db, sys.id, r.id, risk({ controlIds: [String(ctl.id)], status: "treated" }))).toBe(true);
    c.softDeleteRecord(db, "control", ctl.id);
    expect(ia.getRisk(db, sys.id, r.id)?.controlIds).toEqual([]);
    // Saving the form (which cannot show the deleted control) does not drop the stored link.
    expect(ia.updateRisk(db, sys.id, r.id, risk({ status: "accepted" }))).toBe(true);
    c.restoreRecord(db, "control", ctl.id);
    expect(ia.getRisk(db, sys.id, r.id)?.controlIds).toEqual([ctl.id]);
    expect(ia.deleteRisk(db, sys.id, r.id)).toBe(1);
    expect(ia.deleteRisk(db, sys.id, r.id)).toBe(0);
    const trail = listAudit(db).filter((a) => a.entity === "risk" && a.entityId === r.id).map((a) => a.action);
    expect(trail).toEqual(["create", "update", "update", "delete"]);
    expect(listAudit(db).find((a) => a.entity === "risk" && a.action === "delete")?.before).toMatchObject({ systemId: sys.id, controlIds: [ctl.id] });
  });

  it("a template adds unscored draft rows only, and adds nothing the second time", () => {
    const { db, sys } = setup();
    expect(ia.IA_TEMPLATES.map((t) => t.key)).toEqual(["credit-eligibility", "generative-assistant", "agent-actions", "biometric", "employment-screening"]);
    const t = ia.IA_TEMPLATES.find((x) => x.key === "agent-actions")!;
    expect(ia.applyTemplate(db, sys.id, "agent-actions")).toEqual({ added: t.risks.length, skipped: 0, label: t.label });
    const rows = ia.listRisks(db, sys.id);
    expect(rows).toHaveLength(t.risks.length);
    for (const r of rows) {
      expect(r).toMatchObject({ status: "draft", origin: "template", templateKey: "agent-actions", likelihood: null, severity: null, residualLikelihood: null, residualSeverity: null, owner: "", controlIds: [] });
    }
    expect(rows.some((r) => r.category === "security" && /prompt injection/i.test(r.description))).toBe(true);
    expect(ia.applyTemplate(db, sys.id, "agent-actions")).toMatchObject({ added: 0, skipped: t.risks.length });
    expect(ia.listRisks(db, sys.id)).toHaveLength(t.risks.length);
    expect(() => ia.applyTemplate(db, sys.id, "nope")).toThrow(/Unknown template/);
    // Unscored drafts are listed as not placed in the matrices.
    expect(ia.riskMatrix(rows, "inherent").unscored).toHaveLength(t.risks.length);
    expect(documentText(systemReport(db, sys.id)!)).toContain("Draft (not yet assessed) — added from a template");
  });
});

describe("evidence register", () => {
  it("a linked evidence item clears the \"no evidence\" finding", () => {
    const { db, sys, ob, ctl } = setup();
    const noEvidence = () => c.systemGapView(db, sys.id).gaps.some((g) => g.kind === "no_evidence" && g.obligationId === ob.id);
    expect(noEvidence()).toBe(true);
    const item = ev.addEvidence(db, sys.id, { kind: "log", title: "REG-EVIDENCE monitoring log Q3", externalRef: "DMS-2026-0042", controlIds: [String(ctl.id)] }, { filesDir: null });
    expect(c.getControl(db, sys.id, ctl.id)?.evidenceItemIds).toEqual([item.id]);
    expect(noEvidence()).toBe(false);
    const text = documentText(systemReport(db, sys.id)!);
    expect(text).toContain("E1 REG-EVIDENCE monitoring log Q3");
    expect(text).toContain("DMS-2026-0042");
    // Removing the item brings the finding back.
    expect(ev.deleteEvidence(db, sys.id, item.id)).toBe(1);
    expect(noEvidence()).toBe(true);
  });

  it("needs exactly one location, and a file only inside a matter", () => {
    const { db, sys } = setup();
    expect(() => ev.addEvidence(db, sys.id, { title: "x" }, { filesDir: null })).toThrow(/either a file/);
    expect(() => ev.addEvidence(db, sys.id, { title: "x", filePath: "a.pdf", externalRef: "y" }, { filesDir: null })).toThrow(/either a file/);
    expect(() => ev.addEvidence(db, sys.id, { title: "x", filePath: "a.pdf" }, { filesDir: null })).toThrow(/only in a client matter/);
    expect(() => ev.addEvidence(db, sys.id, { title: "x", externalRef: "y", evidenceDate: "2026-13" }, { filesDir: null })).toThrow(/YYYY-MM-DD/);
  });
});

describe("the matter's files folder", () => {
  let dir: string;
  let filesDir: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-files-"));
    filesDir = path.join(dir, "matters", "alpha", "files");
    fs.mkdirSync(path.join(filesDir, "policies"), { recursive: true });
    fs.writeFileSync(path.join(filesDir, "policies", "ai-policy.pdf"), "%PDF-1.4 test");
    fs.writeFileSync(path.join(filesDir, ".hidden.txt"), "x");
    fs.writeFileSync(path.join(dir, "outside.pdf"), "outside");
    fs.symlinkSync(path.join(dir, "outside.pdf"), path.join(filesDir, "link-out.pdf"));
    fs.mkdirSync(path.join(dir, "matters", "beta", "files"), { recursive: true });
    fs.writeFileSync(path.join(dir, "matters", "beta", "files", "secret.pdf"), "beta");
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("accepts only regular files under the folder, normalised", () => {
    expect(ev.resolveMatterFile(filesDir, "policies/ai-policy.pdf")).toBe("policies/ai-policy.pdf");
    expect(ev.resolveMatterFile(filesDir, "./policies//ai-policy.pdf")).toBe("policies/ai-policy.pdf");
  });

  it.each([
    ["../outside.pdf", /without ".." segments/],
    ["policies/../../outside.pdf", /without ".." segments/],
    ["../../beta/files/secret.pdf", /without ".." segments/],
    ["..\\..\\beta\\files\\secret.pdf", /without ".." segments/],
    ["/etc/passwd", /relative/],
    ["C:\\Windows\\win.ini", /relative/],
    ["", /relative/],
    ["link-out.pdf", /relative/],
    ["policies", /not a file/],
    ["missing.pdf", /No file "missing.pdf"/],
  ])("rejects %s", (p, msg) => {
    expect(() => ev.resolveMatterFile(filesDir, p)).toThrow(msg);
  });

  it("lists regular files read-only, without hidden files or links", () => {
    expect(ev.listMatterFiles(filesDir).map((f) => f.path)).toEqual(["policies/ai-policy.pdf"]);
    expect(ev.listMatterFiles(null)).toEqual([]);
    expect(ev.listMatterFiles(path.join(dir, "nowhere"))).toEqual([]);
  });

  it("stores an upload under a slug-safe name in uploads/, never overwriting, with size and type limits", () => {
    const bytes = new TextEncoder().encode("%PDF-1.4 upload");
    expect(ev.saveMatterUpload(filesDir, "../../Évidence Report (final).PDF", bytes)).toBe("uploads/evidence-report-final.pdf");
    expect(ev.saveMatterUpload(filesDir, "/etc/Évidence report final.pdf", bytes)).toBe("uploads/evidence-report-final-2.pdf");
    expect(fs.readFileSync(path.join(filesDir, "uploads", "evidence-report-final.pdf"), "utf8")).toBe("%PDF-1.4 upload");
    expect(ev.resolveMatterFile(filesDir, "uploads/evidence-report-final-2.pdf")).toBe("uploads/evidence-report-final-2.pdf");
    expect(() => ev.saveMatterUpload(filesDir, "run.exe", bytes)).toThrow(/Only these file types/);
    expect(() => ev.saveMatterUpload(filesDir, "noext", bytes)).toThrow(/Only these file types/);
    expect(() => ev.saveMatterUpload(filesDir, "empty.pdf", new Uint8Array())).toThrow(/empty/);
    expect(() => ev.saveMatterUpload(filesDir, "big.pdf", new Uint8Array(ev.MAX_UPLOAD_BYTES + 1))).toThrow(/10 MB/);
    expect(fs.existsSync(path.join(dir, "outside-upload.pdf"))).toBe(false);
  });

  it("refuses an uploads folder that is a link out of files/", () => {
    const other = path.join(dir, "matters", "gamma", "files");
    fs.mkdirSync(other, { recursive: true });
    fs.mkdirSync(path.join(dir, "elsewhere"));
    fs.symlinkSync(path.join(dir, "elsewhere"), path.join(other, "uploads"));
    expect(() => ev.saveMatterUpload(other, "a.pdf", new TextEncoder().encode("x"))).toThrow(/not inside/);
    expect(fs.readdirSync(path.join(dir, "elsewhere"))).toEqual([]);
  });
});

describe("remediation plan", () => {
  it("an action created from a gap keeps its links and the finding, and prints", () => {
    const { db, sys } = setup();
    const ob2 = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 26(6)", obligation: "REG-OBLIGATION-2 keep logs", actor: "deployer", controlOwner: "Ops" });
    const gap = c.systemGapView(db, sys.id).gaps.find((g) => g.kind === "no_control" && g.obligationId === ob2.id)!;
    expect(gap.severity).toBe("high");
    const a = rm.createRemediationFromGap(db, sys.id, { kind: "no_control", obligationId: ob2.id, controlId: null });
    expect(a).toMatchObject({ origin: "gap", gapKind: "no_control", obligationId: ob2.id, controlId: null, priority: "high", status: "open", gapMessage: gap.message, title: gap.message });
    expect(rm.actionForGap(rm.listRemediation(db, sys.id), gap)?.id).toBe(a.id);
    expect(() => rm.createRemediationFromGap(db, sys.id, { kind: "no_control", obligationId: ob2.id, controlId: null })).toThrow(/already exists/);
    expect(() => rm.createRemediationFromGap(db, sys.id, { kind: "no_control", obligationId: 99999, controlId: null })).toThrow(/no longer in the gap analysis/);

    expect(rm.updateRemediation(db, sys.id, a.id, { title: a.title, obligationId: String(ob2.id), owner: "REG-OWNER Ops lead", dueDate: "2027-12-02", dueDateBasis: "key date: high-risk obligations apply", priority: "high", status: "in_progress" })).toBe(true);
    const text = documentText(systemReport(db, sys.id)!);
    expect(text).toContain("Remediation plan");
    expect(text).toContain(`[no control] ${gap.message}`);
    expect(text).toContain("Obligation: Art. 26(6)");
    expect(text).toContain("REG-OWNER Ops lead");
    expect(text).toContain("2027-12-02 — key date: high-risk obligations apply");
    expect(text).toContain("In progress");
    // The finding stays in the plan after it is cleared.
    c.addControl(db, sys.id, { description: "log retention", obligationIds: [ob2.id] });
    expect(c.systemGapView(db, sys.id).gaps.some((g) => g.kind === "no_control" && g.obligationId === ob2.id)).toBe(false);
    expect(documentText(systemReport(db, sys.id)!)).toContain(`[no control] ${gap.message}`);
  });

  it("checks links to obligations, controls and risks, and audits every write", () => {
    const { db, sys, ob, ctl } = setup();
    const other = setup();
    expect(() => rm.addRemediation(db, sys.id, { title: "x", obligationId: String(other.ob.id + 1000) })).toThrow(/obligation does not belong/);
    const otherSys = c.createSystem(db, { organizationId: c.listSystems(db).find((x) => x.id === sys.id)!.organizationId, name: "Sibling", businessPurpose: "x", jurisdiction: "EU" });
    const siblingOb = c.addObligation(db, otherSys.id, { sourceId: "", provision: "Art. 4", obligation: "y", actor: "deployer" });
    expect(() => rm.addRemediation(db, sys.id, { title: "x", obligationId: String(siblingOb.id) })).toThrow(/obligation does not belong/);
    const r = ia.addRisk(db, sys.id, risk());
    const a = rm.addRemediation(db, sys.id, { title: "REG-ACTION retrain", obligationId: String(ob.id), controlId: String(ctl.id), riskId: String(r.id), priority: "low" });
    expect(a).toMatchObject({ origin: "user", obligationId: ob.id, controlId: ctl.id, riskId: r.id, priority: "low", gapKind: null });
    expect(rm.updateRemediation(db, sys.id, a.id, { title: "REG-ACTION retrain", obligationId: String(ob.id), controlId: String(ctl.id), riskId: String(r.id), priority: "low" })).toBe(false);
    expect(documentText(systemReport(db, sys.id)!)).toContain("Risk: R1");
    expect(rm.deleteRemediation(db, sys.id, a.id)).toBe(1);
    expect(listAudit(db).filter((x) => x.entity === "remediation").map((x) => x.action)).toEqual(["create", "delete"]);
  });
});

describe("matter isolation", () => {
  let dir: string;
  let store: MatterStore;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-reg-matters-"));
    store = new MatterStore(path.join(dir, "matters"));
  });
  afterAll(() => {
    store.closeAll();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("each matter's registers and files stay in that matter", () => {
    const a = store.create({ slug: "alpha", name: "Alpha (fictional)" });
    const b = store.create({ slug: "beta", name: "Beta (fictional)" });
    fs.writeFileSync(path.join(store.paths("beta").files, "secret.pdf"), "beta only");
    const org = c.createOrganization(a.db, { name: "Alpha Org (fictional)", orgType: "real_client" });
    const sys = c.createSystem(a.db, { organizationId: org.id, name: "Alpha system", businessPurpose: "x", jurisdiction: "EU" });
    const aFiles = store.paths("alpha").files;
    const stored = ev.saveMatterUpload(aFiles, "Board minutes.pdf", new TextEncoder().encode("alpha"));
    ev.addEvidence(a.db, sys.id, { title: "ISO-EVIDENCE minutes", filePath: stored }, { filesDir: aFiles });
    expect(() => ev.addEvidence(a.db, sys.id, { title: "steal", filePath: "../../beta/files/secret.pdf" }, { filesDir: aFiles })).toThrow(/without ".." segments/);
    ia.addRisk(a.db, sys.id, risk({ description: "ISO-RISK" }));
    rm.addRemediation(a.db, sys.id, { title: "ISO-ACTION" });

    const dump = JSON.stringify(store.exportJson("beta"));
    for (const marker of ["ISO-EVIDENCE", "ISO-RISK", "ISO-ACTION"]) expect(dump).not.toContain(marker);
    expect(ev.listMatterFiles(store.paths("beta").files).map((f) => f.path)).toEqual(["secret.pdf"]);
    expect(ev.listMatterFiles(aFiles).map((f) => f.path)).toEqual(["uploads/board-minutes.pdf"]);
    const own = JSON.stringify(store.exportJson("alpha"));
    for (const marker of ["ISO-EVIDENCE", "ISO-RISK", "ISO-ACTION"]) expect(own).toContain(marker);
    expect(b.db.$client.prepare("select count(*) as n from evidence_items").get()).toEqual({ n: 0 });
  });
});
