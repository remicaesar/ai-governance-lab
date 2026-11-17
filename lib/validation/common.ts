import { z } from "zod";

/** ISO date with optional precision: YYYY, YYYY-MM or YYYY-MM-DD. */
export const partialDate = z
  .string()
  .regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, "Use YYYY, YYYY-MM or YYYY-MM-DD");

export const optionalPartialDate = z
  .union([partialDate, z.literal("")])
  .nullish()
  .transform((v) => (v ? v : null));

export const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https?:\/\//i.test(v), "Only http(s) URLs are accepted");

export const optionalUrl = z
  .union([httpUrl, z.literal("")])
  .nullish()
  .transform((v) => (v ? v : null));

/** Plain text field: trimmed, bounded, control characters removed. */
export const text = (max = 20000) =>
  z
    .string()
    .max(max)
    .transform((v) => v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim());

export const requiredText = (max = 20000) => text(max).pipe(z.string().min(1, "Required"));

export function formToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

/** Splits a form list on commas and new lines, or on `separator` for items that contain commas (provision labels). */
export function splitList(v: string | undefined | null, separator: RegExp = /[,\n]/): string[] {
  if (!v) return [];
  return v
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * A list of record ids from a form: one value per ticked checkbox sharing a
 * name (or a single value, or none). Non-positive and non-integer values are
 * dropped; the result is unique and sorted.
 */
export const idList = z
  .union([z.array(z.union([z.string(), z.number()])), z.string(), z.number()])
  .optional()
  .transform((v) => {
    const list = v === undefined ? [] : Array.isArray(v) ? v : [v];
    return [...new Set(list.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  });

/** A whole number from a form field within [min, max]; "" and a missing field are null. */
const optionalInt = (min: number, max: number, message: string) =>
  z
    .union([z.string(), z.number()])
    .nullish()
    .transform((v, ctx) => {
      if (v === "" || v === null || v === undefined) return null;
      const n = typeof v === "number" ? v : Number(v.trim());
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return n;
    });

/** A 1–5 rating from a select; "" (not rated) and a missing field are null. */
export const optionalScore = optionalInt(1, 5, "Use a number from 1 to 5.");

/** A full date (YYYY-MM-DD) or nothing: "" and a missing field are null. */
export const optionalIsoDate = z
  .union([z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"), z.literal("")])
  .nullish()
  .transform((v) => (v ? v : null));

/** An optional record id from a select: "" (none) and a missing field are null. */
export const optionalId = optionalInt(1, Number.MAX_SAFE_INTEGER, "Choose a record from the list.");
