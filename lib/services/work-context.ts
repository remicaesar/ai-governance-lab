import { caseHref, getCase, getCaseExercise } from "@/lib/content/cases";
import { getLesson } from "@/lib/content/curriculum";

/** Resolves the prompt, rubric and sources behind a written-work record. */
export function workContext(w: { contextType: string; contextId: string; exerciseId: string }) {
  if (w.contextType === "case_study") {
    const ex = getCaseExercise(w.contextId, w.exerciseId);
    return {
      label: `Case study: ${getCase(w.contextId)?.title ?? w.contextId}`,
      href: caseHref(w.contextId, w.exerciseId),
      prompt: ex?.prompt,
      rubric: ex?.rubric ?? [],
      sourceIds: ex?.sourceIds ?? [],
    };
  }
  if (w.contextType === "lesson") {
    const l = getLesson(w.contextId);
    const ex = l?.exercises.find((e) => e.id === w.exerciseId);
    return {
      label: `Lesson: ${l?.title ?? w.contextId}`,
      href: `/academy/lessons/${w.contextId}#exercises`,
      prompt: ex?.prompt,
      rubric: [] as { id: string; criterion: string; description: string; maxScore: number }[],
      sourceIds: l ? l.primaryReadings.map((r) => r.sourceId) : [],
    };
  }
  return { label: w.contextType, href: "/portfolio", prompt: undefined, rubric: [], sourceIds: [] as string[] };
}
