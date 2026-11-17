import { z } from "zod";
import { FETCH_RECIPES } from "@/lib/sources/recipes";
import { CHECK_OUTCOMES } from "@/lib/sources/freshness";
import { text } from "./common";

/** Outcomes a person can record for a manual check. */
export const MANUAL_OUTCOMES = ["unchanged", "changed", "failed"] as const;
export const MANUAL_OUTCOME_LABELS: Record<(typeof MANUAL_OUTCOMES)[number], string> = {
  unchanged: "No change seen",
  changed: "Changed (adds a review item)",
  failed: "Could not access it",
};

export const manualCheckSchema = z.object({
  outcome: z.enum(MANUAL_OUTCOMES),
  note: text(4000).refine((v) => v.length >= 10, "Say what you looked at and what you found (at least 10 characters)."),
  checkedBy: text(200).refine((v) => v.length >= 2, "Record who checked it."),
});
export type ManualCheckInput = z.input<typeof manualCheckSchema>;

export const resolveReviewItemSchema = z.object({
  reason: text(4000).refine((v) => v.length >= 10, "Give the reason for resolving it (at least 10 characters)."),
  resolvedBy: text(200).refine((v) => v.length >= 2, "Record who resolved it."),
});
export type ResolveReviewItemInput = z.input<typeof resolveReviewItemSchema>;

const sha = z.string().regex(/^[0-9a-f]{64}$/);

/** One entry of data/seed/source-checks.json: the newest check of one reference source. */
export const exportedCheckSchema = z.object({
  sourceId: z.string().min(1).max(120),
  checkedAt: z.iso.datetime(),
  recipe: z.enum(FETCH_RECIPES),
  endpoint: z.string().max(2000).default(""),
  httpStatus: z.number().int().nullable().default(null),
  outcome: z.enum(CHECK_OUTCOMES),
  documentHash: sha.nullable().default(null),
  provisionHashes: z.record(z.string().max(300), sha.nullable()).default({}),
  diffSummary: z.string().max(2000).default(""),
  detail: z.string().max(2000).default(""),
});
export type ExportedCheck = z.output<typeof exportedCheckSchema>;

export const sourceChecksFileSchema = z.object({
  format: z.literal("ai-governance-lab/source-checks@1"),
  exportedAt: z.iso.datetime().nullable(),
  note: z.string().optional(),
  checks: z.array(exportedCheckSchema).max(5000),
});
export type SourceChecksFile = z.output<typeof sourceChecksFileSchema>;
