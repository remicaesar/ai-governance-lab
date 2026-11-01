import { describe, expect, it } from "vitest";
import { QUESTIONS, screen } from "@/lib/assessment/classification";

const creditScoring = {
  eu_nexus: "yes", is_ai_system: "yes", excluded_scope: "no",
  role_provider: "yes", role_deployer: "yes", role_modified: "no",
  p_manipulation: "no", p_vulnerability: "no", p_social_scoring: "no", p_crime_prediction: "no", p_face_scraping: "no",
  p_emotion_work_edu: "no", p_biometric_categorisation: "no", p_realtime_rbi: "no", p_intimate_csam: "no",
  hr_annex_i: "no", hr_annex_iii_area: "5", hr_annex_iii_listed: "yes", hr_profiling: "yes", hr_derogation: "unknown",
  t_interacts: "yes", t_synthetic: "yes", t_emotion_biometric: "no", t_deepfake: "no",
  g_is_gpai_model: "no", g_built_on_gpai: "yes",
  d_personal_data: "yes", d_solely_automated: "yes", d_special_categories: "yes",
  s_consumer_credit: "yes",
};

describe("AI Act screening ruleset", () => {
  it("with no answers, every decisive outcome is undetermined and every question is outstanding", () => {
    const r = screen({});
    expect(r.applicability).toBe("undetermined");
    expect(r.prohibited.status).toBe("undetermined");
    expect(r.highRisk.status).toBe("undetermined");
    expect(r.outstandingQuestions).toHaveLength(QUESTIONS.length);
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
    expect(r.outstandingQuestions).toHaveLength(1); // hr_derogation unknown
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

  it("never emits wording that asserts compliance or a definitive classification", () => {
    const text = JSON.stringify(screen(creditScoring)).toLowerCase();
    expect(text).not.toMatch(/\bis compliant\b|\bcertif(y|ied)\b|\bdefinitely\b/);
  });
});
