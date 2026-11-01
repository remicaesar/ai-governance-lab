/**
 * Deterministic grading for objective questions.
 *
 * Method "answer-key-v1": each question has exactly one correct option id in
 * the quiz file. A question scores 1 if the submitted option id equals the
 * key, otherwise 0 (unanswered = 0). Score = sum; percent = score / number of
 * questions * 100, rounded to one decimal. No partial credit, no weighting,
 * no model involvement. The method name is stored with every attempt.
 */
import type { Competency } from "@/lib/models/taxonomy";

export const GRADING_METHOD = "answer-key-v1";

export type GradableQuestion = { id: string; correct: string; competency: Competency };

export type GradeResult = {
  score: number;
  maxScore: number;
  percent: number;
  perQuestion: { questionId: string; correct: boolean; competency: Competency }[];
  gradingMethod: typeof GRADING_METHOD;
};

export function gradeQuiz(questions: GradableQuestion[], answers: Record<string, string | undefined>): GradeResult {
  const perQuestion = questions.map((q) => ({
    questionId: q.id,
    correct: answers[q.id] !== undefined && answers[q.id] === q.correct,
    competency: q.competency,
  }));
  const score = perQuestion.filter((p) => p.correct).length;
  const maxScore = questions.length;
  const percent = maxScore === 0 ? 0 : Math.round((score / maxScore) * 1000) / 10;
  return { score, maxScore, percent, perQuestion, gradingMethod: GRADING_METHOD };
}
