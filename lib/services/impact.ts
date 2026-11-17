/**
 * The impact assessment's risk register: structured risk rows (category,
 * affected persons, likelihood and severity 1–5, residual scores, owner,
 * status) linked to the controls that treat them, and templates by system
 * type that add unscored draft rows. The narrative fields of the impact
 * assessment (lib/services/compliance.ts, IA_FIELDS) stay as they are and are
 * printed alongside.
 *
 * Every write records an audit_log row in the same transaction; the snapshot
 * carries the systemId so the system's change log finds it.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import templatesFile from "@/data/frameworks/ia-templates.json";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { changedFields, inTransaction, recordAudit } from "@/lib/services/audit";
import { enumOr, getImpactAssessment, getSystem, listControlsInScope } from "@/lib/services/compliance";
import { idList, optionalScore } from "@/lib/validation/common";

export const RISK_CATEGORIES = [
  "fundamental_rights",
  "privacy",
  "discrimination",
  "safety",
  "security",
  "reliability",
  "financial_contractual",
  "third_party_data",
  "other",
] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];
export const RISK_CATEGORY_LABELS: Record<RiskCategory, string> = {
  fundamental_rights: "Fundamental rights",
  privacy: "Privacy and data protection",
  discrimination: "Discrimination",
  safety: "Safety",
  security: "Security (including prompt injection and agent misuse)",
  reliability: "Reliability",
  financial_contractual: "Financial loss and contractual allocation",
  third_party_data: "Third-party data subjects",
  other: "Other",
};

export const RISK_STATUSES = ["draft", "open", "treated", "accepted", "closed"] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];
export const RISK_STATUS_LABELS: Record<RiskStatus, string> = {
  draft: "Draft (not yet assessed)",
  open: "Open",
  treated: "Treated (controls in place)",
  accepted: "Accepted (residual risk accepted)",
  closed: "Closed",
};

export const LIKELIHOOD_LABELS = ["Rare", "Unlikely", "Possible", "Likely", "Almost certain"] as const;
export const SEVERITY_LABELS = ["Negligible", "Minor", "Moderate", "Major", "Severe"] as const;

export type RiskRow = typeof s.iaRisks.$inferSelect;
/** A risk with the live controls (in the system's scope) linked to it. */
export type LinkedRisk = RiskRow & { controlIds: number[] };

export const riskInputSchema = z
  .object({
    category: z.enum(RISK_CATEGORIES, "Choose a risk category."),
    description: z.string().trim().min(1, "Describe the risk.").max(4000),
    affectedPersons: z.string().max(2000).default(""),
    likelihood: optionalScore,
    severity: optionalScore,
    residualLikelihood: optionalScore,
    residualSeverity: optionalScore,
    owner: z.string().trim().max(1000).default(""),
    status: enumOr(RISK_STATUSES, "open"),
    /** The controls that treat the risk (one value per ticked box). */
    controlIds: idList,
  })
  .superRefine((v, ctx) => {
    if ((v.likelihood === null) !== (v.severity === null)) ctx.addIssue({ code: "custom", path: ["severity"], message: "Record both likelihood and severity, or neither." });
    if ((v.residualLikelihood === null) !== (v.residualSeverity === null))
      ctx.addIssue({ code: "custom", path: ["residualSeverity"], message: "Record both residual likelihood and residual severity, or neither." });
  });
export type RiskInput = z.input<typeof riskInputSchema>;

/** Likelihood × severity, or null when either is not recorded. */
export function riskScore(likelihood: number | null, severity: number | null): number | null {
  return likelihood && severity ? likelihood * severity : null;
}

export type RiskBand = "low" | "medium" | "high" | "very_high";
/** An indicative band for a 1–25 score: 1–4 low, 5–9 medium, 10–16 high, 20–25 very high. Not a legal threshold. */
export function riskBand(score: number): RiskBand {
  return score >= 20 ? "very_high" : score >= 10 ? "high" : score >= 5 ? "medium" : "low";
}
export const RISK_BAND_LABELS: Record<RiskBand, string> = { low: "low", medium: "medium", high: "high", very_high: "very high" };

/** The reference a risk is printed under: R1, R2, … in register order. */
export const riskRef = (index: number) => `R${index + 1}`;

function requireSystem(db: DB, systemId: number) {
  const sys = getSystem(db, systemId);
  if (!sys) throw new Error("Unknown system.");
  return sys;
}

/** The system's impact assessment, created as an empty draft (and audited) when none exists yet. */
function ensureImpactAssessment(db: DB, systemId: number) {
  const existing = getImpactAssessment(db, systemId);
  if (existing) return existing;
  const row = db.insert(s.impactAssessments).values({ systemId }).returning().get();
  recordAudit(db, "impact_assessment", row.id, "create", null, row);
  return row;
}

function allControlLinks(db: DB, riskId: number): number[] {
  return db
    .select({ id: s.iaRiskControls.controlId })
    .from(s.iaRiskControls)
    .where(eq(s.iaRiskControls.riskId, riskId))
    .all()
    .map((r) => r.id)
    .sort((a, b) => a - b);
}

/** The risk register of a system's impact assessment, in the order recorded. Empty when no assessment exists. */
export function listRisks(db: DB, systemId: number): LinkedRisk[] {
  if (!getSystem(db, systemId)) return [];
  const ia = getImpactAssessment(db, systemId);
  if (!ia) return [];
  const rows = db.select().from(s.iaRisks).where(eq(s.iaRisks.impactAssessmentId, ia.id)).orderBy(asc(s.iaRisks.id)).all();
  if (!rows.length) return [];
  const live = new Set(listControlsInScope(db, systemId).map((x) => x.id));
  const links = db.select().from(s.iaRiskControls).where(inArray(s.iaRiskControls.riskId, rows.map((r) => r.id))).all();
  return rows.map((r) => ({
    ...r,
    controlIds: links
      .filter((l) => l.riskId === r.id && live.has(l.controlId))
      .map((l) => l.controlId)
      .sort((a, b) => a - b),
  }));
}

/** One risk of the system's register, or null. */
export function getRisk(db: DB, systemId: number, id: number): LinkedRisk | null {
  return listRisks(db, systemId).find((r) => r.id === id) ?? null;
}

const LINK_ERROR = "A linked control does not belong to this system or its organisation, or was deleted.";

/**
 * The links to store: the submitted controls (each must be a live control in
 * the system's scope), plus any existing link to a control that is no longer
 * live, which the form cannot show and so must not drop.
 */
function resolveControlLinks(db: DB, systemId: number, submitted: number[], existing: number[] = []): number[] {
  const allowed = new Set(listControlsInScope(db, systemId).map((x) => x.id));
  if (submitted.some((id) => !allowed.has(id))) throw new Error(LINK_ERROR);
  return [...new Set([...submitted, ...existing.filter((id) => !allowed.has(id))])].sort((a, b) => a - b);
}

function setControlLinks(db: DB, riskId: number, from: number[], to: number[]) {
  const remove = from.filter((x) => !to.includes(x));
  const add = to.filter((x) => !from.includes(x));
  if (remove.length) db.delete(s.iaRiskControls).where(and(eq(s.iaRiskControls.riskId, riskId), inArray(s.iaRiskControls.controlId, remove))).run();
  if (add.length) db.insert(s.iaRiskControls).values(add.map((controlId) => ({ riskId, controlId }))).run();
}

/** Adds a risk row to the system's impact assessment (creating an empty draft assessment when none exists). */
export function addRisk(db: DB, systemId: number, input: RiskInput): LinkedRisk {
  const { controlIds: submitted, ...v } = riskInputSchema.parse(input);
  requireSystem(db, systemId);
  const controlIds = resolveControlLinks(db, systemId, submitted);
  return inTransaction(db, (tx) => {
    const ia = ensureImpactAssessment(tx, systemId);
    const row = tx.insert(s.iaRisks).values({ ...v, impactAssessmentId: ia.id }).returning().get();
    setControlLinks(tx, row.id, [], controlIds);
    recordAudit(tx, "risk", row.id, "create", null, { ...row, systemId, controlIds });
    return { ...row, controlIds: submitted };
  });
}

/** Edits every field of a risk and its control links. Returns false (and writes nothing) when nothing changed. */
export function updateRisk(db: DB, systemId: number, id: number, input: RiskInput): boolean {
  const { controlIds: submitted, ...v } = riskInputSchema.parse(input);
  if (!getRisk(db, systemId, id)) throw new Error("Unknown risk.");
  const raw = db.select().from(s.iaRisks).where(eq(s.iaRisks.id, id)).get()!;
  const before = { ...raw, systemId, controlIds: allControlLinks(db, id) };
  const controlIds = resolveControlLinks(db, systemId, submitted, before.controlIds);
  if (!changedFields(before, { ...before, ...v, controlIds }).length) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.iaRisks).set({ ...v, updatedAt: new Date().toISOString() }).where(eq(s.iaRisks.id, id)).returning().get();
    setControlLinks(tx, id, before.controlIds, controlIds);
    recordAudit(tx, "risk", id, "update", before, { ...after, systemId, controlIds });
    return true;
  });
}

/** Removes a risk row. Returns the number of rows removed (0 when it is not this system's); the audit row keeps what was removed. */
export function deleteRisk(db: DB, systemId: number, id: number): number {
  if (!getRisk(db, systemId, id)) return 0;
  const raw = db.select().from(s.iaRisks).where(eq(s.iaRisks.id, id)).get()!;
  const before = { ...raw, systemId, controlIds: allControlLinks(db, id) };
  return inTransaction(db, (tx) => {
    const n = tx.delete(s.iaRisks).where(eq(s.iaRisks.id, id)).run().changes;
    recordAudit(tx, "risk", id, "delete", before, null);
    return n;
  });
}

// ---------------------------------------------------------------- templates

const templateSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  label: z.string().min(1),
  description: z.string().min(1),
  risks: z.array(z.object({ category: z.enum(RISK_CATEGORIES), description: z.string().trim().min(1).max(4000), affectedPersons: z.string().max(2000) })).min(1),
});
export const templatesFileSchema = z.object({ version: z.number().int(), note: z.string().min(1), templates: z.array(templateSchema).min(1) });
export type IaTemplate = z.infer<typeof templateSchema>;

/** The templates in data/frameworks/ia-templates.json, validated when first loaded. */
export const IA_TEMPLATES: readonly IaTemplate[] = templatesFileSchema.parse(templatesFile).templates;
export const IA_TEMPLATES_NOTE: string = templatesFile.note;

/**
 * Adds a template's rows to the system's register as unscored drafts: status
 * "draft", no likelihood, severity, owner or control. A template row whose
 * description is already in the register (from an earlier application) is
 * skipped, so applying a template twice adds nothing.
 */
export function applyTemplate(db: DB, systemId: number, key: string): { added: number; skipped: number; label: string } {
  const template = IA_TEMPLATES.find((t) => t.key === key);
  if (!template) throw new Error("Unknown template.");
  requireSystem(db, systemId);
  const existing = new Set(listRisks(db, systemId).map((r) => r.description.trim()));
  const fresh = template.risks.filter((r) => !existing.has(r.description.trim()));
  if (!fresh.length) return { added: 0, skipped: template.risks.length, label: template.label };
  return inTransaction(db, (tx) => {
    const ia = ensureImpactAssessment(tx, systemId);
    for (const r of fresh) {
      const row = tx
        .insert(s.iaRisks)
        .values({ impactAssessmentId: ia.id, category: r.category, description: r.description, affectedPersons: r.affectedPersons, status: "draft", origin: "template", templateKey: template.key })
        .returning()
        .get();
      recordAudit(tx, "risk", row.id, "create", null, { ...row, systemId, controlIds: [] });
    }
    return { added: fresh.length, skipped: template.risks.length - fresh.length, label: template.label };
  });
}

// ---------------------------------------------------------------- likelihood × severity matrix

export type MatrixCell = { likelihood: number; severity: number; refs: string[] };
export type RiskMatrixData = {
  /** 25 cells, severity 5 down to 1, likelihood 1 to 5 within each. */
  cells: MatrixCell[];
  /** References of the risks with no score of this kind. */
  unscored: string[];
};

/** Places each risk (by its register reference) in the cell of its inherent or residual scores. */
export function riskMatrix(risks: Pick<RiskRow, "likelihood" | "severity" | "residualLikelihood" | "residualSeverity">[], which: "inherent" | "residual"): RiskMatrixData {
  const cells: MatrixCell[] = [];
  for (let severity = 5; severity >= 1; severity--) for (let likelihood = 1; likelihood <= 5; likelihood++) cells.push({ likelihood, severity, refs: [] });
  const unscored: string[] = [];
  risks.forEach((r, i) => {
    const l = which === "inherent" ? r.likelihood : r.residualLikelihood;
    const sv = which === "inherent" ? r.severity : r.residualSeverity;
    if (!l || !sv) unscored.push(riskRef(i));
    else cells.find((c) => c.likelihood === l && c.severity === sv)!.refs.push(riskRef(i));
  });
  return { cells, unscored };
}
