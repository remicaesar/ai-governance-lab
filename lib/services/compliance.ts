import { and, desc, eq } from "drizzle-orm";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { RULESET_VERSION, screen, type ScreeningAnswers, type ScreeningResult } from "@/lib/assessment/classification";
import { isMatterDb } from "@/lib/services/matters";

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
  return db.select().from(s.organizations).orderBy(s.organizations.id).all();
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
  return db.insert(s.organizations).values(v).returning().get();
}

export function listSystems(db: DB, organizationId?: number) {
  const q = db.select().from(s.aiSystems);
  return (organizationId ? q.where(eq(s.aiSystems.organizationId, organizationId)) : q).orderBy(s.aiSystems.id).all();
}

export function getSystem(db: DB, id: number) {
  return db.select().from(s.aiSystems).where(eq(s.aiSystems.id, id)).get() ?? null;
}

export function getOrganization(db: DB, id: number) {
  return db.select().from(s.organizations).where(eq(s.organizations.id, id)).get() ?? null;
}

export function getExampleSystem(db: DB, exampleKey: string) {
  const org = db.select().from(s.organizations).where(eq(s.organizations.exampleKey, exampleKey)).get();
  if (!org) return null;
  return db.select().from(s.aiSystems).where(eq(s.aiSystems.organizationId, org.id)).get() ?? null;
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

export function createSystem(db: DB, input: z.input<typeof systemInputSchema>, origin = "user", provenance = "") {
  const v = systemInputSchema.parse(input);
  if (!getOrganization(db, v.organizationId)) throw new Error("Unknown organisation.");
  return db.insert(s.aiSystems).values({ ...v, origin, provenance }).returning().get();
}

export function updateSystem(db: DB, id: number, input: z.input<typeof systemInputSchema>) {
  const v = systemInputSchema.parse(input);
  if (!getOrganization(db, v.organizationId)) throw new Error("Unknown organisation.");
  db.update(s.aiSystems).set({ ...v, updatedAt: new Date().toISOString() }).where(eq(s.aiSystems.id, id)).run();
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
  return db.insert(s.systemComponents).values({ ...componentInputSchema.parse(input), systemId }).returning().get();
}

/** Returns the number of rows removed (0 when the component is not this system's). */
export function deleteComponent(db: DB, systemId: number, id: number): number {
  return db.delete(s.systemComponents).where(and(eq(s.systemComponents.id, id), eq(s.systemComponents.systemId, systemId))).run().changes;
}

export function listDependencies(db: DB, systemId: number) {
  return db.select().from(s.systemDependencies).where(eq(s.systemDependencies.systemId, systemId)).orderBy(s.systemDependencies.id).all();
}

export function addDependency(db: DB, systemId: number, dependsOnSystemId: number, nature: string) {
  if (systemId === dependsOnSystemId) throw new Error("A system cannot depend on itself.");
  if (!getSystem(db, systemId) || !getSystem(db, dependsOnSystemId)) throw new Error("Both systems must be registered in this workspace.");
  return db.insert(s.systemDependencies).values({ systemId, dependsOnSystemId, nature: nature.slice(0, 2000) }).returning().get();
}

/** Returns the number of rows removed (0 when the dependency is not this system's). */
export function deleteDependency(db: DB, systemId: number, id: number): number {
  return db.delete(s.systemDependencies).where(and(eq(s.systemDependencies.id, id), eq(s.systemDependencies.systemId, systemId))).run().changes;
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
  const values = { ...input, updatedAt: new Date().toISOString() };
  if (existing) db.update(s.impactAssessments).set(values).where(eq(s.impactAssessments.id, existing.id)).run();
  else db.insert(s.impactAssessments).values({ systemId, ...input }).run();
}

// ---------------------------------------------------------------- obligations & controls

export function listObligations(db: DB, systemId: number) {
  return db.select().from(s.obligations).where(eq(s.obligations.systemId, systemId)).orderBy(s.obligations.id).all();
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
 * cites or annotates it, so the matter file is complete on its own (backups and
 * exports carry the source and its verification status at copy time). Returns
 * the row now present in `db`, or null when neither database has it.
 */
export function ensureSourceInWorkspace(db: DB, sourceId: string, library?: DB) {
  const existing = db.select().from(s.sources).where(eq(s.sources.id, sourceId)).get();
  if (existing || !library || library === db) return existing ?? null;
  const src = library.select().from(s.sources).where(eq(s.sources.id, sourceId)).get();
  if (!src) return null;
  const today = new Date().toISOString().slice(0, 10);
  return db
    .insert(s.sources)
    .values({ ...src, origin: "library-snapshot", provenance: `Copied from the study library on ${today}; verification status at copy time: ${src.verificationStatus}. ${src.provenance}`.trim() })
    .returning()
    .get();
}

export function addObligation(db: DB, systemId: number, input: z.input<typeof obligationInputSchema>, opts: { library?: DB } = {}) {
  const v = obligationInputSchema.parse(input);
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  if (v.sourceId) {
    const src = ensureSourceInWorkspace(db, v.sourceId, opts.library);
    if (!src) throw new Error("Unknown source id.");
    // An obligation cannot be more verified than the source it rests on.
    if (v.verificationStatus === "VERIFIED" && src.verificationStatus !== "VERIFIED") v.verificationStatus = "UNVERIFIED";
  } else if (v.verificationStatus === "VERIFIED") {
    v.verificationStatus = "UNVERIFIED";
  }
  return db.insert(s.obligations).values({ ...v, systemId }).returning().get();
}

export function updateObligationStatus(db: DB, id: number, implementationStatus: string) {
  db.update(s.obligations).set({ implementationStatus }).where(eq(s.obligations.id, id)).run();
}

export function listControls(db: DB, systemId: number) {
  return db.select().from(s.controls).where(eq(s.controls.systemId, systemId)).orderBy(s.controls.id).all();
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
  if (v.obligationId !== null) {
    const ob = db.select().from(s.obligations).where(eq(s.obligations.id, v.obligationId)).get();
    if (!ob || ob.systemId !== systemId) throw new Error("The related obligation belongs to another system.");
  }
  return db.insert(s.controls).values({ ...v, systemId }).returning().get();
}

export function updateControl(db: DB, id: number, input: { status?: string; evidence?: string; testingMethod?: string }) {
  db.update(s.controls).set(input).where(eq(s.controls.id, id)).run();
}

// ---------------------------------------------------------------- gap analysis

export type Gap = { kind: string; severity: "high" | "medium" | "low"; message: string; obligationId?: number; controlId?: number };

/** Compares recorded obligations and controls. Purely mechanical: it reports what is missing in the records, not legal conclusions. */
export function gapAnalysis(obligations: ObligationRow[], controls: ControlRow[]): Gap[] {
  const gaps: Gap[] = [];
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
    if (o.verificationStatus !== "VERIFIED") gaps.push({ kind: "source_unverified", severity: "low", message: `The legal basis has not been verified for: ${label}`, obligationId: o.id });
    if (!o.controlOwner.trim()) gaps.push({ kind: "no_owner", severity: "medium", message: `No control owner recorded for: ${label}`, obligationId: o.id });
  }
  for (const c of controls) {
    if (!c.testingMethod.trim()) gaps.push({ kind: "no_test", severity: "medium", message: `No testing method for control: ${c.description}`, controlId: c.id });
    if (c.obligationId === null) gaps.push({ kind: "orphan_control", severity: "low", message: `Control not linked to any obligation: ${c.description}`, controlId: c.id });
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

export type PluginImportResult = { created: number[]; skipped: string[] };

export function importPluginInventory(db: DB, yamlText: string, organizationId: number, fileLabel: string): PluginImportResult {
  if (Buffer.byteLength(yamlText, "utf8") > 500_000) throw new Error("File exceeds the 500 KB limit.");
  const data = parseYaml(yamlText, { maxAliasCount: 50 }) as unknown;
  const parsed = z.object({ systems: z.array(pluginSystemSchema).max(500) }).parse(data);
  if (!getOrganization(db, organizationId)) throw new Error("Unknown organisation.");
  const stages = ["planned", "in_development", "in_production", "deprecated"] as const;
  const existingIds = new Set(listSystems(db).map((x) => x.pluginData?.id).filter((x): x is string => typeof x === "string"));
  const today = new Date().toISOString().slice(0, 10);
  const result: PluginImportResult = { created: [], skipped: [] };
  db.transaction((tx) => {
    for (const p of parsed.systems) {
      if (p.id && existingIds.has(p.id)) {
        result.skipped.push(p.id);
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
      );
      if (Object.keys(pluginData).length) tx.update(s.aiSystems).set({ pluginData }).where(eq(s.aiSystems.id, row.id)).run();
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
