import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { migrateDatabase, migrationsFolder, type DB } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { auditForSystem, listAudit } from "@/lib/services/audit";
import { documentText } from "@/lib/reports/document";
import { engagementReport, systemReport } from "@/lib/reports/compliance-report";
import { memoryDb } from "./helpers";

/** A fictional organisation with two systems in the study database. */
function orgWithTwoSystems(db: DB) {
  const org = c.createOrganization(db, { name: "Fictional Holdings", jurisdiction: "EU" });
  const a = c.createSystem(db, { organizationId: org.id, name: "Alpha assistant", businessPurpose: "Drafts replies", jurisdiction: "EU" });
  const b = c.createSystem(db, { organizationId: org.id, name: "Beta ranker", businessPurpose: "Ranks tickets", jurisdiction: "EU" });
  return { org, a, b };
}

const ob = (provision: string, over: Partial<Parameters<typeof c.addObligation>[2]> = {}) => ({ sourceId: "", provision, actor: "deployer", obligation: `Obligation under ${provision}`, controlOwner: "Compliance", ...over });

const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("many-to-many controls", () => {
  it("one control linked to 3 obligations clears 'no control' for all 3", () => {
    const db = memoryDb();
    const { a } = orgWithTwoSystems(db);
    const ids = ["Art. 13", "Art. 14(1)", "Art. 26(5)"].map((p) => c.addObligation(db, a.id, ob(p)).id);
    const noControl = () => c.systemGapView(db, a.id).gaps.filter((g) => g.kind === "no_control").map((g) => g.obligationId);
    expect(noControl().sort()).toEqual([...ids].sort());

    const ctl = c.addControl(db, a.id, { obligationIds: ids, description: "Oversight playbook", status: "implemented", testingMethod: "Quarterly review", evidence: "Playbook v1" });
    expect(ctl.obligationIds).toEqual([...ids].sort((x, y) => x - y));
    expect(noControl()).toEqual([]);
    // Exactly one control row, three links.
    expect(db.select().from(schema.controlObligations).all().filter((l) => l.controlId === ctl.id)).toHaveLength(3);
  });

  it("a system's control may address its own and organisation-level obligations only; an organisation-level control any of the organisation's", () => {
    const db = memoryDb();
    const { org, a, b } = orgWithTwoSystems(db);
    const own = c.addObligation(db, a.id, ob("Art. 50(1)"));
    const other = c.addObligation(db, b.id, ob("Art. 26(6)"));
    const orgWide = c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4"));
    expect(() => c.addControl(db, a.id, { obligationIds: [other.id], description: "x" })).toThrow(/another system or organisation/);
    expect(c.addControl(db, a.id, { obligationIds: [own.id, orgWide.id], description: "System control" }).obligationIds).toEqual([own.id, orgWide.id]);
    const orgCtl = c.addControl(db, { organizationId: org.id }, { obligationIds: [own.id, other.id, orgWide.id], description: "Organisation control" });
    expect(orgCtl.systemId).toBeNull();
    expect(orgCtl.obligationIds).toEqual([own.id, other.id, orgWide.id]);
    // Never across organisations.
    const stranger = c.createOrganization(db, { name: "Other fictional org" });
    expect(() => c.addControl(db, { organizationId: stranger.id }, { obligationIds: [own.id], description: "x" })).toThrow(/another system or organisation/);
  });

  it("editing a control's links is audited with the links before and after, and a link to a deleted obligation is kept until unticked", () => {
    const db = memoryDb();
    const { a } = orgWithTwoSystems(db);
    const o1 = c.addObligation(db, a.id, ob("Art. 9"));
    const o2 = c.addObligation(db, a.id, ob("Art. 10"));
    const ctl = c.addControl(db, a.id, { obligationIds: [o1.id], description: "Risk register" });
    expect(c.updateControl(db, a.id, ctl.id, { obligationIds: [o1.id, o2.id], description: "Risk register" })).toBe(true);
    const row = listAudit(db).at(-1)!;
    expect(row).toMatchObject({ entity: "control", action: "update", before: { obligationIds: [o1.id] }, after: { obligationIds: [o1.id, o2.id] } });
    expect(c.updateControl(db, a.id, ctl.id, { obligationIds: [o2.id, o1.id], description: "Risk register" })).toBe(false);

    c.softDeleteRecord(db, "obligation", o2.id);
    const now = c.getControl(db, a.id, ctl.id)!;
    expect(now.obligationIds).toEqual([o1.id]);
    expect(now.deletedObligationIds).toEqual([o2.id]);
    // Saving the form as shown (the deleted link still ticked) changes nothing; restoring the obligation brings the link back.
    expect(c.updateControl(db, a.id, ctl.id, { obligationIds: [o1.id, o2.id], description: "Risk register" })).toBe(false);
    c.restoreRecord(db, "obligation", o2.id);
    expect(c.getControl(db, a.id, ctl.id)!.obligationIds).toEqual([o1.id, o2.id]);
  });
});

describe("organisation-level obligations", () => {
  it("apply to every system of the organisation, read from each system's applicable list", () => {
    const db = memoryDb();
    const { org, a, b } = orgWithTwoSystems(db);
    const orgWide = c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4"));
    expect(orgWide).toMatchObject({ organizationId: org.id, systemId: null });
    for (const sys of [a, b]) {
      expect(c.listObligations(db, sys.id)).toEqual([]);
      expect(c.listApplicableObligations(db, sys.id).map((o) => o.id)).toEqual([orgWide.id]);
      expect(c.systemGapView(db, sys.id).gaps.filter((g) => g.kind === "no_control").map((g) => g.obligationId)).toEqual([orgWide.id]);
    }
    // A system's own control covers the organisation-level duty for that system only.
    c.addControl(db, a.id, { obligationIds: [orgWide.id], description: "Alpha team training", status: "implemented", testingMethod: "Attendance", evidence: "Register" });
    expect(c.systemGapView(db, a.id).gaps.some((g) => g.kind === "no_control")).toBe(false);
    expect(c.systemGapView(db, b.id).gaps.some((g) => g.kind === "no_control")).toBe(true);
    // An organisation-level control covers it for every system.
    c.addControl(db, { organizationId: org.id }, { obligationIds: [orgWide.id], description: "Company-wide literacy programme", status: "tested", testingMethod: "Quiz", evidence: "Results" });
    expect(c.systemGapView(db, b.id).gaps.some((g) => g.kind === "no_control")).toBe(false);
  });

  it("an organisation-level obligation is read-only from a system: the system scope cannot edit it", () => {
    const db = memoryDb();
    const { org, a } = orgWithTwoSystems(db);
    const orgWide = c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4"));
    expect(c.getObligation(db, a.id, orgWide.id)).toBeNull();
    expect(() => c.updateObligation(db, a.id, orgWide.id, ob("AI Act Art. 4", { obligation: "changed" }))).toThrow(/Unknown obligation/);
    expect(c.updateObligation(db, { organizationId: org.id }, orgWide.id, ob("AI Act Art. 4", { obligation: "changed" })).changed).toBe(true);
  });

  it("is deleted, listed and restored with its organisation as context, and hidden while the organisation is deleted", () => {
    const db = memoryDb();
    const { org, a } = orgWithTwoSystems(db);
    const orgWide = c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4"));
    c.softDeleteRecord(db, "obligation", orgWide.id, "Recorded twice");
    expect(c.listApplicableObligations(db, a.id)).toEqual([]);
    expect(c.listDeletedRecords(db).find((r) => r.entity === "obligation" && r.id === orgWide.id)).toMatchObject({ context: "Fictional Holdings (organisation-level)", hiddenBy: null });
    c.restoreRecord(db, "obligation", orgWide.id);
    c.softDeleteRecord(db, "organization", org.id);
    expect(c.isRecordVisible(db, "obligation", orgWide.id)).toBe(false);
    c.restoreRecord(db, "organization", org.id);
    expect(c.isRecordVisible(db, "obligation", orgWide.id)).toBe(true);
  });

  it("its changes are in each system's change log", () => {
    const db = memoryDb();
    const { org, a } = orgWithTwoSystems(db);
    const orgWide = c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4"));
    expect(auditForSystem(db, a.id).some((r) => r.entityId === orgWide.id)).toBe(false);
    expect(auditForSystem(db, a.id, org.id).some((r) => r.entity === "obligation" && r.entityId === orgWide.id)).toBe(true);
  });

  it("appears in every system report, and once under the engagement report's cross-cutting obligations", () => {
    const db = memoryDb();
    const { org, a, b } = orgWithTwoSystems(db);
    c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4", { obligation: "ORG-LEVEL-OBLIGATION-MARKER take AI literacy measures", applicabilityRationale: "ORG-RATIONALE-MARKER" }));
    c.addObligation(db, a.id, ob("Art. 50(1)", { applicabilityRationale: "SYSTEM-RATIONALE-MARKER" }));
    for (const sys of [a, b]) {
      const text = documentText(systemReport(db, sys.id)!);
      expect(count(text, "ORG-RATIONALE-MARKER"), sys.name).toBe(1);
      expect(text).toContain("ORG-LEVEL-OBLIGATION-MARKER");
      expect(text).toContain("AI Act Art. 4 (deployer) — organisation-level");
    }
    const text = documentText(engagementReport(db, org.id)!);
    // The full record is printed once, in section 3; each annex refers to it.
    expect(count(text, "ORG-RATIONALE-MARKER")).toBe(1);
    const section3 = text.slice(text.indexOf("3. Cross-cutting obligations"), text.indexOf("4. Consolidated open questions"));
    expect(section3).toContain("Organisation-level obligation 1 — AI Act Art. 4 (deployer)");
    expect(section3).toContain("ORG-RATIONALE-MARKER");
    expect(count(section3, "Organisation-level obligation 1 —")).toBe(1);
    const annexes = text.slice(text.indexOf("Annex A1"));
    expect(count(annexes, "Recorded once for Fictional Holdings")).toBe(2);
    // A system's own obligation keeps its full record in its annex.
    expect(count(text, "SYSTEM-RATIONALE-MARKER")).toBe(1);
  });

  it("the record hygiene of organisation-level records is in the engagement report once, not in every system annex", () => {
    const db = memoryDb();
    const { org, a, b } = orgWithTwoSystems(db);
    c.addObligation(db, { organizationId: org.id }, ob("AI Act Art. 4", { controlOwner: "" }));
    c.addControl(db, { organizationId: org.id }, { obligationIds: [], description: "UNLINKED-ORG-CONTROL-MARKER", status: "implemented" });
    for (const sys of [a, b]) expect(c.systemGapView(db, sys.id).gaps.some((g) => g.controlId !== undefined)).toBe(false);
    const text = documentText(engagementReport(db, org.id)!);
    expect(count(text, "Control not linked to any obligation: UNLINKED-ORG-CONTROL-MARKER")).toBe(1);
    expect(count(text, "No testing method for control: UNLINKED-ORG-CONTROL-MARKER")).toBe(1);
    expect(count(text, "No control owner recorded for: AI Act Art. 4")).toBe(1);
  });
});

describe("gap analysis: substance versus record hygiene", () => {
  it("a design-stage control without evidence produces exactly one finding", () => {
    const db = memoryDb();
    const { a } = orgWithTwoSystems(db);
    // A clean obligation: verified basis (GDPR Art. 22(1) is verified in the reference data), an owner, no open question.
    const o = c.addObligation(db, a.id, ob("Art. 22(1)", { sourceId: "eu-gdpr-2016-679", actor: "controller", verificationStatus: "VERIFIED" }));
    expect(o.verificationStatus).toBe("VERIFIED");
    expect(c.systemGapView(db, a.id).gaps.map((g) => g.kind)).toEqual(["no_control"]);
    const ctl = c.addControl(db, a.id, { obligationIds: [o.id], description: "Human review step", status: "design", testingMethod: "", evidence: "" });
    const gaps = c.systemGapView(db, a.id).gaps;
    expect(gaps).toEqual([expect.objectContaining({ kind: "control_not_implemented", category: "substantive", severity: "medium", obligationId: o.id })]);
    // Once it operates, missing evidence and a missing testing method are findings.
    c.updateControl(db, a.id, ctl.id, { obligationIds: [o.id], description: "Human review step", status: "implemented" });
    expect(c.systemGapView(db, a.id).gaps.map((g) => `${g.category}:${g.kind}`).sort()).toEqual(["record_hygiene:no_test", "substantive:no_evidence"]);
  });

  it("a NIST-based obligation produces no 'high' finding, and says it is voluntary, not a legal gap", () => {
    const db = memoryDb();
    const { a } = orgWithTwoSystems(db);
    const nist = c.addObligation(db, a.id, ob("GOVERN 1.1", { sourceId: "nist-ai-rmf-1-0", obligation: "Legal and regulatory requirements are understood and managed" }));
    let gaps = c.systemGapView(db, a.id).gaps.filter((g) => g.obligationId === nist.id);
    expect(gaps.map((g) => g.kind)).toContain("no_control");
    expect(gaps.every((g) => g.severity !== "high")).toBe(true);
    expect(gaps.find((g) => g.kind === "no_control")).toMatchObject({ severity: "low", voluntary: true });
    expect(gaps.find((g) => g.kind === "no_control")!.message).toMatch(/^Voluntary commitment, not a legal gap \(its source is a non-binding framework\)/);
    // Even an ineffective control on a voluntary framework stays low.
    c.addControl(db, a.id, { obligationIds: [nist.id], description: "Register of requirements", status: "ineffective", testingMethod: "t" });
    gaps = c.systemGapView(db, a.id).gaps.filter((g) => g.obligationId === nist.id);
    expect(gaps.map((g) => g.kind)).toContain("control_ineffective");
    expect(gaps.every((g) => g.severity === "low")).toBe(true);
  });

  it("an obligation marked voluntary, or citing a technical standard, is capped too; a legal duty is not", () => {
    const db = memoryDb();
    const { a } = orgWithTwoSystems(db);
    const marked = c.addObligation(db, a.id, ob("Code of conduct s. 2", { voluntary: "on" }));
    const iso = c.addObligation(db, a.id, ob("Clause 6.1", { sourceId: "iso-iec-42001-2023" }));
    const law = c.addObligation(db, a.id, ob("Art. 26(1)"));
    expect(marked.voluntary).toBe(true);
    const gaps = c.systemGapView(db, a.id).gaps.filter((g) => g.kind === "no_control");
    expect(gaps.find((g) => g.obligationId === marked.id)).toMatchObject({ severity: "low", voluntary: true });
    expect(gaps.find((g) => g.obligationId === iso.id)!.message).toContain("its source is a technical standard");
    expect(gaps.find((g) => g.obligationId === law.id)).toMatchObject({ severity: "high" });
  });

  it("puts substantive findings first and reports group them by obligation with hygiene in an annex", () => {
    const db = memoryDb();
    const { a } = orgWithTwoSystems(db);
    const o = c.addObligation(db, a.id, ob("Art. 14(1)", { controlOwner: "" }));
    const gaps = c.systemGapView(db, a.id).gaps;
    expect(gaps.map((g) => g.category)).toEqual(["substantive", "record_hygiene", "record_hygiene"]);
    const grouped = c.groupGaps(gaps, [o], []);
    expect(grouped.substantive.obligations[0].gaps.map((g) => g.kind)).toEqual(["no_control"]);
    expect(grouped.hygiene.obligations[0].gaps.map((g) => g.kind).sort()).toEqual(["no_owner", "source_unverified"]);
    const text = documentText(systemReport(db, a.id)!);
    const findings = text.slice(text.indexOf("Findings by obligation"), text.indexOf("Control register"));
    expect(findings).toContain("[high] no control");
    expect(findings).not.toContain("no owner");
    const annex = text.slice(text.indexOf("Annex — Record hygiene"));
    expect(annex).toContain("No control owner recorded for: Art. 14(1)");
  });

  it("findings about an organisation-level control's own record stay on the organisation page, not in every system", () => {
    const db = memoryDb();
    const { org, a } = orgWithTwoSystems(db);
    const orgCtl = c.addControl(db, { organizationId: org.id }, { description: "Unlinked policy", status: "implemented" });
    expect(c.systemGapView(db, a.id).gaps.some((g) => g.controlId === orgCtl.id)).toBe(false);
    expect(c.gapAnalysis([], c.listOrganizationControls(db, org.id)).map((g) => g.kind).sort()).toEqual(["no_test", "orphan_control"]);
  });

  it("the Quillmere case records AI literacy once for the organisation and one control for two obligations", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const view = c.systemGapView(db, sys.id);
    const classification = view.controls.find((x) => x.description.startsWith("Documented AI Act classification decision"))!;
    const provisions = new Map(view.obligations.map((o) => [o.id, o.provision]));
    expect(classification.obligationIds.map((id) => provisions.get(id))).toEqual(["Art. 6(2) and Annex III point 5(b)", "Art. 3(3), 3(11); Art. 16"]);
    expect(view.obligations.filter((o) => o.systemId === null).map((o) => o.provision)).toEqual(["AI Act Art. 4 (as replaced by Reg. (EU) 2026/1744 Art. 1(5))"]);
    // Every design-stage control now yields one finding, never "no evidence".
    expect(view.gaps.filter((g) => g.kind === "no_evidence").map((g) => provisions.get(g.obligationId!))).toEqual(["Art. 26(1)-(2)"]);
  });
});

describe("migration 0005: organisation-level records and control links", () => {
  /** A migrations folder holding only the migrations before 0005, as an installed copy had them. */
  function previousMigrations(): { dir: string; cleanup: () => void } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-mig-"));
    const src = migrationsFolder();
    const journal = JSON.parse(fs.readFileSync(path.join(src, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
    const keep = journal.entries.filter((e) => e.tag < "0005");
    fs.mkdirSync(path.join(dir, "meta"));
    fs.writeFileSync(path.join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries: keep }));
    for (const e of keep) fs.copyFileSync(path.join(src, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
    return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
  }

  it("moves a control's obligation link into one join row and gives every record its system's organisation", () => {
    const prev = previousMigrations();
    try {
      const sqlite = new Database(":memory:");
      const db = drizzle(sqlite, { schema }) as unknown as DB;
      migrateDatabase(db, prev.dir);
      const run = (sql: string, ...args: unknown[]) => sqlite.prepare(sql).run(...args);
      run("insert into organizations (id, name, jurisdiction) values (7, 'Fixture org', 'EU')");
      run("insert into ai_systems (id, organization_id, name, business_purpose, jurisdiction) values (3, 7, 'Fixture system', 'p', 'EU')");
      run("insert into obligations (id, system_id, provision, obligation, actor) values (11, 3, 'Art. 26(1)', 'X', 'deployer')");
      run("insert into obligations (id, system_id, provision, obligation, actor, deleted_at) values (12, 3, 'Art. 26(2)', 'Y', 'deployer', '2026-11-01T00:00:00Z')");
      run("insert into controls (id, system_id, obligation_id, description) values (21, 3, 11, 'Linked to X')");
      run("insert into controls (id, system_id, obligation_id, description) values (22, 3, null, 'Unlinked')");
      run("insert into controls (id, system_id, obligation_id, description) values (23, 3, 12, 'Linked to a deleted obligation')");

      migrateDatabase(db);

      expect(sqlite.prepare("select control_id, obligation_id from control_obligations order by control_id").all()).toEqual([
        { control_id: 21, obligation_id: 11 },
        { control_id: 23, obligation_id: 12 },
      ]);
      expect(sqlite.prepare("select id, organization_id, system_id, voluntary, deleted_at from obligations order by id").all()).toEqual([
        { id: 11, organization_id: 7, system_id: 3, voluntary: 0, deleted_at: null },
        { id: 12, organization_id: 7, system_id: 3, voluntary: 0, deleted_at: "2026-11-01T00:00:00Z" },
      ]);
      expect(sqlite.prepare("select id, organization_id, system_id from controls order by id").all()).toEqual([
        { id: 21, organization_id: 7, system_id: 3 },
        { id: 22, organization_id: 7, system_id: 3 },
        { id: 23, organization_id: 7, system_id: 3 },
      ]);
      expect((sqlite.prepare("select name from pragma_table_info('controls')").all() as { name: string }[]).map((r) => r.name)).not.toContain("obligation_id");
      expect(sqlite.pragma("foreign_key_check")).toEqual([]);
      expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
      // The services read the migrated records.
      expect(c.getControl(db, 3, 21)).toMatchObject({ obligationIds: [11], deletedObligationIds: [] });
      expect(c.getControl(db, 3, 23)).toMatchObject({ obligationIds: [], deletedObligationIds: [12] });
      sqlite.close();
    } finally {
      prev.cleanup();
    }
  });
});
