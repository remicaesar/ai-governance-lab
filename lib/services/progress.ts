import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { gradeQuiz, type GradeResult } from "@/lib/assessment/grading";
import { assessedCompetencies, competenciesNeedingRevision } from "@/lib/assessment/competency";
import type { Quiz } from "@/lib/content/curriculum";
import { COMPETENCIES, type Competency } from "@/lib/models/taxonomy";

/** The last n UTC calendar days (YYYY-MM-DD), oldest first. */
export function recentUtcDays(n: number, now = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => new Date(now.getTime() - (n - 1 - i) * 86400000).toISOString().slice(0, 10));
}

export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

// ---------------------------------------------------------------- lessons

export function getLessonProgress(db: DB, slug: string) {
  return db.select().from(s.lessonProgress).where(eq(s.lessonProgress.lessonSlug, slug)).get() ?? null;
}

export function listLessonProgress(db: DB) {
  return db.select().from(s.lessonProgress).all();
}

/** Records that the user opened a lesson. Creates an in-progress record once; never downgrades a completed lesson. */
export function startLesson(db: DB, slug: string) {
  db.insert(s.lessonProgress).values({ lessonSlug: slug, status: "in_progress" }).onConflictDoNothing().run();
  return getLessonProgress(db, slug)!;
}

export function setReadingDone(db: DB, slug: string, sourceId: string, done: boolean) {
  const current = startLesson(db, slug);
  const set = new Set(current.readingsCompleted);
  if (done) set.add(sourceId);
  else set.delete(sourceId);
  db.update(s.lessonProgress)
    .set({ readingsCompleted: [...set], updatedAt: new Date().toISOString() })
    .where(eq(s.lessonProgress.lessonSlug, slug))
    .run();
}

export function saveLessonNotes(db: DB, slug: string, notes: string) {
  startLesson(db, slug);
  db.update(s.lessonProgress).set({ notes, updatedAt: new Date().toISOString() }).where(eq(s.lessonProgress.lessonSlug, slug)).run();
}

export function setLessonCompleted(db: DB, slug: string, completed: boolean) {
  startLesson(db, slug);
  const now = new Date().toISOString();
  db.update(s.lessonProgress)
    .set(completed ? { status: "completed", completedAt: now, updatedAt: now } : { status: "in_progress", completedAt: null, updatedAt: now })
    .where(eq(s.lessonProgress.lessonSlug, slug))
    .run();
}

// ---------------------------------------------------------------- quizzes

export function submitQuizAttempt(db: DB, quiz: Quiz, answers: Record<string, string>): GradeResult & { id: number } {
  const validIds = new Set(quiz.questions.map((q) => q.id));
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers)) if (validIds.has(k)) clean[k] = v;
  const result = gradeQuiz(quiz.questions, clean);
  startLesson(db, quiz.lessonSlug);
  const row = db
    .insert(s.quizAttempts)
    .values({
      quizId: quiz.id,
      lessonSlug: quiz.lessonSlug,
      answers: clean,
      perQuestion: result.perQuestion,
      score: result.score,
      maxScore: result.maxScore,
      percent: result.percent,
      gradingMethod: result.gradingMethod,
    })
    .returning({ id: s.quizAttempts.id })
    .get();
  return { ...result, id: row.id };
}

export function listQuizAttempts(db: DB, quizId?: string) {
  const q = db.select().from(s.quizAttempts);
  return (quizId ? q.where(eq(s.quizAttempts.quizId, quizId)) : q).orderBy(desc(s.quizAttempts.createdAt), desc(s.quizAttempts.id)).all();
}

// ---------------------------------------------------------------- written work

export type WrittenWorkInput = {
  kind: string;
  contextType: string;
  contextId: string;
  exerciseId: string;
  title: string;
  body: string;
};

/**
 * Saves a written answer. One record per (contextType, contextId, exerciseId);
 * each save that changes the body appends a revision so history is kept.
 */
export function saveWrittenWork(db: DB, input: WrittenWorkInput) {
  const now = new Date().toISOString();
  const wordCount = countWords(input.body);
  return db.transaction((tx) => {
    const existing = tx
      .select()
      .from(s.writtenWork)
      .where(
        and(
          eq(s.writtenWork.contextType, input.contextType),
          eq(s.writtenWork.contextId, input.contextId),
          eq(s.writtenWork.exerciseId, input.exerciseId),
        ),
      )
      .get();
    let id: number;
    if (existing) {
      id = existing.id;
      if (existing.body !== input.body || existing.title !== input.title) {
        tx.update(s.writtenWork).set({ body: input.body, title: input.title, wordCount, updatedAt: now }).where(eq(s.writtenWork.id, id)).run();
      }
      if (existing.body === input.body) return { id, changed: false };
    } else {
      id = tx.insert(s.writtenWork).values({ ...input, wordCount }).returning({ id: s.writtenWork.id }).get().id;
    }
    tx.insert(s.writtenWorkRevisions).values({ workId: id, body: input.body, wordCount }).run();
    return { id, changed: true };
  });
}

export function getWrittenWork(db: DB, id: number) {
  return db.select().from(s.writtenWork).where(eq(s.writtenWork.id, id)).get() ?? null;
}

export function findWrittenWork(db: DB, contextType: string, contextId: string, exerciseId: string) {
  return (
    db
      .select()
      .from(s.writtenWork)
      .where(and(eq(s.writtenWork.contextType, contextType), eq(s.writtenWork.contextId, contextId), eq(s.writtenWork.exerciseId, exerciseId)))
      .get() ?? null
  );
}

export function listWrittenWork(db: DB) {
  return db.select().from(s.writtenWork).orderBy(desc(s.writtenWork.updatedAt)).all();
}

export function listRevisions(db: DB, workId: number) {
  return db.select().from(s.writtenWorkRevisions).where(eq(s.writtenWorkRevisions.workId, workId)).orderBy(desc(s.writtenWorkRevisions.id)).all();
}

/** Self-assessment against a rubric and/or manual feedback from a named reviewer. Never model-generated here. */
export function saveFeedback(
  db: DB,
  id: number,
  input: { rubricSelfScores: Record<string, number>; feedback: string; feedbackSource: "none" | "self" | "manual"; status?: "draft" | "submitted" },
) {
  db.update(s.writtenWork)
    .set({ ...input, updatedAt: new Date().toISOString() })
    .where(eq(s.writtenWork.id, id))
    .run();
}

/** Returns the number of rows updated (0 for an unknown piece of written work). */
export function setInPortfolio(db: DB, id: number, inPortfolio: boolean): number {
  return db.update(s.writtenWork).set({ inPortfolio }).where(eq(s.writtenWork.id, id)).run().changes;
}

// ---------------------------------------------------------------- sessions & journal

export function getOpenSession(db: DB) {
  return db.select().from(s.studySessions).where(eq(s.studySessions.status, "open")).orderBy(desc(s.studySessions.id)).get() ?? null;
}

export function startSession(db: DB, focus: string) {
  const open = getOpenSession(db);
  if (open) return open;
  return db.insert(s.studySessions).values({ focus }).returning().get();
}

/** Completes the open session and (optionally) records a journal entry against it. */
export function completeSession(db: DB, sessionId: number, input: { summary: string; studied: string; struggles: string; nextSteps: string }) {
  const now = new Date().toISOString();
  db.transaction((tx) => {
    tx.update(s.studySessions)
      .set({ status: "completed", endedAt: now, summary: input.summary })
      .where(and(eq(s.studySessions.id, sessionId), eq(s.studySessions.status, "open")))
      .run();
    if (input.studied.trim()) {
      tx.insert(s.journalEntries).values({ sessionId, studied: input.studied, struggles: input.struggles, nextSteps: input.nextSteps }).run();
    }
  });
}

export function lastCompletedSession(db: DB) {
  return db.select().from(s.studySessions).where(eq(s.studySessions.status, "completed")).orderBy(desc(s.studySessions.endedAt)).get() ?? null;
}

export function listSessions(db: DB, limit = 50) {
  return db.select().from(s.studySessions).orderBy(desc(s.studySessions.id)).limit(limit).all();
}

export function addJournalEntry(db: DB, input: { studied: string; struggles: string; nextSteps: string; sessionId?: number | null }) {
  return db.insert(s.journalEntries).values({ ...input, sessionId: input.sessionId ?? null }).returning().get();
}

export function listJournal(db: DB, limit = 100) {
  return db.select().from(s.journalEntries).orderBy(desc(s.journalEntries.id)).limit(limit).all();
}

// ---------------------------------------------------------------- competencies

export function addSelfRating(db: DB, competency: Competency, rating: number, note: string) {
  if (!COMPETENCIES.includes(competency)) throw new Error("unknown competency");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("rating must be 1-5");
  db.insert(s.competencySelfRatings).values({ competency, rating, note }).run();
}

export function latestSelfRatings(db: DB): Record<Competency, { rating: number; at: string } | null> {
  const rows = db.select().from(s.competencySelfRatings).orderBy(desc(s.competencySelfRatings.id)).all();
  const out = Object.fromEntries(COMPETENCIES.map((c) => [c, null])) as Record<Competency, { rating: number; at: string } | null>;
  for (const r of rows) {
    const c = r.competency as Competency;
    if (out[c] === null) out[c] = { rating: r.rating, at: r.createdAt };
  }
  return out;
}

// ---------------------------------------------------------------- dashboard

export function dashboardData(db: DB, lessonSlugsByWeek: Record<number, string[]>, now = new Date()) {
  const progress = listLessonProgress(db);
  const attempts = listQuizAttempts(db);
  const work = listWrittenWork(db);
  const completed = new Set(progress.filter((p) => p.status === "completed").map((p) => p.lessonSlug));
  const started = new Set(progress.map((p) => p.lessonSlug));

  const weeks = Object.entries(lessonSlugsByWeek).map(([week, slugs]) => ({
    week: Number(week),
    total: slugs.length,
    completed: slugs.filter((x) => completed.has(x)).length,
    started: slugs.filter((x) => started.has(x)).length,
  }));

  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const since = (iso: string, d: Date) => iso >= d.toISOString();

  const assessed = assessedCompetencies(attempts);
  return {
    weeks,
    today: {
      quizAttempts: attempts.filter((a) => since(a.createdAt, startOfDay)).length,
      lessonsCompleted: progress.filter((p) => p.completedAt && since(p.completedAt, startOfDay)).length,
      writtenSaved: work.filter((w) => since(w.updatedAt, startOfDay)).length,
    },
    last7Days: {
      quizAttempts: attempts.filter((a) => since(a.createdAt, weekAgo)).length,
      lessonsCompleted: progress.filter((p) => p.completedAt && since(p.completedAt, weekAgo)).length,
      writtenSaved: work.filter((w) => since(w.updatedAt, weekAgo)).length,
      sessionsCompleted: db
        .select({ n: sql<number>`count(*)` })
        .from(s.studySessions)
        .where(and(eq(s.studySessions.status, "completed"), gte(s.studySessions.endedAt, weekAgo.toISOString())))
        .get()!.n,
    },
    assessed,
    revision: competenciesNeedingRevision(assessed),
    selfRatings: latestSelfRatings(db),
    recentAttempts: attempts.slice(0, 5),
    recentWork: work.slice(0, 5),
    openSession: getOpenSession(db),
    lastJournal: listJournal(db, 1)[0] ?? null,
    totals: { lessonsCompleted: completed.size, lessonsStarted: started.size, quizAttempts: attempts.length, writtenWork: work.length },
  };
}
