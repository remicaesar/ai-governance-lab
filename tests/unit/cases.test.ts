import fs from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { openDatabase, type DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { seedReferenceData } from "@/lib/db/seed";
import { caseExerciseSchema, casePackSchema, getCase, getCaseExercise, listCases, type CasePack } from "@/lib/content/cases";
import { getProgram } from "@/lib/content/curriculum";
import { applyReferenceSeed, loadReferenceSeed } from "@/lib/services/reference-data";
import { caseRecords, casePackState, seedCasePack } from "@/lib/services/case-packs";
import { provisionBasis } from "@/lib/services/provisions";
import * as c from "@/lib/services/compliance";
import sourcesFile from "@/data/seed/sources.json";
import { memoryDb } from "./helpers";

const sourceIds = new Set(sourcesFile.sources.map((x) => x.id));
const QUILLMERE = "fintech-credit-scoring";

/** A database with the reference data but no case seeded. */
function referenceOnlyDb(): DB {
  const db = openDatabase(":memory:", { seed: false });
  applyReferenceSeed(db, loadReferenceSeed());
  return db;
}

/** The pack as it stood at revision `rev`: only the records introduced by then. */
function packAtRev(pack: CasePack, rev: number): CasePack {
  const keep = <T extends { sinceRev: number }>(xs: T[]) => xs.filter((x) => x.sinceRev <= rev);
  return { ...pack, rev, systems: keep(pack.systems), obligations: keep(pack.obligations), controls: keep(pack.controls), risks: keep(pack.risks), evidence: keep(pack.evidence) };
}

const counts = (db: DB) =>
  Object.fromEntries(
    (
      [
        ["organizations", s.organizations],
        ["aiSystems", s.aiSystems],
        ["systemComponents", s.systemComponents],
        ["impactAssessments", s.impactAssessments],
        ["obligations", s.obligations],
        ["controls", s.controls],
        ["controlObligations", s.controlObligations],
        ["iaRisks", s.iaRisks],
        ["iaRiskControls", s.iaRiskControls],
        ["evidenceItems", s.evidenceItems],
        ["evidenceControls", s.evidenceControls],
        ["auditLog", s.auditLog],
      ] as const
    ).map(([k, t]) => [k, db.select().from(t).all().length]),
  );

describe("case pack content", () => {
  const cases = listCases();

  it("discovers every pack folder and every pack validates", () => {
    const dirs = fs
      .readdirSync(path.join(process.cwd(), "data", "case-studies"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(cases.map((x) => x.id).sort()).toEqual(dirs);
    expect(cases.length).toBeGreaterThanOrEqual(4);
    expect(cases[0].id).toBe(QUILLMERE);
    for (const x of cases) {
      const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "case-studies", x.id, "case.json"), "utf8"));
      expect(casePackSchema.safeParse(raw).success, x.id).toBe(true);
      expect(x.fictional).toBe(true);
      expect(x.exercises.length, x.id).toBeGreaterThanOrEqual(1);
    }
  });

  it("names every organisation and system as fictional", () => {
    for (const x of cases) {
      expect(x.pack.organization.name, x.id).toMatch(/\(fictional\)$/);
      for (const sys of x.pack.systems) expect(sys.name, x.id).toMatch(/\(fictional\)$/);
    }
  });

  it("cites only sources in the library", () => {
    const missing: string[] = [];
    for (const x of cases) {
      for (const e of x.exercises) for (const id of e.sourceIds) if (!sourceIds.has(id)) missing.push(`${x.id}/${e.id}: ${id}`);
      for (const o of x.pack.obligations) if (!sourceIds.has(o.sourceId)) missing.push(`${x.id}/${o.key}: ${o.sourceId}`);
    }
    expect(missing).toEqual([]);
  });

  it("records an obligation as VERIFIED only where its cited provision is VERIFIED in the library", () => {
    const db = memoryDb();
    const wrong: string[] = [];
    for (const x of cases)
      for (const o of x.pack.obligations) {
        if (o.verificationStatus !== "VERIFIED") continue;
        const basis = provisionBasis(db, o.sourceId, o.provision);
        if (basis.status !== "VERIFIED") wrong.push(`${x.id}/${o.key}: ${o.provision} (${basis.reason})`);
      }
    expect(wrong).toEqual([]);
  });

  it("stores every seeded obligation with the status the pack records (the cap never has to lower one)", () => {
    const db = memoryDb();
    for (const x of cases) {
      const state = casePackState(db, x.id)!;
      for (const o of x.pack.obligations) {
        const row = db.select().from(s.obligations).where(eq(s.obligations.id, state.ids[`obligation:${o.key}`])).get()!;
        expect(row.verificationStatus, `${x.id}/${o.key}`).toBe(o.verificationStatus);
      }
    }
  });

  it("each new pack has one to three systems and seeded records with gaps, and its exercises have rubrics", () => {
    for (const x of cases.filter((y) => y.id !== QUILLMERE)) {
      expect(x.pack.systems.length).toBeGreaterThanOrEqual(1);
      expect(x.pack.systems.length).toBeLessThanOrEqual(3);
      expect(x.exercises.length).toBeLessThanOrEqual(2);
      expect(x.pack.obligations.length).toBeGreaterThan(0);
      expect(x.pack.risks.length).toBeGreaterThan(0);
      expect(x.pack.evidence.length).toBeGreaterThan(0);
      for (const e of x.exercises) expect(e.rubric.length).toBeGreaterThan(0);
      const db = memoryDb();
      const sys = caseRecords(db, x.id).systems.values().next().value!;
      expect(c.systemGapView(db, sys.id).gaps.length, x.id).toBeGreaterThan(0);
    }
  });

  it("every week assignment that points at a case exercise resolves to it, in the same week", () => {
    const refs = getProgram().weeks.filter((w) => w.assignment.exerciseRef);
    expect(refs.map((w) => w.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const w of refs) {
      const ex = getCaseExercise(w.assignment.exerciseRef!.caseId, w.assignment.exerciseRef!.exerciseId);
      expect(ex, `week ${w.number}`).not.toBeNull();
      expect(ex!.week).toBe(w.number);
    }
  });

  it("rejects a pack whose records do not hang together", () => {
    const pack = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "case-studies", QUILLMERE, "case.json"), "utf8"));
    const bad = (mut: (p: typeof pack) => void) => {
      const p = structuredClone(pack);
      mut(p);
      return casePackSchema.safeParse(p).success;
    };
    expect(bad(() => {})).toBe(true);
    expect(bad((p) => (p.organization.name = "Quillmere Credit B.V."))).toBe(false);
    expect(bad((p) => p.controls[0].obligationKeys.push("no-such-obligation"))).toBe(false);
    expect(bad((p) => (p.risks[0].system = "no-such-system"))).toBe(false);
    expect(bad((p) => (p.systems[1].sinceRev = p.rev + 1))).toBe(false);
    expect(bad((p) => (p.risks[0].severity = null))).toBe(false);
    expect(bad((p) => (p.obligations[0].deadlineKey = "no-such-key-date"))).toBe(false);
    expect(bad((p) => (p.obligations[0].deadline = "2028-01-01"))).toBe(false); // contradicts its key date
  });

  it("requires an exercise link to name a system unless it targets the organisation, which takes none", () => {
    const exercise = structuredClone(getCase(QUILLMERE)!.exercises[0]);
    const withLinks = (links: unknown[]) => caseExerciseSchema.safeParse({ ...exercise, links }).success;
    expect(withLinks([{ label: "Wizard", target: "wizard", system: "qpd-engine" }, { label: "Organisation", target: "organization" }])).toBe(true);
    expect(withLinks([{ label: "Wizard", target: "wizard" }])).toBe(false);
    expect(withLinks([{ label: "Impact assessment", target: "impact" }])).toBe(false);
    expect(withLinks([{ label: "Organisation", target: "organization", system: "qpd-engine" }])).toBe(false);
  });
});

describe("seeding the case packs", () => {
  it("seeds each pack once, and seeding again changes nothing", () => {
    const db = memoryDb();
    const before = counts(db);
    expect(before.organizations).toBe(listCases().length);
    seedReferenceData(db);
    seedReferenceData(db);
    expect(counts(db)).toEqual(before);
    for (const x of listCases()) {
      const state = casePackState(db, x.id)!;
      expect(state.rev).toBe(x.pack.rev);
      const keys = [...x.pack.systems, ...x.pack.obligations, ...x.pack.controls, ...x.pack.risks, ...x.pack.evidence].length;
      expect(Object.keys(state.ids)).toHaveLength(keys);
    }
  });

  it("keeps the original Quillmere records first, so the study workspace's system 1 and organisation 1 are QPD Engine and Quillmere", () => {
    const db = memoryDb();
    expect(c.getSystem(db, 1)!.name).toBe("QPD Engine (fictional)");
    expect(c.getOrganization(db, 1)!.name).toBe("Quillmere Credit B.V. (fictional)");
    expect(c.getExampleSystem(db, QUILLMERE)!.id).toBe(1);
  });

  it("seeds the links: controls to obligations, risks and evidence to controls, organisation-level obligations without a system", () => {
    const db = memoryDb();
    const ids = casePackState(db, "employment-screening")!.ids;
    const control = c.getControl(db, ids["system:interview-insight"], ids["control:vendor-bias-review"])!;
    expect(control.obligationIds).toEqual([ids["obligation:nist-measure"]]);
    expect(control.evidenceItemIds).toEqual([ids["evidence:vendor-bias-summary"]]);
    expect(db.select().from(s.iaRiskControls).where(eq(s.iaRiskControls.riskId, ids["risk:speech-and-face-bias"])).all().map((r) => r.controlId)).toEqual([control.id]);
    const literacy = db.select().from(s.obligations).where(eq(s.obligations.id, ids["obligation:aia-4"])).get()!;
    expect(literacy.systemId).toBeNull();
    const tied = db.select().from(s.obligations).where(eq(s.obligations.id, ids["obligation:aia-annex-iii-4"])).get()!;
    expect([tied.deadline, tied.deadlineKey]).toEqual(["2027-12-02", "eu-aia-annex-iii-high-risk-application"]);
    const evidence = db.select().from(s.evidenceItems).where(eq(s.evidenceItems.id, ids["evidence:vendor-bias-summary"])).get()!;
    expect(evidence.locationType).toBe("external");
  });

  it("caps a VERIFIED obligation whose provision this database does not hold as verified", () => {
    const db = referenceOnlyDb();
    const pack = structuredClone(getCase("employment-screening")!.pack);
    const ob = pack.obligations.find((o) => o.key === "gdpr-35")!;
    ob.verificationStatus = "VERIFIED"; // GDPR Art. 35 as a whole: only paragraphs 1, 3 and 7 are verified in the library
    seedCasePack(db, "employment-screening", pack);
    const id = casePackState(db, "employment-screening")!.ids[`obligation:${ob.key}`];
    expect(db.select().from(s.obligations).where(eq(s.obligations.id, id)).get()!.verificationStatus).toBe("UNVERIFIED");
  });

  it("a newer pack revision adds the records introduced since to a database seeded before revisions were tracked, linked to the existing ones", () => {
    const db = referenceOnlyDb();
    const full = getCase(QUILLMERE)!.pack;
    expect(full.rev).toBe(4);
    // The state of a database seeded by the app before case packs had revisions: rev-1 records, no stored pack state.
    seedCasePack(db, QUILLMERE, packAtRev(full, 1));
    db.delete(s.meta).where(eq(s.meta.key, `case_pack:${QUILLMERE}`)).run();
    // The learner has worked on the case: edited an obligation and deleted a control.
    const org = db.select().from(s.organizations).where(eq(s.organizations.exampleKey, QUILLMERE)).get()!;
    const qpd = c.listSystems(db, org.id)[0];
    const ob = c.listObligations(db, qpd.id)[0];
    db.update(s.obligations).set({ obligation: "LEARNER EDIT" }).where(eq(s.obligations.id, ob.id)).run();
    const dashboard = c.listControls(db, qpd.id).find((x) => x.description === "Monthly model performance dashboard")!;
    const override = c.listControls(db, qpd.id).find((x) => x.description === "Underwriter override logging")!;
    c.softDeleteRecord(db, "control", override.id, "learner removed it");
    const before = counts(db);

    const res = seedCasePack(db, QUILLMERE, full);
    expect(res).toEqual({ id: QUILLMERE, action: "updated", added: 2 + full.risks.length + full.evidence.length });
    const after = counts(db);
    expect(after.aiSystems).toBe(before.aiSystems + 2);
    expect(after.obligations).toBe(before.obligations);
    expect(after.controls).toBe(before.controls);
    expect(db.select().from(s.obligations).where(eq(s.obligations.id, ob.id)).get()!.obligation).toBe("LEARNER EDIT");
    expect(c.getControl(db, qpd.id, override.id)).toBeNull();

    const state = casePackState(db, QUILLMERE)!;
    expect(state.rev).toBe(4);
    expect(state.ids["system:qpd-engine"]).toBe(qpd.id);
    expect(state.ids["control:performance-dashboard"]).toBe(dashboard.id);
    // New records link to the records that were already there.
    expect(c.getControl(db, qpd.id, dashboard.id)!.evidenceItemIds).toEqual([state.ids["evidence:dashboard-export-2026-09"]]);
    expect(db.select().from(s.iaRiskControls).where(and(eq(s.iaRiskControls.riskId, state.ids["risk:segment-degradation"]), eq(s.iaRiskControls.controlId, dashboard.id))).get()).toBeDefined();
    // Additions are on the record, attributed to the pack revision.
    const audit = db.select().from(s.auditLog).all();
    expect(audit).toHaveLength(after.auditLog);
    expect(audit.filter((a) => a.actor === `case pack ${QUILLMERE} rev ${full.rev}`).length).toBeGreaterThanOrEqual(res.added);

    // Applying the same revision again adds nothing.
    expect(seedCasePack(db, QUILLMERE, full)).toEqual({ id: QUILLMERE, action: "unchanged", added: 0 });
    expect(counts(db)).toEqual(after);
  });

  it("a newer revision matches the original records by insertion order, so a renamed system and edited obligations and controls keep their links", () => {
    const db = referenceOnlyDb();
    const full = getCase(QUILLMERE)!.pack;
    seedCasePack(db, QUILLMERE, packAtRev(full, 1));
    db.delete(s.meta).where(eq(s.meta.key, `case_pack:${QUILLMERE}`)).run();
    const org = db.select().from(s.organizations).where(eq(s.organizations.exampleKey, QUILLMERE)).get()!;
    const qpd = c.listSystems(db, org.id)[0];
    db.update(s.aiSystems).set({ name: "Renamed by the learner (fictional)" }).where(eq(s.aiSystems.id, qpd.id)).run();
    const first = c.listObligations(db, qpd.id)[0];
    db.update(s.obligations).set({ provision: "Edited provision" }).where(eq(s.obligations.id, first.id)).run();
    const dashboard = c.listControls(db, qpd.id).find((x) => x.description === "Monthly model performance dashboard")!;
    db.update(s.controls).set({ description: "Edited dashboard control" }).where(eq(s.controls.id, dashboard.id)).run();

    seedCasePack(db, QUILLMERE, full);
    const state = casePackState(db, QUILLMERE)!;
    expect(state.ids["system:qpd-engine"]).toBe(qpd.id);
    expect(state.ids[`obligation:${full.obligations[0].key}`]).toBe(first.id);
    expect(state.ids["control:performance-dashboard"]).toBe(dashboard.id);
    expect(caseRecords(db, QUILLMERE).systems.get("qpd-engine")?.id).toBe(qpd.id);
    for (const r of full.risks) expect(state.ids[`risk:${r.key}`]).toBeDefined();
    expect(c.getControl(db, qpd.id, dashboard.id)!.evidenceItemIds).toEqual([state.ids["evidence:dashboard-export-2026-09"]]);
  });

  it("a newer revision attaches nothing to a soft-deleted system or control, and skips a soft-deleted organisation until it is restored", () => {
    const full = getCase(QUILLMERE)!.pack;
    const atRev1 = () => {
      const db = referenceOnlyDb();
      seedCasePack(db, QUILLMERE, packAtRev(full, 1));
      return { db, ids: casePackState(db, QUILLMERE)!.ids };
    };

    // A deleted system gets no new risks or evidence.
    {
      const { db, ids } = atRev1();
      c.softDeleteRecord(db, "system", ids["system:qpd-engine"], "learner removed it");
      const before = counts(db);
      expect(seedCasePack(db, QUILLMERE, full)).toEqual({ id: QUILLMERE, action: "updated", added: 2 });
      expect(counts(db).iaRisks).toBe(before.iaRisks);
      expect(db.select().from(s.evidenceItems).where(eq(s.evidenceItems.systemId, ids["system:qpd-engine"])).all()).toHaveLength(0);
      // The revision stays pending, so restoring the system brings the skipped records in, once.
      expect(casePackState(db, QUILLMERE)!.rev).toBe(1);
      expect(seedCasePack(db, QUILLMERE, full).added).toBe(0);
      c.restoreRecord(db, "system", ids["system:qpd-engine"]);
      expect(seedCasePack(db, QUILLMERE, full)).toEqual({ id: QUILLMERE, action: "updated", added: full.risks.length + full.evidence.length });
      expect(casePackState(db, QUILLMERE)!.rev).toBe(full.rev);
      expect(seedCasePack(db, QUILLMERE, full)).toEqual({ id: QUILLMERE, action: "unchanged", added: 0 });
      const qpdIa = db.select().from(s.impactAssessments).where(eq(s.impactAssessments.systemId, ids["system:qpd-engine"])).get()!;
      const risks = db.select().from(s.iaRisks).where(eq(s.iaRisks.impactAssessmentId, qpdIa.id)).all();
      expect(risks.map((r) => r.description).sort()).toEqual(full.risks.map((r) => r.description).sort());
      expect(db.select().from(s.evidenceItems).where(eq(s.evidenceItems.systemId, ids["system:qpd-engine"])).all()).toHaveLength(full.evidence.length);
      expect(counts(db).aiSystems).toBe(before.aiSystems + 2);
    }

    // New risks and evidence link only to live controls.
    {
      const { db, ids } = atRev1();
      c.softDeleteRecord(db, "control", ids["control:performance-dashboard"], "learner removed it");
      seedCasePack(db, QUILLMERE, full);
      const state = casePackState(db, QUILLMERE)!;
      expect(state.ids["evidence:dashboard-export-2026-09"]).toBeDefined();
      expect(db.select().from(s.evidenceControls).where(eq(s.evidenceControls.controlId, ids["control:performance-dashboard"])).all()).toHaveLength(0);
      expect(db.select().from(s.iaRiskControls).where(eq(s.iaRiskControls.controlId, ids["control:performance-dashboard"])).all()).toHaveLength(0);
    }

    // A deleted organisation gets nothing; once restored, the revision applies.
    {
      const { db } = atRev1();
      const org = db.select().from(s.organizations).where(eq(s.organizations.exampleKey, QUILLMERE)).get()!;
      c.softDeleteRecord(db, "organization", org.id, "learner removed it");
      const before = counts(db);
      expect(seedCasePack(db, QUILLMERE, full)).toEqual({ id: QUILLMERE, action: "unchanged", added: 0 });
      expect(counts(db)).toEqual(before);
      expect(casePackState(db, QUILLMERE)!.rev).toBe(1);
      c.restoreRecord(db, "organization", org.id);
      expect(seedCasePack(db, QUILLMERE, full).action).toBe("updated");
      expect(casePackState(db, QUILLMERE)!.rev).toBe(full.rev);
    }
  });

  it("never re-creates a pack whose organisation was removed, nor records a learner deleted", () => {
    const db = referenceOnlyDb();
    const pack = getCase("agentic-payments-assistant")!.pack;
    seedCasePack(db, "agentic-payments-assistant", pack);
    const riskId = casePackState(db, "agentic-payments-assistant")!.ids["risk:wrong-payment"];
    db.delete(s.iaRisks).where(eq(s.iaRisks.id, riskId)).run();
    const bumped = { ...pack, rev: pack.rev + 1 };
    expect(seedCasePack(db, "agentic-payments-assistant", bumped).added).toBe(0);
    expect(db.select().from(s.iaRisks).where(eq(s.iaRisks.id, riskId)).get()).toBeUndefined();
    db.delete(s.organizations).where(eq(s.organizations.exampleKey, "agentic-payments-assistant")).run();
    expect(seedCasePack(db, "agentic-payments-assistant", { ...bumped, rev: bumped.rev + 1 })).toEqual({ id: "agentic-payments-assistant", action: "unchanged", added: 0 });
    expect(db.select().from(s.organizations).all()).toHaveLength(0);
  });
});
