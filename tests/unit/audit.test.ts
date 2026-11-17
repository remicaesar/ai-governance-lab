import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/open";
import { changedFields, listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import * as c from "@/lib/services/compliance";
import { listSources } from "@/lib/services/library";
import { listProvisionChecks } from "@/lib/services/provisions";
import { MatterStore } from "@/lib/services/matters";
import { documentText } from "@/lib/reports/document";
import { engagementReport, systemReport } from "@/lib/reports/compliance-report";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { memoryDb } from "./helpers";

// All organisations, systems and people below are fictional.
let dir: string;
let store: MatterStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-audit-"));
  store = new MatterStore(dir);
});
afterEach(() => {
  store.closeAll();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The full field set the obligation edit form sends, from a stored row. */
const obligationFields = (o: c.ObligationRow) => ({
  sourceId: o.sourceId ?? "",
  provision: o.provision,
  obligation: o.obligation,
  actor: o.actor,
  applicabilityRationale: o.applicabilityRationale,
  requiredControls: o.requiredControls,
  evidence: o.evidence,
  controlOwner: o.controlOwner,
  implementationStatus: o.implementationStatus as never,
  deadline: o.deadline ?? "",
  verificationStatus: o.verificationStatus as never,
  openQuestion: o.openQuestion,
});

const controlFields = (x: c.LinkedControl) => ({
  obligationIds: x.obligationIds,
  description: x.description,
  purpose: x.purpose,
  owner: x.owner,
  testingMethod: x.testingMethod,
  evidence: x.evidence,
  reviewDate: x.reviewDate ?? "",
  status: x.status as never,
});

/** A matter with one organisation and one system, prepared by a named (fictional) analyst. */
function matterWithSystem(slug: string, preparedBy = "Fictional Analyst") {
  const { db } = store.create({ slug, name: `${slug} review`, preparedBy });
  const org = c.createOrganization(db, { name: "Northwind Lending (fictional)", orgType: "real_client" });
  const sys = c.createSystem(db, { organizationId: org.id, name: "Loan triage model", businessPurpose: "Ranks applications", jurisdiction: "EU" });
  return { db, org, sys };
}

const auditRowsFor = (db: DB, entity: string, id: number) => listAudit(db).filter((r) => r.entity === entity && r.entityId === id);

describe("editing obligations", () => {
  it("editing an obligation to VERIFIED stores UNVERIFIED unless its source and cited provision are VERIFIED", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.listObligations(db, sys.id)[0];
    const unverified = listSources(db).find((x) => x.verificationStatus === "UNVERIFIED")!;
    const verified = listSources(db).find((x) => x.verificationStatus === "VERIFIED" && listProvisionChecks(db, x.id).some((p) => p.status === "VERIFIED"))!;
    const checked = listProvisionChecks(db, verified.id).find((p) => p.status === "VERIFIED")!.provision;

    const r1 = c.updateObligation(db, sys.id, ob.id, { ...obligationFields(ob), sourceId: unverified.id, verificationStatus: "VERIFIED" });
    expect(r1.row.verificationStatus).toBe("UNVERIFIED");
    expect(c.getObligation(db, sys.id, ob.id)!.verificationStatus).toBe("UNVERIFIED");

    const r2 = c.updateObligation(db, sys.id, ob.id, { ...obligationFields(ob), sourceId: verified.id, provision: checked, verificationStatus: "VERIFIED" });
    expect(r2.row.verificationStatus).toBe("VERIFIED");

    // The edit re-applies the provision-level cap: a VERIFIED source does not cover a provision it has no check for.
    const r2b = c.updateObligation(db, sys.id, ob.id, { ...obligationFields(ob), sourceId: verified.id, provision: "Art. 9999", verificationStatus: "VERIFIED" });
    expect(r2b.row.verificationStatus).toBe("UNVERIFIED");

    const r3 = c.updateObligation(db, sys.id, ob.id, { ...obligationFields(ob), sourceId: "", verificationStatus: "VERIFIED" });
    expect(r3.row.verificationStatus).toBe("UNVERIFIED");
  });

  it("edits every field and refuses an obligation of another system", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.listObligations(db, sys.id)[0];
    const next = { ...obligationFields(ob), provision: "Art. 26(5)", obligation: "EDITED-OBLIGATION monitor operation", actor: "deployer", applicabilityRationale: "R", requiredControls: "RC", evidence: "E", controlOwner: "Risk team", implementationStatus: "in_progress" as never, deadline: "2027-12-02", openQuestion: "Q" };
    expect(c.updateObligation(db, sys.id, ob.id, next).changed).toBe(true);
    expect(c.getObligation(db, sys.id, ob.id)).toMatchObject({ provision: "Art. 26(5)", obligation: "EDITED-OBLIGATION monitor operation", controlOwner: "Risk team", implementationStatus: "in_progress", deadline: "2027-12-02", openQuestion: "Q" });
    const other = c.createSystem(db, { organizationId: sys.organizationId, name: "Other", businessPurpose: "p", jurisdiction: "EU" });
    expect(() => c.updateObligation(db, other.id, ob.id, next)).toThrow(/Unknown obligation/);
  });
});

describe("soft delete and restore", () => {
  it("a soft-deleted obligation leaves the gap analysis and the report, stays in the audit trail, and restore returns it", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 50(1)", actor: "provider", obligation: "DELETE-ME-MARKER inform people they interact with an AI system" });
    const gapText = () => c.gapAnalysis(c.listObligations(db, sys.id), c.listControls(db, sys.id)).map((g) => g.message).join("\n");
    const reportText = () => documentText(systemReport(db, sys.id)!);
    expect(gapText()).toContain("DELETE-ME-MARKER");
    expect(reportText()).toContain("DELETE-ME-MARKER");

    c.softDeleteRecord(db, "obligation", ob.id, "Recorded against the wrong system");
    expect(c.listObligations(db, sys.id).map((o) => o.id)).not.toContain(ob.id);
    expect(gapText()).not.toContain("DELETE-ME-MARKER");
    expect(reportText()).not.toContain("DELETE-ME-MARKER");
    expect(auditRowsFor(db, "obligation", ob.id).map((r) => r.action)).toEqual(["create", "delete"]);
    expect(c.listDeletedRecords(db)).toEqual([expect.objectContaining({ entity: "obligation", id: ob.id, deletedReason: "Recorded against the wrong system", hiddenBy: null })]);
    expect(() => c.softDeleteRecord(db, "obligation", ob.id)).toThrow(/already deleted/);

    c.restoreRecord(db, "obligation", ob.id);
    expect(gapText()).toContain("DELETE-ME-MARKER");
    expect(reportText()).toContain("DELETE-ME-MARKER");
    expect(c.listDeletedRecords(db)).toEqual([]);
    expect(auditRowsFor(db, "obligation", ob.id).map((r) => r.action)).toEqual(["create", "delete", "restore"]);
    expect(() => c.restoreRecord(db, "obligation", ob.id)).toThrow(/not deleted/);
  });

  it("a deleted control leaves the report; a control linked to a deleted obligation counts as unlinked", () => {
    const { db, sys } = matterWithSystem("control-delete");
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 14(1)", actor: "provider", obligation: "Design for human oversight" });
    const ctl = c.addControl(db, sys.id, { obligationIds: [ob.id], description: "CONTROL-GONE-MARKER override workflow", testingMethod: "t" });
    expect(documentText(systemReport(db, sys.id)!)).toContain("CONTROL-GONE-MARKER");

    c.softDeleteRecord(db, "control", ctl.id);
    expect(documentText(systemReport(db, sys.id)!)).not.toContain("CONTROL-GONE-MARKER");
    expect(c.gapAnalysis(c.listObligations(db, sys.id), c.listControls(db, sys.id)).some((g) => g.controlId === ctl.id)).toBe(false);

    c.restoreRecord(db, "control", ctl.id);
    c.softDeleteRecord(db, "obligation", ob.id);
    const gaps = c.gapAnalysis(c.listObligations(db, sys.id), c.listControls(db, sys.id));
    expect(gaps).toContainEqual(expect.objectContaining({ kind: "orphan_control", controlId: ctl.id, message: "Control linked only to deleted obligations: CONTROL-GONE-MARKER override workflow" }));
    const text = documentText(systemReport(db, sys.id)!);
    expect(text).toContain("1 deleted obligation(s)");
    expect(text).not.toContain("Design for human oversight");
  });

  it("deleting an organisation hides its systems from lists, reports and the plugin export; restore brings them back", () => {
    const { db, org, sys } = matterWithSystem("org-delete");
    const keep = c.createOrganization(db, { name: "Southwind Insurance (fictional)", orgType: "real_client" });
    const other = c.createSystem(db, { organizationId: keep.id, name: "Claims assistant", businessPurpose: "p", jurisdiction: "EU" });
    c.addDependency(db, other.id, sys.id, "DEPENDENCY-MARKER calls the triage model");
    expect(documentText(systemReport(db, other.id)!)).toContain("DEPENDENCY-MARKER");

    c.softDeleteRecord(db, "organization", org.id, "Opened in error");
    expect(c.listOrganizations(db).map((o) => o.id)).toEqual([keep.id]);
    expect(c.listSystems(db).map((x) => x.id)).toEqual([other.id]);
    expect(c.getSystem(db, sys.id)).toBeNull();
    expect(c.getSystem(db, sys.id, { includeDeleted: true })?.id).toBe(sys.id);
    expect(systemReport(db, sys.id)).toBeNull();
    expect(engagementReport(db, org.id)).toBeNull();
    expect(c.exportPluginInventory(db)).not.toContain("Loan triage model");
    expect(documentText(systemReport(db, other.id)!)).not.toContain("DEPENDENCY-MARKER");
    expect(c.listDeletedRecords(db)).toEqual([expect.objectContaining({ entity: "organization", id: org.id, context: "1 system(s) hidden with it" })]);
    // Records of a hidden system cannot be written to.
    expect(() => c.addObligation(db, sys.id, { sourceId: "", provision: "x", actor: "y", obligation: "z" })).toThrow(/Unknown system/);

    c.restoreRecord(db, "organization", org.id);
    expect(c.listSystems(db).map((x) => x.id)).toEqual([sys.id, other.id]);
    expect(c.exportPluginInventory(db)).toContain("Loan triage model");
    expect(documentText(systemReport(db, other.id)!)).toContain("DEPENDENCY-MARKER");
  });

  it("a record restored while its system is deleted stays hidden until the system is restored", () => {
    const { db, sys } = matterWithSystem("nested-restore");
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 13", actor: "provider", obligation: "Transparency to deployers" });
    c.softDeleteRecord(db, "obligation", ob.id);
    c.softDeleteRecord(db, "system", sys.id);
    expect(c.listDeletedRecords(db).find((r) => r.entity === "obligation")?.hiddenBy).toBe('system "Loan triage model"');
    c.restoreRecord(db, "obligation", ob.id);
    expect(c.isRecordVisible(db, "obligation", ob.id)).toBe(false);
    c.restoreRecord(db, "system", sys.id);
    expect(c.isRecordVisible(db, "obligation", ob.id)).toBe(true);
    expect(c.listObligations(db, sys.id).map((o) => o.id)).toEqual([ob.id]);
  });
});

describe("audit trail", () => {
  it("writes one audit row per change, with the right before and after, and none for a save that changes nothing", () => {
    const { db, org, sys } = matterWithSystem("one-row-per-change");
    expect(listAudit(db).map((r) => `${r.entity}:${r.action}`)).toEqual(["organization:create", "system:create"]);
    expect(listAudit(db).every((r) => r.actor === "Fictional Analyst")).toBe(true);

    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 9", actor: "provider", obligation: "Before text" });
    let n = listAudit(db).length;
    c.updateObligation(db, sys.id, ob.id, { ...obligationFields(ob), obligation: "After text", openQuestion: "Is Annex III point 5(b) engaged?" });
    const rows = listAudit(db).slice(n);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity: "obligation", entityId: ob.id, action: "update", actor: "Fictional Analyst" });
    expect(rows[0].before).toMatchObject({ obligation: "Before text", openQuestion: "" });
    expect(rows[0].after).toMatchObject({ obligation: "After text", openQuestion: "Is Annex III point 5(b) engaged?" });
    expect(changedFields(rows[0].before, rows[0].after)).toEqual(["obligation", "openQuestion"]);

    // Saving the same values again is not a change.
    n = listAudit(db).length;
    const same = c.getObligation(db, sys.id, ob.id)!;
    expect(c.updateObligation(db, sys.id, ob.id, obligationFields(same)).changed).toBe(false);
    expect(c.updateObligationStatus(db, ob.id, same.implementationStatus)).toBe(false);
    expect(c.updateSystem(db, sys.id, { ...sys } as never)).toBe(false);
    expect(listAudit(db)).toHaveLength(n);

    // Each kind of change: exactly one row.
    const count = () => listAudit(db).length;
    const step = (fn: () => unknown) => {
      const before = count();
      fn();
      expect(count() - before).toBe(1);
      return listAudit(db).at(-1)!;
    };
    expect(step(() => c.updateObligationStatus(db, ob.id, "implemented"))).toMatchObject({ action: "update", before: { implementationStatus: "not_started" }, after: { implementationStatus: "implemented" } });
    const ctl = c.addControl(db, sys.id, { obligationIds: [ob.id], description: "Risk register review" });
    const ctlRow = step(() => c.updateControl(db, sys.id, ctl.id, { ...controlFields(ctl), owner: "Model risk", purpose: "Keep the register current", reviewDate: "2027-03-01", status: "implemented" }));
    expect(changedFields(ctlRow.before, ctlRow.after)).toEqual(["purpose", "owner", "reviewDate", "status"]);
    expect(step(() => c.updateOrganization(db, org.id, { name: "Northwind Lending Ltd (fictional)", orgType: "real_client" }))).toMatchObject({ entity: "organization", before: { name: "Northwind Lending (fictional)" }, after: { name: "Northwind Lending Ltd (fictional)" } });
    expect(step(() => c.updateSystem(db, sys.id, { ...sys, humanOversight: "Analyst reviews every decline" } as never))).toMatchObject({ entity: "system", action: "update", after: { humanOversight: "Analyst reviews every decline" } });
    const comp = c.addComponent(db, sys.id, { name: "Scoring model v2" });
    expect(step(() => c.deleteComponent(db, sys.id, comp.id))).toMatchObject({ entity: "component", action: "delete", before: { name: "Scoring model v2" }, after: null });
    expect(step(() => c.saveImpactAssessment(db, sys.id, { mitigations: "Human review", reviewStatus: "draft", reviewer: "" }))).toMatchObject({ entity: "impact_assessment", action: "create" });
    expect(step(() => c.softDeleteRecord(db, "control", ctl.id, "Duplicate"))).toMatchObject({ entity: "control", action: "delete", before: { deletedAt: null }, after: { deletedReason: "Duplicate" } });
    expect(step(() => c.restoreRecord(db, "control", ctl.id))).toMatchObject({ action: "restore", after: { deletedAt: null, deletedReason: "" } });
  });

  it("audit rows live only in the file of the workspace that changed: the matter's own file, never the study database", () => {
    const study = memoryDb();
    expect(listAudit(study)).toEqual([]);
    const { db } = matterWithSystem("alpha-trail");
    const beta = store.create({ slug: "beta-trail", name: "Beta" }).db;
    expect(listAudit(db).length).toBeGreaterThan(0);
    expect(listAudit(study)).toEqual([]);
    expect(listAudit(beta)).toEqual([]);
    expect(fullBackup(db).data.auditLog.length).toBe(listAudit(db).length);
    expect(JSON.stringify(store.exportJson("alpha-trail"))).toContain("Fictional Analyst");
    // The study database records its own changes, with "owner" as the actor.
    const sys = c.getExampleSystem(study, "fintech-credit-scoring")!;
    c.softDeleteRecord(study, "system", sys.id);
    expect(listAudit(study)).toEqual([expect.objectContaining({ entity: "system", action: "delete", actor: "owner" })]);
  });

  it("a matter without a 'prepared by' name records 'owner'", () => {
    const { db } = matterWithSystem("no-preparer", "");
    expect(listAudit(db).every((r) => r.actor === "owner")).toBe(true);
  });
});

describe("organisation edits", () => {
  it("the study database keeps edited organisations fictional; a matter keeps the chosen type", () => {
    const study = memoryDb();
    const org = c.listOrganizations(study)[0];
    expect(c.updateOrganization(study, org.id, { name: org.name, jurisdiction: org.jurisdiction, sector: org.sector, description: "EDITED", orgType: "real_client" })).toBe(true);
    expect(c.getOrganization(study, org.id)).toMatchObject({ orgType: "fictional", description: "EDITED" });
    const { db, org: client } = matterWithSystem("org-edit");
    c.updateOrganization(db, client.id, { name: client.name, orgType: "own_company" });
    expect(c.getOrganization(db, client.id)?.orgType).toBe("own_company");
    expect(() => c.updateOrganization(db, 9999, { name: "x" })).toThrow(/Unknown organisation/);
  });
});

describe("Change log annex", () => {
  it("is absent by default; when requested it lists each change in full, deleted records included", () => {
    const { db, org, sys } = matterWithSystem("changelog");
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 72", actor: "provider", obligation: "OLD-WORDING post-market monitoring" });
    c.updateObligation(db, sys.id, ob.id, { ...obligationFields(ob), obligation: "NEW-WORDING post-market monitoring plan" });
    const ctl = c.addControl(db, sys.id, { obligationIds: [ob.id], description: "Monitoring dashboard" });
    c.softDeleteRecord(db, "control", ctl.id, "REASON-MARKER superseded by the quarterly review");

    const plain = renderMarkdown(systemReport(db, sys.id)!);
    expect(plain).not.toContain("Change log");
    expect(plain).not.toContain("REASON-MARKER");

    const md = renderMarkdown(systemReport(db, sys.id, { changeLog: true })!);
    expect(md).toContain("## Annex — Change log");
    expect(md).toContain("obligation: OLD-WORDING post-market monitoring → NEW-WORDING post-market monitoring plan");
    expect(md).toContain("Deleted — reason: REASON-MARKER superseded by the quarterly review.");
    expect(md).toContain("Fictional Analyst");
    expect(md).toContain("Control #");
    expect(md).not.toContain("Organisation #"); // organisation changes belong to the engagement report

    const eng = documentText(engagementReport(db, org.id, { changeLog: true })!);
    expect(eng).toContain("Annex B — Change log");
    expect(eng).toContain(`Organisation #${org.id} (Northwind Lending (fictional))`);
    expect(eng).toContain("REASON-MARKER");
    expect(documentText(engagementReport(db, org.id)!)).not.toContain("Change log");
  });
});
