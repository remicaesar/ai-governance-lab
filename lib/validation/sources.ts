import { z } from "zod";
import { JURISDICTIONS, SOURCE_TYPES, VERIFICATION_STATUSES } from "@/lib/models/taxonomy";
import { optionalPartialDate, optionalUrl, requiredText, text } from "./common";

export const sourceRecordSchema = z.object({
  id: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, digits and hyphens only"),
  title: requiredText(500),
  authority: requiredText(300),
  jurisdiction: z.enum(JURISDICTIONS),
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
});
export type SourceRecordInput = z.input<typeof sourceRecordSchema>;
export type SourceRecord = z.output<typeof sourceRecordSchema>;

/**
 * Rule: a source may only be marked VERIFIED with a verification note saying
 * what was checked. Imports never carry VERIFIED status across.
 */
export const verificationUpdateSchema = z
  .object({
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    verificationNotes: text(5000),
    verifiedBy: text(200),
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
  });

export const sourcesFileSchema = z.object({
  seedVersion: z.number().optional(),
  sources: z.array(sourceRecordSchema).max(5000),
});
