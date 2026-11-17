import { and, desc, eq, getTableColumns, isNotNull, isNull } from "drizzle-orm";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { RULESET_VERSION, screen, type ScreeningAnswers, type ScreeningResult } from "@/lib/assessment/classification";
import { changedFields, inTransaction, recordAudit } from "@/lib/services/audit";
import { isMatterDb } from "@/lib/services/matters";
import { copySourceSnapshot } from "@/lib/services/library";
import { provisionBasis, withEffectiveBasis } from "@/lib/services/provisions";
import type { ProvisionBasis } from "@/lib/sources/provisions";

export { withEffectiveBasis };

/**
 * Soft delete: organisations, systems, obligations and controls carry
 * deleted_at. Every list and getter here returns live records only — a
 * system is also hidden while its organisation is deleted — so deleted records
 * leave the pages, the gap analysis, the reports and the plugin export. Pass
 * { includeDeleted: true } where a deleted record must still be found (the
 * Deleted records panel, restore). Every write records an audit_log row in the
 * same transaction (lib/services/audit.ts).
 */
type GetOpts = { includeDeleted?: boolean };

export type SystemRow = typeof s.aiSystems.$inferSelect;
export type ObligationRow = typeof s.obligations.$inferSelect;
export type ControlRow = typeof s.controls.$inferSelect;

export type OrganizationRow = typeof s.organizations.$inferSelect;
export type ComponentRow = typeof s.systemComponents.$inferSelect;
export type DependencyRow = typeof s.systemDependencies.$inferSelect;

export const ORG_TYPES = ["real_client", "own_company", "fictional"] as const;
export type OrgType = (typeof ORG_TYPES)[number];
export const ORG_TYPE_LABELS: Record<OrgType, string> = {
  real_client: "Real client",
  own_company: "Own company",
  fictional: "Fictional",
};

/** An enum field that treats "" (an empty form field) and a missing key as the fallback, with a precise input type. */
export function enumOr<const T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) {
  return z
    .union([z.enum(values), z.literal("")])
    .optional()
    .transform((v): T[number] => (v ? v : fallback));
}

export function listOrganizations(db: DB) {
  return db.select().from(s.organizations).where(isNull(s.organizations.deletedAt)).orderBy(s.organizations.id).all();
}

export const organizationInputSchema = z.object({
  name: z.string().trim().min(1, "Organisation name is required.").max(200),
  description: z.string().max(4000).default(""),
  jurisdiction: z.string().trim().max(100).default("").transform((v) => v || "EU"),
  sector: z.string().max(200).default(""),
  orgType: enumOr(ORG_TYPES, "fictional"),
});

/**
 * Creates an organisation. Real-client and own-company organisations can only
 * be recorded inside a client matter file: the study database holds fictional
 * teaching material only, so there the type is always "fictional".
 */
export function createOrganization(db: DB, input: z.input<typeof organizationInputSchema>) {
  const v = organizationInputSchema.parse(input);
  if (!isMatterDb(db)) v.orgType = "fictional";
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.organizations).values(v).returning().get();
    recordAudit(tx, "organization", row.id, "create", null, row);
    return row;
  });
}

/** Edits an organisation. Returns false (and writes nothing) when no field changed. */
export function updateOrganization(db: DB, id: number, input: z.input<typeof organizationInputSchema>): boolean {
  const v = organizationInputSchema.parse(input);
  if (!isMatterDb(db)) v.orgType = "fictional";
  const before = getOrganization(db, id);
  if (!before) throw new Error("Unknown organisation.");
  if (!changedFields(before, { ...before, ...v }).length) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.organizations).set(v).where(eq(s.organizations.id, id)).returning().get();
    recordAudit(tx, "organization", id, "update", before, after);
    return true;
  });
}

/** Live systems (neither the system nor its organisation deleted), optionally of one organisation. */
export function listSystems(db: DB, organizationId?: number) {
  return db
    .select(getTableColumns(s.aiSystems))
    .from(s.aiSystems)
    .innerJoin(s.organizations, eq(s.organizations.id, s.aiSystems.organizationId))
    .where(and(isNull(s.aiSystems.deletedAt), isNull(s.organizations.deletedAt), organizationId ? eq(s.aiSystems.organizationId, organizationId) : undefined))
    .orderBy(s.aiSystems.id)
    .all();
}

export function getSystem(db: DB, id: number, opts: GetOpts = {}) {
  const row = db.select().from(s.aiSystems).where(eq(s.aiSystems.id, id)).get() ?? null;
  if (!row || opts.includeDeleted) return row;
  return !row.deletedAt && getOrganization(db, row.organizationId) ? row : null;
}

export function getOrganization(db: DB, id: number, opts: GetOpts = {}) {
  const row = db.select().from(s.organizations).where(eq(s.organizations.id, id)).get() ?? null;
  return row && (opts.includeDeleted || !row.deletedAt) ? row : null;
}

export function getExampleSystem(db: DB, exampleKey: string) {
  const org = db.select().from(s.organizations).where(and(eq(s.organizations.exampleKey, exampleKey), isNull(s.organizations.deletedAt))).get();
  if (!org) return null;
  return listSystems(db, org.id)[0] ?? null;
}

export const EU_NEXUS_VALUES = ["yes", "no", "depends", "unknown"] as const;
export const EU_NEXUS_LABELS: Record<(typeof EU_NEXUS_VALUES)[number], string> = {
  yes: "Yes",
  no: "No",
  depends: "Depends on facts (see basis)",
  unknown: "Not yet known",
};
export const AUTONOMY_LEVELS = ["none", "assistive", "human_approves", "human_on_the_loop", "autonomous"] as const;
export const AUTONOMY_LABELS: Record<(typeof AUTONOMY_LEVELS)[number], string> = {
  none: "No actions (outputs only)",
  assistive: "Assistive — drafts or suggests; a person acts",
  human_approves: "Acts after a person approves each action",
  human_on_the_loop: "Acts on its own; a person monitors and can intervene",
  autonomous: "Acts on its own without routine human review",
};

export const systemInputSchema = z.object({
  organizationId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(200),
  businessPurpose: z.string().trim().min(1).max(4000),
  jurisdiction: z.string().trim().min(1).max(1000),
  modelType: z.string().max(1000).default(""),
  provider: z.string().max(1000).default(""),
  intendedUsers: z.string().max(1000).default(""),
  dataCategories: z.string().max(2000).default(""),
  deploymentContext: z.string().max(2000).default(""),
  decisionRole: z.string().max(2000).default(""),
  humanOversight: z.string().max(2000).default(""),
  lifecycleStage: z.enum(["planned", "in_development", "in_production", "deprecated"]).default("planned"),
  responsibleOwner: z.string().max(1000).default(""),
  documentation: z.string().max(4000).default(""),
  euNexus: enumOr(EU_NEXUS_VALUES, "unknown"),
  euNexusBasis: z.string().max(4000).default(""),
  autonomyLevel: z.union([z.enum(AUTONOMY_LEVELS), z.literal("")]).default(""),
  toolsAndActions: z.string().max(8000).default(""),
  reversibility: z.string().max(2000).default(""),
  approvalGates: z.string().max(2000).default(""),
  killSwitch: z.string().max(2000).default(""),
  subProcessors: z.string().max(4000).default(""),
  dataRetention: z.string().max(2000).default(""),
});

/** Every inventory field, in display order, with its label. Reports print all of them. */
export const SYSTEM_FIELD_LABELS = [
  ["businessPurpose", "Business purpose"],
  ["jurisdiction", "Jurisdiction(s)"],
  ["euNexus", "EU nexus"],
  ["euNexusBasis", "EU nexus — facts it depends on"],
  ["lifecycleStage", "Lifecycle stage"],
  ["responsibleOwner", "Responsible owner"],
  ["modelType", "Model type"],
  ["provider", "Provider (who develops / supplies it)"],
  ["intendedUsers", "Intended users"],
  ["dataCategories", "Data categories"],
  ["deploymentContext", "Deployment context"],
  ["decisionRole", "Decision-making role"],
  ["humanOversight", "Human oversight"],
  ["autonomyLevel", "Autonomy level"],
  ["toolsAndActions", "Tools and actions (with their risk)"],
  ["reversibility", "Reversibility of actions"],
  ["approvalGates", "Approval gates"],
  ["killSwitch", "Kill switch / suspension"],
  ["subProcessors", "Sub-processors and vendors"],
  ["dataRetention", "Data retention"],
  ["documentation", "Relevant documentation"],
] as const;

export function createSystem(db: DB, input: z.input<typeof systemInputSchema>, origin = "user", provenance = "", pluginData: Record<string, unknown> = {}) {
  const v = systemInputSchema.parse(input);
  if (!getOrganization(db, v.organizationId)) throw new Error("Unknown organisation.");
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.aiSystems).values({ ...v, origin, provenance, pluginData }).returning().get();
    recordAudit(tx, "system", row.id, "create", null, row);
    return row;
  });
}

/** Edits a system's inventory record. Returns false (and writes nothing) when no field changed. */
export function updateSystem(db: DB, id: number, input: z.input<typeof systemInputSchema>): boolean {
  const v = systemInputSchema.parse(input);
  const before = getSystem(db, id);
  if (!before) throw new Error("Unknown system.");
  if (!getOrganization(db, v.organizationId)) throw new Error("Unknown organisation.");
  if (!changedFields(before, { ...before, ...v }).length) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.aiSystems).set({ ...v, updatedAt: new Date().toISOString() }).where(eq(s.aiSystems.id, id)).returning().get();
    recordAudit(tx, "system", id, "update", before, after);
    return true;
  });
}

// ---------------------------------------------------------------- components & dependencies (agentic systems)

export const COMPONENT_KINDS = ["model", "agent", "tool", "service", "dataset", "other"] as const;

export const componentInputSchema = z.object({
  name: z.string().trim().min(1, "Component name is required.").max(200),
  kind: enumOr(COMPONENT_KINDS, "model"),
  supplier: z.string().max(1000).default(""),
  modelVersion: z.string().max(1000).default(""),
  description: z.string().max(4000).default(""),
});

export function listComponents(db: DB, systemId: number) {
  return db.select().from(s.systemComponents).where(eq(s.systemComponents.systemId, systemId)).orderBy(s.systemComponents.id).all();
}

export function addComponent(db: DB, systemId: number, input: z.input<typeof componentInputSchema>) {
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  const v = componentInputSchema.parse(input);
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.systemComponents).values({ ...v, systemId }).returning().get();
    recordAudit(tx, "component", row.id, "create", null, row);
    return row;
  });
}

/** Returns the number of rows removed (0 when the component is not this system's). The audit row keeps what was removed. */
export function deleteComponent(db: DB, systemId: number, id: number): number {
  const before = db.select().from(s.systemComponents).where(and(eq(s.systemComponents.id, id), eq(s.systemComponents.systemId, systemId))).get();
  if (!before) return 0;
  return inTransaction(db, (tx) => {
    const n = tx.delete(s.systemComponents).where(eq(s.systemComponents.id, id)).run().changes;
    recordAudit(tx, "component", id, "delete", before, null);
    return n;
  });
}

/** The system's dependencies on other live systems (a dependency on a deleted system is hidden with it). */
export function listDependencies(db: DB, systemId: number) {
  const live = new Set(listSystems(db).map((x) => x.id));
  return db
    .select()
    .from(s.systemDependencies)
    .where(eq(s.systemDependencies.systemId, systemId))
    .orderBy(s.systemDependencies.id)
    .all()
    .filter((d) => live.has(d.dependsOnSystemId));
}

export function addDependency(db: DB, systemId: number, dependsOnSystemId: number, nature: string) {
  if (systemId === dependsOnSystemId) throw new Error("A system cannot depend on itself.");
  if (!getSystem(db, systemId) || !getSystem(db, dependsOnSystemId)) throw new Error("Both systems must be registered in this workspace.");
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.systemDependencies).values({ systemId, dependsOnSystemId, nature: nature.slice(0, 2000) }).returning().get();
    recordAudit(tx, "dependency", row.id, "create", null, row);
    return row;
  });
}

/** Returns the number of rows removed (0 when the dependency is not this system's). The audit row keeps what was removed. */
export function deleteDependency(db: DB, systemId: number, id: number): number {
  const before = db.select().from(s.systemDependencies).where(and(eq(s.systemDependencies.id, id), eq(s.systemDependencies.systemId, systemId))).get();
  if (!before) return 0;
  return inTransaction(db, (tx) => {
    const n = tx.delete(s.systemDependencies).where(eq(s.systemDependencies.id, id)).run().changes;
    recordAudit(tx, "dependency", id, "delete", before, null);
    return n;
  });
}

// ---------------------------------------------------------------- classification

export function saveClassification(db: DB, systemId: number, answers: ScreeningAnswers, analystNotes: string) {
  const result = screen(answers);
  const row = db
    .insert(s.classifications)
    .values({ systemId, answers, result: result as unknown as Record<string, unknown>, analystNotes, rulesetVersion: RULESET_VERSION })
    .returning()
    .get();
  return { row, result };
}

export function listClassifications(db: DB, systemId: number) {
  return db.select().from(s.classifications).where(eq(s.classifications.systemId, systemId)).orderBy(desc(s.classifications.id)).all();
}

export function latestClassification(db: DB, systemId: number) {
  const row = listClassifications(db, systemId)[0];
  return row ? { ...row, result: row.result as unknown as ScreeningResult } : null;
}

// ---------------------------------------------------------------- impact assessment

export const IA_FIELDS = [
  ["intendedPurpose", "Intended purpose"],
  ["affectedPersons", "Affected persons"],
  ["fundamentalRightsRisks", "Risks to fundamental rights"],
  ["privacyRisks", "Privacy and data protection"],
  ["discriminationRisks", "Discrimination"],
  ["safetyRisks", "Safety"],
  ["securityRisks", "Security"],
  ["reliabilityRisks", "Reliability"],
  ["humanOversight", "Human oversight"],
  ["mitigations", "Mitigations"],
  ["residualRisks", "Residual risks"],
  ["riskOwners", "Risk owners"],
  ["evidenceRequirements", "Evidence requirements"],
] as const;
export type IAField = (typeof IA_FIELDS)[number][0];

export function getImpactAssessment(db: DB, systemId: number) {
  return db.select().from(s.impactAssessments).where(eq(s.impactAssessments.systemId, systemId)).orderBy(desc(s.impactAssessments.id)).get() ?? null;
}

export function saveImpactAssessment(
  db: DB,
  systemId: number,
  input: Partial<Record<IAField, string>> & { reviewStatus: string; reviewer: string },
) {
  if (!["draft", "in_review", "reviewed_internal"].includes(input.reviewStatus)) throw new Error("Invalid review status.");
  if (input.reviewStatus === "reviewed_internal" && !input.reviewer.trim()) throw new Error("Record the reviewer's name before marking the assessment reviewed.");
  const existing = getImpactAssessment(db, systemId);
  if (existing && !changedFields(existing, { ...existing, ...input }).length) return;
  inTransaction(db, (tx) => {
    if (existing) {
      const after = tx.update(s.impactAssessments).set({ ...input, updatedAt: new Date().toISOString() }).where(eq(s.impactAssessments.id, existing.id)).returning().get();
      recordAudit(tx, "impact_assessment", existing.id, "update", existing, after);
    } else {
      const row = tx.insert(s.impactAssessments).values({ systemId, ...input }).returning().get();
      recordAudit(tx, "impact_assessment", row.id, "create", null, row);
    }
  });
}

// ---------------------------------------------------------------- obligations & controls

/** The system's live obligations. */
export function listObligations(db: DB, systemId: number) {
  return db.select().from(s.obligations).where(and(eq(s.obligations.systemId, systemId), isNull(s.obligations.deletedAt))).orderBy(s.obligations.id).all();
}

/** A live obligation of a live system, or null. */
export function getObligation(db: DB, systemId: number, id: number) {
  if (!getSystem(db, systemId)) return null;
  return db.select().from(s.obligations).where(and(eq(s.obligations.id, id), eq(s.obligations.systemId, systemId), isNull(s.obligations.deletedAt))).get() ?? null;
}

export const obligationInputSchema = z.object({
  sourceId: z.string().trim().max(120).transform((v) => v || null),
  provision: z.string().trim().min(1).max(300),
  obligation: z.string().trim().min(1).max(4000),
  actor: z.string().trim().min(1).max(200),
  applicabilityRationale: z.string().max(4000).default(""),
  requiredControls: z.string().max(4000).default(""),
  evidence: z.string().max(4000).default(""),
  controlOwner: z.string().max(1000).default(""),
  // Form submissions turn an absent field into "", which .default() does not catch.
  implementationStatus: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["not_started", "in_progress", "implemented", "not_applicable", "unclear"]).default("not_started")),
  deadline: z.string().max(20).default("").transform((v) => v || null),
  verificationStatus: z.enum(["VERIFIED", "UNVERIFIED", "REQUIRES_UPDATE"]).default("UNVERIFIED"),
  openQuestion: z.string().max(4000).default(""),
});

/**
 * Copies a study-library source into a matter file the first time the matter
 * cites or annotates it, with its provision checks, so the matter file is
 * complete on its own (backups and exports carry the source and its
 * verification status at copy time). Returns the row now present in `db`, or
 * null when neither database has it.
 */
export function ensureSourceInWorkspace(db: DB, sourceId: string, library?: DB) {
  const existing = db.select().from(s.sources).where(eq(s.sources.id, sourceId)).get();
  if (existing || !library || library === db) return existing ?? null;
  return copySourceSnapshot(db, library, sourceId);
}

type ObligationValues = z.output<typeof obligationInputSchema>;

/**
 * The verification cap: an obligation's basis can be VERIFIED only when its
 * source is VERIFIED and every provision it cites falls under a VERIFIED
 * provision check on that source ("Art. 26(1)" under "Art. 26(1)" or
 * "Art. 26"); otherwise it is stored UNVERIFIED. One with no library source
 * cannot be VERIFIED at all. In a matter, a study-library source is copied into
 * the matter file first. Returns the basis, which says why, naming any
 * provision that is not verified.
 */
function capBasisVerification(db: DB, v: ObligationValues, library?: DB): ProvisionBasis {
  let basis: ProvisionBasis = { status: "UNVERIFIED", refs: [], reason: "No library source is linked." };
  if (v.sourceId) {
    const src = ensureSourceInWorkspace(db, v.sourceId, library);
    if (!src) throw new Error("Unknown source id.");
    basis = provisionBasis(db, src.id, v.provision);
  }
  if (v.verificationStatus === "VERIFIED" && basis.status !== "VERIFIED") v.verificationStatus = "UNVERIFIED";
  return basis;
}

/** The confirmation an obligation form shows: the stored basis, and why it is lower than requested. */
export function obligationBasisMessage(row: { verificationStatus: string; requestedVerificationStatus: string; basis: ProvisionBasis }, verb: "added" | "saved" = "added"): string {
  if (row.requestedVerificationStatus === row.verificationStatus) return `Obligation ${verb} (basis recorded as ${row.verificationStatus}).`;
  return `Obligation ${verb} (basis recorded as ${row.verificationStatus}, not ${row.requestedVerificationStatus}: ${row.basis.reason})`;
}

export function addObligation(db: DB, systemId: number, input: z.input<typeof obligationInputSchema>, opts: { library?: DB } = {}) {
  const v = obligationInputSchema.parse(input);
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  const requestedVerificationStatus = v.verificationStatus;
  return inTransaction(db, (tx) => {
    const basis = capBasisVerification(tx, v, opts.library);
    const row = tx.insert(s.obligations).values({ ...v, systemId }).returning().get();
    recordAudit(tx, "obligation", row.id, "create", null, row);
    return { ...row, basis, requestedVerificationStatus };
  });
}

/**
 * Edits every field of an obligation, re-applying the verification cap.
 * `changed` is false (and nothing is written) when the form changed nothing.
 * Also returns the basis and the status requested, as addObligation does.
 * The cap is re-applied only when the basis claim (source, provision or
 * requested status) changes, so editing another field never stores a
 * downgrade that is derived from the source's current state.
 */
export function updateObligation(
  db: DB,
  systemId: number,
  id: number,
  input: z.input<typeof obligationInputSchema>,
  opts: { library?: DB } = {},
): { row: ObligationRow; changed: boolean; basis: ProvisionBasis; requestedVerificationStatus: string } {
  const v = obligationInputSchema.parse(input);
  const before = getObligation(db, systemId, id);
  if (!before) throw new Error("Unknown obligation.");
  const requestedVerificationStatus = v.verificationStatus;
  return inTransaction(db, (tx) => {
    const sameClaim = before.sourceId === v.sourceId && before.provision === v.provision && before.verificationStatus === v.verificationStatus;
    const basis = capBasisVerification(tx, v, opts.library);
    if (sameClaim) v.verificationStatus = requestedVerificationStatus;
    if (!changedFields(before, { ...before, ...v }).length) return { row: before, changed: false, basis, requestedVerificationStatus };
    const after = tx.update(s.obligations).set(v).where(eq(s.obligations.id, id)).returning().get();
    recordAudit(tx, "obligation", id, "update", before, after);
    return { row: after, changed: true, basis, requestedVerificationStatus };
  });
}

export const IMPLEMENTATION_STATUSES = ["not_started", "in_progress", "implemented", "not_applicable", "unclear"] as const;

/** Sets only the implementation status. Returns false when it already had that status. */
export function updateObligationStatus(db: DB, id: number, implementationStatus: string): boolean {
  const before = db.select().from(s.obligations).where(and(eq(s.obligations.id, id), isNull(s.obligations.deletedAt))).get();
  if (!before) throw new Error("Unknown obligation.");
  if (before.implementationStatus === implementationStatus) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.obligations).set({ implementationStatus }).where(eq(s.obligations.id, id)).returning().get();
    recordAudit(tx, "obligation", id, "update", before, after);
    return true;
  });
}

/** The system's live controls. */
export function listControls(db: DB, systemId: number) {
  return db.select().from(s.controls).where(and(eq(s.controls.systemId, systemId), isNull(s.controls.deletedAt))).orderBy(s.controls.id).all();
}

/** A live control of a live system, or null. */
export function getControl(db: DB, systemId: number, id: number) {
  if (!getSystem(db, systemId)) return null;
  return db.select().from(s.controls).where(and(eq(s.controls.id, id), eq(s.controls.systemId, systemId), isNull(s.controls.deletedAt))).get() ?? null;
}

export const controlInputSchema = z.object({
  obligationId: z.coerce.number().int().positive().nullable().catch(null),
  description: z.string().trim().min(1).max(2000),
  purpose: z.string().max(2000).default(""),
  owner: z.string().max(1000).default(""),
  testingMethod: z.string().max(2000).default(""),
  evidence: z.string().max(4000).default(""),
  reviewDate: z.string().max(20).default("").transform((v) => v || null),
  status: z.enum(["design", "implemented", "tested", "ineffective"]).default("design"),
});

export function addControl(db: DB, systemId: number, input: z.input<typeof controlInputSchema>) {
  const v = controlInputSchema.parse(input);
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  if (v.obligationId !== null && !getObligation(db, systemId, v.obligationId)) throw new Error("The related obligation belongs to another system or was deleted.");
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.controls).values({ ...v, systemId }).returning().get();
    recordAudit(tx, "control", row.id, "create", null, row);
    return row;
  });
}

/**
 * Edits every field of a control (owner, purpose, review date, link,
 * testing, evidence, status). A new link must be to a live obligation of the
 * same system; an unchanged link to an obligation deleted since is kept.
 * Returns false (and writes nothing) when no field changed.
 */
export function updateControl(db: DB, systemId: number, id: number, input: z.input<typeof controlInputSchema>): boolean {
  const v = controlInputSchema.parse(input);
  const before = getControl(db, systemId, id);
  if (!before) throw new Error("Unknown control.");
  if (v.obligationId !== null && v.obligationId !== before.obligationId && !getObligation(db, systemId, v.obligationId))
    throw new Error("The related obligation belongs to another system or was deleted.");
  if (!changedFields(before, { ...before, ...v }).length) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.controls).set(v).where(eq(s.controls.id, id)).returning().get();
    recordAudit(tx, "control", id, "update", before, after);
    return true;
  });
}

// ---------------------------------------------------------------- soft delete and restore

export const SOFT_DELETE_ENTITIES = ["organization", "system", "obligation", "control"] as const;
export type SoftDeleteEntity = (typeof SOFT_DELETE_ENTITIES)[number];
export const SOFT_DELETE_LABELS: Record<SoftDeleteEntity, string> = { organization: "Organisation", system: "System", obligation: "Obligation", control: "Control" };

type SoftRow = { id: number; deletedAt: string | null; deletedReason: string };

function getAnyRecord(db: DB, entity: SoftDeleteEntity, id: number): SoftRow | null {
  switch (entity) {
    case "organization":
      return db.select().from(s.organizations).where(eq(s.organizations.id, id)).get() ?? null;
    case "system":
      return db.select().from(s.aiSystems).where(eq(s.aiSystems.id, id)).get() ?? null;
    case "obligation":
      return db.select().from(s.obligations).where(eq(s.obligations.id, id)).get() ?? null;
    case "control":
      return db.select().from(s.controls).where(eq(s.controls.id, id)).get() ?? null;
  }
}

function setDeletion(db: DB, entity: SoftDeleteEntity, id: number, deletedAt: string | null, deletedReason: string): SoftRow {
  const values = { deletedAt, deletedReason };
  switch (entity) {
    case "organization":
      return db.update(s.organizations).set(values).where(eq(s.organizations.id, id)).returning().get();
    case "system":
      return db.update(s.aiSystems).set(values).where(eq(s.aiSystems.id, id)).returning().get();
    case "obligation":
      return db.update(s.obligations).set(values).where(eq(s.obligations.id, id)).returning().get();
    case "control":
      return db.update(s.controls).set(values).where(eq(s.controls.id, id)).returning().get();
  }
}

/**
 * Soft-deletes a record: it leaves every list, the gap analysis, the reports
 * and the plugin export, and appears in the Deleted records panel. Deleting
 * an organisation hides its systems; deleting a system hides its records.
 * Nothing is erased, and restoreRecord brings it back.
 */
export function softDeleteRecord(db: DB, entity: SoftDeleteEntity, id: number, reason = "") {
  const before = getAnyRecord(db, entity, id);
  const what = SOFT_DELETE_LABELS[entity].toLowerCase();
  if (!before) throw new Error(`Unknown ${what}.`);
  if (before.deletedAt) throw new Error(`This ${what} is already deleted.`);
  return inTransaction(db, (tx) => {
    const after = setDeletion(tx, entity, id, new Date().toISOString(), reason.trim().slice(0, 1000));
    recordAudit(tx, entity, id, "delete", before, after);
    return after;
  });
}

/** Restores a soft-deleted record. */
export function restoreRecord(db: DB, entity: SoftDeleteEntity, id: number) {
  const before = getAnyRecord(db, entity, id);
  const what = SOFT_DELETE_LABELS[entity].toLowerCase();
  if (!before) throw new Error(`Unknown ${what}.`);
  if (!before.deletedAt) throw new Error(`This ${what} is not deleted.`);
  return inTransaction(db, (tx) => {
    const after = setDeletion(tx, entity, id, null, "");
    recordAudit(tx, entity, id, "restore", before, after);
    return after;
  });
}

/** True when the record shows in lists and reports: it is not deleted and neither is its organisation or system. */
export function isRecordVisible(db: DB, entity: SoftDeleteEntity, id: number): boolean {
  switch (entity) {
    case "organization":
      return getOrganization(db, id) !== null;
    case "system":
      return getSystem(db, id) !== null;
    case "obligation": {
      const row = db.select({ systemId: s.obligations.systemId }).from(s.obligations).where(eq(s.obligations.id, id)).get();
      return row ? getObligation(db, row.systemId, id) !== null : false;
    }
    case "control": {
      const row = db.select({ systemId: s.controls.systemId }).from(s.controls).where(eq(s.controls.id, id)).get();
      return row ? getControl(db, row.systemId, id) !== null : false;
    }
  }
}

export type DeletedRecord = {
  entity: SoftDeleteEntity;
  id: number;
  label: string;
  deletedAt: string;
  deletedReason: string;
  /** Where the record sat (organisation or system name). */
  context: string;
  /** The deleted organisation or system (e.g. `system "X"`) that keeps this record hidden even after a restore, or null. */
  hiddenBy: string | null;
};

/** Every record deleted directly (not the ones only hidden by a deleted parent), newest first. */
export function listDeletedRecords(db: DB): DeletedRecord[] {
  const out: DeletedRecord[] = [];
  const orgs = new Map(db.select().from(s.organizations).all().map((o) => [o.id, o]));
  const systems = new Map(db.select().from(s.aiSystems).all().map((x) => [x.id, x]));
  const systemHiddenBy = (systemId: number): string | null => {
    const sys = systems.get(systemId);
    if (!sys) return null;
    if (sys.deletedAt) return `system "${sys.name}"`;
    return orgs.get(sys.organizationId)?.deletedAt ? `organisation "${orgs.get(sys.organizationId)!.name}"` : null;
  };
  for (const o of orgs.values()) {
    if (!o.deletedAt) continue;
    const n = [...systems.values()].filter((x) => x.organizationId === o.id && !x.deletedAt).length;
    out.push({ entity: "organization", id: o.id, label: o.name, deletedAt: o.deletedAt, deletedReason: o.deletedReason, context: n ? `${n} system(s) hidden with it` : "no systems", hiddenBy: null });
  }
  for (const x of systems.values()) {
    if (!x.deletedAt) continue;
    const org = orgs.get(x.organizationId);
    out.push({ entity: "system", id: x.id, label: x.name, deletedAt: x.deletedAt, deletedReason: x.deletedReason, context: org?.name ?? "", hiddenBy: org?.deletedAt ? `organisation "${org.name}"` : null });
  }
  for (const o of db.select().from(s.obligations).where(isNotNull(s.obligations.deletedAt)).all())
    out.push({ entity: "obligation", id: o.id, label: `${o.provision} — ${o.obligation}`, deletedAt: o.deletedAt!, deletedReason: o.deletedReason, context: systems.get(o.systemId)?.name ?? "", hiddenBy: systemHiddenBy(o.systemId) });
  for (const c of db.select().from(s.controls).where(isNotNull(s.controls.deletedAt)).all())
    out.push({ entity: "control", id: c.id, label: c.description, deletedAt: c.deletedAt!, deletedReason: c.deletedReason, context: systems.get(c.systemId)?.name ?? "", hiddenBy: systemHiddenBy(c.systemId) });
  return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

// ---------------------------------------------------------------- gap analysis

export type Gap = { kind: string; severity: "high" | "medium" | "low"; message: string; obligationId?: number; controlId?: number };

/**
 * Compares recorded obligations and controls. Purely mechanical: it reports what is missing in the records, not legal conclusions.
 * Pass the system's live obligations and controls; a control whose obligation is not among them (deleted) counts as unlinked.
 */
export function gapAnalysis(obligations: ObligationRow[], controls: ControlRow[]): Gap[] {
  const gaps: Gap[] = [];
  const liveObligationIds = new Set(obligations.map((o) => o.id));
  for (const o of obligations) {
    if (o.implementationStatus === "not_applicable") continue;
    const linked = controls.filter((c) => c.obligationId === o.id);
    const label = `${o.provision} — ${o.obligation}`;
    if (linked.length === 0) gaps.push({ kind: "no_control", severity: "high", message: `No control recorded for: ${label}`, obligationId: o.id });
    if (linked.length > 0 && linked.every((c) => !c.evidence.trim()))
      gaps.push({ kind: "no_evidence", severity: "high", message: `Controls exist but no evidence is recorded for: ${label}`, obligationId: o.id });
    if (linked.some((c) => c.status === "design"))
      gaps.push({ kind: "control_incomplete", severity: "medium", message: `At least one control is still at design stage for: ${label}`, obligationId: o.id });
    if (linked.some((c) => c.status === "ineffective"))
      gaps.push({ kind: "control_ineffective", severity: "high", message: `A control was recorded as ineffective for: ${label}`, obligationId: o.id });
    if (o.openQuestion.trim()) gaps.push({ kind: "open_question", severity: "medium", message: `Unresolved legal or factual question (${o.provision}): ${o.openQuestion}`, obligationId: o.id });
    if (o.implementationStatus === "unclear") gaps.push({ kind: "status_unclear", severity: "medium", message: `Implementation status unclear for: ${label}`, obligationId: o.id });
    // Callers pass obligations through withEffectiveBasis, so this is the basis as it stands today, not as first recorded.
    if (o.verificationStatus === "REQUIRES_UPDATE") gaps.push({ kind: "basis_requires_update", severity: "medium", message: `The legal basis is marked as requiring update (it may be amended or superseded) for: ${label}`, obligationId: o.id });
    else if (o.verificationStatus !== "VERIFIED") gaps.push({ kind: "source_unverified", severity: "low", message: `The legal basis has not been verified for: ${label}`, obligationId: o.id });
    if (!o.controlOwner.trim()) gaps.push({ kind: "no_owner", severity: "medium", message: `No control owner recorded for: ${label}`, obligationId: o.id });
  }
  for (const c of controls) {
    if (!c.testingMethod.trim()) gaps.push({ kind: "no_test", severity: "medium", message: `No testing method for control: ${c.description}`, controlId: c.id });
    if (c.obligationId === null) gaps.push({ kind: "orphan_control", severity: "low", message: `Control not linked to any obligation: ${c.description}`, controlId: c.id });
    else if (!liveObligationIds.has(c.obligationId)) gaps.push({ kind: "orphan_control", severity: "low", message: `Control linked to a deleted obligation: ${c.description}`, controlId: c.id });
  }
  const order = { high: 0, medium: 1, low: 2 };
  return gaps.sort((a, b) => order[a.severity] - order[b.severity]);
}

// ---------------------------------------------------------------- plugin import / export

/**
 * Imports systems from the ai-governance-legal plugin's ai-inventory YAML
 * (ai-systems.yaml) into the workspace the form belongs to (a client matter
 * or the study database). Besides the plugin's own fields it accepts the
 * fields a real engagement needs (provider, users, data categories, decision
 * role, oversight, a three-valued EU nexus with its basis, agentic fields and
 * components), so nothing recorded in the plugin record is lost. The plugin's
 * role/tier analysis is kept verbatim (pluginData) and as provenance-tagged
 * documentation text — never as a classification: classification in this app
 * is only recorded through the screening form.
 */
const textish = z
  .union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number(), z.boolean()]))])
  .optional()
  .transform((v) => (v === undefined || v === null ? "" : Array.isArray(v) ? v.join("; ") : String(v)));

const pluginComponentSchema = z.object({
  name: z.string().min(1),
  kind: z.string().optional(),
  supplier: textish,
  provider: textish,
  model_version: textish,
  version: textish,
  description: textish,
});

const pluginSystemSchema = z.looseObject({
  id: z.union([z.string(), z.number()]).optional().transform((v) => (v === undefined ? undefined : String(v))),
  name: z.string().min(1),
  owner: textish,
  description: textish,
  status: z.string().optional().default("planned"),
  eu_nexus: z.union([z.boolean(), z.string()]).optional(),
  eu_nexus_basis: textish,
  eu_nexus_facts: textish,
  role: textish,
  role_basis: textish,
  tier: textish,
  tier_basis: textish,
  obligations_assessed: z.boolean().optional(),
  obligations_note: textish,
  next_review: textish,
  provider: textish,
  users: textish,
  intended_users: textish,
  data_categories: textish,
  decision_role: textish,
  oversight: textish,
  human_oversight: textish,
  model: textish,
  model_type: textish,
  deployment_context: textish,
  jurisdiction: textish,
  autonomy: textish,
  tools: textish,
  reversibility: textish,
  approval_gates: textish,
  kill_switch: textish,
  sub_processors: textish,
  retention: textish,
  components: z.array(pluginComponentSchema).max(200).optional(),
});

const PLUGIN_ONLY_KEYS = ["id", "role", "role_basis", "tier", "tier_basis", "obligations_assessed", "obligations_note", "next_review"] as const;
const MAPPED_KEYS = new Set<string>([
  ...PLUGIN_ONLY_KEYS,
  "name", "owner", "description", "status", "eu_nexus", "eu_nexus_basis", "eu_nexus_facts", "provider", "users", "intended_users", "data_categories",
  "decision_role", "oversight", "human_oversight", "model", "model_type", "deployment_context", "jurisdiction", "autonomy", "tools", "reversibility",
  "approval_gates", "kill_switch", "sub_processors", "retention", "components",
]);

/** true/false/"yes"/"no"/"depends"/"partial"/"unknown" → the Lab's three-valued nexus (plus "unknown"). */
export function normaliseEuNexus(v: unknown): (typeof EU_NEXUS_VALUES)[number] {
  if (v === true) return "yes";
  if (v === false) return "no";
  const t = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (["yes", "true", "y"].includes(t)) return "yes";
  if (["no", "false", "n"].includes(t)) return "no";
  if (["depends", "partial", "maybe", "conditional", "depends_on_facts"].includes(t)) return "depends";
  return "unknown";
}

function normaliseAutonomy(v: string): (typeof AUTONOMY_LEVELS)[number] | "" {
  const t = v.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (AUTONOMY_LEVELS as readonly string[]).includes(t) ? (t as (typeof AUTONOMY_LEVELS)[number]) : "";
}

/**
 * `skipped`: plugin ids already imported and visible. `skippedDeleted`: plugin ids whose imported system is hidden,
 * with the record to restore from Deleted records — the system itself, or the deleted organisation that hides it.
 */
export type PluginImportResult = { created: number[]; skipped: string[]; skippedDeleted: { id: string; restore: string }[] };

export function pluginImportMessage(r: PluginImportResult, target: string): string {
  const skipped = r.skipped.length ? `; skipped ${r.skipped.length} already imported (${r.skipped.join(", ")})` : "";
  const deleted = r.skippedDeleted.map((d) => `; skipped ${d.id}: restore ${d.restore} from Deleted records on the Compliance Lab page instead of importing it again`).join("");
  return `Imported ${r.created.length} system(s) into ${target} with provenance${skipped}${deleted}. Review each record; no classification was imported.`;
}

export function importPluginInventory(db: DB, yamlText: string, organizationId: number, fileLabel: string): PluginImportResult {
  if (Buffer.byteLength(yamlText, "utf8") > 500_000) throw new Error("File exceeds the 500 KB limit.");
  const data = parseYaml(yamlText, { maxAliasCount: 50 }) as unknown;
  const parsed = z.object({ systems: z.array(pluginSystemSchema).max(500) }).parse(data);
  if (!getOrganization(db, organizationId)) throw new Error("Unknown organisation.");
  const stages = ["planned", "in_development", "in_production", "deprecated"] as const;
  // Deleted systems count too: a record imported and then deleted is skipped, not imported twice; the user restores it from Deleted records.
  const existing = new Map<string, string | null>();
  for (const x of db.select().from(s.aiSystems).all()) {
    const pid = x.pluginData?.id;
    if (typeof pid !== "string" || existing.get(pid) === null) continue;
    if (isRecordVisible(db, "system", x.id)) existing.set(pid, null);
    else if (!existing.has(pid)) {
      const org = getOrganization(db, x.organizationId, { includeDeleted: true });
      existing.set(pid, x.deletedAt || !org ? `system "${x.name}"` : `organisation "${org.name}"`);
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  const result: PluginImportResult = { created: [], skipped: [], skippedDeleted: [] };
  db.transaction((tx) => {
    for (const p of parsed.systems) {
      if (p.id && existing.has(p.id)) {
        const restore = existing.get(p.id);
        if (restore) result.skippedDeleted.push({ id: p.id, restore });
        else result.skipped.push(p.id);
        continue;
      }
      const lifecycleStage = (stages as readonly string[]).includes(p.status) ? (p.status as (typeof stages)[number]) : "planned";
      const euNexus = normaliseEuNexus(p.eu_nexus);
      const autonomy = normaliseAutonomy(p.autonomy);
      const doc = [
        p.role ? `Plugin role: ${p.role}${p.role_basis ? ` — ${p.role_basis}` : ""}` : "",
        p.tier ? `Plugin tier: ${p.tier}${p.tier_basis ? ` — ${p.tier_basis}` : ""}` : "",
        p.obligations_note ? `Plugin obligations note: ${p.obligations_note}` : "",
        p.next_review ? `Next review (plugin): ${p.next_review}` : "",
        p.autonomy && !autonomy ? `Autonomy (plugin, free text): ${p.autonomy}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const pluginData: Record<string, unknown> = {};
      for (const k of PLUGIN_ONLY_KEYS) if (p[k] !== undefined && p[k] !== "") pluginData[k] = p[k];
      for (const [k, v] of Object.entries(p)) if (!MAPPED_KEYS.has(k)) pluginData[k] = v;
      const row = createSystem(
        tx as unknown as DB,
        {
          organizationId,
          name: p.name,
          businessPurpose: p.description || "(not stated in plugin record)",
          jurisdiction: p.jurisdiction || (euNexus === "yes" ? "EU nexus (per plugin record)" : euNexus === "no" ? "No EU nexus (per plugin record)" : "Not stated in plugin record"),
          euNexus,
          euNexusBasis: p.eu_nexus_basis || p.eu_nexus_facts,
          responsibleOwner: p.owner,
          lifecycleStage,
          provider: p.provider,
          intendedUsers: p.users || p.intended_users,
          dataCategories: p.data_categories,
          decisionRole: p.decision_role,
          humanOversight: p.oversight || p.human_oversight,
          modelType: p.model || p.model_type,
          deploymentContext: p.deployment_context,
          autonomyLevel: autonomy,
          toolsAndActions: p.tools,
          reversibility: p.reversibility,
          approvalGates: p.approval_gates,
          killSwitch: p.kill_switch,
          subProcessors: p.sub_processors,
          dataRetention: p.retention,
          documentation: doc,
        },
        "plugin-import",
        `Imported from ${fileLabel} (ai-governance-legal ai-inventory format${p.id ? `, record ${p.id}` : ""}) on ${today}. Plugin analysis is unreviewed draft content.`,
        pluginData,
      );
      for (const c of p.components ?? []) {
        const kind = (COMPONENT_KINDS as readonly string[]).includes(c.kind ?? "") ? (c.kind as (typeof COMPONENT_KINDS)[number]) : "other";
        addComponent(tx as unknown as DB, row.id, { name: c.name, kind, supplier: c.supplier || c.provider, modelVersion: c.model_version || c.version, description: c.description });
      }
      result.created.push(row.id);
    }
  });
  return result;
}

/**
 * Writes the workspace's inventory back in the plugin's ai-systems.yaml shape,
 * with the same extended fields the importer reads, so a record survives a
 * round trip. Plugin-only fields (role, tier, bases, review date) are returned
 * as they were imported; the Lab's own screening is added under
 * lab_screening and labelled as an indication, never as the plugin's tier.
 */
export function exportPluginInventory(db: DB, organizationId?: number): string {
  const systems = listSystems(db, organizationId);
  const nexusOut = (v: string) => (v === "yes" ? true : v === "no" ? false : v);
  const out = systems.map((x) => {
    const cls = latestClassification(db, x.id);
    const rec: Record<string, unknown> = {
      id: typeof x.pluginData?.id === "string" ? x.pluginData.id : `lab-${x.id}`,
      name: x.name,
      owner: x.responsibleOwner,
      description: x.businessPurpose,
      status: x.lifecycleStage,
      eu_nexus: nexusOut(x.euNexus),
      eu_nexus_basis: x.euNexusBasis,
      ...Object.fromEntries(Object.entries(x.pluginData ?? {}).filter(([k]) => k !== "id")),
      provider: x.provider,
      users: x.intendedUsers,
      data_categories: x.dataCategories,
      decision_role: x.decisionRole,
      oversight: x.humanOversight,
      model: x.modelType,
      deployment_context: x.deploymentContext,
      jurisdiction: x.jurisdiction,
      autonomy: x.autonomyLevel,
      tools: x.toolsAndActions,
      reversibility: x.reversibility,
      approval_gates: x.approvalGates,
      kill_switch: x.killSwitch,
      sub_processors: x.subProcessors,
      retention: x.dataRetention,
      components: listComponents(db, x.id).map((c) => ({ name: c.name, kind: c.kind, supplier: c.supplier, model_version: c.modelVersion, description: c.description })),
    };
    if (cls)
      rec.lab_screening = {
        note: "Screening indication from AI Governance Lab — not a legal classification and not the plugin's tier.",
        ruleset: cls.rulesetVersion,
        recorded: cls.createdAt.slice(0, 10),
        applicability: cls.result.applicability,
        prohibited: cls.result.prohibited.status,
        high_risk: cls.result.highRisk.status,
        high_risk_route: cls.result.highRisk.route,
      };
    for (const [k, v] of Object.entries(rec)) if (v === "" || (Array.isArray(v) && v.length === 0)) delete rec[k];
    return rec;
  });
  const header = `# ai-systems.yaml exported from AI Governance Lab on ${new Date().toISOString().slice(0, 10)}.\n# Draft records for review; plugin role/tier fields are returned as imported.\n`;
  return header + stringifyYaml({ systems: out }, { lineWidth: 0 });
}
