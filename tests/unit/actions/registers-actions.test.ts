import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { formData, submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import {
  addEvidenceAction,
  addRemediationAction,
  addRiskAction,
  applyTemplateAction,
  createRemediationFromGapAction,
  deleteEvidenceAction,
  updateRemediationAction,
  updateRiskAction,
  uploadEvidenceFileAction,
} from "@/app/actions/registers";
import { getDb } from "@/lib/db";
import { getMatterStore } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import * as ev from "@/lib/services/evidence";
import * as ia from "@/lib/services/impact";
import * as rm from "@/lib/services/remediation";
import { documentText } from "@/lib/reports/document";
import { systemReport } from "@/lib/reports/compliance-report";

withTempData();

/** The seeded fictional case in the study workspace. */
const SYSTEM = 1;

/** The fields the "Add a risk" / "Edit" risk form sends (components/compliance/RegisterViews.tsx, RiskFields); ticked controls repeat `controlIds`. */
const riskForm = (ws: string, systemId: number, over: Record<string, string | string[]> = {}) => ({
  ws,
  systemId: String(systemId),
  category: "discrimination",
  affectedPersons: "Applicants",
  description: "ACTION-RISK approval rates differ by postcode proxy",
  likelihood: "4",
  severity: "5",
  owner: "Model owner",
  residualLikelihood: "",
  residualSeverity: "",
  status: "open",
  ...over,
});

/** The fields of the evidence form (EvidenceFields); in a matter, `filePath` is the select of the files listing. */
const evidenceForm = (ws: string, systemId: number, over: Record<string, string | string[]> = {}) => ({
  ws,
  systemId: String(systemId),
  kind: "log",
  title: "ACTION-EVIDENCE monitoring log",
  filePath: "",
  externalRef: "",
  evidenceDate: "2026-11-01",
  provider: "Ops team",
  description: "",
  ...over,
});

/** The fields of the remediation form (RemediationFields); the selects send "" for none. */
const remediationForm = (ws: string, systemId: number, over: Record<string, string> = {}) => ({
  ws,
  systemId: String(systemId),
  title: "ACTION-REMEDIATION document the monitoring procedure",
  description: "",
  obligationId: "",
  controlId: "",
  riskId: "",
  owner: "Compliance lead",
  dueDate: "2027-06-30",
  dueDateBasis: "internal deadline",
  priority: "medium",
  status: "open",
  ...over,
});

describe("risk register forms", () => {
  it("adds a scored risk linked to a ticked control, then edits it", async () => {
    const ctl = c.listControlsInScope(getDb(), SYSTEM)[0];
    const out = await submit(addRiskAction, riskForm("study", SYSTEM, { controlIds: [String(ctl.id)] }));
    expect(out).toEqual({ kind: "result", result: { ok: true, message: "Risk added to the register, linked to 1 control(s)." } });
    const row = ia.listRisks(getDb(), SYSTEM).find((r) => r.description.startsWith("ACTION-RISK"))!;
    expect(row).toMatchObject({ likelihood: 4, severity: 5, residualLikelihood: null, controlIds: [ctl.id], status: "open", origin: "user" });

    const same = await submit(updateRiskAction, { ...riskForm("study", SYSTEM, { controlIds: [String(ctl.id)] }), id: String(row.id) });
    expect(same).toEqual({ kind: "result", result: { ok: true, message: "No changes to save." } });
    const edited = await submit(updateRiskAction, { ...riskForm("study", SYSTEM, { residualLikelihood: "2", residualSeverity: "5", status: "treated" }), id: String(row.id) });
    expect(edited).toEqual({ kind: "result", result: { ok: true, message: "Risk saved." } });
    expect(ia.getRisk(getDb(), SYSTEM, row.id)).toMatchObject({ residualLikelihood: 2, residualSeverity: 5, status: "treated", controlIds: [] });
  });

  it("refuses a half-scored risk with a message and writes nothing", async () => {
    const before = ia.listRisks(getDb(), SYSTEM).length;
    const out = await submit(addRiskAction, riskForm("study", SYSTEM, { severity: "" }));
    expect(out.kind === "result" && out.result).toMatchObject({ ok: false, message: expect.stringMatching(/both likelihood and severity/) });
    expect(ia.listRisks(getDb(), SYSTEM)).toHaveLength(before);
  });

  it("applies a template from the template select", async () => {
    const t = ia.IA_TEMPLATES.find((x) => x.key === "credit-eligibility")!;
    const out = await submit(applyTemplateAction, { ws: "study", systemId: String(SYSTEM), templateKey: "credit-eligibility" });
    expect(out).toEqual({ kind: "result", result: { ok: true, message: `Added ${t.risks.length} draft risk row(s) from the "${t.label}" template, unscored. Review, rewrite and score each one.` } });
    const again = await submit(applyTemplateAction, { ws: "study", systemId: String(SYSTEM), templateKey: "credit-eligibility" });
    expect(again).toEqual({ kind: "result", result: { ok: true, message: `Nothing added: every row of the "${t.label}" template is already in the register.` } });
  });
});

describe("evidence and remediation forms in a matter", () => {
  it("uploads a file, links it as evidence to a control, clears \"no evidence\", and prints everything", async () => {
    const store = getMatterStore();
    const { db } = store.create({ slug: "registers-action-test", name: "Registers action test (fictional)" });
    const org = c.createOrganization(db, { name: "Fictional Registers Org", orgType: "fictional" });
    const sys = c.createSystem(db, { organizationId: org.id, name: "Fictional scoring", businessPurpose: "p", jurisdiction: "EU" });
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 26(5)", obligation: "monitor operation", actor: "deployer", controlOwner: "Ops" });
    const ctl = c.addControl(db, sys.id, { description: "ACTION-CONTROL monitoring", obligationIds: [ob.id], status: "implemented", testingMethod: "sample" });
    const ws = "registers-action-test";
    const gap = c.systemGapView(db, sys.id).gaps.find((g) => g.kind === "no_evidence")!;
    expect(gap).toBeTruthy();

    // Remediation from the finding (the hidden fields of GapRemediation).
    const created = await submit(createRemediationFromGapAction, { ws, systemId: String(sys.id), gapKind: gap.kind, obligationId: String(gap.obligationId ?? ""), controlId: String(gap.controlId ?? "") });
    expect(created).toEqual({ kind: "result", result: { ok: true, message: "Remediation action created (priority high); set its owner and due date in the Remediation plan." } });

    // The upload form: a real multipart File under the field name "file".
    const fd = formData({ ws, systemId: String(sys.id) });
    fd.append("file", new File([new TextEncoder().encode("%PDF-1.4 log")], "Monitoring Log (Q3).pdf", { type: "application/pdf" }));
    expect(await uploadEvidenceFileAction(null, fd)).toEqual({ ok: true, message: "Uploaded as files/uploads/monitoring-log-q3.pdf. Add it to the evidence register below." });
    expect(fs.existsSync(path.join(store.paths(ws).files, "uploads", "monitoring-log-q3.pdf"))).toBe(true);
    const bad = formData({ ws, systemId: String(sys.id) });
    bad.append("file", new File(["MZ"], "tool.exe"));
    expect((await uploadEvidenceFileAction(null, bad)).ok).toBe(false);

    // A traversal path in the file field is refused.
    const escape = await submit(addEvidenceAction, evidenceForm(ws, sys.id, { filePath: "../../study/files/x.pdf" }));
    expect(escape.kind === "result" && escape.result.ok).toBe(false);

    const added = await submit(addEvidenceAction, evidenceForm(ws, sys.id, { filePath: "uploads/monitoring-log-q3.pdf", controlIds: [String(ctl.id)] }));
    expect(added).toEqual({ kind: "result", result: { ok: true, message: "Evidence item added, supporting 1 control(s)." } });
    const item = ev.listEvidence(db, sys.id)[0];
    expect(item).toMatchObject({ locationType: "file", location: "uploads/monitoring-log-q3.pdf", evidenceDate: "2026-11-01", controlIds: [ctl.id] });
    expect(c.systemGapView(db, sys.id).gaps.some((g) => g.kind === "no_evidence")).toBe(false);

    // The action keeps the finding after the evidence cleared it, and is edited in the plan.
    const action = rm.listRemediation(db, sys.id)[0];
    expect(action).toMatchObject({ origin: "gap", gapKind: "no_evidence", obligationId: ob.id, gapMessage: gap.message });
    const saved = await submit(updateRemediationAction, { ...remediationForm(ws, sys.id, { title: action.title, obligationId: String(action.obligationId ?? ""), priority: action.priority, owner: "ACTION-OWNER" }), id: String(action.id) });
    expect(saved).toEqual({ kind: "result", result: { ok: true, message: "Remediation action saved." } });
    expect(await submit(addRemediationAction, remediationForm(ws, sys.id, { controlId: String(ctl.id) }))).toEqual({ kind: "result", result: { ok: true, message: "Remediation action added." } });
    const risk = await submit(addRiskAction, riskForm(ws, sys.id));
    expect(risk.kind === "result" && risk.result.ok).toBe(true);

    const text = documentText(systemReport(db, sys.id)!);
    for (const marker of [`[no evidence] ${gap.message}`, "ACTION-RISK", "ACTION-EVIDENCE monitoring log", "files/uploads/monitoring-log-q3.pdf", "ACTION-REMEDIATION", "ACTION-OWNER", "20 (very high; L4 × S5)"]) expect(text).toContain(marker);

    // Nothing reached the study database.
    expect(JSON.stringify(ev.listEvidence(getDb(), SYSTEM))).not.toContain("ACTION-EVIDENCE");

    // A closed matter refuses register writes.
    store.setStatus(ws, "closed");
    const closed = await submit(deleteEvidenceAction, { ws, systemId: String(sys.id), id: String(item.id) });
    expect(closed.kind === "result" && closed.result).toMatchObject({ ok: false, message: expect.stringMatching(/closed/) });
    expect(ev.listEvidence(store.db(ws), sys.id)).toHaveLength(1);
  });

  it("the study workspace accepts external references only, and refuses uploads", async () => {
    const ext = await submit(addEvidenceAction, evidenceForm("study", SYSTEM, { externalRef: "DMS-STUDY-1" }));
    expect(ext).toEqual({ kind: "result", result: { ok: true, message: "Evidence item added (not yet linked to a control)." } });
    const file = await submit(addEvidenceAction, evidenceForm("study", SYSTEM, { filePath: "a.pdf" }));
    expect(file.kind === "result" && file.result.message).toMatch(/only in a client matter/);
    const fd = formData({ ws: "study", systemId: String(SYSTEM) });
    fd.append("file", new File(["x"], "a.pdf"));
    expect(await uploadEvidenceFileAction(null, fd)).toEqual({ ok: false, message: "Files can be uploaded only into a client matter (it has its own files folder)." });
  });
});
