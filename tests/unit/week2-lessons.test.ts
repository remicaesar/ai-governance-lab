import { describe, expect, it } from "vitest";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const WEEK2 = ["w2-l1-ai-act-architecture-scope", "w2-l2-roles-value-chains"];

/**
 * Week 2 lessons (a) and (b) teach only from verified text: every provision
 * they cite in the provisions table, the lesson body or the quiz, and every
 * provision a reading names, resolves VERIFIED through provisionBasis today.
 * Unverified provisions are named only in text, with a note; a paragraph
 * replaced in 2026 is cited only through the verified amending provision.
 */
describe("Week 2 lessons (a) and (b)", () => {
  const db = memoryDb();

  it("are listed in Week 2, parse, and each has a deterministic quiz of at least seven questions", () => {
    expect(getWeek(2)!.lessons.slice(0, 2)).toEqual(WEEK2);
    for (const slug of WEEK2) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(2);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(7);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
    }
  });

  it("every provision a Week 2 lesson cites, and every provision its readings name, resolves VERIFIED", () => {
    for (const slug of WEEK2) {
      const lesson = getLesson(slug)!;
      const cites = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      expect(cites.length, slug).toBeGreaterThan(10);
      const readings = [...lesson.primaryReadings, ...lesson.secondaryReadings].filter((r) => parseProvisions(r.pinpoint).structured);
      for (const c of [...cites, ...readings.map((r) => ({ origin: "reading", ...r }))]) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`).toBe("VERIFIED");
      }
    }
  });

  it("names the unverified role and scope provisions only in text, never in a provisions row", () => {
    const rows = WEEK2.flatMap((slug) => getLesson(slug)!.provisions.filter((r) => r.sourceId === "eu-ai-act-2024-1689").map((r) => r.pinpoint));
    for (const p of ["Art. 2(2)-(12)", "Art. 3(9)-(11)", "Art. 3(5)-(8)", "Art. 3(23)", "Art. 25(2)", "Art. 25(4)", "Art. 99(4)"]) {
      expect(rows, p).not.toContain(p);
      expect(provisionBasis(db, "eu-ai-act-2024-1689", p).status, p).not.toBe("VERIFIED");
    }
  });

  it("cites the replaced AI Act paragraphs only through the verified amendments in 2026/1744", () => {
    const lesson = getLesson("w2-l2-roles-value-chains")!;
    for (const p of ["Art. 25(2)", "Art. 25(4)", "Art. 99(4)"]) {
      expect(lesson.provisions.some((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === p), p).toBe(false);
    }
    for (const p of ["Art. 1(12)", "Art. 1(38)(b)"]) {
      const row = lesson.provisions.find((r) => r.sourceId === "eu-ai-omnibus-2026-1744" && r.pinpoint === p);
      expect(row, p).toBeDefined();
      expect(provisionBasis(db, "eu-ai-omnibus-2026-1744", p).status, p).toBe("VERIFIED");
    }
  });

  it("labels the adopted Art. 111(2) reading as interpretation", () => {
    const body = getLesson("w2-l1-ai-act-architecture-scope")!.body;
    expect(body).toContain("Interpretation, counsel to re-check");
    expect(body).toMatch(/2 December 2027[^.]*Annex III[^.]*2 August 2028[^.]*Annex I/);
  });

  it("collects citations from the provisions table, the body's [[src:…]] links and the quiz", () => {
    const lesson = getLesson("w2-l1-ai-act-architecture-scope")!;
    const origins = new Set(lessonCitations(lesson, getQuiz(lesson.quizId!)!).map((c) => c.origin));
    expect([...origins].sort()).toEqual(["body", "provision", "quiz"]);
  });
});


describe("Week 1 lessons", () => {
  const db = memoryDb();

  it("reference only library records (every reading and provisions source id exists)", () => {
    for (const slug of getWeek(1)!.lessons) {
      const lesson = getLesson(slug)!;
      const ids = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId);
      const records = getSourcesByIds(db, ids);
      for (const id of ids) expect(records.has(id), `${slug} ${id}`).toBe(true);
    }
  });

  it("cite the 2026/1744 insertion of Art. 4a as its verified amending point", () => {
    const lesson = getLesson("w1-l2-failure-modes")!;
    const cites = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].filter((x) => x.sourceId === "eu-ai-omnibus-2026-1744");
    expect(cites.length).toBeGreaterThanOrEqual(2);
    for (const r of cites) {
      expect(r.pinpoint).toBe("Art. 1(6)");
      expect(provisionBasis(db, r.sourceId, r.pinpoint).status).toBe("VERIFIED");
    }
  });
});
