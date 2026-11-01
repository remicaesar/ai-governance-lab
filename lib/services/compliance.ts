import { desc, eq } from "drizzle-orm";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { RULESET_VERSION, screen, type ScreeningAnswers, type ScreeningResult } from "@/lib/assessment/classification";

export type SystemRow = typeof s.aiSystems.$inferSelect;
export type ObligationRow = typeof s.obligations.$inferSelect;
export type ControlRow = typeof s.controls.$inferSelect;

export function listOrganizations(db: DB) {
  return db.select().from(s.organizations).orderBy(s.organizations.id).all();
}

export function createOrganization(db: DB, input: { name: string; description: string; jurisdiction: string; sector: string }) {
  if (!input.name.trim()) throw new Error("Organisation name is required.");
  return db.insert(s.organizations).values({ ...input, isFictional: true }).returning().get();
}

export function listSystems(db: DB) {
  return db.select().from(s.aiSystems).orderBy(s.aiSystems.id).all();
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

export const systemInputSchema = z.object({
  organizationId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(200),
  businessPurpose: z.string().trim().min(1).max(4000),
  jurisdiction: z.string().trim().min(1).max(200),
  modelType: z.string().max(1000).default(""),
  provider: z.string().max(1000).default(""),
  intendedUsers: z.string().max(1000).default(""),
  dataCategories: z.string().max(2000).default(""),
  deploymentContext: z.string().max(2000).default(""),
  decisionRole: z.string().max(2000).default(""),
  humanOversight: z.string().max(2000).default(""),
  lifecycleStage: z.enum(["planned", "in_development", "in_production", "deprecated"]).default("planned"),
  responsibleOwner: z.string().max(300).default(""),
  documentation: z.string().max(4000).default(""),
});

export function createSystem(db: DB, input: z.input<typeof systemInputSchema>, origin = "user", provenance = "") {
  const v = systemInputSchema.parse(input);
  if (!getOrganization(db, v.organizationId)) throw new Error("Unknown organisation.");
  return db.insert(s.aiSystems).values({ ...v, origin, provenance }).returning().get();
}

export function updateSystem(db: DB, id: number, input: z.input<typeof systemInputSchema>) {
  const v = systemInputSchema.parse(input);
  db.update(s.aiSystems).set({ ...v, updatedAt: new Date().toISOString() }).where(eq(s.aiSystems.id, id)).run();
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
  controlOwner: z.string().max(200).default(""),
  // Form submissions turn an absent field into "", which .default() does not catch.
  implementationStatus: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["not_started", "in_progress", "implemented", "not_applicable", "unclear"]).default("not_started")),
  deadline: z.string().max(20).default("").transform((v) => v || null),
  verificationStatus: z.enum(["VERIFIED", "UNVERIFIED", "REQUIRES_UPDATE"]).default("UNVERIFIED"),
  openQuestion: z.string().max(4000).default(""),
});

export function addObligation(db: DB, systemId: number, input: z.input<typeof obligationInputSchema>) {
  const v = obligationInputSchema.parse(input);
  if (v.sourceId) {
    const src = db.select().from(s.sources).where(eq(s.sources.id, v.sourceId)).get();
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
  owner: z.string().max(200).default(""),
  testingMethod: z.string().max(2000).default(""),
  evidence: z.string().max(4000).default(""),
  reviewDate: z.string().max(20).default("").transform((v) => v || null),
  status: z.enum(["design", "implemented", "tested", "ineffective"]).default("design"),
});

export function addControl(db: DB, systemId: number, input: z.input<typeof controlInputSchema>) {
  const v = controlInputSchema.parse(input);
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
    const label = `${o.provision} — ${o.obligation.slice(0, 90)}${o.obligation.length > 90 ? "…" : ""}`;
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

// ---------------------------------------------------------------- plugin import

/**
 * Imports systems from the ai-governance-legal plugin's ai-inventory YAML
 * format (ai-systems.yaml). The plugin's role/tier analysis is stored as
 * provenance-tagged documentation text, not as a classification: classification
 * in this app is only recorded through the screening form.
 */
const pluginSystemSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  owner: z.string().optional().default(""),
  description: z.string().optional().default(""),
  status: z.string().optional().default("planned"),
  eu_nexus: z.boolean().optional(),
  role: z.string().optional(),
  role_basis: z.string().optional(),
  tier: z.string().optional(),
  tier_basis: z.string().optional(),
  obligations_note: z.string().optional(),
  next_review: z.string().optional(),
});

export function importPluginInventory(db: DB, yamlText: string, organizationId: number, fileLabel: string) {
  if (Buffer.byteLength(yamlText, "utf8") > 500_000) throw new Error("File exceeds the 500 KB limit.");
  const data = parseYaml(yamlText, { maxAliasCount: 50 }) as unknown;
  const parsed = z.object({ systems: z.array(pluginSystemSchema).max(500) }).parse(data);
  if (!getOrganization(db, organizationId)) throw new Error("Unknown organisation.");
  const stages = ["planned", "in_development", "in_production", "deprecated"] as const;
  const created: number[] = [];
  for (const p of parsed.systems) {
    const lifecycleStage = (stages as readonly string[]).includes(p.status) ? (p.status as (typeof stages)[number]) : "planned";
    const doc = [
      p.role ? `Plugin role: ${p.role}${p.role_basis ? ` — ${p.role_basis}` : ""}` : "",
      p.tier ? `Plugin tier: ${p.tier}${p.tier_basis ? ` — ${p.tier_basis}` : ""}` : "",
      p.obligations_note ? `Plugin obligations note: ${p.obligations_note}` : "",
      p.next_review ? `Next review (plugin): ${p.next_review}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const row = createSystem(
      db,
      {
        organizationId,
        name: p.name,
        businessPurpose: p.description || "(not stated in plugin record)",
        jurisdiction: p.eu_nexus === true ? "EU nexus (per plugin record)" : p.eu_nexus === false ? "No EU nexus (per plugin record)" : "Unknown",
        responsibleOwner: p.owner,
        lifecycleStage,
        documentation: doc,
      },
      "plugin-import",
      `Imported from ${fileLabel} (ai-governance-legal ai-inventory format${p.id ? `, record ${p.id}` : ""}) on ${new Date().toISOString().slice(0, 10)}. Plugin analysis is unreviewed draft content.`,
    );
    created.push(row.id);
  }
  return created;
}
