import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { getAllLessons, getQuiz } from "@/lib/content/curriculum";
import { latestAttemptPerQuiz, assessedCompetencies } from "@/lib/assessment/competency";
import { COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { journalToMarkdown, auditReportToMarkdown } from "@/lib/exports/markdown";
import { listJournal, listLessonProgress, listQuizAttempts, listWrittenWork, getOpenSession, latestSelfRatings } from "./progress";
import * as c from "./compliance";
import { getSourcesByIds } from "./library";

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

export function auditMarkdown(db: DB, systemId: number): string | null {
  const system = c.getSystem(db, systemId);
  if (!system) return null;
  const org = c.getOrganization(db, system.organizationId)!;
  const obligations = c.listObligations(db, systemId);
  const controls = c.listControls(db, systemId);
  const cls = c.latestClassification(db, systemId);
  const ia = c.getImpactAssessment(db, systemId);
  const sourceIds = obligations.map((o) => o.sourceId).filter((x): x is string => Boolean(x));
  return auditReportToMarkdown({
    organization: { name: org.name, isFictional: org.isFictional },
    system,
    classification: cls?.result ?? null,
    classificationDate: cls?.createdAt.slice(0, 10) ?? null,
    impactAssessment: ia ? Object.fromEntries(c.IA_FIELDS.map(([k, label]) => [label, ia[k] ?? ""])) : null,
    obligations,
    controls,
    gaps: c.gapAnalysis(obligations, controls),
    sources: [...getSourcesByIds(db, sourceIds).values()],
    preparedOn: new Date().toISOString().slice(0, 10),
  });
}

/** Full JSON backup of every table. */
export function fullBackup(db: DB) {
  const tables = {
    meta: s.meta,
    sources: s.sources,
    sourceAnnotations: s.sourceAnnotations,
    citationRecords: s.citationRecords,
    lessonProgress: s.lessonProgress,
    quizAttempts: s.quizAttempts,
    writtenWork: s.writtenWork,
    writtenWorkRevisions: s.writtenWorkRevisions,
    studySessions: s.studySessions,
    journalEntries: s.journalEntries,
    competencySelfRatings: s.competencySelfRatings,
    organizations: s.organizations,
    aiSystems: s.aiSystems,
    classifications: s.classifications,
    impactAssessments: s.impactAssessments,
    obligations: s.obligations,
    controls: s.controls,
    comparisonEntries: s.comparisonEntries,
    regulatoryDevelopments: s.regulatoryDevelopments,
    researchProjects: s.researchProjects,
    researchProjectSources: s.researchProjectSources,
    researchNotes: s.researchNotes,
    researchMilestones: s.researchMilestones,
    researchDrafts: s.researchDrafts,
    researchFeedback: s.researchFeedback,
    artifactSpecs: s.artifactSpecs,
    actArticleNotes: s.actArticleNotes,
  };
  const data: Record<string, unknown[]> = {};
  for (const [k, t] of Object.entries(tables)) data[k] = db.select().from(t).all();
  return { format: "ai-governance-lab/backup@1", exportedAt: new Date().toISOString(), data };
}
