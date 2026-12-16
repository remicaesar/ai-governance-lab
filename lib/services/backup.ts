import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";

/**
 * Every table, under the key it has in a backup. A new table must be added
 * here: tests/unit/backup.test.ts fails while any table in the schema or in
 * the migrated database is missing from this map.
 */
export const BACKUP_TABLES = {
  meta: s.meta,
  sources: s.sources,
  sourceProvisions: s.sourceProvisions,
  sourceVerifications: s.sourceVerifications,
  sourceChecks: s.sourceChecks,
  sourceReviewItems: s.sourceReviewItems,
  referenceChanges: s.referenceChanges,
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
  controlObligations: s.controlObligations,
  iaRisks: s.iaRisks,
  iaRiskControls: s.iaRiskControls,
  evidenceItems: s.evidenceItems,
  evidenceControls: s.evidenceControls,
  remediationActions: s.remediationActions,
  obligationProposals: s.obligationProposals,
  auditLog: s.auditLog,
  reportIssues: s.reportIssues,
  matterInfo: s.matterInfo,
  systemComponents: s.systemComponents,
  systemDependencies: s.systemDependencies,
  comparisonEntries: s.comparisonEntries,
  regulatoryDevelopments: s.regulatoryDevelopments,
  developmentCandidates: s.developmentCandidates,
  researchProjects: s.researchProjects,
  researchProjectSources: s.researchProjectSources,
  researchNotes: s.researchNotes,
  researchMilestones: s.researchMilestones,
  researchDrafts: s.researchDrafts,
  researchFeedback: s.researchFeedback,
  artifactSpecs: s.artifactSpecs,
  actArticleNotes: s.actArticleNotes,
  repoConnections: s.repoConnections,
  repoScans: s.repoScans,
  repoFindings: s.repoFindings,
  repoSystemLinks: s.repoSystemLinks,
  modelAssistRuns: s.modelAssistRuns,
  modelSuggestions: s.modelSuggestions,
  tideRepos: s.tideRepos,
  tideCheckerBuilds: s.tideCheckerBuilds,
  tidePullRequests: s.tidePullRequests,
  tideCheckRuns: s.tideCheckRuns,
  tideChanges: s.tideChanges,
  tideDecisions: s.tideDecisions,
  tideModelReviews: s.tideModelReviews,
  tideChangeReviews: s.tideChangeReviews,
};

/** Full JSON backup of every table, soft-deleted records and the audit trail included. */
export function fullBackup(db: DB) {
  const data: Record<string, unknown[]> = {};
  for (const [k, t] of Object.entries(BACKUP_TABLES)) data[k] = db.select().from(t).all();
  return { format: "ai-governance-lab/backup@1", exportedAt: new Date().toISOString(), data };
}
