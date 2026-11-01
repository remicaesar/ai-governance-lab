import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";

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
    matterInfo: s.matterInfo,
    systemComponents: s.systemComponents,
    systemDependencies: s.systemDependencies,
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
