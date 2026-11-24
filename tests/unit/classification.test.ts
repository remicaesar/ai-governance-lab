import sourcesFile from "@/data/seed/sources.json";
import { describe, expect, it } from "vitest";
import { QUESTIONS, screen, naReasonKey, US_RULESET_VERSION } from "@/lib/assessment/classification";

const creditScoring = {
  nx_placed_in_eu: "yes", nx_deployer_in_eu: "yes", nx_output_in_eu: "yes", is_ai_system: "yes", excluded_scope: "no",
  role_provider: "yes", role_deployer: "yes", role_modified: "no",
  p_manipulation: "no", p_vulnerability: "no", p_social_scoring: "no", p_crime_prediction: "no", p_face_scraping: "no",
  p_emotion_work_edu: "no", p_biometric_categorisation: "no", p_realtime_rbi: "no", p_intimate_csam: "no",
  hr_annex_i: "no", hr_annex_iii_area: "5", hr_annex_iii_listed: "yes", hr_profiling: "yes", hr_derogation: "unknown",
  t_interacts: "yes", t_synthetic: "yes", t_emotion_biometric: "no", t_deepfake: "no",
  g_is_gpai_model: "no", g_built_on_gpai: "yes",
  d_personal_data: "yes", d_solely_automated: "yes", d_special_categories: "yes",
  s_consumer_credit: "yes",
  us_nexus: "no",
};

describe("AI Act screening ruleset", () => {
  it("with no answers, every decisive outcome is undetermined and every relevant question is outstanding", () => {
    const r = screen({});
    expect(r.applicability).toBe("undetermined");
    expect(r.prohibited.status).toBe("undetermined");
    expect(r.highRisk.status).toBe("undetermined");
    // Every EU question plus the US gate; the US module's own questions wait for the gate.
    const usModule = QUESTIONS.filter((q) => q.group.startsWith("us_") && q.id !== "us_nexus").length;
    expect(r.outstandingQuestions).toHaveLength(QUESTIONS.length - usModule);
    expect(r.euNexus?.status).toBe("undetermined");
    expect(r.disclaimer).toMatch(/not a legal classification/);
  });

  it("indicates high risk for credit scoring with profiling, with the amended Annex III date and FRIA", () => {
    const r = screen(creditScoring);
    expect(r.highRisk.status).toBe("indicated");
    expect(r.highRisk.route).toBe("Art. 6(2) / Annex III point 5");
    expect(r.highRisk.applicationDate).toBe("2027-12-02");
    expect(r.sectoral.map((f) => f.ref)).toContain("AI Act Art. 27(1)");
    expect(r.privacy.map((f) => f.ref)).toContain("GDPR Art. 22; C-634/21");
    expect(r.transparency.map((f) => f.ref)).toContain("Art. 50(1)");
    expect(r.roles.notes[0].text).toMatch(/both provider and deployer/);
    // hr_derogation is unknown but irrelevant: profiling means the derogation cannot apply.
    expect(r.outstandingQuestions).toHaveLength(0);
    expect(r.euNexus?.status).toBe("indicated");
  });

  it("profiling defeats the Art. 6(3) derogation even if a condition is claimed", () => {
    expect(screen({ ...creditScoring, hr_derogation: "yes" }).highRisk.status).toBe("indicated");
  });

  it("without profiling, a claimed derogation yields 'not indicated' plus the documentation duty", () => {
    const r = screen({ ...creditScoring, hr_profiling: "no", hr_derogation: "yes" });
    expect(r.highRisk.status).toBe("not_indicated_on_answers");
    expect(r.highRisk.findings[0].text).toMatch(/document this assessment/);
  });

  it("missing profiling facts keep the Annex III outcome undetermined", () => {
    expect(screen({ ...creditScoring, hr_profiling: "unknown" }).highRisk.status).toBe("undetermined");
  });

  it("flags a possible prohibited practice and uses the Annex I date for Annex I systems", () => {
    const r = screen({ ...creditScoring, p_social_scoring: "yes", hr_annex_i: "yes" });
    expect(r.prohibited.status).toBe("indicated");
    expect(r.prohibited.flags[0].ref).toBe("Art. 5(1)(c)");
    expect(r.highRisk.applicationDate).toBe("2028-08-02");
  });

  it("does not count high-risk follow-up questions as outstanding when no Annex III area applies", () => {
    const r = screen({ ...creditScoring, hr_annex_iii_area: "none", hr_annex_iii_listed: "unknown", hr_profiling: "unknown", hr_derogation: "unknown" });
    expect(r.outstandingQuestions).toHaveLength(0);
    expect(r.highRisk.status).toBe("not_indicated_on_answers");
  });

  it("accepts 'not applicable' only with a reason, and lists it with the reason", () => {
    const noReason = screen({ ...creditScoring, s_consumer_credit: "na" });
    expect(noReason.outstandingQuestions.map((f) => f.text).join()).toMatch(/not applicable without a reason/);
    const withReason = screen({ ...creditScoring, s_consumer_credit: "na", [naReasonKey("s_consumer_credit")]: "Business lending only" });
    expect(withReason.outstandingQuestions).toHaveLength(0);
    expect(withReason.notApplicable).toEqual([expect.objectContaining({ reason: "Business lending only", ref: expect.stringContaining("2023/2225") })]);
    expect(withReason.sectoral).toHaveLength(0);
  });

  it("refuses 'not applicable' on the core applicability facts", () => {
    const r = screen({ ...creditScoring, is_ai_system: "na", [naReasonKey("is_ai_system")]: "x" });
    expect(r.applicability).toBe("undetermined");
    expect(r.outstandingQuestions.map((f) => f.text).join()).toMatch(/not an available answer/);
  });

  it("treats N/A on an Annex III decision question as unknown when an area is selected", () => {
    const r = screen({ ...creditScoring, hr_profiling: "na", [naReasonKey("hr_profiling")]: "x" });
    expect(r.highRisk.status).toBe("undetermined");
    expect(r.highRisk.findings.map((f) => f.text).join()).toMatch(/marked not applicable/);
  });

  it("derives the EU nexus from the Art. 2(1) facts and says what it depends on", () => {
    const none = { nx_placed_in_eu: "no", nx_deployer_in_eu: "no", nx_output_in_eu: "no" };
    expect(screen({ ...creditScoring, ...none }).euNexus?.status).toBe("not_indicated_on_answers");
    expect(screen({ ...creditScoring, ...none }).applicability).toBe("not_indicated_on_answers");
    const depends = screen({ ...creditScoring, nx_placed_in_eu: "no", nx_deployer_in_eu: "no", nx_output_in_eu: "unknown" });
    expect(depends.euNexus?.status).toBe("undetermined");
    expect(depends.euNexus?.basis[0].text).toMatch(/Art. 2\(1\)\(c\)/);
    expect(screen({ eu_nexus: "yes" }).euNexus?.status).toBe("indicated"); // older answer sets
  });

  it("runs the US module only behind its gate, with its own ruleset version and a caveat on each finding whose reference was not fully checked", () => {
    const off = screen({ ...creditScoring, us_payments: "yes" });
    expect(off.modules?.[0]).toMatchObject({ rulesetVersion: US_RULESET_VERSION, gate: "not_indicated_on_answers", findings: [] });
    const on = screen({ ...creditScoring, us_nexus: "yes", us_ai_claims: "yes", us_payments: "yes", us_securities: "yes", us_biometric: "yes" });
    const us = on.modules![0];
    expect(us.gate).toBe("indicated");
    expect(us.findings.map((f) => f.ref).join()).toMatch(/Regulation E.*/);
    expect(us.findings).toHaveLength(4);
    expect(us.caveat).toMatch(/checked against primary text on 2026-11-17/);
    const byRef = (needle: string) => us.findings.find((f) => f.ref.includes(needle))!;
    expect(byRef("Regulation E").caveat).toMatch(/^PARTLY VERIFIED reference \(checked 2026-11-17\): .*UCC Article 4A/);
    expect(byRef("FTC Act").caveat).toBeUndefined();
    expect(byRef("Regulation D").caveat).toMatch(/^PARTLY VERIFIED reference \(checked 2026-11-17\): .*only 17 CFR 230\.502\(c\)/);
    expect(byRef("BIPA").caveat).toMatch(/^PARTLY VERIFIED/);
    // With the gate open, the other US questions become outstanding.
    expect(on.outstandingQuestions.some((f) => f.ref.includes("FCRA"))).toBe(true);
  });

  it("screens Colorado consequential decisions under SB24-205 before 1 January 2027 and SB26-189 (ADMT) from that date", () => {
    const q = QUESTIONS.find((x) => x.id === "us_co_consequential")!;
    expect(q.text).toMatch(/materially influence/);
    expect(q.ref).toMatch(/SB24-205/);
    expect(q.ref).toMatch(/SB26-189/);
    expect(q.refCheck).toMatchObject({ status: "partly", checked: "2026-11-25" });
    expect(q.refCheck!.sourceIds).toEqual(["us-colorado-sb26-189", "us-colorado-sb24-205"]);
    expect(q.refCheck!.note).toMatch(/SB25B-004/);

    const off = screen({ us_nexus: "yes", us_co_consequential: "no" }).modules![0];
    expect(off.findings).toEqual([]);
    const us = screen({ us_nexus: "yes", us_co_consequential: "yes" }).modules![0];
    expect(us.rulesetVersion).toBe("us-screening-2026-11-25");
    expect(us.findings).toHaveLength(1);
    const f = us.findings[0];
    // Before 1 January 2027: SB24-205's high-risk AI duties, postponed to 30 June 2026 by SB25B-004.
    expect(f.text).toMatch(/before 1 January 2027.*SB24-205.*30 June 2026/);
    expect(f.text).toMatch(/risk management/);
    // From 1 January 2027: SB26-189's automated decision-making technology rules.
    expect(f.text).toMatch(/on or after 1 January 2027.*SB26-189/);
    expect(f.text).toMatch(/automated decision-making technology/);
    expect(f.text).toMatch(/30 days/);
    expect(f.text).toMatch(/meaningful human review/);
    expect(f.text).not.toMatch(/confirm the current effective date/);
    expect(f.caveat).toMatch(/^PARTLY VERIFIED reference \(checked 2026-11-25\)/);
  });

  it("records a reference check for every US question but the gate, naming library records that exist", () => {
    const ids = new Set(sourcesFile.sources.map((x) => x.id));
    for (const q of QUESTIONS.filter((x) => x.group === "us_federal" || x.group === "us_state")) {
      if (q.id === "us_nexus") {
        expect(q.refCheck).toBeUndefined();
        continue;
      }
      expect(q.refCheck, q.id).toBeDefined();
      expect(q.refCheck!.note.length, q.id).toBeGreaterThan(30);
      for (const id of q.refCheck!.sourceIds) expect(ids.has(id), `${q.id} -> ${id}`).toBe(true);
      // A verified reference rests on at least one VERIFIED library record.
      if (q.refCheck!.status === "verified") expect(q.refCheck!.sourceIds.some((id) => sourcesFile.sources.find((x) => x.id === id)!.verificationStatus === "VERIFIED"), q.id).toBe(true);
    }
    expect(screen({ us_nexus: "yes", us_legal_services: "yes" }).modules![0].findings[0].caveat).toMatch(/^UNVERIFIED reference/);
  });

  it("never emits wording that asserts compliance or a definitive classification", () => {
    const text = JSON.stringify(screen(creditScoring)).toLowerCase();
    expect(text).not.toMatch(/\bis compliant\b|\bcertif(y|ied)\b|\bdefinitely\b/);
  });
});
