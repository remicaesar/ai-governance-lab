import { describe, expect, it } from "vitest";
import { getLesson, getQuiz, getWeek } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { provisionBasis } from "@/lib/services/provisions";
import { memoryDb } from "./helpers";

const WEEK1 = ["w1-l1-ai-system-anatomy", "w1-l2-failure-modes", "w1-l3-ethics-to-governance"];

describe("Week 1 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 1, parse, and each has a deterministic quiz of at least seven questions", () => {
    expect(getWeek(1)!.lessons).toEqual(WEEK1);
    expect(getWeek(1)!.status).toBe("full");
    for (const slug of WEEK1) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(1);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(7);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
      for (const q of quiz!.questions) expect(q.options.some((o) => o.id === q.correct), `${slug} ${q.id}`).toBe(true);
    }
  });

  it("do not make the correct option the longest in more than a third of each quiz's questions", () => {
    for (const slug of WEEK1) {
      const qs = getQuiz(getLesson(slug)!.quizId!)!.questions;
      const longest = qs.filter((q) => {
        const len = (id: string) => q.options.find((o) => o.id === id)!.text.length;
        return q.options.every((o) => len(q.correct) >= o.text.length);
      });
      expect(longest.length, `${slug}: correct option longest in ${longest.map((q) => q.id).join(", ")}`).toBeLessThanOrEqual(Math.ceil(qs.length / 3));
    }
  });

  it("reference only library records (every reading and provisions source id exists)", () => {
    for (const slug of WEEK1) {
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
