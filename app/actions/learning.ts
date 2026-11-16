"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { getLesson, getQuiz } from "@/lib/content/curriculum";
import { getCaseExercise } from "@/lib/content/cases";
import * as progress from "@/lib/services/progress";
import { COMPETENCIES, type Competency } from "@/lib/models/taxonomy";
import { errorMessage, str, type ActionResult } from "./util";

function assertLesson(slug: string) {
  if (!getLesson(slug)) throw new Error("Unknown lesson.");
}

export async function toggleReadingAction(slug: string, sourceId: string, done: boolean) {
  const lesson = getLesson(slug);
  if (!lesson) throw new Error("Unknown lesson.");
  if (![...lesson.primaryReadings, ...lesson.secondaryReadings].some((r) => r.sourceId === sourceId)) throw new Error("Not a reading of this lesson.");
  progress.setReadingDone(getDb(), slug, sourceId, done);
  revalidatePath(`/academy/lessons/${slug}`);
}

export async function saveLessonNotesAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const slug = str(fd, "slug");
    assertLesson(slug);
    progress.saveLessonNotes(getDb(), slug, str(fd, "notes").slice(0, 50000));
    revalidatePath(`/academy/lessons/${slug}`);
    return { ok: true, message: `Notes saved at ${new Date().toLocaleTimeString()}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export type QuizActionState = {
  ok: boolean;
  message: string;
  result?: { score: number; maxScore: number; percent: number; perQuestion: { questionId: string; correct: boolean }[]; attemptId: number };
} | null;

export async function submitQuizAction(_prev: QuizActionState, fd: FormData): Promise<QuizActionState> {
  try {
    const quiz = getQuiz(str(fd, "quizId"));
    if (!quiz) throw new Error("Unknown quiz.");
    const answers: Record<string, string> = {};
    for (const q of quiz.questions) {
      const v = str(fd, `q_${q.id}`);
      if (v) answers[q.id] = v;
    }
    const unanswered = quiz.questions.filter((q) => !answers[q.id]).length;
    if (unanswered === quiz.questions.length) return { ok: false, message: "Answer at least one question before submitting." };
    const r = progress.submitQuizAttempt(getDb(), quiz, answers);
    revalidatePath(`/academy/lessons/${quiz.lessonSlug}`);
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: `Saved attempt #${r.id}: ${r.score}/${r.maxScore} (${r.percent}%).${unanswered ? ` ${unanswered} unanswered question(s) scored 0.` : ""}`,
      result: { score: r.score, maxScore: r.maxScore, percent: r.percent, perQuestion: r.perQuestion, attemptId: r.id },
    };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function setLessonCompleteAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const slug = str(fd, "slug");
    assertLesson(slug);
    const completed = str(fd, "completed") === "1";
    progress.setLessonCompleted(getDb(), slug, completed);
    revalidatePath(`/academy/lessons/${slug}`);
    revalidatePath("/academy");
    revalidatePath("/dashboard");
    return { ok: true, message: completed ? "Lesson marked complete." : "Lesson marked not complete." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Saves written work for a lesson exercise or a case-study exercise. */
export async function saveWrittenWorkAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const contextType = str(fd, "contextType");
    const contextId = str(fd, "contextId");
    const exerciseId = str(fd, "exerciseId");
    const body = str(fd, "body");
    if (body.length > 200000) throw new Error("Answer is too long (200,000 characters max).");
    let title: string;
    let kind: string;
    if (contextType === "case_study") {
      const ex = getCaseExercise(contextId, exerciseId);
      if (!ex) throw new Error("Unknown case exercise.");
      title = ex.title;
      kind = "case_exercise";
    } else if (contextType === "lesson") {
      const lesson = getLesson(contextId);
      const ex = lesson?.exercises.find((x) => x.id === exerciseId);
      if (!lesson || !ex) throw new Error("Unknown lesson exercise.");
      title = `${ex.title} (${lesson.title})`;
      kind = "assignment";
    } else throw new Error("Unknown context.");
    if (!body.trim()) throw new Error("Nothing to save: the answer is empty.");
    const res = progress.saveWrittenWork(getDb(), { kind, contextType, contextId, exerciseId, title, body });
    revalidatePath("/dashboard");
    revalidatePath("/portfolio");
    return { ok: true, message: res.changed ? `Saved (record #${res.id}, ${progress.countWords(body)} words) at ${new Date().toLocaleTimeString()}.` : "No changes since the last save." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function saveFeedbackAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "workId"));
    const db = getDb();
    const work = progress.getWrittenWork(db, id);
    if (!work) throw new Error("Unknown written work.");
    const scores: Record<string, number> = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith("rubric_") && typeof v === "string" && v !== "") {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error("Rubric scores must be whole numbers 0–10.");
        scores[k.slice(7)] = n;
      }
    }
    const feedback = str(fd, "feedback").slice(0, 20000);
    const reviewer = str(fd, "reviewer").trim();
    const source = feedback.trim() ? (reviewer && reviewer.toLowerCase() !== "self" ? "manual" : "self") : Object.keys(scores).length ? "self" : "none";
    const text = source === "manual" ? `Reviewer: ${reviewer}\n\n${feedback}` : feedback;
    progress.saveFeedback(db, id, { rubricSelfScores: scores, feedback: text, feedbackSource: source, status: str(fd, "submitted") === "1" ? "submitted" : "draft" });
    revalidatePath("/portfolio");
    return { ok: true, message: "Assessment saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function togglePortfolioAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "workId"));
    const inPortfolio = str(fd, "inPortfolio") === "1";
    if (!progress.setInPortfolio(getDb(), id, inPortfolio)) throw new Error("Unknown written work.");
    revalidatePath("/portfolio");
    revalidatePath(`/portfolio/${id}`);
    return { ok: true, message: inPortfolio ? "Added to the portfolio selection." : "Removed from the portfolio selection." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function startSessionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const focus = str(fd, "focus").trim().slice(0, 300) || "General study";
    const db = getDb();
    const already = progress.getOpenSession(db);
    const session = progress.startSession(db, focus);
    revalidatePath("/", "layout");
    return { ok: true, message: already ? `A session is already open: ${session.focus}.` : `Session started: ${session.focus}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function completeSessionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "sessionId"));
    const db = getDb();
    const open = progress.getOpenSession(db);
    if (!open || open.id !== id) throw new Error("No matching open session.");
    progress.completeSession(db, id, {
      summary: str(fd, "summary").slice(0, 5000),
      studied: str(fd, "studied").slice(0, 10000),
      struggles: str(fd, "struggles").slice(0, 10000),
      nextSteps: str(fd, "nextSteps").slice(0, 10000),
    });
    revalidatePath("/dashboard");
    revalidatePath("/academy/journal");
    return { ok: true, message: "Session marked complete." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addJournalAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const studied = str(fd, "studied").trim();
    if (!studied) throw new Error("Describe what you studied.");
    progress.addJournalEntry(getDb(), { studied, struggles: str(fd, "struggles"), nextSteps: str(fd, "nextSteps") });
    revalidatePath("/academy/journal");
    revalidatePath("/dashboard");
    return { ok: true, message: "Journal entry saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addSelfRatingAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const competency = str(fd, "competency") as Competency;
    if (!COMPETENCIES.includes(competency)) throw new Error("Choose a competency.");
    progress.addSelfRating(getDb(), competency, Number(str(fd, "rating")), str(fd, "note").slice(0, 2000));
    revalidatePath("/progress");
    revalidatePath("/dashboard");
    return { ok: true, message: "Self-rating recorded." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
