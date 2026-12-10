import { describe, expect, it } from "vitest";
import { getCase, getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations, type Quiz } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { COMPETENCIES } from "@/lib/models/taxonomy";
import { memoryDb } from "./helpers";

const L1 = "w7-l1-fria-dpia";
const L2 = "w7-l2-auditing-ai";
const L3 = "w7-l3-governance-simulation";
const L4 = "w7-l4-checkpoint";
const WEEK7 = [L1, L2, L3, L4];
const NOTE = "not yet verified in the library";
const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const GDPR = "eu-gdpr-2016-679";
const CCD2 = "eu-ccd2-2023-2225";
const QUILLMERE = "fintech-credit-scoring";
const VELDERHAVEN = "public-benefits-eligibility";
const BANDS = /4 points[\s\S]*2-3 points[\s\S]*0-1/;

const paragraphs = (slug: string) => getLesson(slug)!.body.split(/\n\s*\n/);
/** True when some paragraph of the lesson names `named` and carries the not-yet-verified note. */
const namedAsUnverified = (slug: string, named: string) => paragraphs(slug).some((p) => p.includes(named) && p.includes(NOTE));
const quizOf = (slug: string): Quiz => getQuiz(getLesson(slug)!.quizId!)!;

/**
 * Week 7 is the simulation week (FRIA and DPIA; auditing; a week of governance
 * with injects; a cumulative checkpoint), written under the Week 2 rule: a
 * lesson states as law only provisions recorded VERIFIED in the library. Every
 * provision cited in a provisions table, a `[[src:…]]` body link or a quiz
 * `sourceRef`, and every provision a reading names, resolves VERIFIED through
 * provisionBasis, except provisions rows flagged `unverifiedShown`, which are
 * badged with their own (lower) status and must not resolve VERIFIED. The
 * original Art. 27(4), replaced in 2026, is a flagged row; Annex IV and
 * Art. 78 are named in the text with the not-yet-verified note.
 */
describe("Week 7 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 7, which is full, and each parses with diagnostic questions, exercises and a quiz of at least ten questions, each with a sourceRef", () => {
    const week = getWeek(7)!;
    expect(week.lessons).toEqual(WEEK7);
    expect(week.status).toBe("full");
    for (const slug of WEEK7) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(7);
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

  it("meet the week's quiz blueprint: the lesson quizzes are at least 30% legal analysis, 30% operational compliance, 25% governance design and include technical understanding; the checkpoint covers all six competencies", () => {
    const lessonQuestions = [L1, L2, L3].flatMap((slug) => quizOf(slug).questions);
    const share = (c: string) => lessonQuestions.filter((q) => q.competency === c).length / lessonQuestions.length;
    expect(share("LEGAL_ANALYSIS")).toBeGreaterThanOrEqual(0.3);
    expect(share("OPERATIONAL_COMPLIANCE")).toBeGreaterThanOrEqual(0.3);
    expect(share("GOVERNANCE_DESIGN")).toBeGreaterThanOrEqual(0.25);
    expect(share("TECHNICAL_UNDERSTANDING")).toBeGreaterThan(0);
    // Every quiz assesses at least three competencies, so no single answer swings a competency on its own.
    for (const slug of WEEK7) expect(new Set(quizOf(slug).questions.map((q) => q.competency)).size, slug).toBeGreaterThanOrEqual(3);
    const checkpoint = quizOf(L4).questions;
    expect(checkpoint).toHaveLength(15);
    for (const c of COMPETENCIES) expect(checkpoint.filter((q) => q.competency === c).length, c).toBeGreaterThanOrEqual(2);
    // Each checkpoint item names the week it returns to.
    for (const q of checkpoint) expect(q.prompt, q.id).toMatch(/^\(Weeks? [1-6]/);
  });

  it("spread their answer keys across a-d, and the correct option is the longest in no more than a third of each quiz's questions", () => {
    for (const slug of WEEK7) {
      const qs = quizOf(slug).questions;
      const letters = new Map<string, number>();
      for (const q of qs) letters.set(q.correct, (letters.get(q.correct) ?? 0) + 1);
      for (const l of ["a", "b", "c", "d"]) expect(letters.get(l) ?? 0, `${slug} uses ${l}`).toBeGreaterThanOrEqual(2);
      for (const [l, n] of letters) expect(n / qs.length, `${slug} ${l}`).toBeLessThanOrEqual(0.4);
      const longest = qs.filter((q) => {
        const len = (id: string) => q.options.find((o) => o.id === id)!.text.length;
        return q.options.every((o) => len(q.correct) >= o.text.length);
      });
      expect(longest.length, `${slug}: correct option longest in ${longest.map((q) => q.id).join(", ")}`).toBeLessThanOrEqual(Math.ceil(qs.length / 3));
    }
  });

  it("state the date of the law they rely on", () => {
    for (const slug of WEEK7) expect(getLesson(slug)!.body, slug).toContain("as of 10 December 2026");
  });

  it("every provision a Week 7 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK7) {
      const lesson = getLesson(slug)!;
      const all = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      for (const c of all.filter((x) => x.unverifiedShown)) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} flagged row ${c.sourceId} ${c.pinpoint} is now verified: drop the flag`).not.toBe("VERIFIED");
      }
      const cites = all.filter((c) => !c.unverifiedShown);
      expect(cites.length, slug).toBeGreaterThan(slug === L4 ? 15 : 20);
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

  it("lists the replaced Art. 27(4) and the provisions held unverified as flagged rows badged with their own status", () => {
    const expected: [string, string, string, "UNVERIFIED" | "REQUIRES_UPDATE"][] = [
      [L1, AIA, "Art. 27(4)", "REQUIRES_UPDATE"],
      [L1, GDPR, "Art. 35(4)", "UNVERIFIED"],
      [L2, AIA, "Annex IV", "UNVERIFIED"],
      [L2, AIA, "Art. 78", "UNVERIFIED"],
      [L3, AIA, "Art. 78", "UNVERIFIED"],
    ];
    for (const [slug, src, p, status] of expected) {
      const rows = getLesson(slug)!.provisions;
      const i = rows.findIndex((r) => r.sourceId === src && r.pinpoint === p);
      expect(i, `${slug} ${src} ${p}`).toBeGreaterThanOrEqual(0);
      expect(rows[i].unverifiedShown, p).toBe(true);
      expect(rows[i].why, `${src} ${p}`).toMatch(/Not yet verified in this library|Requires update/);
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

  it("lesson (a) teaches the FRIA and the DPIA from verified text, with Art. 27(4) as replaced in 2026, and links the assignment and the Velderhaven transfer", () => {
    cited(L1, [
      [AIA, "Art. 27(1)"],
      [AIA, "Art. 27(2)"],
      [AIA, "Art. 27(3)"],
      [OMNIBUS, "Art. 1(13)"],
      [AIA, "Art. 26(9)"],
      [AIA, "Art. 13(3)(b)"],
      [AIA, "Annex III point 5(b)"],
      [GDPR, "Art. 35(1)"],
      [GDPR, "Art. 35(2)"],
      [GDPR, "Art. 35(3)"],
      [GDPR, "Art. 35(7)"],
      [GDPR, "Art. 35(9)"],
      [GDPR, "Art. 35(11)"],
      [GDPR, "Art. 36(1)"],
      [GDPR, "Art. 22(3)"],
    ]);
    const body = getLesson(L1)!.body;
    for (const s of [
      "include cross-references to the relevant sections of that data protection impact assessment",
      "\"shall complement\"",
      "rely on previously conducted fundamental rights impact assessments or existing impact assessments carried out by provider",
      "in the absence of measures taken by the controller to mitigate the risk",
      "an assessment of the necessity and proportionality of the processing operations",
    ])
      expect(body, s).toContain(s);
    // Each partner owes its own FRIA; the reading of Art. 36(1) and of "rely on" is labelled.
    expect(body).toMatch(/Each deployer owes its own FRIA/);
    expect(paragraphs(L1).some((p) => p.includes("Art. 36(1)") && p.includes("*Interpretation:*")), "Art. 36(1) reading labelled").toBe(true);
    expect(namedAsUnverified(L1, "Art. 35(4)"), "GDPR Art. 35(4)").toBe(true);
    const exercises = getLesson(L1)!.exercises.map((e) => e.prompt).join(" ");
    expect(exercises).toContain("Quillmere Exercise 5");
    expect(exercises).toContain("Velderhaven");
  });

  it("lesson (b) places internal control among kinds of assurance, quotes the audit papers only where verified, and never lets a report state compliance", () => {
    cited(L2, [
      [AIA, "Art. 43(1)"],
      [AIA, "Art. 43(2)"],
      [AIA, "Art. 43(6)"],
      [AIA, "Annex VI"],
      [AIA, "Art. 17(1)"],
      [AIA, "Art. 21(1)"],
      [AIA, "Art. 21(2)"],
      [AIA, "Art. 74(12)"],
      [AIA, "Art. 74(13)"],
      [AIA, "Art. 79(2)"],
      [AIA, "Art. 19(1)"],
      [AIA, "Art. 26(6)"],
      [AIA, "Art. 9(8)"],
    ]);
    const body = getLesson(L2)!.body;
    for (const s of [
      "which does not provide for the involvement of a notified body",
      "The provider verifies that the established quality management system is in compliance with the requirements of Article 17.",
      "have been exhausted or proved insufficient",
      "Scoping, Mapping, Artifact Collection, Testing and Reflection (SMACTR)",
      "Internal auditors necessarily share an organizational interest with the target of the audit",
      "only provide effective assurance when coordinated",
      "a record of review, not a legal approval",
    ])
      expect(body, s).toContain(s);
    for (const paper of ["raji-2020-accountability-gap", "mokander-2023-auditing-llms"]) expect(body, paper).toContain(`[[src:${paper}|Abstract]]`);
    expect(body).toMatch(/\| Do not write \| Write instead \|/);
    expect(namedAsUnverified(L2, "Annex IV"), "Annex IV").toBe(true);
    expect(namedAsUnverified(L2, "Art. 78"), "Art. 78").toBe(true);
    expect(getLesson(L2)!.exercises.some((e) => e.prompt.includes("Quillmere Exercise 5")), "links the assignment").toBe(true);
  });

  it("lesson (c) runs the simulation on the scenario's five injects, labels role-play, and teaches each inject's hooks from verified text", () => {
    cited(L3, [
      [AIA, "Art. 3(49)"],
      [AIA, "Art. 26(5)"],
      [AIA, "Art. 20(1)"],
      [AIA, "Art. 73(2)"],
      [AIA, "Art. 73(6)"],
      [AIA, "Art. 26(1)"],
      [AIA, "Art. 86(1)"],
      [AIA, "Art. 86(3)"],
      [AIA, "Art. 87"],
      [AIA, "Art. 85"],
      [AIA, "Art. 74(6)"],
      [AIA, "Art. 99(5)"],
      [GDPR, "Art. 22(3)"],
      [GDPR, "Art. 12(3)"],
      [GDPR, "Art. 15(1)"],
      [CCD2, "Art. 18(8)"],
      [CCD2, "Art. 18(9)"],
    ]);
    const body = getLesson(L3)!.body;
    expect(body).toContain("[Role-play: <role>]");
    expect(body).toContain("without undue delay and in any event within one month of receipt of the request");
    expect(paragraphs(L3).some((p) => p.includes("Directive (EU) 2019/1937") && p.includes("not in the library")), "whistleblowing directive named, not stated").toBe(true);
    expect(namedAsUnverified(L3, "Art. 78"), "Art. 78").toBe(true);
    expect(getLesson(L3)!.exercises.some((e) => e.prompt.includes("Quillmere Exercise 6")), "links the decision log").toBe(true);
    // The injects live in the scenario, fictional and dated after the high-risk duties apply.
    const scenario = getCase(QUILLMERE)!.body;
    expect(scenario).toMatch(/## 7\. A week of governance[\s\S]*Fictional events/);
    for (const inject of ["Inject 1: Monday 15 May", "Inject 2: Tuesday 16 May", "Inject 3: Wednesday 17 May", "Inject 4: Thursday 18 May", "Inject 5: Friday 19 May"]) expect(scenario, inject).toContain(inject);
    expect(scenario).toContain("Not validated for revolving credit, for setting or changing credit limits of existing customers");
  });

  it("lesson (d) is a checkpoint that weights revision to the learner's own record without claiming a feature the app does not have", () => {
    const body = getLesson(L4)!.body;
    expect(body).toContain("npm run journal:export");
    expect(body).toMatch(/does not yet schedule spaced re-attempts[\s\S]*docs\/ROADMAP\.md/);
    expect(body).toContain("latest attempt of each quiz");
    expect(body).toContain("below 70%");
    cited(L4, [
      [AIA, "Art. 6(3)"],
      [AIA, "Art. 25(1)"],
      [OMNIBUS, "Art. 1(40)"],
      ["tr-law-6698", "Art. 11(1)(g)"],
      [AIA, "Art. 74(6)"],
      [AIA, "Art. 85"],
      [AIA, "Art. 40(1)"],
      [AIA, "Art. 73(5)"],
      [AIA, "Art. 9(5)"],
      [AIA, "Art. 10(2)"],
    ]);
  });

  it("the week's assignment is the Quillmere draft audit report, and it, the simulation log and the Velderhaven FRIA have marking guides", () => {
    const week = getWeek(7)!;
    expect(week.assignment.exerciseRef).toEqual({ caseId: QUILLMERE, exerciseId: "audit-report-7" });
    const audit = getCaseExercise(QUILLMERE, "audit-report-7")!;
    expect(audit.week).toBe(7);
    expect(audit.rubric.map((r) => r.id)).toEqual(["assessment", "findings", "evidence", "limitations", "framing", "mistakes", "sources"]);
    for (const r of audit.rubric.slice(0, 5)) expect(r.description, r.id).toMatch(BANDS);
    const byId = Object.fromEntries(audit.rubric.map((r) => [r.id, r.description]));
    expect(byId.assessment).toMatch(/each retail partner owes its own FRIA[\s\S]*Art\. 27\(4\) as replaced by 2026\/1744 Art\. 1\(13\)/);
    expect(byId.limitations).toMatch(/30 days[\s\S]*licence status/);
    expect(byId.framing).toMatch(/never|no sentence/);
    // The guidance no longer calls GDPR Art. 35 wholly unverified.
    expect(audit.guidance.join(" ")).toMatch(/Art\. 35\(1\)-\(3\), \(7\), \(9\) and \(11\)/);

    const sim = getCaseExercise(QUILLMERE, "simulation-log-7")!;
    expect(sim.week).toBe(7);
    expect(sim.rubric.map((r) => r.id)).toEqual(["timeliness", "legal-hooks", "escalation", "communication", "evidence", "mistakes", "sources"]);
    for (const r of sim.rubric.slice(0, 5)) expect(r.description, r.id).toMatch(BANDS);
    expect(sim.prompt).toMatch(/role-play[\s\S]*rubric-based self-assessment/);
    expect(sim.rubric.find((r) => r.id === "timeliness")!.description).toMatch(/30 days[\s\S]*8 May[\s\S]*one month/);

    const fria = getCaseExercise(VELDERHAVEN, "fria")!;
    expect(fria.week).toBe(7);
    expect(fria.rubric.map((r) => r.id)).toEqual(["elements", "dpia", "rights", "actions", "framing", "mistakes", "sources"]);
    for (const r of fria.rubric.slice(0, 5)) expect(r.description, r.id).toMatch(BANDS);
    expect(fria.rubric.find((r) => r.id === "dpia")!.description).toMatch(/2026\/1744 Art\. 1\(13\)/);
    expect(fria.rubric.find((r) => r.id === "framing")!.description).toMatch(/point 5\(b\)[\s\S]*point 5\(a\)/);

    for (const [caseId, id] of [
      [QUILLMERE, "audit-report-7"],
      [QUILLMERE, "simulation-log-7"],
      [VELDERHAVEN, "fria"],
    ] as const) {
      const ex = getCaseExercise(caseId, id)!;
      expect(ex.prompt, id).toMatch(/before you read the rubric/);
      expect(ex.rubric.find((r) => r.id === "mistakes")!.description, id).toMatch(/^Start at 4/);
      expect(ex.rubric.find((r) => r.id === "sources")!.description, id).toMatch(/not yet verified|not verified/);
    }
  });

  it("the week's reading notes never call a VERIFIED record unverified", () => {
    const week = getWeek(7)!;
    const records = getSourcesByIds(db, week.readings.map((r) => r.sourceId));
    for (const r of week.readings) {
      const status = records.get(r.sourceId)!.verificationStatus;
      if (/UNVERIFIED/.test(r.note)) expect(status, r.sourceId).not.toBe("VERIFIED");
    }
  });
});
