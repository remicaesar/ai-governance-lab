import { describe, expect, it } from "vitest";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { provisionBasis, withProvisionBasis } from "@/lib/services/provisions";
import { memoryDb } from "./helpers";

const WEEK2 = ["w2-l1-ai-act-architecture-scope", "w2-l2-roles-value-chains"];

/**
 * Week 2 lessons (a) and (b) teach only from verified text: every provision
 * they cite in the provisions table, the lesson body or the quiz resolves
 * VERIFIED through provisionBasis today. A provision that is not verified may
 * appear only in the provisions table, flagged `unverifiedShown`, where the
 * lesson page shows its actual status badge.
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

  it("every provision a Week 2 lesson cites resolves VERIFIED, unless it is flagged in the provisions table", () => {
    for (const slug of WEEK2) {
      const lesson = getLesson(slug)!;
      const cites = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      expect(cites.length, slug).toBeGreaterThan(10);
      for (const c of cites) {
        const where = `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`;
        if (c.unverifiedShown) {
          // Only a provisions-table row may carry the flag; the page shows its real status badge.
          expect(c.origin, where).toBe("provision");
          continue;
        }
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, where).toBe("VERIFIED");
      }
    }
  });

  it("flags the replaced AI Act paragraphs instead of presenting them as verified", () => {
    const lesson = getLesson("w2-l2-roles-value-chains")!;
    const row = (p: string) => lesson.provisions.find((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === p);
    for (const p of ["Art. 25(2)", "Art. 25(4)", "Art. 99(4)"]) {
      expect(row(p), p).toBeDefined();
      expect(row(p)!.unverifiedShown, p).toBe(true);
      expect(provisionBasis(db, "eu-ai-act-2024-1689", p).status, p).toBe("REQUIRES_UPDATE");
    }
    // Their current wording is cited on the amending regulation, where it is verified.
    for (const p of ["Art. 1(12)", "Art. 1(38)(b)"]) {
      expect(lesson.provisions.some((r) => r.sourceId === "eu-ai-omnibus-2026-1744" && r.pinpoint === p && !r.unverifiedShown), p).toBe(true);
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

describe("lesson provisions table status", () => {
  const db = memoryDb();
  const statusOf = (slug: string, sourceId: string, pinpoint: string) =>
    withProvisionBasis(db, getLesson(slug)!.provisions).find((r) => r.sourceId === sourceId && r.pinpoint === pinpoint)!.basis.status;

  it("shows each row's provision basis, not the source record's status", () => {
    expect(statusOf("w2-l2-roles-value-chains", "eu-ai-act-2024-1689", "Art. 16")).toBe("VERIFIED");
    expect(statusOf("w2-l2-roles-value-chains", "eu-ai-act-2024-1689", "Art. 25(2)")).toBe("REQUIRES_UPDATE");
    expect(statusOf("w2-l2-roles-value-chains", "eu-ai-act-2024-1689", "Art. 3(23)")).toBe("UNVERIFIED");
    // Week 1 rows get the same treatment: Art. 3(11) has no verified check on a VERIFIED record.
    expect(statusOf("w1-l1-ai-system-anatomy", "eu-ai-act-2024-1689", "Art. 3(11)")).toBe("UNVERIFIED");
  });

  it("a row whose source is missing from the library is UNVERIFIED", () => {
    expect(withProvisionBasis(db, [{ sourceId: "no-such-source", pinpoint: "Art. 1" }])[0].basis.status).toBe("UNVERIFIED");
  });
});
