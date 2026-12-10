import { describe, expect, it } from "vitest";
import { getCase, getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const L1 = "w6-l1-provisions-to-controls";
const L2 = "w6-l2-data-testing-release";
const L3 = "w6-l3-procurement-vendors";
const L4 = "w6-l4-production-incidents";
const WEEK6 = [L1, L2, L3, L4];
const NOTE = "not yet verified in the library";
const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const GDPR = "eu-gdpr-2016-679";
const QUILLMERE = "fintech-credit-scoring";
const BANDS = /4 points[\s\S]*2-3 points[\s\S]*0-1/;

const paragraphs = (slug: string) => getLesson(slug)!.body.split(/\n\s*\n/);
/** True when some paragraph of the lesson names `named` and carries the not-yet-verified note. */
const namedAsUnverified = (slug: string, named: string) => paragraphs(slug).some((p) => p.includes(named) && p.includes(NOTE));

/**
 * Week 6 governs the lifecycle of a high-risk system (controls; data, testing
 * and release; vendors; monitoring and incidents) under the Week 2 rule: a
 * lesson states as law only provisions recorded VERIFIED in the library. Every
 * provision cited in a provisions table, a `[[src:…]]` body link or a quiz
 * `sourceRef`, and every provision a reading names, resolves VERIFIED through
 * provisionBasis, except provisions rows flagged `unverifiedShown`, which are
 * badged with their own (lower) status and must not resolve VERIFIED. Annex IV,
 * Art. 53 and Art. 78, verified since 2026-12-10 and taught in Week 2, are cited
 * without the not-yet-verified note.
 */
describe("Week 6 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 6, which is full, and each parses with diagnostic questions, exercises and a quiz of ten questions, each with a sourceRef", () => {
    const week = getWeek(6)!;
    expect(week.lessons).toEqual(WEEK6);
    expect(week.status).toBe("full");
    for (const slug of WEEK6) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(6);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      expect(lesson!.exercises.length, slug).toBeGreaterThanOrEqual(3);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(10);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
      expect(quiz!.questions.filter((q) => q.sourceRef).length, `${slug}: every question has a sourceRef`).toBe(quiz!.questions.length);
      for (const q of quiz!.questions) expect(q.options.some((o) => o.id === q.correct), `${slug} ${q.id}`).toBe(true);
    }
  });

  it("meet the week's quiz blueprint: at least 40% operational compliance, 25% governance design, 25% legal analysis and 10% technical understanding", () => {
    const questions = WEEK6.flatMap((slug) => getQuiz(getLesson(slug)!.quizId!)!.questions);
    const share = (c: string) => questions.filter((q) => q.competency === c).length / questions.length;
    expect(share("OPERATIONAL_COMPLIANCE")).toBeGreaterThanOrEqual(0.4);
    expect(share("GOVERNANCE_DESIGN")).toBeGreaterThanOrEqual(0.25);
    expect(share("LEGAL_ANALYSIS")).toBeGreaterThanOrEqual(0.25);
    expect(share("TECHNICAL_UNDERSTANDING")).toBeGreaterThanOrEqual(0.1);
    // Every quiz assesses at least three competencies, so no single answer swings a competency on its own.
    for (const slug of WEEK6) expect(new Set(getQuiz(getLesson(slug)!.quizId!)!.questions.map((q) => q.competency)).size, slug).toBeGreaterThanOrEqual(3);
  });

  it("state the date of the law they rely on", () => {
    for (const slug of WEEK6) expect(getLesson(slug)!.body, slug).toContain("as of 10 December 2026");
  });

  it("every provision a Week 6 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK6) {
      const lesson = getLesson(slug)!;
      const all = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      for (const c of all.filter((x) => x.unverifiedShown)) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} flagged row ${c.sourceId} ${c.pinpoint} is now verified: drop the flag`).not.toBe("VERIFIED");
      }
      const cites = all.filter((c) => !c.unverifiedShown);
      expect(cites.length, slug).toBeGreaterThan(15);
      const readings = [...lesson.primaryReadings, ...lesson.secondaryReadings].filter((r) => parseProvisions(r.pinpoint).structured);
      for (const c of [...cites, ...readings.map((r) => ({ origin: "reading", ...r }))]) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`).toBe("VERIFIED");
      }
      const ids = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId);
      const records = getSourcesByIds(db, ids);
      for (const id of ids) expect(records.has(id), `${slug} ${id}`).toBe(true);
      // A reading note never calls a VERIFIED record unverified.
      for (const r of [...lesson.primaryReadings, ...lesson.secondaryReadings]) {
        if (/UNVERIFIED/.test(r.note)) expect(records.get(r.sourceId)!.verificationStatus, `${slug} ${r.sourceId}`).not.toBe("VERIFIED");
      }
    }
  });

  it("lists the replaced paragraphs as flagged rows badged with their own status", () => {
    const expected: [string, string, string, "REQUIRES_UPDATE"][] = [
      [L1, AIA, "Art. 11(1)", "REQUIRES_UPDATE"],
      [L1, AIA, "Art. 17(2)", "REQUIRES_UPDATE"],
      [L2, AIA, "Art. 10(1)", "REQUIRES_UPDATE"],
      [L3, AIA, "Art. 25(4)", "REQUIRES_UPDATE"],
      [L4, AIA, "Art. 72(3)", "REQUIRES_UPDATE"],
    ];
    for (const [slug, src, p, status] of expected) {
      const rows = getLesson(slug)!.provisions;
      const i = rows.findIndex((r) => r.sourceId === src && r.pinpoint === p);
      expect(i, `${slug} ${src} ${p}`).toBeGreaterThanOrEqual(0);
      expect(rows[i].unverifiedShown, p).toBe(true);
      expect(rows[i].why, `${src} ${p}`).toMatch(/Requires update/);
      expect(citationBadges(db, rows, "provision")[i], `${src} ${p}`).toMatchObject({ status, scope: "provision" });
    }
  });

  const cited = (slug: string, pairs: readonly (readonly [string, string])[]) => {
    const lesson = getLesson(slug)!;
    for (const [src, p] of pairs) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p && !r.unverifiedShown), `${slug} ${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
  };

  it("lesson (a) turns the provider's and deployer's duties into controls from verified text and cites Annex IV, which Week 2 teaches, without calling it unverified", () => {
    cited(L1, [
      [AIA, "Art. 9(2)"],
      [AIA, "Art. 9(5)"],
      [AIA, "Art. 9(8)"],
      [AIA, "Art. 16"],
      [AIA, "Art. 17(1)"],
      [AIA, "Art. 17(4)"],
      [AIA, "Art. 18(1)"],
      [AIA, "Art. 19(1)"],
      [AIA, "Art. 26(2)"],
      [AIA, "Art. 26(11)"],
      [OMNIBUS, "Art. 1(5)"],
      [OMNIBUS, "Art. 1(10)"],
      [OMNIBUS, "Art. 1(11)"],
      [OMNIBUS, "Art. 1(40)"],
    ]);
    const body = getLesson(L1)!.body;
    for (const s of ["Design effectiveness", "Operating effectiveness", "prior defined metrics and probabilistic thresholds", "2 December 2027", "an accountability framework setting out the responsibilities"]) expect(body, s).toContain(s);
    for (const org of ["Quillmere", "Corvane", "Tidewren", "Velderhaven"]) expect(body, org).toContain(org);
    expect(getLesson(L1)!.provisions.find((r) => r.sourceId === AIA && r.pinpoint === "Annex IV")?.unverifiedShown, "Annex IV").toBeFalsy();
    expect(namedAsUnverified(L1, "Annex IV"), "Annex IV").toBe(false);
    // The financial-institution deeming is read as interpretation, and Quillmere's licence status is flagged as the open fact.
    expect(paragraphs(L1).some((p) => p.includes("deeming") && p.includes("*Interpretation") && p.includes("Union* financial services law")), "deeming labelled").toBe(true);
    expect(getLesson(L1)!.exercises.some((e) => e.prompt.includes("Exercise 4")), "points to the week's assignment").toBe(true);
  });

  it("lesson (b) teaches data governance, Art. 4a, testing and release gates from verified text", () => {
    cited(L2, [
      [AIA, "Art. 3(23)"],
      [AIA, "Art. 10(2)"],
      [AIA, "Art. 10(3)"],
      [AIA, "Art. 9(8)"],
      [AIA, "Art. 15(5)"],
      [AIA, "Art. 43(2)"],
      [AIA, "Art. 43(4)"],
      [AIA, "Art. 49(1)"],
      [AIA, "Art. 25(1)(b)"],
      [OMNIBUS, "Art. 1(6)"],
      [OMNIBUS, "Art. 1(9)"],
      [GDPR, "Art. 5(1)"],
      [GDPR, "Art. 6(4)"],
      [GDPR, "Art. 9(1)"],
      [GDPR, "Art. 32(1)"],
    ]);
    const body = getLesson(L2)!.body;
    expect(body).toContain("cannot be effectively fulfilled by processing other data, including synthetic or anonymised data");
    expect(body).toContain("This paragraph does not create any obligation to conduct such bias detection and correction.");
    expect(body).toContain("which does not provide for the involvement of a notified body");
    expect(body).toMatch(/Technical background/);
    for (const paper of ["gebru-2021-datasheets", "mitchell-2019-model-cards", "reuel-2024-open-problems-tag"]) expect(body, paper).toContain(`[[src:${paper}|Abstract]]`);
    expect(getLesson(L2)!.provisions.find((r) => r.sourceId === AIA && r.pinpoint === "Annex IV")?.unverifiedShown, "Annex IV").toBeFalsy();
    expect(namedAsUnverified(L2, "Annex IV"), "Annex IV").toBe(false);
    expect(namedAsUnverified(L2, "OWASP"), "OWASP list").toBe(true);
    expect(getLesson(L2)!.exercises.some((e) => e.prompt.includes("Exercise 4a")), "links the evaluation-design lab").toBe(true);
  });

  it("lesson (c) ties vendor terms to Art. 25(4) as replaced and to GDPR Art. 28, cites Art. 53, which Week 2 teaches, without calling it unverified, and links the addendum exercise", () => {
    cited(L3, [
      [OMNIBUS, "Art. 1(12)"],
      [OMNIBUS, "Art. 1(38)(b)"],
      [AIA, "Art. 25(1)"],
      [AIA, "Art. 25(5)"],
      [AIA, "Art. 23(1)"],
      [AIA, "Art. 26(1)"],
      [GDPR, "Art. 28(2)"],
      [GDPR, "Art. 28(3)"],
      [GDPR, "Art. 28(10)"],
      [GDPR, "Art. 33(2)"],
      ["eu-pld-2024-2853", "Art. 2(1)"],
      ["eu-pld-2024-2853", "Art. 4(1)"],
    ]);
    const body = getLesson(L3)!.body;
    expect(body).toContain("shall, by written agreement, specify the necessary information, capabilities, technical access and other assistance");
    expect(body).toContain("other than general-purpose AI models");
    expect(getLesson(L3)!.provisions.find((r) => r.sourceId === AIA && r.pinpoint === "Art. 53(1)(b)")?.unverifiedShown, "Art. 53(1)(b)").toBeFalsy();
    expect(namedAsUnverified(L3, "Art. 53"), "Art. 53").toBe(false);
    expect(namedAsUnverified(L3, "Arts. 8 and 10"), "PLD liability rules").toBe(true);
    expect(getLesson(L3)!.exercises.some((e) => e.prompt.includes("Exercise 4b")), "links the addendum exercise").toBe(true);
    const ex = getCaseExercise(QUILLMERE, "vendor-addendum-4b")!;
    expect(ex.week).toBe(6);
    expect(getCase(QUILLMERE)!.body).toMatch(/Fictional document[\s\S]*AI Services Addendum[\s\S]*14\. \*\*AI regulation\.\*\*/);
  });

  it("lesson (d) teaches monitoring, serious incidents, breach notification and deactivation from verified text, with the timing question labelled interpretation", () => {
    cited(L4, [
      [AIA, "Art. 3(49)"],
      [AIA, "Art. 72(1)"],
      [AIA, "Art. 72(2)"],
      [AIA, "Art. 73(2)"],
      [AIA, "Art. 73(3)"],
      [AIA, "Art. 73(4)"],
      [AIA, "Art. 73(6)"],
      [AIA, "Art. 73(9)"],
      [AIA, "Art. 26(5)"],
      [AIA, "Art. 20(1)"],
      [AIA, "Art. 14(4)(e)"],
      [OMNIBUS, "Art. 1(30)"],
      ["eu-ai-act-consolidated", "Art. 113"],
      [GDPR, "Art. 33(1)"],
      [GDPR, "Art. 34(1)"],
      ["us-reg-e-12-cfr-1005", "Sec. 1005.11(a)(1)"],
    ]);
    const body = getLesson(L4)!.body;
    expect(body).toContain("not later than 15 days after the provider or, where applicable, the deployer, becomes aware");
    expect(body).toContain("immediately inform first the provider");
    const timing = paragraphs(L4).find((p) => p.includes("[[src:eu-ai-act-consolidated|Art. 113]]"))!;
    expect(timing, "timing paragraph").toBeDefined();
    expect(timing).toContain("2 August 2026");
    expect(body).toMatch(/\*interpretation, counsel to re-check\*[\s\S]*Reading 1[\s\S]*Reading 2/);
    expect(getLesson(L4)!.provisions.find((r) => r.sourceId === AIA && r.pinpoint === "Art. 78")?.unverifiedShown, "Art. 78").toBeFalsy();
    expect(namedAsUnverified(L4, "Art. 78"), "Art. 78").toBe(false);
    expect(getLesson(L4)!.exercises.some((e) => e.prompt.includes("Tidewren Exercise 2")), "links the Tidewren exercise").toBe(true);
    const tidewren = getCaseExercise("agentic-payments-assistant", "agent-controls")!;
    expect(tidewren.week).toBe(6);
    expect(tidewren.prompt).toMatch(/external communication plan/);
    expect(tidewren.rubric.find((r) => r.id === "communication")!.description).toMatch(BANDS);
  });

  it("the week's assignment is the Quillmere gap analysis, with a marking guide, and the evaluation-design lab and the vendor addendum have marking guides too", () => {
    const week = getWeek(6)!;
    expect(week.assignment.exerciseRef).toEqual({ caseId: QUILLMERE, exerciseId: "gap-remediation-6" });
    const gap = getCaseExercise(QUILLMERE, "gap-remediation-6")!;
    expect(gap.week).toBe(6);
    expect(gap.rubric.map((r) => r.id)).toEqual(["register", "risks", "plan", "judgement", "mistakes", "sources"]);
    for (const r of gap.rubric.slice(0, 4)) expect(r.description, r.id).toMatch(BANDS);
    const byId = Object.fromEntries(gap.rubric.map((r) => [r.id, r.description]));
    expect(byId.register).toMatch(/dashboard[\s\S]*badly designed[\s\S]*six months/);
    expect(byId.plan).toMatch(/2 December 2027[\s\S]*GDPR applies now/);
    expect(byId.judgement).toMatch(/Art\. 9\(5\)[\s\S]*Art\. 17\(1\)\(m\)[\s\S]*licence status/);

    const lab = getCaseExercise(QUILLMERE, "evaluation-plan-4a")!;
    expect(lab.week).toBe(6);
    expect(lab.rubric.map((r) => r.id)).toEqual(["data", "metrics", "subgroups", "robustness", "redteam", "gate", "mistakes", "sources"]);
    for (const r of lab.rubric.slice(0, 6)) expect(r.description, r.id).toMatch(BANDS);
    expect(lab.prompt).toMatch(/rubric-based self-assessment/);

    const vendor = getCaseExercise(QUILLMERE, "vendor-addendum-4b")!;
    expect(vendor.rubric.map((r) => r.id)).toEqual(["data-use", "ai-act", "change-performance", "assurance", "liability-exit", "drafting", "mistakes", "sources"]);
    for (const r of vendor.rubric.slice(0, 6)) expect(r.description, r.id).toMatch(BANDS);
    expect(vendor.rubric.find((r) => r.id === "ai-act")!.description).toMatch(/Art\. 25\(4\)[\s\S]*2026\/1744 Art\. 1\(12\)[\s\S]*Art\. 99\(4\)\(da\)/);

    for (const id of ["gap-remediation-6", "evaluation-plan-4a", "vendor-addendum-4b"]) {
      const ex = getCaseExercise(QUILLMERE, id)!;
      expect(ex.prompt, id).toMatch(/before you read the rubric/);
      expect(ex.rubric.find((r) => r.id === "sources")!.description, id).toMatch(/not yet verified/);
    }
  });

  it("the week's reading notes never call a VERIFIED record unverified", () => {
    const week = getWeek(6)!;
    const records = getSourcesByIds(db, week.readings.map((r) => r.sourceId));
    for (const r of week.readings) {
      const status = records.get(r.sourceId)!.verificationStatus;
      if (/UNVERIFIED/.test(r.note)) expect(status, r.sourceId).not.toBe("VERIFIED");
    }
  });
});
