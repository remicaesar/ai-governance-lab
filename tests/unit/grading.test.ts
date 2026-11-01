import { describe, expect, it } from "vitest";
import { gradeQuiz, GRADING_METHOD } from "@/lib/assessment/grading";
import { assessedCompetencies, competenciesNeedingRevision, latestAttemptPerQuiz } from "@/lib/assessment/competency";

const qs = [
  { id: "q1", correct: "a", competency: "LEGAL_ANALYSIS" as const },
  { id: "q2", correct: "b", competency: "LEGAL_ANALYSIS" as const },
  { id: "q3", correct: "c", competency: "TECHNICAL_UNDERSTANDING" as const },
];

describe("gradeQuiz (answer-key-v1)", () => {
  it("scores 1 per exact key match, 0 otherwise, no partial credit", () => {
    const r = gradeQuiz(qs, { q1: "a", q2: "c", q3: "c" });
    expect(r.score).toBe(2);
    expect(r.maxScore).toBe(3);
    expect(r.percent).toBe(66.7);
    expect(r.perQuestion.map((p) => p.correct)).toEqual([true, false, true]);
    expect(r.gradingMethod).toBe(GRADING_METHOD);
  });
  it("treats unanswered questions as incorrect", () => {
    expect(gradeQuiz(qs, {}).score).toBe(0);
    expect(gradeQuiz(qs, { q1: "a" }).percent).toBe(33.3);
  });
  it("is deterministic", () => {
    const a = { q1: "a", q2: "b", q3: "x" };
    expect(gradeQuiz(qs, a)).toEqual(gradeQuiz(qs, a));
  });
});

describe("competency analytics", () => {
  const attempt = (quizId: string, createdAt: string, correct: boolean[]) => ({
    quizId,
    createdAt,
    perQuestion: correct.map((c, i) => ({ questionId: `q${i}`, correct: c, competency: i === 0 ? "LEGAL_ANALYSIS" : "TECHNICAL_UNDERSTANDING" })),
  });
  it("reports no evidence (null) rather than zero when nothing was assessed", () => {
    const a = assessedCompetencies([]);
    expect(a.every((x) => x.percent === null && x.answered === 0)).toBe(true);
  });
  it("uses only the latest attempt per quiz, so retakes replace evidence", () => {
    const attempts = [attempt("quiz-a", "2026-01-01T00:00:00Z", [false, false]), attempt("quiz-a", "2026-01-02T00:00:00Z", [true, true])];
    expect(latestAttemptPerQuiz(attempts)).toHaveLength(1);
    const legal = assessedCompetencies(attempts).find((x) => x.competency === "LEGAL_ANALYSIS")!;
    expect(legal).toMatchObject({ correct: 1, answered: 1, percent: 100 });
  });
  it("flags revision only below the threshold and only with evidence", () => {
    const res = assessedCompetencies([attempt("quiz-a", "2026-01-01T00:00:00Z", [false, true])]);
    expect(competenciesNeedingRevision(res).map((r) => r.competency)).toEqual(["LEGAL_ANALYSIS"]);
  });
});
