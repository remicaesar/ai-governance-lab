import { describe, expect, it } from "vitest";
import { getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const L1 = "w4-l1-existing-law";
const L2 = "w4-l2-risk-based-regulation";
const L3 = "w4-l3-enforcement-architecture";
const L4 = "w4-l4-markets-openness-power";
const WEEK4 = [L1, L2, L3, L4];
const NOTE = "not yet verified in the library";

const paragraphs = (slug: string) => getLesson(slug)!.body.split(/\n\s*\n/);
/** True when some paragraph of the lesson names `named` and carries the not-yet-verified note. */
const namedAsUnverified = (slug: string, named: string) => paragraphs(slug).some((p) => p.includes(named) && p.includes(NOTE));
/** Asserts each provision is in the lesson's provisions table and resolves VERIFIED. */
const expectVerifiedRows = (db: ReturnType<typeof memoryDb>, slug: string, rows: readonly (readonly [string, string])[]) => {
  const lesson = getLesson(slug)!;
  for (const [src, p] of rows) {
    expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p && !r.unverifiedShown), `${slug}: ${src} ${p} in the table`).toBe(true);
    expect(provisionBasis(db, src, p).status, `${slug}: ${src} ${p}`).toBe("VERIFIED");
  }
};

/**
 * Week 4 reads the law as policy: what already applies, how the AI Act chose
 * its instruments, who enforces them and what they do to markets. It follows
 * the rule of Weeks 2 and 3: a lesson states as law only provisions recorded
 * VERIFIED in the library. Every provision cited in a provisions table, a
 * `[[src:…]]` body link or a quiz `sourceRef`, and every provision a reading
 * names, resolves VERIFIED through provisionBasis, except provisions rows
 * flagged `unverifiedShown`, which are badged with their own (lower) status
 * and must not resolve VERIFIED. Provisions not yet signed off are named in
 * the text with the not-yet-verified note.
 */
describe("Week 4 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 4, which is full, and each parses with diagnostic questions, exercises and a quiz of eight questions", () => {
    const week = getWeek(4)!;
    expect(week.lessons).toEqual(WEEK4);
    expect(week.status).toBe("full");
    for (const slug of WEEK4) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(4);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      expect(lesson!.exercises.length, slug).toBeGreaterThanOrEqual(3);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBe(8);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
      expect(quiz!.questions.filter((q) => q.sourceRef).length, `${slug}: every question has a sourceRef`).toBe(quiz!.questions.length);
    }
  });

  it("follow the week's quiz blueprint: at least half POLICY_ANALYSIS, the rest LEGAL_ANALYSIS and GOVERNANCE_DESIGN", () => {
    const questions = WEEK4.flatMap((slug) => getQuiz(getLesson(slug)!.quizId!)!.questions);
    expect(questions).toHaveLength(32);
    const policy = questions.filter((q) => q.competency === "POLICY_ANALYSIS").length;
    expect(policy * 2).toBeGreaterThanOrEqual(questions.length);
    for (const q of questions) expect(["POLICY_ANALYSIS", "LEGAL_ANALYSIS", "GOVERNANCE_DESIGN"], q.id).toContain(q.competency);
    expect(getWeek(4)!.deliverable).toContain("4 quizzes of 8 items");
  });

  it("state the date of the law they rely on", () => {
    for (const slug of WEEK4) expect(getLesson(slug)!.body, slug).toContain("as of 10 December 2026");
  });

  it("every provision a Week 4 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK4) {
      const lesson = getLesson(slug)!;
      const all = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      for (const c of all.filter((x) => x.unverifiedShown)) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} flagged row ${c.sourceId} ${c.pinpoint} is now verified: drop the flag`).not.toBe("VERIFIED");
      }
      const cites = all.filter((c) => !c.unverifiedShown);
      expect(cites.length, slug).toBeGreaterThan(8);
      const readings = [...lesson.primaryReadings, ...lesson.secondaryReadings].filter((r) => parseProvisions(r.pinpoint).structured);
      for (const c of [...cites, ...readings.map((r) => ({ origin: "reading", ...r }))]) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`).toBe("VERIFIED");
      }
      const ids = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId);
      const records = getSourcesByIds(db, ids);
      for (const id of ids) expect(records.has(id), `${slug} ${id}`).toBe(true);
    }
  });

  it("lists the provisions not yet signed off as flagged rows badged with their own status", () => {
    const expected: [string, string, string, "VERIFIED" | "UNVERIFIED" | "REQUIRES_UPDATE", "provision" | "record"][] = [
      [L1, "eu-gdpr-2016-679", "Art. 13(2)(f)", "UNVERIFIED", "provision"],
      [L1, "eu-ucpd-2005-29", "Art. 6", "UNVERIFIED", "provision"],
      [L1, "eu-ucpd-2005-29", "Art. 7", "UNVERIFIED", "provision"],
      [L1, "eu-pld-2024-2853", "Art. 7", "UNVERIFIED", "provision"],
      [L1, "eu-pld-2024-2853", "Art. 10", "UNVERIFIED", "provision"],
      [L1, "eu-gender-goods-services-2004-113", "Art. 5", "UNVERIFIED", "provision"],
      [L2, "eu-ai-act-2024-1689", "Art. 7(1)", "UNVERIFIED", "provision"],
      [L3, "eu-ai-act-2024-1689", "Art. 78", "UNVERIFIED", "provision"],
      [L3, "eu-ai-act-2024-1689", "Art. 101", "UNVERIFIED", "provision"],
      [L3, "eu-ai-act-2024-1689", "Art. 99(6)", "UNVERIFIED", "provision"],
      [L4, "eu-ai-act-2024-1689", "Art. 53(1)-(2)", "UNVERIFIED", "provision"],
      [L4, "eu-ai-act-2024-1689", "Annex XIII", "UNVERIFIED", "provision"],
      [L4, "eu-ai-act-2024-1689", "Art. 101", "UNVERIFIED", "provision"],
      [L4, "tr-law-4054", "Art. 4", "UNVERIFIED", "provision"],
      [L4, "tr-law-4054", "Art. 6", "UNVERIFIED", "provision"],
    ];
    for (const [slug, src, p, status, scope] of expected) {
      const rows = getLesson(slug)!.provisions;
      const i = rows.findIndex((r) => r.sourceId === src && r.pinpoint === p);
      expect(i, `${slug} ${src} ${p}`).toBeGreaterThanOrEqual(0);
      expect(rows[i].unverifiedShown, p).toBe(true);
      expect(rows[i].why, `${src} ${p}`).toMatch(/Not yet verified in this library|Requires update/);
      expect(citationBadges(db, rows, "provision")[i], `${src} ${p}`).toMatchObject({ status, scope });
    }
  });

  it("lesson (a) covers only the existing-law layers Week 3 left out, from verified text, and names what is not verified", () => {
    expectVerifiedRows(db, L1, [
      ["eu-gdpr-2016-679", "Art. 5(1)(b)-(d)"],
      ["eu-gdpr-2016-679", "Art. 6(4)"],
      ["eu-gdpr-2016-679", "Art. 9(1)"],
      ["eu-gdpr-2016-679", "Art. 25(1)-(2)"],
      ["eu-race-equality-2000-43", "Art. 2(2)(b)"],
      ["eu-race-equality-2000-43", "Art. 3(2)"],
      ["eu-race-equality-2000-43", "Art. 8(1)"],
      ["eu-ucpd-2005-29", "Art. 5(2)"],
      ["eu-pld-2024-2853", "Art. 2(1)"],
      ["eu-pld-2024-2853", "Art. 21"],
      ["eu-dsm-copyright-2019-790", "Art. 4(3)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(6)"],
    ]);
    const lesson = getLesson(L1)!;
    const body = lesson.body;
    // The conditional lesson of the benchmark plan: Week 3's Türkiye and US statutes stay out, and GDPR Art. 22 appears only as a cross-reference to Week 3.
    for (const src of ["tr-law-6698", "us-ecoa-15-usc-1691", "us-reg-b-12-cfr-1002", "us-fcra-15-usc-1681"]) {
      expect(lesson.provisions.some((r) => r.sourceId === src), src).toBe(false);
    }
    const art22 = lesson.provisions.filter((r) => r.sourceId === "eu-gdpr-2016-679" && /^Art\. 22\b/.test(r.pinpoint));
    expect(art22).toHaveLength(1);
    expect(art22[0].why).toMatch(/Week 3/);
    for (const named of ["Art. 13(2)(f)", "Arts. 6 and 7", "Art. 7 governs defectiveness", "Art. 4(4)", "Art. 53"]) expect(namedAsUnverified(L1, named), named).toBe(true);
    expect(body).toContain("8 December 2026");
    expect(body).toMatch(/\*Interpretation:\*/);
  });

  it("lesson (b) analyses the Art. 6(3) self-assessment and the 2026 deferral as instrument choices, with a seven-step impact analysis and both sides steelmanned", () => {
    expectVerifiedRows(db, L2, [
      ["eu-ai-act-2024-1689", "Art. 6(3)"],
      ["eu-ai-act-2024-1689", "Art. 6(4)"],
      ["eu-ai-act-2024-1689", "Art. 49(2)"],
      ["eu-ai-act-2024-1689", "Art. 80(1)"],
      ["eu-ai-act-2024-1689", "Art. 80(7)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(40)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(42)"],
    ]);
    const body = getLesson(L2)!.body;
    for (const step of ["Problem and baseline", "Options", "Costs", "Benefits", "Distribution", "Uncertainty", "Evidence that would change the view"]) expect(body, step).toContain(`**${step}.**`);
    expect(namedAsUnverified(L2, "Art. 7"), "Art. 7").toBe(true);
    const exercises = getLesson(L2)!.exercises.map((e) => e.prompt).join("\n");
    expect(exercises).toMatch(/Quillmere's loan applicants/);
    expect(exercises).toMatch(/explanatory memorandum/);
  });

  it("lesson (c) maps the enforcement bodies and their powers, traces a QPD Engine complaint and compares four architectures", () => {
    expectVerifiedRows(db, L3, [
      ["eu-ai-act-2024-1689", "Art. 70(1)-(3)"],
      ["eu-ai-act-2024-1689", "Art. 74(6)"],
      ["eu-ai-act-2024-1689", "Art. 74(8)"],
      ["eu-ai-act-2024-1689", "Art. 79(1)-(2)"],
      ["eu-ai-act-2024-1689", "Art. 85"],
      ["eu-ai-act-2024-1689", "Art. 86(1)"],
      ["eu-ai-act-2024-1689", "Art. 88(1)"],
      ["eu-ai-act-2024-1689", "Art. 99(3)"],
      ["eu-ai-act-consolidated", "Art. 99(4)"],
      ["eu-ai-act-2024-1689", "Art. 99(5)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(31)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(34)"],
    ]);
    const body = getLesson(L3)!.body;
    for (const named of ["Art. 78", "Art. 101", "Law No. 4054"]) expect(namedAsUnverified(L3, named), named).toBe(true);
    for (const j of ["**United Kingdom.**", "**United States.**", "**Türkiye.**"]) expect(body, j).toContain(j);
    expect(paragraphs(L3).some((p) => p.includes("[[src:uk-ai-regulation-response-2024|") && /not legislation/.test(p)), "UK principles labelled as policy").toBe(true);
    expect(getLesson(L3)!.exercises.some((e) => e.prompt.includes("Velderhaven") && e.prompt.includes("Art. 70(3)")), "the brief's capacity section").toBe(true);
  });

  it("lesson (d) teaches the general-purpose model rules, openness and competition law from verified text, and names Art. 53 and Law No. 4054 as unverified", () => {
    expectVerifiedRows(db, L4, [
      ["eu-ai-act-2024-1689", "Art. 3(63)"],
      ["eu-ai-act-2024-1689", "Art. 51(2)"],
      ["eu-ai-act-2024-1689", "Art. 52(1)-(3)"],
      ["eu-ai-act-2024-1689", "Art. 55(1)"],
      ["eu-ai-act-2024-1689", "Art. 2(12)"],
      ["eu-ai-act-2024-1689", "Art. 54(6)"],
      ["eu-ai-act-consolidated", "Art. 25(4)"],
      ["eu-ai-act-consolidated", "Art. 113"],
      ["eu-tfeu-competition", "Art. 101(1)"],
      ["eu-tfeu-competition", "Art. 102"],
    ]);
    expect(namedAsUnverified(L4, "Art. 53"), "Art. 53").toBe(true);
    expect(namedAsUnverified(L4, "Law No. 4054"), "Law No. 4054").toBe(true);
    expect(namedAsUnverified(L4, "Annex XIII"), "Annex XIII").toBe(true);
    expect(getLesson(L4)!.provisions.find((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === "Art. 51(2)")!.why).toContain("10^25");
    const steelman = getLesson(L4)!.exercises.find((e) => e.id === "w4-l4-ex1")!;
    expect(steelman.prompt).toMatch(/states the opposing view as its proponents would/);
    expect(steelman.prompt).toMatch(/not yet verified in the library/);
    // The BIS rule is relied on for what its record verifies, never for its operative text.
    expect(paragraphs(L4).some((p) => p.includes("[[src:us-bis-remote-access-ifr-2026|") && /were not read/.test(p))).toBe(true);
  });

  it("the week's assignment is the Velderhaven policy brief, with an enforcement-capacity section and a steelman criterion", () => {
    const week = getWeek(4)!;
    expect(week.assignment.exerciseRef).toEqual({ caseId: "public-benefits-eligibility", exerciseId: "policy-brief" });
    const ex = getCaseExercise("public-benefits-eligibility", "policy-brief")!;
    expect(ex.week).toBe(4);
    expect(ex.prompt).toMatch(/enforcement capacity/);
    expect(ex.links.some((l) => l.system === "overpayment-score")).toBe(true);
    expect(ex.rubric.map((r) => r.id)).toEqual(["options", "law", "evidence", "institutions", "steelman", "recommendation", "sources"]);
    const byId = Object.fromEntries(ex.rubric.map((r) => [r.id, r.description]));
    expect(byId.law).toMatch(/Annex III point 5\(a\)[\s\S]*point 5\(b\)[\s\S]*2 December 2027[\s\S]*Art\. 27\(1\)[\s\S]*Art\. 5\(1\)\(c\)[\s\S]*Art\. 22/);
    expect(byId.evidence).toMatch(/Kleinberg[\s\S]*Chouldechova[\s\S]*feedback|loop/);
    expect(byId.institutions).toMatch(/Art\. 70\(1\)[\s\S]*Art\. 70\(3\)[\s\S]*Art\. 85[\s\S]*Art\. 77/);
    expect(ex.rubric.find((r) => r.id === "steelman")!.criterion).toBe("States the opposing view as its proponents would");
    expect(byId.sources).toMatch(/Council of Europe[\s\S]*not yet verified in the library/);
    for (const r of ex.rubric.slice(0, 5)) expect(r.description, r.id).toMatch(/4 points[\s\S]*2-3 points[\s\S]*0-1 point/);
    for (const id of ex.sourceIds) expect(getSourcesByIds(db, [id]).has(id), id).toBe(true);
  });

  it("the week's reading notes never call a VERIFIED record unverified", () => {
    const week = getWeek(4)!;
    const records = getSourcesByIds(db, week.readings.map((r) => r.sourceId));
    for (const r of week.readings) {
      expect(records.has(r.sourceId), r.sourceId).toBe(true);
      const status = records.get(r.sourceId)!.verificationStatus;
      if (/UNVERIFIED/.test(r.note)) expect(status, r.sourceId).not.toBe("VERIFIED");
    }
  });
});
