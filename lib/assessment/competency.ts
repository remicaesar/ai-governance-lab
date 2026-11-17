/**
 * Competency analytics. "Assessed" competency is derived only from graded
 * objective questions (latest attempt per quiz). "Self-reported" competency is
 * the user's own latest rating. The two are never merged into one number.
 */
import { COMPETENCIES, type Competency } from "@/lib/models/taxonomy";

export type AttemptLike = {
  quizId: string;
  createdAt: string;
  perQuestion: { questionId: string; correct: boolean; competency: string }[];
};

export type AssessedCompetency = {
  competency: Competency;
  correct: number;
  answered: number;
  percent: number | null; // null = no evidence yet
};

/** Uses the most recent attempt of each quiz, so retakes replace, not inflate, evidence. */
export function latestAttemptPerQuiz<T extends AttemptLike>(attempts: T[]): T[] {
  const latest = new Map<string, T>();
  for (const a of attempts) {
    const prev = latest.get(a.quizId);
    if (!prev || a.createdAt > prev.createdAt) latest.set(a.quizId, a);
  }
  return [...latest.values()];
}

export function assessedCompetencies(attempts: AttemptLike[]): AssessedCompetency[] {
  const tally = new Map<Competency, { correct: number; answered: number }>();
  for (const c of COMPETENCIES) tally.set(c, { correct: 0, answered: 0 });
  for (const a of latestAttemptPerQuiz(attempts)) {
    for (const q of a.perQuestion) {
      const t = tally.get(q.competency as Competency);
      if (!t) continue;
      t.answered += 1;
      if (q.correct) t.correct += 1;
    }
  }
  return COMPETENCIES.map((c) => {
    const t = tally.get(c)!;
    return {
      competency: c,
      correct: t.correct,
      answered: t.answered,
      percent: t.answered === 0 ? null : Math.round((t.correct / t.answered) * 1000) / 10,
    };
  });
}

export const REVISION_THRESHOLD = 70;

/** A competency needs revision when there is evidence and the latest-attempt rate is below the threshold. */
export function competenciesNeedingRevision(assessed: AssessedCompetency[], threshold = REVISION_THRESHOLD): AssessedCompetency[] {
  return assessed.filter((a) => a.percent !== null && a.percent < threshold);
}
