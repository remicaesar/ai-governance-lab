import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { QUESTIONS, RULESET_VERSION, naReasonKey, screen, type RefCheck, type ScreeningAnswers } from "@/lib/assessment/classification";
import { CATALOGUE, KEY_DATES, KEY_DATES_VERSION, catalogueFileSchema, findKeyDate, formatLegalDate, keyDatesFileSchema, type KeyDate } from "@/lib/content/frameworks";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { listAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import * as cat from "@/lib/services/obligation-catalogue";
import { deadlineText, deadlineView, syncTiedDeadlines } from "@/lib/services/deadlines";
import { createMatterFromIntake } from "@/lib/services/intake";
import { MatterStore } from "@/lib/services/matters";
import { matterProgress } from "@/lib/services/matter-progress";
import { auditMarkdown } from "@/lib/services/reports";
import sourcesFile from "@/data/seed/sources.json";
import { memoryDb } from "./helpers";

/** A deployer of an Annex III point 5(b) system with profiling: high-risk indicated on the Annex III route. */
const HIGH_RISK_DEPLOYER: Record<string, string> = {
  nx_placed_in_eu: "no",
  nx_deployer_in_eu: "yes",
  nx_output_in_eu: "yes",
  is_ai_system: "yes",
  excluded_scope: "no",
  role_provider: "no",
  role_deployer: "yes",
  hr_annex_i: "no",
  hr_annex_iii_area: "5",
  hr_annex_iii_listed: "yes",
  hr_profiling: "yes",
  t_interacts: "no",
  d_personal_data: "yes",
};

function system(db: DB, name = "CATALOGUE-TEST lender scoring (fictional)") {
  const org = c.createOrganization(db, { name: "Catalogue Test Lending (fictional)" });
  return c.createSystem(db, { organizationId: org.id, name, businessPurpose: "Scores applicants", jurisdiction: "EU" });
}

const ids = (p: cat.SystemProposals) => p.pending.map((x) => x.entry.id).sort();

describe("framework data files", () => {
  const sourceIds = new Set(sourcesFile.sources.map((x) => x.id));

  it("every catalogue entry cites a source in the reference library", () => {
    for (const e of CATALOGUE) expect(sourceIds.has(e.sourceId), `${e.id} → ${e.sourceId}`).toBe(true);
  });

  it("every key date cites a source in the reference library", () => {
    for (const d of KEY_DATES) expect(sourceIds.has(d.sourceId), `${d.key} → ${d.sourceId}`).toBe(true);
  });

  it("rejects a catalogue entry naming a key date that does not exist, and an impossible date", () => {
    const entry = { ...CATALOGUE[0], deadlineKey: "no-such-date" };
    expect(() => catalogueFileSchema.parse({ version: "x", note: "", entries: [entry] })).toThrow(/unknown key date no-such-date/);
    expect(() => keyDatesFileSchema.parse({ version: "x", note: "", dates: [{ ...KEY_DATES[0], date: "2027-02-30" }] })).toThrow(/does not exist/);
  });

  it("the screening states no legal date outside the key dates; the US module's only other date is its reference-check date", () => {
    const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/g;
    const datesIn = (text: string) => text.match(DATE) ?? [];
    const keyDates = new Set(KEY_DATES.flatMap((d) => [d.date, formatLegalDate(d.date)]));
    const checkedByRef = new Map(QUESTIONS.flatMap((x): [string, RefCheck][] => (x.refCheck ? [[x.ref, x.refCheck]] : [])));
    const options = (x: (typeof QUESTIONS)[number]) => (x.kind === "select" ? [...(x.options ?? []).map((o) => o.value), "unknown"] : ["yes", "no", "unknown", "na"]);
    const uniform = (v: string): ScreeningAnswers => Object.fromEntries(QUESTIONS.flatMap((x) => [[x.id, x.kind === "select" ? "5" : v], [naReasonKey(x.id), "reason"]]));
    const bases: ScreeningAnswers[] = [uniform("yes"), uniform("no"), uniform("unknown"), uniform("na"), HIGH_RISK_DEPLOYER, { ...HIGH_RISK_DEPLOYER, hr_annex_i: "yes" }, { ...HIGH_RISK_DEPLOYER, hr_profiling: "no", hr_derogation: "no" }];
    const answerSets = bases.flatMap((base) => [base, ...QUESTIONS.flatMap((x) => options(x).map((v) => ({ ...base, [x.id]: v })))]);

    const seen = new Set<string>();
    const usFindingRefs = new Set<string>();
    for (const answers of answerSets) {
      const r = screen(answers);
      const eu = [...r.euNexus!.basis, ...r.notApplicable!, ...r.roles.notes, ...r.prohibited.flags, ...r.highRisk.findings, ...r.transparency, ...r.gpai, ...r.privacy, ...r.sectoral, ...r.outstandingQuestions];
      for (const f of eu)
        for (const d of [...datesIn(f.text), ...datesIn(f.ref)]) {
          expect(keyDates.has(d), `${d} in "${f.text}" (${f.ref})`).toBe(true);
          seen.add(d);
        }
      if (r.highRisk.applicationDate) expect(keyDates.has(r.highRisk.applicationDate)).toBe(true);
      for (const m of r.modules!) {
        for (const d of datesIn(m.caveat)) expect([...checkedByRef.values()].map((c) => c.checked), `${d} in the ${m.id} module caveat`).toContain(d);
        for (const f of m.findings) {
          const check = checkedByRef.get(f.ref);
          expect(check, `US finding without a reference check: ${f.ref}`).toBeDefined();
          usFindingRefs.add(f.ref);
          for (const d of [...datesIn(f.text), ...datesIn(f.ref)]) expect(keyDates.has(d) || d === check!.checked, `${d} in "${f.text}" (${f.ref})`).toBe(true);
        }
      }
    }
    expect([...usFindingRefs].sort()).toEqual([...checkedByRef.keys()].sort());
    for (const key of ["eu-aia-general-application", "eu-aia-art50-2-existing-systems", "eu-aia-gpai-application", "eu-ccd2-application"]) expect(seen).toContain(formatLegalDate(findKeyDate(key)!.date));
    for (const key of ["eu-aia-annex-iii-high-risk-application", "eu-aia-annex-i-high-risk-application"]) expect(seen).toContain(findKeyDate(key)!.date);
  });

  it("the ruleset states the key dates", () => {
    const r = screen(HIGH_RISK_DEPLOYER);
    expect(r.highRisk.applicationDate).toBe(findKeyDate("eu-aia-annex-iii-high-risk-application")!.date);
    expect(r.keyDatesVersion).toBe(KEY_DATES_VERSION);
    const credit = screen({ ...HIGH_RISK_DEPLOYER, s_consumer_credit: "yes", t_synthetic: "yes" });
    expect(credit.sectoral[0].text).toContain(formatLegalDate(findKeyDate("eu-ccd2-application")!.date));
    expect(credit.transparency[0].text).toContain(formatLegalDate(findKeyDate("eu-aia-art50-2-existing-systems")!.date));
  });
});

describe("obligation proposals from a screening", () => {
  let db: DB;
  beforeEach(() => {
    db = memoryDb();
  });

  it("proposes nothing before a screening", () => {
    const sys = system(db);
    expect(cat.systemProposals(db, sys.id)).toMatchObject({ screening: null, pending: [], decided: [] });
  });

  it("a high-risk Annex III area 5 deployer screening proposes the Art. 26 and Art. 27 entries", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    const p = cat.systemProposals(db, sys.id);
    expect(ids(p)).toEqual(expect.arrayContaining(["aia-26-1", "aia-26-2", "aia-26-4", "aia-26-5", "aia-26-6", "aia-27-1", "aia-4", "gdpr-35"]));
    expect(ids(p)).not.toContain("aia-50-1");
    const art27 = p.pending.find((x) => x.entry.id === "aia-27-1")!;
    expect(art27.deadlineKey).toBe("eu-aia-annex-iii-high-risk-application");
    expect(art27.because).toContain("Annex III area 5 (essential private and public services)");
    expect(p.pending.find((x) => x.entry.id === "aia-4")!.scope.systemId).toBeNull();
    expect(p.rescreen).toEqual([]);
  });

  it("does not propose the deployer entries without the deployer role, nor Art. 27 outside area 5", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, role_deployer: "no", role_provider: "yes" }, "");
    expect(ids(cat.systemProposals(db, sys.id)).filter((x) => x.startsWith("aia-2"))).toEqual([]);
    const other = system(db, "CATALOGUE-TEST hiring screen (fictional)");
    c.saveClassification(db, other.id, { ...HIGH_RISK_DEPLOYER, hr_annex_iii_area: "4" }, "");
    const p = ids(cat.systemProposals(db, other.id));
    expect(p).toContain("aia-26-1");
    expect(p).not.toContain("aia-27-1");
  });

  it("does not propose Art. 27 when high risk rests on Annex I alone, or the Art. 6(3) derogation takes area 5 out", () => {
    const notListed = system(db);
    c.saveClassification(db, notListed.id, { ...HIGH_RISK_DEPLOYER, hr_annex_i: "yes", hr_annex_iii_listed: "no" }, "");
    const a = cat.systemProposals(db, notListed.id);
    expect(a.screening!.result.highRisk.status).toBe("indicated");
    expect(ids(a)).toContain("aia-26-1");
    expect(ids(a)).not.toContain("aia-27-1");
    const derogated = system(db, "CATALOGUE-TEST derogated scoring (fictional)");
    c.saveClassification(db, derogated.id, { ...HIGH_RISK_DEPLOYER, hr_annex_i: "yes", hr_profiling: "no", hr_derogation: "yes" }, "");
    const b = cat.systemProposals(db, derogated.id);
    expect(b.screening!.result.highRisk.status).toBe("indicated");
    expect(ids(b)).toContain("aia-26-1");
    expect(ids(b)).not.toContain("aia-27-1");
    const unknownProfiling = system(db, "CATALOGUE-TEST profiling unknown (fictional)");
    c.saveClassification(db, unknownProfiling.id, { ...HIGH_RISK_DEPLOYER, hr_annex_i: "yes", hr_profiling: "unknown" }, "");
    const u = cat.systemProposals(db, unknownProfiling.id);
    expect(u.screening!.result.highRisk.status).toBe("indicated");
    expect(ids(u)).toContain("aia-26-1");
    expect(ids(u)).not.toContain("aia-27-1");
    const unknownDerogation = system(db, "CATALOGUE-TEST derogation unknown (fictional)");
    c.saveClassification(db, unknownDerogation.id, { ...HIGH_RISK_DEPLOYER, hr_annex_i: "yes", hr_profiling: "no", hr_derogation: "unknown" }, "");
    const d = cat.systemProposals(db, unknownDerogation.id);
    expect(d.screening!.result.highRisk.status).toBe("indicated");
    expect(ids(d)).toContain("aia-26-1");
    expect(ids(d)).not.toContain("aia-27-1");
    const noDerogation = system(db, "CATALOGUE-TEST no derogation (fictional)");
    c.saveClassification(db, noDerogation.id, { ...HIGH_RISK_DEPLOYER, hr_profiling: "no", hr_derogation: "no" }, "");
    expect(ids(cat.systemProposals(db, noDerogation.id))).toContain("aia-27-1");
  });

  it("ties high-risk deadlines to the Annex I date on the Annex I route", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, hr_annex_i: "yes" }, "");
    expect(cat.systemProposals(db, sys.id).pending.find((x) => x.entry.id === "aia-26-1")!.deadlineKey).toBe("eu-aia-annex-i-high-risk-application");
  });

  it("does not propose AI Act entries when applicability is ruled out on the answers", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, is_ai_system: "no" }, "");
    expect(ids(cat.systemProposals(db, sys.id))).toEqual(["gdpr-35"]);
  });

  it("accepting records the source, provision, derived basis, tied deadline and provenance", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    const entry = CATALOGUE.find((e) => e.id === "aia-26-1")!;
    const { obligation, decision } = cat.acceptProposal(db, sys.id, "aia-26-1", { obligation: entry.obligation, actor: "deployer", deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    expect(obligation).toMatchObject({ systemId: sys.id, sourceId: "eu-ai-act-2024-1689", provision: "Art. 26(1)", implementationStatus: "not_started", verificationStatus: "VERIFIED", deadline: "2027-12-02", deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    expect(obligation.provenance).toContain("catalogue entry aia-26-1");
    expect(obligation.provenance).toContain(RULESET_VERSION);
    expect(decision).toMatchObject({ decision: "accepted", obligationId: obligation.id, entryId: "aia-26-1" });
    // An unverified provision stays an unverified pointer.
    const dpia = cat.acceptProposal(db, sys.id, "gdpr-35", { obligation: "DPIA consideration", actor: "controller", deadlineKey: "eu-gdpr-application" });
    expect(dpia.obligation.verificationStatus).toBe("UNVERIFIED");
    const p = cat.systemProposals(db, sys.id);
    expect(ids(p)).not.toContain("aia-26-1");
    expect(p.decided.map((d) => d.entryId)).toEqual(["gdpr-35", "aia-26-1"]);
    expect(() => cat.acceptProposal(db, sys.id, "aia-26-1", { obligation: "again", actor: "deployer" })).toThrow(/not open/);
    expect(listAudit(db).filter((r) => r.entity === "obligation_proposal")).toHaveLength(2);
  });

  it("accepts with the analyst's edits, and refuses a deadline that contradicts its key date", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    expect(() => cat.acceptProposal(db, sys.id, "aia-26-2", { obligation: "x", actor: "deployer", deadlineKey: "eu-aia-annex-iii-high-risk-application", deadline: "2027-01-01" })).toThrow(/tied to/);
    const { obligation } = cat.acceptProposal(db, sys.id, "aia-26-2", { obligation: "EDITED oversight wording", actor: "deployer (risk team)", controlOwner: "Head of credit", deadline: "2027-06-30" });
    expect(obligation).toMatchObject({ obligation: "EDITED oversight wording", actor: "deployer (risk team)", controlOwner: "Head of credit", deadline: "2027-06-30", deadlineKey: null });
  });

  it("an organisation-level entry is accepted once for the organisation and leaves every system's proposals", () => {
    const sys = system(db);
    const other = c.createSystem(db, { organizationId: sys.organizationId, name: "Second system", businessPurpose: "x", jurisdiction: "EU" });
    c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    c.saveClassification(db, other.id, HIGH_RISK_DEPLOYER, "");
    const { obligation } = cat.acceptProposal(db, sys.id, "aia-4", { obligation: "AI literacy", actor: "provider and deployer" });
    expect(obligation.systemId).toBeNull();
    expect(c.listOrganizationObligations(db, sys.organizationId).map((o) => o.id)).toContain(obligation.id);
    expect(ids(cat.systemProposals(db, other.id))).not.toContain("aia-4");
    expect(cat.systemProposals(db, other.id).decided.map((d) => d.entryId)).toEqual(["aia-4"]);
  });

  it("rejecting needs a reason, stores it, and the report prints it as considered, not applied", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    expect(() => cat.rejectProposal(db, sys.id, "aia-27-1", "  ")).toThrow(/reason/);
    cat.rejectProposal(db, sys.id, "aia-27-1", "REJECT-REASON the deployer is not within Annex III point 5(b) or (c)");
    const p = cat.systemProposals(db, sys.id);
    expect(ids(p)).not.toContain("aia-27-1");
    const md = auditMarkdown(db, sys.id);
    expect(md).toContain("Obligation catalogue: considered, not applied");
    expect(md).toContain("REJECT-REASON the deployer is not within Annex III point 5(b) or (c)");
    expect(md).toMatch(/Proposed by the screening and not yet decided: .*Use in accordance with the instructions for use \(Art\. 26\(1\)\)/);
  });

  it("the report prints an accepted obligation's provenance and the key date its deadline is tied to", () => {
    const sys = system(db);
    c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    cat.acceptProposal(db, sys.id, "aia-26-5", { obligation: "Monitor", actor: "deployer", deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    const md = auditMarkdown(db, sys.id);
    expect(md).toMatch(/2027-12-02 — tied to Applies from: AI Act \(Regulation \(EU\) 2024\/1689\) as amended Art\. 113 as amended by Reg\. \(EU\) 2026\/1744 Art\. 1\(40\)/);
    expect(md).toContain("Accepted from obligation catalogue entry aia-26-5");
  });

  it("a Colorado consequential-decision screening proposes the SB24-205 entry until 2027 and the SB26-189 entry from 1 January 2027", () => {
    const sys = system(db, "CATALOGUE-TEST Colorado tenant screening (fictional)");
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, us_nexus: "yes", us_co_consequential: "yes" }, "");
    const p = cat.systemProposals(db, sys.id);
    expect(ids(p)).toEqual(expect.arrayContaining(["us-colorado-sb24-205-until-2027", "us-colorado-sb26-189-deployer"]));
    expect(ids(p)).not.toContain("us-colorado-consequential");
    const interim = p.pending.find((x) => x.entry.id === "us-colorado-sb24-205-until-2027")!;
    expect(interim.entry.sourceId).toBe("us-colorado-sb24-205");
    expect(interim.deadlineKey).toBe("us-co-sb24-205-duties-application");
    expect(findKeyDate(interim.deadlineKey)!.date).toBe("2026-06-30");
    const admt = p.pending.find((x) => x.entry.id === "us-colorado-sb26-189-deployer")!;
    expect(admt.entry.sourceId).toBe("us-colorado-sb26-189");
    expect(admt.deadlineKey).toBe("us-co-sb26-189-application");
    expect(findKeyDate(admt.deadlineKey)!.date).toBe("2027-01-01");
    // Not proposed when the Colorado question is answered no, or when the US gate is closed.
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, us_nexus: "yes", us_co_consequential: "no" }, "");
    expect(ids(cat.systemProposals(db, sys.id)).filter((id) => id.startsWith("us-colorado"))).toEqual([]);
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, us_nexus: "no", us_co_consequential: "yes" }, "");
    expect(ids(cat.systemProposals(db, sys.id)).filter((id) => id.startsWith("us-colorado"))).toEqual([]);
  });

  it("accepting the SB26-189 entry records a VERIFIED basis on the verified sections; the SB24-205 entry stays REQUIRES UPDATE", () => {
    const sys = system(db, "CATALOGUE-TEST Colorado lender (fictional)");
    c.saveClassification(db, sys.id, { ...HIGH_RISK_DEPLOYER, us_nexus: "yes", us_co_consequential: "yes" }, "");
    const admt = cat.acceptProposal(db, sys.id, "us-colorado-sb26-189-deployer", { obligation: "ADMT notices", actor: "deployer", deadlineKey: "us-co-sb26-189-application" });
    expect(admt.obligation).toMatchObject({ sourceId: "us-colorado-sb26-189", verificationStatus: "VERIFIED", deadline: "2027-01-01" });
    const interim = cat.acceptProposal(db, sys.id, "us-colorado-sb24-205-until-2027", { obligation: "Interim duties", actor: "developer or deployer", deadlineKey: "us-co-sb24-205-duties-application" });
    expect(interim.obligation).toMatchObject({ sourceId: "us-colorado-sb24-205", verificationStatus: "REQUIRES_UPDATE", deadline: "2026-06-30" });
  });

  it("flags a screening saved under another ruleset or other key dates for re-screening", () => {
    const sys = system(db);
    const { row } = c.saveClassification(db, sys.id, HIGH_RISK_DEPLOYER, "");
    expect(cat.systemProposals(db, sys.id).rescreen).toEqual([]);
    db.update(s.classifications).set({ rulesetVersion: "aia-screening-old.1", result: { ...row.result, keyDatesVersion: "key-dates-old" } }).where(eq(s.classifications.id, row.id)).run();
    const reasons = cat.systemProposals(db, sys.id).rescreen;
    expect(reasons).toHaveLength(2);
    expect(reasons[0]).toContain("aia-screening-old.1");
    expect(reasons[1]).toContain("key-dates-old");
  });
});

describe("deadlines tied to key dates", () => {
  let db: DB;
  beforeEach(() => {
    db = memoryDb();
  });

  const moved = (key: string, date: string): KeyDate[] => KEY_DATES.map((d) => (d.key === key ? { ...d, date } : d));

  it("validates dates and ties a deadline to a key date", () => {
    const sys = system(db);
    const base = { sourceId: "", provision: "Art. 26(1)", obligation: "x", actor: "deployer" };
    expect(() => c.addObligation(db, sys.id, { ...base, deadline: "next spring" })).toThrow(/YYYY-MM-DD/);
    expect(() => c.addObligation(db, sys.id, { ...base, deadline: "2027-02-30" })).toThrow(/does not exist/);
    expect(() => c.addObligation(db, sys.id, { ...base, deadlineKey: "no-such-key" })).toThrow(/Unknown key date/);
    const tied = c.addObligation(db, sys.id, { ...base, deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    expect(tied).toMatchObject({ deadline: "2027-12-02", deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    expect(c.addObligation(db, sys.id, { ...base, deadline: "2027-03-31" })).toMatchObject({ deadline: "2027-03-31", deadlineKey: null });
  });

  it("a key-date change moves its tied deadlines, with an audit row, and leaves hand-entered dates alone", () => {
    const sys = system(db);
    const base = { sourceId: "", provision: "Art. 26(1)", obligation: "x", actor: "deployer" };
    const tied = c.addObligation(db, sys.id, { ...base, deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    const own = c.addObligation(db, sys.id, { ...base, deadline: "2027-12-02" });
    const dates = moved("eu-aia-annex-iii-high-risk-application", "2028-02-01");
    // Before the sync, the view already follows the key date and shows the stored date.
    expect(deadlineView(tied, dates)).toMatchObject({ date: "2028-02-01", recorded: "2027-12-02" });
    expect(deadlineText(tied, dates)).toMatch(/^2028-02-01 — tied to .*\(recorded as 2027-12-02\)$/);
    // Every obligation tied to that key moves, the seeded fictional case's included.
    const tiedCount = db.select().from(s.obligations).where(eq(s.obligations.deadlineKey, "eu-aia-annex-iii-high-risk-application")).all().length;
    expect(tiedCount).toBeGreaterThan(1);
    expect(syncTiedDeadlines(db, dates, "key-dates-test")).toBe(tiedCount);
    expect(c.getObligation(db, sys.id, tied.id)!.deadline).toBe("2028-02-01");
    expect(c.getObligation(db, sys.id, own.id)!.deadline).toBe("2027-12-02");
    const audit = listAudit(db).filter((r) => r.entity === "obligation" && r.entityId === tied.id && r.action === "update");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: "key dates (key-dates-test)" });
    expect(syncTiedDeadlines(db, dates, "key-dates-test")).toBe(0);
  });

  it("a key date removed from the file is reported, not silently dropped", () => {
    const sys = system(db);
    const tied = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 26(1)", obligation: "x", actor: "deployer", deadlineKey: "eu-gdpr-application" });
    const without = KEY_DATES.filter((d) => d.key !== "eu-gdpr-application");
    expect(syncTiedDeadlines(db, without)).toBe(0);
    expect(deadlineView(tied, without)).toMatchObject({ date: "2018-05-25", missingKey: "eu-gdpr-application" });
    expect(deadlineText(tied, without)).toContain("no longer in the key dates");
  });
});

describe("matters: accepting in a matter and the progress view", () => {
  let dir: string;
  let store: MatterStore;
  let library: DB;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-m7-"));
    store = new MatterStore(dir);
    library = memoryDb();
  });
  afterEach(() => {
    store.closeAll();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("copies the cited source into the matter, and counts each system's progress", () => {
    const { slug, systemIds } = createMatterFromIntake(store, {
      matter: { slug: "progress-fixture", name: "Progress fixture (fictional)", preparedBy: "Fixture Analyst" },
      organization: { name: "Fixture Assistants Ltd (fictional)" },
      markets: { establishedInEu: "yes", euUsers: "yes", usUsers: "no" },
      systems: [
        { name: "Support chatbot", purpose: "Answers customer questions", builtBy: "in_house", offeredUnderOwnName: "yes", users: "consumers", personalData: "yes", chatbot: "yes" },
        { name: "Invoice reader", purpose: "Extracts invoice fields" },
      ],
    });
    const db = store.db(slug);
    const [chat, reader] = systemIds;
    const before = cat.systemProposals(db, chat);
    expect(ids(before)).toEqual(["aia-4", "aia-50-1", "gdpr-35"]);
    expect(db.select().from(s.sources).all()).toHaveLength(0);
    const { obligation } = cat.acceptProposal(db, chat, "aia-50-1", { obligation: "Disclose the AI", actor: "provider", deadlineKey: "eu-aia-general-application" }, { library });
    expect(obligation.verificationStatus).toBe("VERIFIED");
    expect(db.select().from(s.sources).all().map((x) => x.id)).toEqual(["eu-ai-act-2024-1689"]);
    cat.rejectProposal(db, chat, "gdpr-35", "A DPIA screening is already recorded in the client's privacy programme.");
    c.addControl(db, chat, { description: "Disclosure banner", obligationIds: [obligation.id], status: "implemented" });
    c.addObligation(db, chat, { sourceId: "", provision: "Art. 99", obligation: "Open point", actor: "provider", openQuestion: "Is the banner obvious?" });

    const rows = matterProgress(db);
    expect(rows.map((r) => r.name)).toEqual(["Support chatbot", "Invoice reader"]);
    const a = rows[0];
    expect(a.systemId).toBe(chat);
    expect(a.screening.state).toBe("current");
    expect(a.proposals).toEqual({ pending: 1, accepted: 1, rejected: 1 }); // aia-4 still open
    expect(a.obligations).toEqual({ own: 2, organizationLevel: 0 });
    expect(a.controls).toBe(1);
    const outstanding = cat.systemProposals(db, chat).screening!.result.outstandingQuestions.length;
    expect(a.openQuestions).toBe(1 + outstanding);
    // Art. 50(1): implemented control without evidence (high); Art. 99: no control (high) and an open question (medium).
    expect(a.substantiveGaps).toEqual({ total: 3, high: 2 });
    expect(a.impactAssessment).toEqual({ status: "none", completed: 0, total: c.IA_FIELDS.length });
    expect(a.inventory.total).toBe(c.SYSTEM_FIELD_LABELS.length);
    expect(a.inventory.missing).toContain("Human oversight");
    const b = rows[1];
    expect(b.systemId).toBe(reader);
    expect(b.proposals).toEqual({ pending: 0, accepted: 0, rejected: 0 });
    expect(b.obligations).toEqual({ own: 0, organizationLevel: 0 });
    expect(b.substantiveGaps).toEqual({ total: 0, high: 0 });
  });

  it("never moves the deadlines of a closed matter", () => {
    const { slug, systemIds } = createMatterFromIntake(store, { matter: { slug: "closed-fixture", name: "Closed fixture" }, organization: { name: "Closed Co (fictional)" }, markets: { establishedInEu: "yes", euUsers: "yes", usUsers: "no" }, systems: [{ name: "S" }] });
    const db = store.db(slug);
    const ob = c.addObligation(db, systemIds[0], { sourceId: "", provision: "Art. 26(1)", obligation: "x", actor: "deployer", deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    db.update(s.matterInfo).set({ status: "closed" }).where(eq(s.matterInfo.id, 1)).run();
    expect(syncTiedDeadlines(db, KEY_DATES.map((d) => (d.key === "eu-aia-annex-iii-high-risk-application" ? { ...d, date: "2029-01-01" } : d)))).toBe(0);
    expect(c.getObligation(db, systemIds[0], ob.id)!.deadline).toBe("2027-12-02");
  });
});
