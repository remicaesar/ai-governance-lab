import { describe, expect, it } from "vitest";
import { getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, listProvisionChecks, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const L1 = "w5-l1-nist-ai-rmf";
const L2 = "w5-l2-standards-conformity";
const L3 = "w5-l3-ai-risk-assessment";
const WEEK5 = [L1, L2, L3];
const NOTE = "not yet verified in the library";

const paragraphs = (slug: string) => getLesson(slug)!.body.split(/\n\s*\n/);
/** True when some paragraph of the lesson names `named` and carries the not-yet-verified note. */
const namedAsUnverified = (slug: string, named: string) => paragraphs(slug).some((p) => p.includes(named) && p.includes(NOTE));

/**
 * Week 5 teaches frameworks, standards and risk assessment under the rule of
 * Weeks 2 and 3: a lesson states as law, or as the content of a framework,
 * only provisions recorded VERIFIED in the library. Every provision cited in a
 * provisions table, a `[[src:…]]` body link or a quiz `sourceRef`, and every
 * provision a reading names, resolves VERIFIED through provisionBasis, except
 * provisions rows flagged `unverifiedShown`, which are badged with their own
 * (lower) status and must not resolve VERIFIED. Paid standards (ISO/IEC,
 * EN 18286) are metadata-only records: the lessons never quote them.
 */
describe("Week 5 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 5, which is full, and each parses with diagnostic questions, exercises and a quiz of at least seven questions", () => {
    const week = getWeek(5)!;
    expect(week.lessons).toEqual(WEEK5);
    expect(week.status).toBe("full");
    for (const slug of WEEK5) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(5);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      expect(lesson!.exercises.length, slug).toBeGreaterThanOrEqual(3);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(7);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
      expect(quiz!.questions.filter((q) => q.sourceRef).length, `${slug}: every question has a sourceRef`).toBe(quiz!.questions.length);
    }
  });

  it("meet the week's quiz blueprint: at least 40% governance design, 30% operational compliance and 30% legal analysis", () => {
    const questions = WEEK5.flatMap((slug) => getQuiz(getLesson(slug)!.quizId!)!.questions);
    const share = (c: string) => questions.filter((q) => q.competency === c).length / questions.length;
    expect(share("GOVERNANCE_DESIGN")).toBeGreaterThanOrEqual(0.4);
    expect(share("OPERATIONAL_COMPLIANCE")).toBeGreaterThanOrEqual(0.3);
    expect(share("LEGAL_ANALYSIS")).toBeGreaterThanOrEqual(0.3);
    // The answer key is spread: no option letter is correct for more than half of a quiz,
    // and the correct option is strictly the longest in no more than three of ten questions.
    for (const slug of WEEK5) {
      const quiz = getQuiz(getLesson(slug)!.quizId!)!;
      for (const letter of ["a", "b", "c", "d"]) expect(quiz.questions.filter((q) => q.correct === letter).length, `${slug} ${letter}`).toBeLessThanOrEqual(quiz.questions.length / 2);
      const strictLongest = quiz.questions.filter((q) => {
        const correctLen = q.options.find((o) => o.id === q.correct)!.text.length;
        return q.options.every((o) => o.id === q.correct || o.text.length < correctLen);
      });
      expect(
        strictLongest.length,
        `${slug}: correct option strictly longest in ${strictLongest.map((q) => q.id).join(", ")}`,
      ).toBeLessThanOrEqual(Math.floor((quiz.questions.length * 3) / 10));
    }
  });

  it("state the date of the law they rely on", () => {
    for (const slug of WEEK5) expect(getLesson(slug)!.body, slug).toContain("as of 10 December 2026");
  });

  it("every provision a Week 5 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK5) {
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

  it("lists the provisions held back from teaching as law as flagged rows badged with their own status", () => {
    const expected: [string, string, string, "VERIFIED" | "UNVERIFIED" | "REQUIRES_UPDATE"][] = [
      [L2, "eu-ai-act-2024-1689", "Art. 40(2)", "REQUIRES_UPDATE"],
      [L2, "eu-ai-act-2024-1689", "Art. 17(2)", "REQUIRES_UPDATE"],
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

  it("lesson (a) teaches the AI RMF Core and the Generative AI Profile from verified text, and cites the GPAI provisions Week 2 teaches without calling them unverified", () => {
    const lesson = getLesson(L1)!;
    for (const [src, p] of [
      ["nist-ai-rmf-1-0", "Part 1 §1"],
      ["nist-ai-rmf-1-0", "Part 2 §5"],
      ["nist-ai-rmf-1-0", "Part 2 §6"],
      ["nist-ai-600-1", "Sec. 2"],
      ["nist-ai-600-1", "Sec. 3"],
      ["eu-ai-act-2024-1689", "Art. 3(2)"],
      ["eu-ai-act-2024-1689", "Art. 50(1)"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    const body = lesson.body;
    expect(body).toContain("Actions do not constitute a checklist, nor are they necessarily an ordered set of steps.");
    expect(body).toContain("does not prescribe risk tolerance");
    const sec2 = listProvisionChecks(db, "nist-ai-600-1").find((c) => c.provision === "Sec. 2")!;
    const nistRisks = sec2.note.split("by name: ")[1].split(". ")[0].split("; ");
    expect(nistRisks, "twelve risks in the library's Sec. 2 check").toHaveLength(12);
    const riskSection = body.split(/^### The twelve risks$/m)[1]?.split(/^#/m)[0] ?? "";
    const listed = [...riskSection.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1].trim());
    expect(listed, "the twelve risks listed under their heading").toEqual(nistRisks);
    for (const p of ["Art. 53(1)", "Art. 101"]) expect(lesson.provisions.find((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === p)?.unverifiedShown, p).toBeFalsy();
    expect(namedAsUnverified(L1, "Art. 53"), "Art. 53").toBe(false);
    expect(namedAsUnverified(L1, "Art. 101"), "Art. 101").toBe(false);
    expect(body).toContain("[[src:oecd-ai-classification-framework-2022|");
    expect(paragraphs(L1).some((p) => p.includes("9 December 2026") && /draft/.test(p) && /not in the library/.test(p)), "draft revision dated and flagged").toBe(true);
    expect(lesson.exercises.some((e) => e.prompt.includes("Tidewren")), "transfer exercise to a second case pack").toBe(true);
  });

  it("lesson (b) teaches harmonised standards and the presumption of conformity from verified text, separates certification from conformity assessment, and never treats a paid standard as read", () => {
    const lesson = getLesson(L2)!;
    for (const [src, p] of [
      ["eu-reg-1025-2012", "Art. 2(1)"],
      ["eu-reg-1025-2012", "Art. 10(6)"],
      ["eu-reg-1025-2012", "Art. 11(1)"],
      ["eu-ai-act-2024-1689", "Art. 3(20)"],
      ["eu-ai-act-2024-1689", "Art. 3(27)-(28)"],
      ["eu-ai-act-2024-1689", "Art. 40(1)"],
      ["eu-ai-act-2024-1689", "Art. 41"],
      ["eu-ai-act-2024-1689", "Art. 42(1)-(2)"],
      ["eu-ai-act-2024-1689", "Art. 43(2)"],
      ["eu-ai-act-2024-1689", "Art. 17(1)"],
      ["eu-ai-act-2024-1689", "Art. 17(4)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(11)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(17)"],
      ["eu-impl-decision-2026-2274", "Art. 1"],
      ["eu-impl-decision-2026-2274", "Recital 6"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    const body = lesson.body;
    expect(body).toContain("EN 18286:2026 Artificial intelligence – Quality management system for EU AI Act regulatory purposes");
    expect(body).toContain("14 October 2026");
    expect(body).toMatch(/\*Interpretation \(narrow reading\):\*/);
    expect(body).toMatch(/\*Interpretation \(broad reading\):\*/);
    expect(body).toMatch(/certification discharges no AI Act obligation by itself/);
    for (const p of ["Annex IV", "Art. 78"]) expect(lesson.provisions.find((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === p)?.unverifiedShown, p).toBeFalsy();
    expect(namedAsUnverified(L2, "Annex IV"), "Annex IV").toBe(false);
    expect(namedAsUnverified(L2, "Art. 78"), "Art. 78").toBe(false);
    // The ISO/IEC records are metadata only: every reading of one says so, and the body says the text was not read.
    for (const r of lesson.secondaryReadings.filter((x) => x.sourceId.startsWith("iso-iec-"))) expect(r.note, r.sourceId).toMatch(/UNVERIFIED/);
    expect(body).toMatch(/No standard is reproduced here/);
    expect(body).toMatch(/not from the text of ISO\/IEC 42001, which this library has not read/);
    expect(lesson.exercises.some((e) => e.prompt.includes("Exercise 3") && e.prompt.includes("crosswalk")), "points to the assignment").toBe(true);
  });

  it("lesson (c) reads AI Act Art. 9 from verified text and keeps risk to persons apart from risk appetite", () => {
    const lesson = getLesson(L3)!;
    for (const [src, p] of [
      ["eu-ai-act-2024-1689", "Art. 3(2)"],
      ["eu-ai-act-2024-1689", "Art. 3(12)-(13)"],
      ["eu-ai-act-2024-1689", "Art. 9(1)-(2)"],
      ["eu-ai-act-2024-1689", "Art. 9(5)"],
      ["eu-ai-act-2024-1689", "Art. 9(6)-(8)"],
      ["eu-ai-act-2024-1689", "Art. 72(1)-(2)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(40)"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    const body = lesson.body;
    expect(body).toContain("Testing shall be carried out against prior defined metrics and probabilistic thresholds that are appropriate to the intended purpose of the high-risk AI system");
    expect(body).toContain("2 December 2027");
    expect(body).toMatch(/Risk appetite is not legal acceptability/);
    expect(body).toContain("Rare, Unlikely, Possible, Likely and Almost certain");
    expect(lesson.provisions.find((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === "Annex IV")?.unverifiedShown, "Annex IV").toBeFalsy();
    expect(namedAsUnverified(L3, "Annex IV"), "Annex IV").toBe(false);
    expect(lesson.exercises.some((e) => e.prompt.includes("Exercise 3b")), "links the case exercise").toBe(true);
  });

  it("the week's assignment is the Quillmere crosswalk, and Exercise 3b carries a marking guide", () => {
    const week = getWeek(5)!;
    expect(week.assignment.exerciseRef).toEqual({ caseId: "fintech-credit-scoring", exerciseId: "framework-crosswalk-5" });
    const crosswalk = getCaseExercise("fintech-credit-scoring", "framework-crosswalk-5")!;
    expect(crosswalk.week).toBe(5);
    expect(crosswalk.rubric.map((r) => r.id)).toEqual(["coverage", "mapping", "gaps", "voluntary", "steelman", "mistakes", "sources"]);
    const cw = Object.fromEntries(crosswalk.rubric.map((r) => [r.id, r.description]));
    expect(cw.coverage).toMatch(/Art\. 9[\s\S]*Art\. 17[\s\S]*Art\. 72/);
    expect(cw.voluntary).toMatch(/not a harmonised standard[\s\S]*EN 18286/);
    for (const r of crosswalk.rubric.slice(0, 4)) expect(r.description, r.id).toMatch(/4 points[\s\S]*2-3 points[\s\S]*0-1/);

    const ra = getCaseExercise("fintech-credit-scoring", "risk-assessment-5")!;
    expect(ra, "Exercise 3b").toBeTruthy();
    expect(ra.week).toBe(5);
    expect(ra.links.some((l) => l.target === "impact" && l.system === "qpd-engine")).toBe(true);
    expect(ra.rubric.map((r) => r.id)).toEqual(["scales", "stakeholders", "scoring", "art9", "acceptance", "mistakes", "sources"]);
    const by = Object.fromEntries(ra.rubric.map((r) => [r.id, r.description]));
    expect(by.scoring).toMatch(/inferred special-category data[\s\S]*segment degradation[\s\S]*treated to open/);
    expect(by.art9).toMatch(/2 December 2027[\s\S]*9\(5\)[\s\S]*9\(8\)/);
    for (const r of ra.rubric.slice(0, 5)) expect(r.description, r.id).toMatch(/4 points[\s\S]*2-3 points[\s\S]*0-1/);
  });

  it("the week's reading notes never call a VERIFIED record unverified", () => {
    const week = getWeek(5)!;
    const records = getSourcesByIds(db, week.readings.map((r) => r.sourceId));
    for (const r of week.readings) {
      const status = records.get(r.sourceId)!.verificationStatus;
      if (/UNVERIFIED/.test(r.note)) expect(status, r.sourceId).not.toBe("VERIFIED");
    }
  });
});
