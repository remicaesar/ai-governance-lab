/**
 * Case packs: fictional, worked teaching cases under data/case-studies/<id>/.
 *
 * Each pack directory holds three files, all validated here with Zod so a
 * malformed edit fails loudly (and `npm test` fails) instead of rendering a
 * half-broken case:
 *
 * - `scenario.md` — the scenario, with front matter (`id` equal to the folder
 *   name, `title`, `fictional: true`, `asOf`, `order`, `summary`);
 * - `case.json` — the Compliance Lab records the study database is seeded
 *   with: one fictional organisation, its systems (with components and an
 *   impact assessment), obligations, controls, impact-assessment risks and
 *   evidence items, with deliberate gaps (lib/services/case-packs.ts seeds it);
 * - `exercises.json` — exercises with a week, guidance, rubric and the
 *   library source ids they rely on.
 *
 * Packs are discovered by listing the folder; nothing is registered by hand.
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { findKeyDate } from "@/lib/content/frameworks";

const CASES_DIR = path.join(process.cwd(), "data", "case-studies");

// ---------------------------------------------------------------- exercises

const rubricItem = z.object({ id: z.string(), criterion: z.string(), description: z.string(), maxScore: z.number().int().positive() });

/** Where an exercise sends the learner to do the work, on one of the pack's systems (by key). */
export const EXERCISE_LINK_TARGETS = ["inventory", "wizard", "classification", "impact", "obligations", "controls", "evidence", "remediation", "gaps", "report", "organization"] as const;
export type ExerciseLinkTarget = (typeof EXERCISE_LINK_TARGETS)[number];

export const caseExerciseSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  week: z.number().int().min(1).max(8),
  prompt: z.string(),
  guidance: z.array(z.string()),
  sourceIds: z.array(z.string()).min(1),
  rubric: z.array(rubricItem).min(1),
  /** Label of the answer box (defaults to "Your answer"). */
  answerLabel: z.string().default("Your answer"),
  /** Compliance Lab places the exercise is worked in. */
  links: z
    .array(
      z
        .object({ label: z.string(), target: z.enum(EXERCISE_LINK_TARGETS), system: z.string().optional() })
        .refine((l) => (l.target === "organization") === (l.system === undefined), { message: 'A link names a system (by key) unless its target is "organization", which takes none.' }),
    )
    .default([]),
});
export type CaseExercise = z.infer<typeof caseExerciseSchema>;
export type RubricItem = z.infer<typeof rubricItem>;

const exercisesFileSchema = z.object({ caseId: z.string(), exercises: z.array(caseExerciseSchema).min(1) });

// ---------------------------------------------------------------- seeded records (case.json)

const key = z.string().regex(/^[a-z0-9-]+$/, "Keys are lowercase letters, digits and hyphens.");
const fictionalName = z.string().regex(/\(fictional\)$/, 'Names of fictional organisations and systems end in "(fictional)".');
/** The pack revision that introduced a record (default 1); see lib/services/case-packs.ts. */
const sinceRev = z.number().int().min(1).default(1);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const str = (max = 4000) => z.string().max(max).default("");

const iaSchema = z.object({
  intendedPurpose: str(),
  affectedPersons: str(),
  fundamentalRightsRisks: str(),
  privacyRisks: str(),
  discriminationRisks: str(),
  safetyRisks: str(),
  securityRisks: str(),
  reliabilityRisks: str(),
  humanOversight: str(),
  mitigations: str(),
  residualRisks: str(),
  riskOwners: str(),
  evidenceRequirements: str(),
  reviewStatus: z.enum(["draft", "in_review"]).default("draft"),
});

export const packSystemSchema = z.object({
  key,
  sinceRev,
  name: fictionalName,
  businessPurpose: z.string().min(1),
  jurisdiction: z.string().min(1),
  modelType: str(),
  provider: str(),
  intendedUsers: str(),
  dataCategories: str(),
  deploymentContext: str(),
  decisionRole: str(),
  humanOversight: str(),
  lifecycleStage: z.enum(["planned", "in_development", "in_production", "deprecated"]),
  responsibleOwner: str(),
  documentation: str(),
  euNexus: z.enum(["yes", "no", "depends", "unknown"]).default("unknown"),
  euNexusBasis: str(),
  autonomyLevel: z.enum(["", "none", "assistive", "human_approves", "human_on_the_loop", "autonomous"]).default(""),
  toolsAndActions: str(8000),
  reversibility: str(),
  approvalGates: str(),
  killSwitch: str(),
  subProcessors: str(),
  dataRetention: str(),
  components: z
    .array(
      z.object({
        name: z.string().min(1),
        kind: z.enum(["model", "agent", "tool", "service", "dataset", "other"]),
        supplier: str(),
        modelVersion: str(),
        description: str(),
      }),
    )
    .default([]),
  impactAssessment: iaSchema.optional(),
});

export const packObligationSchema = z.object({
  key,
  sinceRev,
  /** "organization": recorded once for the organisation, applying to all its systems. */
  scope: z.enum(["system", "organization"]).default("system"),
  /** The system it belongs to (scope "system"); defaults to the pack's first system. */
  system: key.optional(),
  sourceId: z.string().min(1),
  provision: z.string().min(1),
  obligation: z.string().min(1),
  actor: z.string().min(1),
  applicabilityRationale: str(),
  requiredControls: str(),
  evidence: str(),
  controlOwner: str(),
  implementationStatus: z.enum(["not_started", "in_progress", "implemented", "not_applicable", "unclear"]),
  deadline: z.union([isoDate, z.literal("")]).default(""),
  /** A key date (data/frameworks/key-dates.json) the deadline is tied to; the deadline must then be its date. */
  deadlineKey: z.string().optional(),
  verificationStatus: z.enum(["VERIFIED", "UNVERIFIED", "REQUIRES_UPDATE"]),
  openQuestion: str(),
  voluntary: z.boolean().default(false),
});

export const packControlSchema = z.object({
  key,
  sinceRev,
  scope: z.enum(["system", "organization"]).default("system"),
  system: key.optional(),
  obligationKeys: z.array(key).default([]),
  description: z.string().min(1),
  purpose: str(),
  owner: str(),
  testingMethod: str(),
  evidence: str(),
  reviewDate: z.union([isoDate, z.literal("")]).default(""),
  status: z.enum(["design", "implemented", "tested", "ineffective"]),
});

const score = z.number().int().min(1).max(5).nullable().default(null);

export const packRiskSchema = z.object({
  key,
  sinceRev,
  system: key,
  category: z.enum(["fundamental_rights", "privacy", "discrimination", "safety", "security", "reliability", "financial_contractual", "third_party_data", "other"]),
  description: z.string().min(1),
  affectedPersons: str(),
  likelihood: score,
  severity: score,
  residualLikelihood: score,
  residualSeverity: score,
  owner: str(),
  status: z.enum(["draft", "open", "treated", "accepted", "closed"]),
  controlKeys: z.array(key).default([]),
});

export const packEvidenceSchema = z.object({
  key,
  sinceRev,
  system: key,
  kind: z.enum(["document", "policy", "log", "test_result", "screenshot", "contract", "attestation", "other"]),
  title: z.string().min(1),
  /** Always an external reference: the study database has no files folder. */
  externalRef: z.string().min(1),
  evidenceDate: z.union([isoDate, z.literal("")]).default(""),
  provider: str(),
  description: str(),
  controlKeys: z.array(key).default([]),
});

export const casePackSchema = z
  .object({
    /** Revision of the pack's records; bump it when records are added (lib/services/case-packs.ts). */
    rev: z.number().int().min(1),
    organization: z.object({
      name: fictionalName,
      description: z.string().min(1),
      jurisdiction: z.string().min(1),
      sector: str(),
    }),
    systems: z.array(packSystemSchema).min(1).max(3),
    obligations: z.array(packObligationSchema).default([]),
    controls: z.array(packControlSchema).default([]),
    risks: z.array(packRiskSchema).default([]),
    evidence: z.array(packEvidenceSchema).default([]),
  })
  .superRefine((p, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const unique = (what: string, keys: string[]) => {
      const seen = new Set<string>();
      for (const k of keys) {
        if (seen.has(k)) issue(`Duplicate ${what} key "${k}".`);
        seen.add(k);
      }
      return seen;
    };
    const systems = unique("system", p.systems.map((x) => x.key));
    const obligations = unique("obligation", p.obligations.map((x) => x.key));
    const controls = unique("control", p.controls.map((x) => x.key));
    unique("risk", p.risks.map((x) => x.key));
    unique("evidence", p.evidence.map((x) => x.key));
    const revOf = new Map<string, number>();
    for (const x of p.systems) revOf.set(`system:${x.key}`, x.sinceRev);
    for (const x of p.obligations) revOf.set(`obligation:${x.key}`, x.sinceRev);
    for (const x of p.controls) revOf.set(`control:${x.key}`, x.sinceRev);
    const all = [...p.systems, ...p.obligations, ...p.controls, ...p.risks, ...p.evidence];
    for (const r of all) if (r.sinceRev > p.rev) issue(`A record is introduced in rev ${r.sinceRev}, after the pack's rev ${p.rev}.`);
    const needSystem = (owner: string, k: string | undefined, rev: number) => {
      if (k === undefined) return;
      if (!systems.has(k)) issue(`${owner} names unknown system "${k}".`);
      else if ((revOf.get(`system:${k}`) ?? 1) > rev) issue(`${owner} is older than its system "${k}".`);
    };
    for (const o of p.obligations) {
      if (o.scope === "organization" && o.system) issue(`Obligation ${o.key} is organisation-level and cannot name a system.`);
      if (o.deadlineKey !== undefined) {
        const kd = findKeyDate(o.deadlineKey);
        if (!kd) issue(`Obligation ${o.key} is tied to unknown key date "${o.deadlineKey}".`);
        else if (o.deadline !== kd.date) issue(`Obligation ${o.key}: its deadline must be ${kd.date}, the date of key date "${o.deadlineKey}".`);
      }
      needSystem(`Obligation ${o.key}`, o.system, o.sinceRev);
    }
    for (const c of p.controls) {
      if (c.scope === "organization" && c.system) issue(`Control ${c.key} is organisation-level and cannot name a system.`);
      needSystem(`Control ${c.key}`, c.system, c.sinceRev);
      for (const k of c.obligationKeys) if (!obligations.has(k)) issue(`Control ${c.key} names unknown obligation "${k}".`);
    }
    for (const r of [...p.risks, ...p.evidence]) {
      needSystem(`Record ${r.key}`, r.system, r.sinceRev);
      for (const k of r.controlKeys) if (!controls.has(k)) issue(`Record ${r.key} names unknown control "${k}".`);
    }
    for (const r of p.risks) {
      const sys = p.systems.find((x) => x.key === r.system);
      if (sys && !sys.impactAssessment) issue(`Risk ${r.key} needs an impact assessment on system "${r.system}".`);
      if ((r.likelihood === null) !== (r.severity === null)) issue(`Risk ${r.key}: give both likelihood and severity, or neither.`);
    }
  });
export type CasePack = z.output<typeof casePackSchema>;

// ---------------------------------------------------------------- scenario front matter

export const scenarioMetaSchema = z.object({
  id: key,
  title: z.string().min(1),
  fictional: z.literal(true),
  asOf: isoDate,
  /** Position in the case list (the original Quillmere case is 1). */
  order: z.number().int().min(1),
  summary: z.string().min(1),
});

// ---------------------------------------------------------------- loading

export type CaseStudy = z.infer<typeof scenarioMetaSchema> & { body: string; exercises: CaseExercise[]; pack: CasePack };

function loadPack(dir: string): CaseStudy {
  const base = path.join(CASES_DIR, dir);
  const read = (f: string) => fs.readFileSync(/* turbopackIgnore: true */ path.join(base, f), "utf8");
  const where = (f: string) => `data/case-studies/${dir}/${f}`;
  const parsed = matter(read("scenario.md"));
  const meta = scenarioMetaSchema.safeParse(parsed.data);
  if (!meta.success) throw new Error(`${where("scenario.md")}: ${meta.error.message}`);
  if (meta.data.id !== dir) throw new Error(`${where("scenario.md")}: id "${meta.data.id}" must equal the folder name "${dir}".`);
  const ex = exercisesFileSchema.safeParse(JSON.parse(read("exercises.json")));
  if (!ex.success) throw new Error(`${where("exercises.json")}: ${ex.error.message}`);
  if (ex.data.caseId !== dir) throw new Error(`${where("exercises.json")}: caseId must be "${dir}".`);
  const ids = ex.data.exercises.map((e) => e.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${where("exercises.json")}: duplicate exercise id.`);
  const pack = casePackSchema.safeParse(JSON.parse(read("case.json")));
  if (!pack.success) throw new Error(`${where("case.json")}: ${pack.error.message}`);
  const systemKeys = new Set(pack.data.systems.map((x) => x.key));
  for (const e of ex.data.exercises)
    for (const l of e.links) if (l.system && !systemKeys.has(l.system)) throw new Error(`${where("exercises.json")}: exercise ${e.id} links to unknown system "${l.system}".`);
  return { ...meta.data, body: parsed.content, exercises: ex.data.exercises, pack: pack.data };
}

let cache: CaseStudy[] | null = null;

/** Every case pack, in display order. Validated on first use; an invalid pack throws. */
export function listCases(): CaseStudy[] {
  if (!cache || process.env.NODE_ENV === "development") {
    const dirs = fs
      .readdirSync(/* turbopackIgnore: true */ CASES_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    cache = dirs.map(loadPack).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }
  return cache;
}

export function getCase(id: string): CaseStudy | null {
  return listCases().find((c) => c.id === id) ?? null;
}

export function getCaseExercise(caseId: string, exerciseId: string): CaseExercise | null {
  return getCase(caseId)?.exercises.find((e) => e.id === exerciseId) ?? null;
}

/** The page of a case, optionally at one exercise. */
export function caseHref(caseId: string, exerciseId?: string): string {
  return `/compliance/cases/${caseId}${exerciseId ? `#${exerciseId}` : ""}`;
}
