/**
 * Database schema — the single source of truth for structured, mutable data
 * (progress, assessments, sources, compliance records, research records).
 *
 * Long-form curriculum content lives in Markdown under data/curriculum and is
 * referenced here only by stable slugs. Changes to this file must be followed
 * by `npm run db:generate` to create a migration; never edit the database by
 * hand.
 */
import { sql } from "drizzle-orm";
import { blob, integer, primaryKey, real, sqliteTable, text, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { FlowPath } from "@/lib/repo-scan/callgraph/flow-path";
import type { LabelCandidate } from "@/lib/repo-scan/callgraph/labels";

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
const createdAt = () => text("created_at").notNull().default(now);
const updatedAt = () => text("updated_at").notNull().default(now);
/**
 * Soft delete: a record with deleted_at set leaves every list, the gap
 * analysis, reports and the plugin export, and is shown in the Compliance
 * Lab's "Deleted records" panel, from which it can be restored.
 */
const softDelete = () => ({
  deletedAt: text("deleted_at"),
  deletedReason: text("deleted_reason").notNull().default(""),
});

/** Key/value metadata (e.g. reference-data seed version). */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// ---------------------------------------------------------------------------
// Research & knowledge library
// ---------------------------------------------------------------------------

export const sources = sqliteTable(
  "sources",
  {
    id: text("id").primaryKey(), // stable slug, e.g. "eu-ai-act-2024-1689"
    title: text("title").notNull(),
    authority: text("authority").notNull(),
    jurisdiction: text("jurisdiction").notNull(),
    /** State, region or member state inside the jurisdiction, e.g. "US-CO"; null for the jurisdiction as a whole. */
    subJurisdiction: text("sub_jurisdiction"),
    sourceType: text("source_type").notNull(),
    legalStatus: text("legal_status").notNull().default("unknown"),
    publicationDate: text("publication_date"),
    effectiveDate: text("effective_date"),
    lastVerifiedDate: text("last_verified_date"),
    url: text("url"),
    localFile: text("local_file"),
    subjects: text("subjects", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    provisions: text("provisions", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    notes: text("notes").notNull().default(""),
    verificationStatus: text("verification_status").notNull().default("UNVERIFIED"),
    verificationNotes: text("verification_notes").notNull().default(""),
    verifiedBy: text("verified_by"),
    /** Months after last verification at which the record is flagged for re-check. */
    reviewIntervalMonths: integer("review_interval_months").notNull().default(6),
    origin: text("origin").notNull().default("user"), // seed | user | import | plugin | library-snapshot
    provenance: text("provenance").notNull().default(""),
    /** Reference-data revision last applied from data/seed (null: seeded before revisions were tracked). */
    seedRev: integer("seed_rev"),
    /** Hash of the seed-managed fields right after that revision was applied; a different current hash means a local edit. */
    seedHash: text("seed_hash"),
    /** Legal status and verification status of the reference revision last applied (null: not recorded, or edited before revisions were tracked). */
    seedLegalStatus: text("seed_legal_status"),
    seedVerificationStatus: text("seed_verification_status"),
    /**
     * How `npm run sources:refresh` fetches the record (lib/sources/recipes.ts):
     * celex | ecfr | federal-register | govuk-content | legislation-gov-uk |
     * mevzuat-pdf | html | pdf | metadata-only | manual; null derives one from the URL.
     */
    fetchRecipe: text("fetch_recipe"),
    /** The recipe's target: a CELEX number, a document number, a path, or a URL (null: the record's URL). */
    fetchTarget: text("fetch_target"),
    /** open (text and excerpts may be cached) | metadata-only (hashes only); null counts as metadata-only. */
    licenceClass: text("licence_class"),
    /** default (never set) | seed (from data/seed, kept in step with it) | user (edited in the app; the seed no longer changes it). */
    fetchRecipeOrigin: text("fetch_recipe_origin").notNull().default("default"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sources_type_idx").on(t.sourceType), index("sources_jur_idx").on(t.jurisdiction), index("sources_subjur_idx").on(t.subJurisdiction)],
);

/**
 * The verification status of one provision of a source ("Art. 22(1)"), as of
 * the latest check that named it. An obligation's basis is VERIFIED only when
 * every provision it cites falls under a VERIFIED row here and the source
 * itself is VERIFIED.
 */
export const sourceProvisions = sqliteTable(
  "source_provisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    /** Canonical reference (lib/sources/provisions.ts), e.g. "Art. 26(1)" or "Annex III point 5(b)". */
    provision: text("provision").notNull(),
    status: text("status").notNull(),
    note: text("note").notNull().default(""),
    verifiedBy: text("verified_by"),
    verifiedDate: text("verified_date"),
    /**
     * Unused: the source refresh no longer writes it, and the change baseline
     * comes from `source_verifications` and `source_checks` (lib/sources/freshness.ts).
     * Kept to avoid a migration; existing values are ignored.
     */
    excerptHash: text("excerpt_hash"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("source_provisions_source_provision_uq").on(t.sourceId, t.provision)],
);

/** Append-only history of verification decisions on a source; the latest source-scope entry matches the source's status. */
export const sourceVerifications = sqliteTable(
  "source_verifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    /** source | provisions */
    scope: text("scope").notNull().default("source"),
    status: text("status").notNull(),
    note: text("note").notNull().default(""),
    verifiedBy: text("verified_by"),
    /** manual | agent | build-session | migrated */
    method: text("method").notNull(),
    provisions: text("provisions", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    verifiedDate: text("verified_date"),
    createdAt: createdAt(),
  },
  (t) => [index("source_verifications_source_idx").on(t.sourceId)],
);

/**
 * Append-only history of changes to reference records (sources, regulatory
 * developments, comparison entries): local metadata edits, reference-data
 * updates applied or accepted, and matter snapshot refreshes.
 */
export const referenceChanges = sqliteTable(
  "reference_changes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** source | development | comparison */
    entity: text("entity").notNull(),
    /** Source id, development seed key or comparison entry id. */
    entityKey: text("entity_key").notNull(),
    /** edit | reference_insert | reference_update | reference_accepted | snapshot_refresh */
    action: text("action").notNull(),
    changes: text("changes", { mode: "json" }).$type<{ field: string; from: unknown; to: unknown }[]>().notNull().default(sql`'[]'`),
    actor: text("actor").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("reference_changes_entity_idx").on(t.entity, t.entityKey)],
);

/**
 * Append-only record of every check of a source made by `npm run
 * sources:refresh`, recorded by hand (a manual source), or carried in from
 * data/seed/source-checks.json. A check never changes a verification status.
 */
export const sourceChecks = sqliteTable(
  "source_checks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    /** Groups the checks of one refresh run (its timestamp); "" for a manual check. */
    runId: text("run_id").notNull().default(""),
    checkedAt: text("checked_at").notNull(),
    /** refresh | manual | reference (imported from data/seed/source-checks.json) */
    origin: text("origin").notNull(),
    recipe: text("recipe").notNull(),
    /** The URL actually requested last (after any fallback). */
    endpoint: text("endpoint").notNull().default(""),
    httpStatus: integer("http_status"),
    /** ok (first successful check) | unchanged | changed | blocked | failed */
    outcome: text("outcome").notNull(),
    /** SHA-256 of the normalised document text (null when nothing usable was fetched). */
    documentHash: text("document_hash"),
    /** Canonical provision → SHA-256 of its normalised excerpt, or null when it could not be located. */
    provisionHashes: text("provision_hashes", { mode: "json" }).$type<Record<string, string | null>>().notNull().default(sql`'{}'`),
    diffSummary: text("diff_summary").notNull().default(""),
    /** Why a check was blocked or failed, what a manual check found, or other detail. */
    detail: text("detail").notNull().default(""),
    bytes: integer("bytes"),
    /** The person who recorded a manual check. */
    checkedBy: text("checked_by"),
    createdAt: createdAt(),
  },
  (t) => [index("source_checks_source_idx").on(t.sourceId, t.checkedAt)],
);

/**
 * Items a refresh raises for a person to look at: changed content, a changed
 * provision, a failing check. Resolving one records a reason; it never
 * changes the source's status (record a verification for that).
 */
export const sourceReviewItems = sqliteTable(
  "source_review_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    checkId: integer("check_id").references(() => sourceChecks.id, { onDelete: "set null" }),
    /** content_changed | provision_changed | check_failing */
    kind: text("kind").notNull(),
    summary: text("summary").notNull(),
    /** open | resolved */
    status: text("status").notNull().default("open"),
    resolution: text("resolution").notNull().default(""),
    resolvedBy: text("resolved_by"),
    resolvedAt: text("resolved_at"),
    createdAt: createdAt(),
  },
  (t) => [index("source_review_items_status_idx").on(t.status), index("source_review_items_source_idx").on(t.sourceId)],
);

export const sourceAnnotations = sqliteTable("source_annotations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sourceId: text("source_id")
    .notNull()
    .references(() => sources.id, { onDelete: "cascade" }),
  locator: text("locator").notNull().default(""), // e.g. "Art. 6(3)"
  body: text("body").notNull(),
  createdAt: createdAt(),
});

/** A recorded use of a source at a pinpoint, in a specific context. */
export const citationRecords = sqliteTable("citation_records", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sourceId: text("source_id")
    .notNull()
    .references(() => sources.id, { onDelete: "cascade" }),
  pinpoint: text("pinpoint").notNull().default(""),
  contextType: text("context_type").notNull(), // lesson | written_work | research_project | obligation | other
  contextId: text("context_id").notNull(),
  note: text("note").notNull().default(""),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Learning academy & progress
// ---------------------------------------------------------------------------

export const lessonProgress = sqliteTable("lesson_progress", {
  lessonSlug: text("lesson_slug").primaryKey(),
  status: text("status").notNull().default("in_progress"), // in_progress | completed
  readingsCompleted: text("readings_completed", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  notes: text("notes").notNull().default(""),
  startedAt: createdAt(),
  completedAt: text("completed_at"),
  updatedAt: updatedAt(),
});

export const quizAttempts = sqliteTable(
  "quiz_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    quizId: text("quiz_id").notNull(),
    lessonSlug: text("lesson_slug").notNull(),
    answers: text("answers", { mode: "json" }).$type<Record<string, string>>().notNull(),
    perQuestion: text("per_question", { mode: "json" })
      .$type<{ questionId: string; correct: boolean; competency: string }[]>()
      .notNull(),
    score: integer("score").notNull(),
    maxScore: integer("max_score").notNull(),
    percent: real("percent").notNull(),
    gradingMethod: text("grading_method").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("quiz_attempts_lesson_idx").on(t.lessonSlug)],
);

/** Written assignments, case-study exercises and other long-form work. */
export const writtenWork = sqliteTable("written_work", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(), // assignment | case_exercise | research_output | memo
  contextType: text("context_type").notNull(), // lesson | case_study | week | research_project
  contextId: text("context_id").notNull(),
  exerciseId: text("exercise_id").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  wordCount: integer("word_count").notNull().default(0),
  status: text("status").notNull().default("draft"), // draft | submitted
  rubricSelfScores: text("rubric_self_scores", { mode: "json" }).$type<Record<string, number>>().notNull().default(sql`'{}'`),
  feedback: text("feedback").notNull().default(""),
  /** none | self | manual (a named human reviewer) | model (only if a model was actually called) */
  feedbackSource: text("feedback_source").notNull().default("none"),
  inPortfolio: integer("in_portfolio", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const writtenWorkRevisions = sqliteTable("written_work_revisions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workId: integer("work_id")
    .notNull()
    .references(() => writtenWork.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  wordCount: integer("word_count").notNull(),
  savedAt: createdAt(),
});

export const studySessions = sqliteTable("study_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  focus: text("focus").notNull(),
  status: text("status").notNull().default("open"), // open | completed
  summary: text("summary").notNull().default(""),
  startedAt: createdAt(),
  endedAt: text("ended_at"),
});

export const journalEntries = sqliteTable("journal_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").references(() => studySessions.id, { onDelete: "set null" }),
  studied: text("studied").notNull(),
  struggles: text("struggles").notNull().default(""),
  nextSteps: text("next_steps").notNull().default(""),
  createdAt: createdAt(),
});

export const competencySelfRatings = sqliteTable("competency_self_ratings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  competency: text("competency").notNull(),
  rating: integer("rating").notNull(), // 1..5
  note: text("note").notNull().default(""),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Compliance laboratory
// ---------------------------------------------------------------------------

/**
 * Describes the matter a database file belongs to. Empty in the study
 * database; exactly one row (id 1) in every client matter file, so a matter
 * file is self-describing when it is backed up, returned or moved.
 */
export const matterInfo = sqliteTable("matter_info", {
  id: integer("id").primaryKey(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  clientName: text("client_name").notNull().default(""),
  description: text("description").notNull().default(""),
  status: text("status").notNull().default("open"), // open | closed
  confidentiality: text("confidentiality").notNull().default("standard"), // standard | heightened
  /** Slug of the matching Claude for Legal plugin matter workspace (docs/MATTERS.md). */
  pluginMatterSlug: text("plugin_matter_slug").notNull().default(""),
  preparedBy: text("prepared_by").notNull().default(""),
  createdAt: createdAt(),
  closedAt: text("closed_at"),
});

export const organizations = sqliteTable("organizations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  jurisdiction: text("jurisdiction").notNull(),
  sector: text("sector").notNull().default(""),
  /** fictional | real_client | own_company. Only "fictional" is allowed in the study database. */
  orgType: text("org_type").notNull().default("fictional"),
  exampleKey: text("example_key"), // set for seeded example scenarios
  ...softDelete(),
  createdAt: createdAt(),
});

export const aiSystems = sqliteTable("ai_systems", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  organizationId: integer("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  businessPurpose: text("business_purpose").notNull(),
  jurisdiction: text("jurisdiction").notNull(),
  modelType: text("model_type").notNull().default(""),
  provider: text("provider").notNull().default(""),
  intendedUsers: text("intended_users").notNull().default(""),
  dataCategories: text("data_categories").notNull().default(""),
  deploymentContext: text("deployment_context").notNull().default(""),
  decisionRole: text("decision_role").notNull().default(""),
  humanOversight: text("human_oversight").notNull().default(""),
  lifecycleStage: text("lifecycle_stage").notNull().default("planned"),
  responsibleOwner: text("responsible_owner").notNull().default(""),
  documentation: text("documentation").notNull().default(""),
  /** yes | no | depends | unknown — the EU nexus as recorded, with the facts it depends on in euNexusBasis. */
  euNexus: text("eu_nexus").notNull().default("unknown"),
  euNexusBasis: text("eu_nexus_basis").notNull().default(""),
  // Agentic-system description (empty for systems that take no actions).
  /** none | assistive | human_approves | human_on_the_loop | autonomous, or "" when not recorded. */
  autonomyLevel: text("autonomy_level").notNull().default(""),
  toolsAndActions: text("tools_and_actions").notNull().default(""),
  reversibility: text("reversibility").notNull().default(""),
  approvalGates: text("approval_gates").notNull().default(""),
  killSwitch: text("kill_switch").notNull().default(""),
  subProcessors: text("sub_processors").notNull().default(""),
  dataRetention: text("data_retention").notNull().default(""),
  origin: text("origin").notNull().default("user"), // user | seed | plugin-import | intake | repo-scan
  provenance: text("provenance").notNull().default(""),
  /** Plugin-only fields kept verbatim from an ai-governance-legal record (id, role, tier, bases, review date) for export back. */
  pluginData: text("plugin_data", { mode: "json" }).$type<Record<string, unknown>>().notNull().default(sql`'{}'`),
  ...softDelete(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Components of a system: models, agents, tools, services, datasets — with model and version per component. */
export const systemComponents = sqliteTable("system_components", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  systemId: integer("system_id")
    .notNull()
    .references(() => aiSystems.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("model"), // model | agent | tool | service | dataset | other
  supplier: text("supplier").notNull().default(""),
  modelVersion: text("model_version").notNull().default(""),
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

/** System-to-system dependency inside one workspace (e.g. an assistant delegating to a payments agent). */
export const systemDependencies = sqliteTable("system_dependencies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  systemId: integer("system_id")
    .notNull()
    .references(() => aiSystems.id, { onDelete: "cascade" }),
  dependsOnSystemId: integer("depends_on_system_id")
    .notNull()
    .references(() => aiSystems.id, { onDelete: "cascade" }),
  nature: text("nature").notNull().default(""),
  createdAt: createdAt(),
});

/** Regulatory classification (screening) — answers plus derived, non-final result. */
export const classifications = sqliteTable("classifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  systemId: integer("system_id")
    .notNull()
    .references(() => aiSystems.id, { onDelete: "cascade" }),
  answers: text("answers", { mode: "json" }).$type<Record<string, string>>().notNull(),
  result: text("result", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  analystNotes: text("analyst_notes").notNull().default(""),
  rulesetVersion: text("ruleset_version").notNull(),
  createdAt: createdAt(),
});

export const impactAssessments = sqliteTable("impact_assessments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  systemId: integer("system_id")
    .notNull()
    .references(() => aiSystems.id, { onDelete: "cascade" }),
  intendedPurpose: text("intended_purpose").notNull().default(""),
  affectedPersons: text("affected_persons").notNull().default(""),
  fundamentalRightsRisks: text("fundamental_rights_risks").notNull().default(""),
  privacyRisks: text("privacy_risks").notNull().default(""),
  discriminationRisks: text("discrimination_risks").notNull().default(""),
  safetyRisks: text("safety_risks").notNull().default(""),
  securityRisks: text("security_risks").notNull().default(""),
  reliabilityRisks: text("reliability_risks").notNull().default(""),
  humanOversight: text("human_oversight").notNull().default(""),
  mitigations: text("mitigations").notNull().default(""),
  residualRisks: text("residual_risks").notNull().default(""),
  riskOwners: text("risk_owners").notNull().default(""),
  evidenceRequirements: text("evidence_requirements").notNull().default(""),
  /** AI Act Art. 27(1)(b): the period of time within which, and the frequency with which, the system is intended to be used. */
  usagePeriod: text("usage_period").notNull().default(""),
  /** AI Act Art. 27(1)(f): the arrangements for internal governance and complaint mechanisms. */
  governanceAndComplaints: text("governance_and_complaints").notNull().default(""),
  /** Where the GDPR Art. 35 data protection impact assessment is, if one was carried out (AI Act Art. 27(4)). */
  dpiaReference: text("dpia_reference").notNull().default(""),
  reviewStatus: text("review_status").notNull().default("draft"), // draft | in_review | reviewed_internal
  reviewer: text("reviewer").notNull().default(""),
  origin: text("origin").notNull().default("user"),
  provenance: text("provenance").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * An obligation belongs to an organisation. With a system it is that system's
 * own; without one (system_id null) it is organisation-level and applies to
 * every system of the organisation, which shows it read-only.
 */
export const obligations = sqliteTable("obligations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  organizationId: integer("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  systemId: integer("system_id").references(() => aiSystems.id, { onDelete: "cascade" }),
  sourceId: text("source_id").references(() => sources.id, { onDelete: "set null" }),
  provision: text("provision").notNull(),
  obligation: text("obligation").notNull(),
  actor: text("actor").notNull(),
  applicabilityRationale: text("applicability_rationale").notNull().default(""),
  requiredControls: text("required_controls").notNull().default(""),
  evidence: text("evidence").notNull().default(""),
  controlOwner: text("control_owner").notNull().default(""),
  implementationStatus: text("implementation_status").notNull().default("not_started"),
  /** YYYY-MM-DD. When deadline_key is set, the key date's date as last applied (it follows the key date). */
  deadline: text("deadline"),
  /** A key date in data/frameworks/key-dates.json the deadline is tied to, or null for a date entered by hand. */
  deadlineKey: text("deadline_key"),
  verificationStatus: text("verification_status").notNull().default("UNVERIFIED"),
  openQuestion: text("open_question").notNull().default(""),
  /**
   * Set when the obligation is a voluntary commitment rather than a legal duty.
   * Obligations whose source is a non-binding framework or a technical
   * standard are treated as voluntary whatever this says.
   */
  voluntary: integer("voluntary", { mode: "boolean" }).notNull().default(false),
  /** Where the record came from when not typed in, e.g. the obligation-catalogue entry and screening it was accepted from. */
  provenance: text("provenance").notNull().default(""),
  ...softDelete(),
  createdAt: createdAt(),
});

/**
 * The analyst's decision on an obligation-catalogue entry proposed by a
 * screening (lib/services/obligation-catalogue.ts): accepted (with the
 * obligation it created) or rejected (with the reason, which reports print as
 * "considered, not applied"). Undecided proposals are not stored; they are
 * derived from the latest screening. A system entry's decision belongs to the
 * system; an organisation-level entry's (system_id null) to the organisation.
 */
export const obligationProposals = sqliteTable(
  "obligation_proposals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    systemId: integer("system_id").references(() => aiSystems.id, { onDelete: "cascade" }),
    /** Catalogue entry id (data/frameworks/obligation-catalogue.json). */
    entryId: text("entry_id").notNull(),
    catalogueVersion: text("catalogue_version").notNull(),
    /** The screening that proposed it. */
    classificationId: integer("classification_id").references(() => classifications.id, { onDelete: "set null" }),
    rulesetVersion: text("ruleset_version").notNull(),
    /** accepted | rejected */
    decision: text("decision").notNull(),
    reason: text("reason").notNull().default(""),
    obligationId: integer("obligation_id").references(() => obligations.id, { onDelete: "set null" }),
    decidedBy: text("decided_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("obligation_proposals_scope_idx").on(t.organizationId, t.systemId, t.entryId)],
);

/**
 * A control belongs to an organisation and, optionally, to one system (null:
 * an organisation-level control). Which obligations it addresses is recorded
 * in control_obligations.
 */
export const controls = sqliteTable("controls", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  organizationId: integer("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  systemId: integer("system_id").references(() => aiSystems.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  purpose: text("purpose").notNull().default(""),
  owner: text("owner").notNull().default(""),
  testingMethod: text("testing_method").notNull().default(""),
  evidence: text("evidence").notNull().default(""),
  reviewDate: text("review_date"),
  status: text("status").notNull().default("design"), // design | implemented | tested | ineffective
  ...softDelete(),
  createdAt: createdAt(),
});

/**
 * Which obligations a control addresses (many-to-many). A link stays when
 * either side is soft-deleted; lists and the gap analysis skip links to
 * records that are not live.
 */
export const controlObligations = sqliteTable(
  "control_obligations",
  {
    controlId: integer("control_id")
      .notNull()
      .references(() => controls.id, { onDelete: "cascade" }),
    obligationId: integer("obligation_id")
      .notNull()
      .references(() => obligations.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.controlId, t.obligationId] }), index("control_obligations_obligation_idx").on(t.obligationId)],
);

/**
 * One row of an impact assessment's risk register. Scores are 1–5 and null
 * until assessed: a row added from a template (data/frameworks/ia-templates.json)
 * starts as an unscored draft. Removing a row is a hard delete; its audit row
 * keeps what was removed.
 */
export const iaRisks = sqliteTable(
  "ia_risks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    impactAssessmentId: integer("impact_assessment_id")
      .notNull()
      .references(() => impactAssessments.id, { onDelete: "cascade" }),
    /** fundamental_rights | privacy | discrimination | safety | security | reliability | financial_contractual | third_party_data | other */
    category: text("category").notNull(),
    description: text("description").notNull(),
    affectedPersons: text("affected_persons").notNull().default(""),
    likelihood: integer("likelihood"),
    severity: integer("severity"),
    residualLikelihood: integer("residual_likelihood"),
    residualSeverity: integer("residual_severity"),
    owner: text("owner").notNull().default(""),
    /** draft | open | treated | accepted | closed */
    status: text("status").notNull().default("open"),
    /** user | template */
    origin: text("origin").notNull().default("user"),
    /** The template that added the row (origin "template"), else null. */
    templateKey: text("template_key"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("ia_risks_ia_idx").on(t.impactAssessmentId)],
);

/** Which controls treat a risk (many-to-many). Lists skip links to controls that are not live. */
export const iaRiskControls = sqliteTable(
  "ia_risk_controls",
  {
    riskId: integer("risk_id")
      .notNull()
      .references(() => iaRisks.id, { onDelete: "cascade" }),
    controlId: integer("control_id")
      .notNull()
      .references(() => controls.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.riskId, t.controlId] }), index("ia_risk_controls_control_idx").on(t.controlId)],
);

/**
 * A piece of evidence recorded for a system: a file in the matter's own
 * `files/` folder (location is the path relative to it) or an external
 * reference. Linked to the controls it supports; an operating control with a
 * linked evidence item has evidence for the gap analysis.
 */
export const evidenceItems = sqliteTable(
  "evidence_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    systemId: integer("system_id")
      .notNull()
      .references(() => aiSystems.id, { onDelete: "cascade" }),
    /** document | policy | log | test_result | screenshot | contract | attestation | other */
    kind: text("kind").notNull().default("document"),
    title: text("title").notNull(),
    /** file (a path under the matter's files/ folder) | external (a reference outside the app) */
    locationType: text("location_type").notNull(),
    location: text("location").notNull(),
    /** The date the evidence bears (YYYY-MM-DD), or null. */
    evidenceDate: text("evidence_date"),
    /** Who supplied or produced it. */
    provider: text("provider").notNull().default(""),
    description: text("description").notNull().default(""),
    /**
     * user (recorded by hand) | repo-scan (M11.3: a confirmed repository
     * finding a person recorded as evidence; technical presence only, it does
     * not establish that the control operates effectively).
     */
    origin: text("origin").notNull().default("user"),
    /** M11.3: the scan and finding a repo-scan item was recorded from. Not foreign keys: the scan is history, kept even if the item outlives it. */
    repoScanId: integer("repo_scan_id"),
    repoFindingId: integer("repo_finding_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("evidence_items_system_idx").on(t.systemId)],
);

/** Which controls an evidence item supports (many-to-many). */
export const evidenceControls = sqliteTable(
  "evidence_controls",
  {
    evidenceId: integer("evidence_id")
      .notNull()
      .references(() => evidenceItems.id, { onDelete: "cascade" }),
    controlId: integer("control_id")
      .notNull()
      .references(() => controls.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.evidenceId, t.controlId] }), index("evidence_controls_control_idx").on(t.controlId)],
);

/**
 * The remediation plan of a system: actions created from a gap finding (the
 * finding's kind and text are kept as they were at creation) or by hand,
 * optionally linked to an obligation, a control and a risk.
 */
export const remediationActions = sqliteTable(
  "remediation_actions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    systemId: integer("system_id")
      .notNull()
      .references(() => aiSystems.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    obligationId: integer("obligation_id").references(() => obligations.id, { onDelete: "set null" }),
    controlId: integer("control_id").references(() => controls.id, { onDelete: "set null" }),
    riskId: integer("risk_id").references(() => iaRisks.id, { onDelete: "set null" }),
    /** The gap-analysis finding kind the action was created from (origin "gap"), else null. */
    gapKind: text("gap_kind"),
    /** The obligation and control the finding was about at creation; the editable links above may change later. */
    gapObligationId: integer("gap_obligation_id"),
    gapControlId: integer("gap_control_id"),
    gapMessage: text("gap_message").notNull().default(""),
    owner: text("owner").notNull().default(""),
    dueDate: text("due_date"),
    /** Why the date: an internal deadline, or a key date of the law. */
    dueDateBasis: text("due_date_basis").notNull().default(""),
    /** high | medium | low */
    priority: text("priority").notNull().default("medium"),
    /** open | in_progress | done | risk_accepted */
    status: text("status").notNull().default("open"),
    /** user | gap */
    origin: text("origin").notNull().default("user"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("remediation_actions_system_idx").on(t.systemId)],
);

/**
 * Append-only change history of the compliance records, written by the
 * services in the same transaction as the change itself, so each workspace's
 * file (the study database or one matter) carries its own trail. `before` is
 * null for a creation, `after` is null for a hard removal (components and
 * dependencies). The actor is the matter's "prepared by" name, or "owner".
 */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    at: text("at").notNull().default(now),
    /** organization | system | component | dependency | impact_assessment | obligation | control | risk | evidence | remediation | obligation_proposal | repo_connection | repo_scan | repo_finding | repo_system_link | model_assist_run | model_suggestion | tide_repo | tide_pull_request | tide_check_run | tide_decision | tide_model_review */
    entity: text("entity").notNull(),
    entityId: integer("entity_id").notNull(),
    /** create | update | delete | restore */
    action: text("action").notNull(),
    before: text("before", { mode: "json" }).$type<Record<string, unknown>>(),
    after: text("after", { mode: "json" }).$type<Record<string, unknown>>(),
    actor: text("actor").notNull(),
  },
  (t) => [index("audit_log_entity_idx").on(t.entity, t.entityId)],
);

/**
 * Versions of a report product (lib/reports/catalogue.ts) prepared, reviewed
 * and issued from this workspace. Each row keeps the rendered document as it
 * stood (Markdown, the document model for Word, and CSV for the registers),
 * the SHA-256 of its body (without the document-control block) and the last
 * audit_log id it covers, so a later version can summarise what changed.
 * "Reviewed" records that a named person reviewed the version; it is not a
 * legal approval.
 */
export const reportIssues = sqliteTable(
  "report_issues",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** A product id from lib/reports/catalogue.ts. */
    product: text("product").notNull(),
    /** The system or organisation the product is about (the product says which). */
    subjectId: integer("subject_id").notNull(),
    version: integer("version").notNull(),
    /** draft | reviewed | issued | superseded */
    status: text("status").notNull().default("draft"),
    preparedBy: text("prepared_by").notNull().default(""),
    /** YYYY-MM-DD: the date the content is prepared as at; reviewing and issuing rebuild it with this date. */
    preparedOn: text("prepared_on").notNull(),
    reviewedBy: text("reviewed_by").notNull().default(""),
    reviewedOn: text("reviewed_on"),
    issuedOn: text("issued_on"),
    notes: text("notes").notNull().default(""),
    /** What changed in the audit trail since the previous issued version. */
    changeSummary: text("change_summary").notNull().default(""),
    contentHash: text("content_hash").notNull(),
    markdown: text("markdown").notNull(),
    doc: text("doc", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    csv: text("csv"),
    /** The highest audit_log id when the version was prepared. */
    auditCursor: integer("audit_cursor").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("report_issues_version_idx").on(t.product, t.subjectId, t.version)],
);

// ---------------------------------------------------------------------------
// Repository assessment (M11; docs/REPO_ASSESSMENT.md)
//
// Every table lives in the workspace's own file (the study database or one
// matter), so a client repository's scans never leave that matter. No source
// code is stored: a finding keeps a path, a line range and a redacted snippet
// of at most 200 characters.
// ---------------------------------------------------------------------------

/** A repository the workspace scans. Only local directories in M11.1 (kind "local"). */
export const repoConnections = sqliteTable("repo_connections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull(),
  /** local (M11.1) | github (M11.4a/b: a public or private repository fetched by `npm run repo:fetch` into the local cache). */
  kind: text("kind").notNull().default("local"),
  /** local: the real path of the repository root. github: the cached copy's path relative to the folder holding the workspace's database (repo-cache/<owner>__<repo>). */
  localPath: text("local_path").notNull(),
  /** github: the default branch the last fetch checked out. */
  defaultBranch: text("default_branch").notNull().default(""),
  /** github: the repository URL, https://github.com/<owner>/<repo>. Never holds credentials (a private repository's token stays in the macOS keychain). */
  sourceUrl: text("source_url").notNull().default(""),
  /** github: when `npm run repo:fetch` last replaced the cached copy, and the commit it fetched. */
  fetchedAt: text("fetched_at"),
  fetchedCommitSha: text("fetched_commit_sha"),
  organizationId: integer("organization_id").references(() => organizations.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  removedAt: text("removed_at"),
});

/** One run of the deterministic scanner over a connection. */
export const repoScans = sqliteTable(
  "repo_scans",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    connectionId: integer("connection_id")
      .notNull()
      .references(() => repoConnections.id, { onDelete: "cascade" }),
    /** git | fs (file-system walk: not a git repository). */
    mode: text("mode").notNull().default("fs"),
    commitSha: text("commit_sha"),
    branch: text("branch").notNull().default(""),
    /** yes | no | unknown */
    worktreeDirty: text("worktree_dirty").notNull().default("unknown"),
    /** running | completed | failed | cancelled */
    status: text("status").notNull().default("running"),
    startedAt: text("started_at").notNull().default(now),
    finishedAt: text("finished_at"),
    filesScanned: integer("files_scanned").notNull().default(0),
    filesSkipped: integer("files_skipped").notNull().default(0),
    /** The first skipped files with the reason (the count above is complete). */
    skipped: text("skipped", { mode: "json" }).$type<{ path: string; reason: string }[]>().notNull().default(sql`'[]'`),
    limitsHit: text("limits_hit", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    notes: text("notes", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    scannerVersion: text("scanner_version").notNull(),
    error: text("error").notNull().default(""),
    /** M11c: functions and library calls on tool paths no detector classifies (lib/repo-scan/callgraph/labels.ts), offered to `npm run assist -- <scan> --task label`. */
    labelCandidates: text("label_candidates", { mode: "json" }).$type<LabelCandidate[]>().notNull().default(sql`'[]'`),
  },
  (t) => [index("repo_scans_connection_idx").on(t.connectionId)],
);

/** A detector's finding in one scan, and the human review of it. */
export const repoFindings = sqliteTable(
  "repo_findings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    scanId: integer("scan_id")
      .notNull()
      .references(() => repoScans.id, { onDelete: "cascade" }),
    detectorId: text("detector_id").notNull(),
    detectorVersion: text("detector_version").notNull(),
    /** FINDING_CATEGORIES in lib/repo-scan/types.ts: provider | model | framework | agent | tool | mcp | vector_store | prompt | guardrail | evaluation | monitoring | oversight | disclosure | provenance | biometric | data | decision | logging | deployment | infrastructure (the nine M3 categories since repo-scan-0.5.0). Plain text, not constrained, so older rows stay valid. */
    category: text("category").notNull(),
    subject: text("subject").notNull(),
    filePath: text("file_path").notNull(),
    lineStart: integer("line_start").notNull(),
    lineEnd: integer("line_end").notNull(),
    /** Redacted, at most 200 characters. */
    evidence: text("evidence").notNull().default(""),
    /** high | medium | low */
    confidence: text("confidence").notNull(),
    /** observed (a literal match) | inferred (a heuristic) */
    basis: text("basis").notNull(),
    /**
     * observed | inferred (unreviewed, as the detector reported it) | confirmed | rejected | needs_clarification.
     * "stale" is never stored: it is computed on read (the latest completed scan no longer sees the finding, or sees it changed; M11.2).
     */
    status: text("status").notNull(),
    reviewNote: text("review_note").notNull().default(""),
    reviewedBy: text("reviewed_by").notNull().default(""),
    reviewedAt: text("reviewed_at"),
    /** Detector, subject and path: the identity a later scan uses to carry a review forward. */
    fingerprint: text("fingerprint").notNull(),
    /**
     * M11.2: the finding in the previous completed scan whose review was carried
     * to this one because the two are unchanged (same fingerprint, line range,
     * evidence, detector version, basis and confidence). Null when the review
     * (if any) was made on this finding. Not a foreign key: the earlier finding
     * is history, and the review fields here are a copy of it.
     */
    carriedFromFindingId: integer("carried_from_finding_id"),
    /**
     * M11d: a personal-data flow's hop path (every hop's file, line and redacted label, and whether the evidence elided
     * any), which the diff reads instead of parsing the evidence. Null on every other finding and on a flow stored
     * before M11d, which is then not comparable when the older scan left any file unindexed.
     */
    flowPath: text("flow_path", { mode: "json" }).$type<FlowPath>(),
    createdAt: createdAt(),
  },
  (t) => [index("repo_findings_scan_idx").on(t.scanId), index("repo_findings_fingerprint_idx").on(t.fingerprint)],
);

/**
 * Origin of one inventory field set from a scan: a confirmed finding, the
 * user, or a model suggestion a person accepted (M11.5), which names the
 * suggestion, who accepted it and when.
 */
export type FieldOrigin = { origin: "finding" | "user" | "model"; findingIds: number[]; verified: boolean; suggestionId?: number; acceptedBy?: string; acceptedAt?: string };

/** The inventory record a scan's confirmed findings were turned into, with where each field came from. */
export const repoSystemLinks = sqliteTable(
  "repo_system_links",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    scanId: integer("scan_id")
      .notNull()
      .references(() => repoScans.id, { onDelete: "cascade" }),
    systemId: integer("system_id")
      .notNull()
      .references(() => aiSystems.id, { onDelete: "cascade" }),
    findingIds: text("finding_ids", { mode: "json" }).$type<number[]>().notNull(),
    fieldOrigins: text("field_origins", { mode: "json" }).$type<Record<string, FieldOrigin>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("repo_system_links_system_idx").on(t.systemId), index("repo_system_links_scan_idx").on(t.scanId)],
);

// ---------------------------------------------------------------------------
// Model assist (M11.5; docs/ARCHITECTURE.md, "Model assist")
//
// Written only by `npm run assist` (a command-line run the user confirms) in
// the workspace the scan belongs to. A suggestion is model output: it never
// changes a finding's review status, a classification, an obligation, a
// control or a source's verification. Accepting one (a person, in the app)
// copies its text, still marked model-generated, into a review note or an
// inventory field and records an audit row.
// ---------------------------------------------------------------------------

/** One model call: the exact request body sent (JSON text, as printed before sending) and its hash. */
export const modelAssistRuns = sqliteTable(
  "model_assist_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    scanId: integer("scan_id")
      .notNull()
      .references(() => repoScans.id, { onDelete: "cascade" }),
    /** group | describe | questions (npm run assist), or assess (an imported M10 agentic assessment report; `request` is its first request). */
    task: text("task").notNull(),
    requestedModel: text("requested_model").notNull(),
    /** The model the API reports it ran. */
    responseModel: text("response_model").notNull(),
    request: text("request").notNull(),
    requestSha256: text("request_sha256").notNull(),
    findingIds: text("finding_ids", { mode: "json" }).$type<number[]>().notNull(),
    omitted: integer("omitted").notNull().default(0),
    actor: text("actor").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("model_assist_runs_scan_idx").on(t.scanId)],
);

/** One item of a model run's output, and the person's decision on it. */
export const modelSuggestions = sqliteTable(
  "model_suggestions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => modelAssistRuns.id, { onDelete: "cascade" }),
    scanId: integer("scan_id").notNull(),
    /** Always "model": the text was written by a model, not a person. */
    origin: text("origin").notNull().default("model"),
    /** group | question | description, or evidence (an M10 evidence-map row). */
    kind: text("kind").notNull(),
    /** description: the inventory field it drafts (modelType | toolsAndActions | documentation). */
    field: text("field"),
    title: text("title").notNull().default(""),
    text: text("text").notNull(),
    findingIds: text("finding_ids", { mode: "json" }).$type<number[]>().notNull(),
    /** M10: the candidate system (K1, N1, …) an assessment suggestion belongs to; "" for the model assist's. A suggestion naming no finding is kept at this level. */
    candidateId: text("candidate_id").notNull().default(""),
    /** pending | accepted | dismissed */
    status: text("status").notNull().default("pending"),
    decidedBy: text("decided_by").notNull().default(""),
    decidedAt: text("decided_at"),
    /** Where an accepted suggestion's text was copied ("finding F12 review note", "system #3 modelType"), or the candidate it was recorded on. */
    appliedTo: text("applied_to").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("model_suggestions_scan_idx").on(t.scanId), index("model_suggestions_run_idx").on(t.runId)],
);

// ---------------------------------------------------------------------------
// TIDE — PR governance dashboard (docs/TIDE.md)
//
// The owner's own repositories, kept in TIDE's own file (<data>/tide/tide.sqlite),
// never in the study database or a client matter. Every table exists in every
// file (one schema), but only the TIDE file is written. TIDE 1 reads the
// repository scans above; these tables receive pull-request results from the
// GitHub Action in TIDE 2 (intake) and carry per-PR tracking in TIDE 3. No
// source code is stored: a change keeps a path, a line range and a redacted
// snippet of at most 200 characters, like a finding.
// ---------------------------------------------------------------------------

/** Immutable checker builds retained in TIDE's workspace across deployments. */
export const tideCheckerBuilds = sqliteTable("tide_checker_builds", {
  sha256: text("sha256").primaryKey(),
  bytes: blob("bytes", { mode: "buffer" }).notNull(),
  createdAt: createdAt(),
});

/** A GitHub repository TIDE tracks. */
export const tideRepos = sqliteTable(
  "tide_repos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** owner/repo, as GitHub names it (compared case-insensitively). */
    fullName: text("full_name").notNull(),
    label: text("label").notNull(),
    defaultBranch: text("default_branch").notNull().default(""),
    /** The connection in the same file whose app scans belong to this repository, if any. */
    connectionId: integer("connection_id").references(() => repoConnections.id, { onDelete: "set null" }),
    /** TIDE 2: a hash of the repository's own intake key ("" until one is issued). The key itself is never stored. */
    keyHash: text("key_hash").notNull().default(""),
    keyIssuedAt: text("key_issued_at"),
    createdAt: createdAt(),
    removedAt: text("removed_at"),
  },
  (t) => [index("tide_repos_connection_idx").on(t.connectionId)],
);

/** A pull request of a tracked repository, as the GitHub Action last reported it. */
export const tidePullRequests = sqliteTable(
  "tide_pull_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    repoId: integer("repo_id")
      .notNull()
      .references(() => tideRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull().default(""),
    author: text("author").notNull().default(""),
    /** https://github.com/<owner>/<repo>/pull/<number>; a link only, never fetched. */
    url: text("url").notNull().default(""),
    baseRef: text("base_ref").notNull().default(""),
    headRef: text("head_ref").notNull().default(""),
    /** open | closed | merged */
    state: text("state").notNull().default("open"),
    closedAt: text("closed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("tide_pull_requests_repo_number_idx").on(t.repoId, t.number)],
);

/** One `npm run repo:check` run reported for a tracked repository: its status, commits and counts. */
export const tideCheckRuns = sqliteTable(
  "tide_check_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    repoId: integer("repo_id")
      .notNull()
      .references(() => tideRepos.id, { onDelete: "cascade" }),
    pullRequestId: integer("pull_request_id").references(() => tidePullRequests.id, { onDelete: "set null" }),
    /** pull_request | push | manual */
    event: text("event").notNull().default("pull_request"),
    headSha: text("head_sha").notNull(),
    /** Null when the run compared nothing (no --base). */
    baseSha: text("base_sha"),
    /** repo:check's --fail-on threshold: high | medium | low */
    failOn: text("fail_on").notNull().default("high"),
    /** repo:check's exit code: 0 passed, 1 failed (a change at or above the threshold), 2 error. */
    exitCode: integer("exit_code").notNull(),
    /** passed | failed | error, from the exit code. */
    outcome: text("outcome").notNull(),
    added: integer("added").notNull().default(0),
    removed: integer("removed").notNull().default(0),
    changed: integer("changed").notNull().default(0),
    unchanged: integer("unchanged").notNull().default(0),
    high: integer("high").notNull().default(0),
    medium: integer("medium").notNull().default(0),
    low: integer("low").notNull().default(0),
    limitsHit: text("limits_hit", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    warnings: text("warnings", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    error: text("error").notNull().default(""),
    scannerVersion: text("scanner_version").notNull().default(""),
    /** When the check ran (as reported), and when TIDE stored it. */
    ranAt: text("ran_at").notNull(),
    runUrl: text("run_url").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("tide_check_runs_repo_idx").on(t.repoId), index("tide_check_runs_pr_idx").on(t.pullRequestId)],
);

/** One governance-relevant difference a check run reported (unchanged findings are not stored). */
export const tideChanges = sqliteTable(
  "tide_changes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    checkRunId: integer("check_run_id")
      .notNull()
      .references(() => tideCheckRuns.id, { onDelete: "cascade" }),
    /** added | removed | changed */
    kind: text("kind").notNull(),
    /** high | medium | low (lib/repo-scan/diff.ts SIGNIFICANCE_RULES) */
    significance: text("significance").notNull(),
    /** The significance rule that applied ("" for low). */
    rule: text("rule").notNull().default(""),
    reason: text("reason").notNull().default(""),
    category: text("category").notNull(),
    subject: text("subject").notNull(),
    detectorId: text("detector_id").notNull().default(""),
    filePath: text("file_path").notNull(),
    lineStart: integer("line_start").notNull(),
    lineEnd: integer("line_end").notNull(),
    /** Redacted again on receipt, at most 200 characters. */
    evidence: text("evidence").notNull().default(""),
    /** For a changed finding: what differs (line, evidence, detector_version, basis, confidence). */
    changedFields: text("changed_fields", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    /** M1: production | test | fixture | docs, as the checker reported it ("" from a checker built before M1). */
    context: text("context").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("tide_changes_run_idx").on(t.checkRunId)],
);

/**
 * TIDE 3: the owner's decision on one change of a pull request's check —
 * accept the risk (a reason is required, an expiry optional) or request a fix
 * — optionally linked to a control or evidence item in another workspace by
 * reference (workspace key, kind and id only; no label or text of the record
 * is stored, it is read from its own workspace when shown). One
 * decision per change row. When the next check of the same pull request
 * arrives, each decision is copied onto the matching change of that check by
 * fingerprint (carriedFromId names the earlier decision): unchanged, it keeps
 * counting; changed, it is marked for re-review.
 */
export const tideDecisions = sqliteTable(
  "tide_decisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    pullRequestId: integer("pull_request_id")
      .notNull()
      .references(() => tidePullRequests.id, { onDelete: "cascade" }),
    checkRunId: integer("check_run_id")
      .notNull()
      .references(() => tideCheckRuns.id, { onDelete: "cascade" }),
    changeId: integer("change_id")
      .notNull()
      .references(() => tideChanges.id, { onDelete: "cascade" }),
    /** The change's fingerprint (detector, subject and path; lib/repo-scan/scan.ts), which carries the decision to later checks. */
    fingerprint: text("fingerprint").notNull(),
    /** accept_risk | request_fix */
    decision: text("decision").notNull(),
    /** Why: required to accept a risk, optional for a fix request. */
    reason: text("reason").notNull().default(""),
    /** accept_risk only: the last day the acceptance counts (YYYY-MM-DD), or null. */
    expiresAt: text("expires_at"),
    /** The linked record's workspace key ("" when none), kind (control | evidence) and id: a reference only; its text stays in that workspace's file. */
    linkWorkspace: text("link_workspace").notNull().default(""),
    linkKind: text("link_kind").notNull().default(""),
    linkId: integer("link_id"),
    /** Carried onto a change that differs from the one decided: the owner must review it again. */
    needsReview: integer("needs_review", { mode: "boolean" }).notNull().default(false),
    /** The earlier check's decision this one was carried from, or null for one the owner made on this change. */
    carriedFromId: integer("carried_from_id"),
    /** When the owner made the decision (kept when it is carried). */
    decidedAt: text("decided_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("tide_decisions_change_idx").on(t.changeId), index("tide_decisions_pr_idx").on(t.pullRequestId), index("tide_decisions_run_idx").on(t.checkRunId)],
);

/**
 * TIDE 5: Claude's review of one check run, made in the GitHub Action with the
 * repository's own Anthropic key and sent with the summary (docs/TIDE.md).
 * Model-generated and advisory: it never feeds the check's exit code, TIDE's
 * status or a decision. One per check run; the per-change text is in
 * tide_change_reviews.
 */
export const tideModelReviews = sqliteTable(
  "tide_model_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    checkRunId: integer("check_run_id")
      .notNull()
      .references(() => tideCheckRuns.id, { onDelete: "cascade" }),
    /** ok | unavailable | skipped */
    status: text("status").notNull(),
    /** The model that answered, and the one the Action asked for (TIDE_MODEL). */
    model: text("model").notNull(),
    requestedModel: text("requested_model").notNull(),
    /** When the Action generated it. */
    generatedAt: text("generated_at").notNull(),
    /** Why it is unavailable or skipped ("" when ok). */
    reason: text("reason").notNull().default(""),
    summary: text("summary").notNull().default(""),
    diffTruncated: integer("diff_truncated", { mode: "boolean" }).notNull().default(false),
    changesNotReviewed: integer("changes_not_reviewed").notNull().default(0),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    /** M8: "" for a TIDE 5 review (aigl-tide-intake/1), or the grounded review's format (aigl-grounded-review/1). */
    format: text("format").notNull().default(""),
    /** M8: none | sent | invalid: whether owner-declared .aigl/system.yaml facts were sent; "" for a TIDE 5 review. */
    systemFacts: text("system_facts").notNull().default(""),
    systemFactsNote: text("system_facts_note").notNull().default(""),
    /** M8: the corpus chunk ids sent with the review, and how many selected ones the budget left out. */
    chunksSent: text("chunks_sent", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    chunksNotSent: integer("chunks_not_sent").notNull().default(0),
    /** M8: the claims the checker removed because they failed verification, by reason: [{ reason, count }]. */
    dropped: text("dropped", { mode: "json" }).$type<{ reason: string; count: number }[]>().notNull().default(sql`'[]'`),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tide_model_reviews_run_idx").on(t.checkRunId)],
);

/** TIDE 5: the model review's text for one change of the run: model-generated interpretation, never a decision. */
export const tideChangeReviews = sqliteTable(
  "tide_change_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    modelReviewId: integer("model_review_id")
      .notNull()
      .references(() => tideModelReviews.id, { onDelete: "cascade" }),
    changeId: integer("change_id")
      .notNull()
      .references(() => tideChanges.id, { onDelete: "cascade" }),
    explanation: text("explanation").notNull().default(""),
    /**
     * Provisions, each with the lab's status at check time (never the model's) and why: [{ provision, status, why }].
     * TIDE 5: a label on the lab's AI Act record. M8 adds the corpus chunk (chunkId, sourceId; provision is its reference),
     * the condition it is stated under (appliesIf) and the verified provision quote.
     */
    obligations: text("obligations", { mode: "json" })
      .$type<{ provision: string; status: string; why: string; chunkId?: string; sourceId?: string; appliesIf?: string; quote?: string }[]>()
      .notNull()
      .default(sql`'[]'`),
    /** M8: verified diff quotes, [{ file, line, side, quote, withheld }]; a quote on prompt text is withheld (empty). */
    evidence: text("evidence", { mode: "json" }).$type<{ file: string; line: number; side: string; quote: string; withheld: boolean }[]>().notNull().default(sql`'[]'`),
    /** M8: the abstention code and note ("" when the review did not abstain). */
    abstainCode: text("abstain_code").notNull().default(""),
    abstainNote: text("abstain_note").notNull().default(""),
    /** Suggested controls: [{ control, suggestion }]. */
    controls: text("controls", { mode: "json" }).$type<{ control: string; suggestion: string }[]>().notNull().default(sql`'[]'`),
    remediation: text("remediation").notNull().default(""),
    acceptRationale: text("accept_rationale").notNull().default(""),
    /** low | medium | high */
    confidence: text("confidence").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tide_change_reviews_change_idx").on(t.changeId), index("tide_change_reviews_review_idx").on(t.modelReviewId)],
);

// ---------------------------------------------------------------------------
// Policy observatory
// ---------------------------------------------------------------------------

export const comparisonEntries = sqliteTable("comparison_entries", {
  id: text("id").primaryKey(),
  jurisdiction: text("jurisdiction").notNull(),
  dimension: text("dimension").notNull(),
  summary: text("summary").notNull(),
  /** law | proposal | guidance | interpretation */
  nature: text("nature").notNull(),
  sourceIds: text("source_ids", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  asOf: text("as_of").notNull(),
  verificationStatus: text("verification_status").notNull().default("UNVERIFIED"),
  origin: text("origin").notNull().default("seed"),
  /** Reference-data revision and managed-field hash, as for sources. */
  seedRev: integer("seed_rev"),
  seedHash: text("seed_hash"),
  createdAt: createdAt(),
});

export const regulatoryDevelopments = sqliteTable("regulatory_developments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jurisdiction: text("jurisdiction").notNull(),
  title: text("title").notNull(),
  /** proposal | adoption | publication | entry_into_force | application | guidance | consultation | revocation | other */
  eventType: text("event_type").notNull(),
  eventDate: text("event_date").notNull(),
  instrumentStatus: text("instrument_status").notNull().default(""),
  summary: text("summary").notNull().default(""),
  sourceId: text("source_id").references(() => sources.id, { onDelete: "set null" }),
  url: text("url"),
  verificationStatus: text("verification_status").notNull().default("UNVERIFIED"),
  stakeholders: text("stakeholders").notNull().default(""),
  impactNotes: text("impact_notes").notNull().default(""),
  origin: text("origin").notNull().default("user"), // seed | user | monitor
  seedKey: text("seed_key"),
  /** Reference-data revision and managed-field hash, as for sources. */
  seedRev: integer("seed_rev"),
  seedHash: text("seed_hash"),
  /**
   * A watch-list item (M13, docs/CORPUS.md "Freshness"): the instrument is
   * expected and has not happened yet; event_date is its next expected date.
   */
  pending: integer("pending", { mode: "boolean" }).notNull().default(false),
  /** Provisions the pending instrument is expected to change or settle: "<source id>" or "<source id>#<reference>" (lib/validation/developments.ts). */
  affects: text("affects", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  /** "basis" when the pending instrument changes or supplements the affected provisions' text, "related" when it only bears on them (lib/validation/developments.ts). */
  effect: text("effect").$type<"basis" | "related">().notNull().default("basis"),
  createdAt: createdAt(),
});

/**
 * The discovery queue: possible developments found by `npm run
 * sources:discover` on official endpoints (lib/monitoring). A candidate is
 * never a development by itself: a person accepts it (which creates an
 * UNVERIFIED development) or dismisses it with a reason. A candidate seen
 * again on a later run is not queued twice (candidate_key is unique).
 */
export const developmentCandidates = sqliteTable(
  "development_candidates",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** The adapter that found it: us-federal-register | eu-cellar | uk-govuk | tr-resmi-gazete */
    adapter: text("adapter").notNull(),
    /** Stable identity across runs, e.g. "fr:2026-23370" or "celex:02024R1689-20260727". */
    candidateKey: text("candidate_key").notNull(),
    /** development (a new document) | newer_version (an amending act or a newer consolidated version of a watched library record) */
    kind: text("kind").notNull().default("development"),
    jurisdiction: text("jurisdiction").notNull(),
    title: text("title").notNull(),
    /** Suggested event type and date, from the document's own metadata; the person accepting may change them. */
    eventType: text("event_type").notNull(),
    eventDate: text("event_date").notNull(),
    url: text("url").notNull(),
    /** The library record the candidate concerns (the watched act, for newer_version). */
    relatedSourceId: text("related_source_id").references(() => sources.id, { onDelete: "set null" }),
    /** Groups the candidates of one discovery run (its timestamp). */
    runId: text("run_id").notNull(),
    retrievedAt: text("retrieved_at").notNull(),
    /** SHA-256 of the endpoint response the candidate was read from, for audit. */
    contentHash: text("content_hash").notNull(),
    /** Verbatim text from the official response that supports the title, date and type. */
    evidenceExcerpt: text("evidence_excerpt").notNull(),
    /** open | accepted | dismissed */
    status: text("status").notNull().default("open"),
    resolution: text("resolution").notNull().default(""),
    resolvedBy: text("resolved_by"),
    resolvedAt: text("resolved_at"),
    /** The development created when the candidate was accepted. */
    developmentId: integer("development_id").references(() => regulatoryDevelopments.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("development_candidates_key_uq").on(t.candidateKey), index("development_candidates_status_idx").on(t.status)],
);

// ---------------------------------------------------------------------------
// Research studio
// ---------------------------------------------------------------------------

export const researchProjects = sqliteTable("research_projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  theme: text("theme").notNull().default(""),
  stage: text("stage").notNull().default("question"),
  question: text("question").notNull().default(""),
  scope: text("scope").notNull().default(""),
  hypotheses: text("hypotheses").notNull().default(""),
  literatureReview: text("literature_review").notNull().default(""),
  argument: text("argument").notNull().default(""),
  methodology: text("methodology").notNull().default(""),
  outline: text("outline").notNull().default(""),
  finalOutput: text("final_output").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const researchProjectSources = sqliteTable(
  "research_project_sources",
  {
    projectId: integer("project_id")
      .notNull()
      .references(() => researchProjects.id, { onDelete: "cascade" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("primary"), // primary | secondary | background
    reviewStatus: text("review_status").notNull().default("to_read"), // to_read | read | annotated
    note: text("note").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.sourceId] })],
);

export const researchNotes = sqliteTable("research_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => researchProjects.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const researchMilestones = sqliteTable("research_milestones", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => researchProjects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  dueDate: text("due_date"),
  completedAt: text("completed_at"),
  createdAt: createdAt(),
});

export const researchDrafts = sqliteTable("research_drafts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => researchProjects.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const researchFeedback = sqliteTable("research_feedback", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => researchProjects.id, { onDelete: "cascade" }),
  draftVersion: integer("draft_version"),
  reviewer: text("reviewer").notNull(),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Artifact studio & tools
// ---------------------------------------------------------------------------

export const artifactSpecs = sqliteTable("artifact_specs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  toolKey: text("tool_key").notNull(),
  description: text("description").notNull().default(""),
  dataExportKey: text("data_export_key"), // which sanitized export feeds it
  containsPersonalData: integer("contains_personal_data", { mode: "boolean" }).notNull().default(false),
  publicationUrl: text("publication_url"),
  /** spec | built_locally | published_manually */
  status: text("status").notNull().default("spec"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Personal notes against EU AI Act articles in the explorer tool. */
export const actArticleNotes = sqliteTable("act_article_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleRef: text("article_ref").notNull(),
  body: text("body").notNull(),
  createdAt: createdAt(),
});
