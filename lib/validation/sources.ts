import { z } from "zod";
import { JURISDICTIONS, SOURCE_TYPES, SUB_JURISDICTION_RE, VERIFICATION_METHODS, VERIFICATION_SCOPES, VERIFICATION_STATUSES } from "@/lib/models/taxonomy";
import { FETCH_RECIPES, LICENCE_CLASSES, recipeInputSchema } from "@/lib/sources/recipes";
import { optionalPartialDate, optionalUrl, partialDate, requiredText, text } from "./common";

/** "" or missing → null; otherwise an upper-case code such as "US-CO". */
const optionalSubJurisdiction = z
  .union([z.string().trim().toUpperCase().regex(SUB_JURISDICTION_RE, 'Use the jurisdiction code, a hyphen and a local code, e.g. "US-CO"'), z.literal("")])
  .nullish()
  .transform((v) => (v ? v : null));

/** A sub-jurisdiction must sit inside the record's jurisdiction ("US-CO" only on a US record). */
function checkSubJurisdiction(v: { jurisdiction: string; subJurisdiction: string | null }, ctx: z.RefinementCtx) {
  if (v.subJurisdiction && !v.subJurisdiction.startsWith(`${v.jurisdiction}-`)) {
    ctx.addIssue({ code: "custom", path: ["subJurisdiction"], message: `A sub-jurisdiction of ${v.jurisdiction} must start with "${v.jurisdiction}-".` });
  }
}

const sourceRecordFields = {
  id: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, digits and hyphens only"),
  title: requiredText(500),
  authority: requiredText(300),
  jurisdiction: z.enum(JURISDICTIONS),
  subJurisdiction: optionalSubJurisdiction,
  sourceType: z.enum(SOURCE_TYPES),
  legalStatus: text(300).default("unknown"),
  publicationDate: optionalPartialDate,
  effectiveDate: optionalPartialDate,
  url: optionalUrl,
  localFile: z.string().max(500).nullish().transform((v) => v ?? null),
  subjects: z.array(z.string().max(80)).max(50).default([]),
  provisions: z.array(z.string().max(200)).max(100).default([]),
  notes: text(10000).default(""),
  verificationStatus: z.enum(VERIFICATION_STATUSES).default("UNVERIFIED"),
  verificationNotes: text(5000).default(""),
  reviewIntervalMonths: z.number().int().min(1).max(120).default(6),
};

export const sourceRecordSchema = z.object(sourceRecordFields).superRefine(checkSubJurisdiction);
export type SourceRecordInput = z.input<typeof sourceRecordSchema>;
export type SourceRecord = z.output<typeof sourceRecordSchema>;

/**
 * Metadata a user may edit on an existing record. Editing never changes the
 * verification status, its note or its verifier: those change only through a
 * recorded verification.
 */
export const sourceMetadataSchema = z
  .object({
    title: sourceRecordFields.title,
    authority: sourceRecordFields.authority,
    jurisdiction: sourceRecordFields.jurisdiction,
    subJurisdiction: sourceRecordFields.subJurisdiction,
    sourceType: sourceRecordFields.sourceType,
    legalStatus: text(300).transform((v) => v || "unknown"),
    publicationDate: sourceRecordFields.publicationDate,
    effectiveDate: sourceRecordFields.effectiveDate,
    url: sourceRecordFields.url,
    subjects: sourceRecordFields.subjects,
    provisions: sourceRecordFields.provisions,
    reviewIntervalMonths: z.coerce.number().int().min(1).max(120),
    /** "" or absent clears the recipe (one is derived from the URL); omitted fields are left as they are. */
    fetchRecipe: z
      .union([z.enum(FETCH_RECIPES), z.literal("")])
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
    fetchTarget: z
      .string()
      .trim()
      .max(500)
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
    licenceClass: z.enum(LICENCE_CLASSES).optional(),
  })
  .superRefine(checkSubJurisdiction)
  .superRefine((v, ctx) => {
    if (!v.fetchRecipe) return;
    const r = recipeInputSchema.safeParse({ recipe: v.fetchRecipe, target: v.fetchTarget, licence: v.licenceClass });
    if (!r.success) for (const i of r.error.issues) ctx.addIssue({ code: "custom", path: [i.path[0] === "target" ? "fetchTarget" : "fetchRecipe"], message: i.message });
  });
export type SourceMetadataInput = z.input<typeof sourceMetadataSchema>;
export type SourceMetadata = z.output<typeof sourceMetadataSchema>;
export const SOURCE_METADATA_FIELDS = Object.keys(sourceMetadataSchema.shape) as (keyof SourceMetadata)[];
/** The metadata fields that make up a record's fetch recipe. */
export const RECIPE_FIELDS = ["fetchRecipe", "fetchTarget", "licenceClass"] as const;

/**
 * A verification decision. Rule: VERIFIED needs a note saying what was
 * checked against which copy, and a verifier; a provision-scope decision must
 * name at least one provision. Imports never carry VERIFIED status across.
 */
export const verificationUpdateSchema = z
  .object({
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    verificationNotes: text(5000),
    verifiedBy: text(200),
    scope: z.enum(VERIFICATION_SCOPES).default("source"),
    provisions: text(4000).default(""),
    method: z.enum(VERIFICATION_METHODS).default("manual"),
  })
  .superRefine((v, ctx) => {
    if (v.verificationStatus === "VERIFIED" && v.verificationNotes.length < 20) {
      ctx.addIssue({
        code: "custom",
        path: ["verificationNotes"],
        message: "Describe what you checked, against which authoritative copy (at least 20 characters).",
      });
    }
    if (v.verificationStatus === "VERIFIED" && v.verifiedBy.length < 2) {
      ctx.addIssue({ code: "custom", path: ["verifiedBy"], message: "Record who verified it." });
    }
    if (v.scope === "provisions" && !v.provisions.trim()) {
      ctx.addIssue({ code: "custom", path: ["provisions"], message: "Name the provisions this check covers (e.g. Art. 22(1)-(4); Art. 99(2))." });
    }
  });
export type VerificationUpdateInput = z.input<typeof verificationUpdateSchema>;

/** A provision check declared in the seed: a reference string (VERIFIED) or an object with its own status and note. */
const seedProvisionSchema = z.union([
  z.string().min(1).max(300),
  z.object({
    provision: z.string().min(1).max(300),
    status: z.enum(VERIFICATION_STATUSES).default("VERIFIED"),
    /** Up to the length of a verification note in the app (verificationUpdateSchema), so a signed-off check can keep the agent's evidence. */
    note: text(5000).default(""),
    /** Who checked this provision and when, when not the record's (or the run's) verifier and date. */
    verifiedBy: text(300).optional(),
    date: partialDate.optional(),
    /** The provision no longer exists (an amending act deleted it): kept as a record of the check, never offered for citation. */
    deleted: z.literal(true).optional(),
  }),
]);

/**
 * Who verified a seed record, when and how, when that is not the file's
 * verificationRun (for example a later agent check of a few records).
 */
export const seedVerificationSchema = z.object({ verifier: requiredText(300), date: partialDate, method: z.enum(VERIFICATION_METHODS) });

/**
 * A reference-data source record in data/seed/sources.json. `rev` increases
 * whenever a seed-managed field changes, so the change reaches databases
 * seeded earlier (lib/services/reference-data.ts).
 */
export const seedSourceRecordSchema = z
  .object({
    ...sourceRecordFields,
    rev: z.number().int().min(1).default(1),
    verifiedProvisions: z.array(seedProvisionSchema).max(300).default([]),
    /** The record's own verifier, date and method (default: the file's verificationRun, method build-session). */
    verification: seedVerificationSchema.optional(),
    /** How sources:refresh fetches the record (lib/sources/recipes.ts). Kept in step with the seed unless edited in the app. */
    fetch: recipeInputSchema.optional(),
  })
  .superRefine(checkSubJurisdiction);
export type SeedSourceRecord = z.output<typeof seedSourceRecordSchema>;

export const sourcesFileSchema = z.object({
  seedVersion: z.number().optional(),
  sources: z.array(sourceRecordSchema).max(5000),
});

export const seedSourcesFileSchema = z.object({
  seedVersion: z.number().optional(),
  verificationRun: z.object({ date: partialDate, verifier: text(300), method: text(4000).optional() }).loose(),
  sources: z.array(seedSourceRecordSchema).max(5000),
});
export type SeedSourcesFile = z.output<typeof seedSourcesFileSchema>;
