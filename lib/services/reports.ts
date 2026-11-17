import type { DB } from "@/lib/db/open";
import { getAllLessons, getQuiz } from "@/lib/content/curriculum";
import { latestAttemptPerQuiz, assessedCompetencies } from "@/lib/assessment/competency";
import { COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { journalToMarkdown } from "@/lib/exports/markdown";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { workingCopy } from "./report-issues";
import { listJournal, listLessonProgress, listQuizAttempts, listWrittenWork, getOpenSession, latestSelfRatings } from "./progress";

/** Plain-language summary of the learner's actual record, for the journal export and Claude Code. */
export function progressSummaryLines(db: DB): string[] {
  const lessons = getAllLessons();
  const progress = new Map(listLessonProgress(db).map((p) => [p.lessonSlug, p]));
  const attempts = listQuizAttempts(db);
  const latest = latestAttemptPerQuiz(attempts);
  const work = listWrittenWork(db);
  const lines: string[] = [];
  for (const l of lessons) {
    const p = progress.get(l.slug);
    const a = latest.find((x) => x.lessonSlug === l.slug);
    const quiz = l.quizId ? getQuiz(l.quizId) : undefined;
    lines.push(
      `W${l.week} "${l.title}": ${p ? p.status.replace("_", " ") : "not started"}${p ? `, readings done ${p.readingsCompleted.length}/${l.primaryReadings.length + l.secondaryReadings.length}` : ""}${a ? `, latest quiz ${a.score}/${a.maxScore} (${a.percent}%)${quiz && a.percent < quiz.passPercent ? " — BELOW PASS MARK" : ""}` : ", no quiz attempt"}`,
    );
    if (a && quiz) {
      const wrong = a.perQuestion.filter((q) => !q.correct).map((q) => quiz.questions.find((x) => x.id === q.questionId)?.prompt.slice(0, 90));
      if (wrong.length) lines.push(`  missed: ${wrong.join(" | ")}`);
    }
  }
  for (const a of assessedCompetencies(attempts)) if (a.percent !== null) lines.push(`Assessed ${COMPETENCY_LABELS[a.competency]}: ${a.percent}% (${a.correct}/${a.answered})`);
  const self = latestSelfRatings(db);
  for (const [k, v] of Object.entries(self)) if (v) lines.push(`Self-rated ${COMPETENCY_LABELS[k as keyof typeof COMPETENCY_LABELS]}: ${v.rating}/5 (${v.at.slice(0, 10)})`);
  lines.push(`Written work saved: ${work.length}${work.length ? ` (latest: "${work[0].title}", ${work[0].wordCount} words, ${work[0].feedbackSource === "none" ? "not yet assessed" : work[0].feedbackSource})` : ""}`);
  const open = getOpenSession(db);
  if (open) lines.push(`Open study session: ${open.focus} (since ${open.startedAt.slice(0, 16)})`);
  return lines;
}

export function journalMarkdown(db: DB): string {
  return journalToMarkdown(listJournal(db, 500), { generatedAt: new Date().toISOString(), summaryLines: progressSummaryLines(db) });
}

/** The full per-system report as Markdown, with its working-copy document-control block (null when the system does not exist in this database). */
export function auditMarkdown(db: DB, systemId: number): string | null {
  const built = workingCopy(db, "system-report", systemId);
  return built ? renderMarkdown(built.doc) : null;
}

export { fullBackup } from "./backup";
