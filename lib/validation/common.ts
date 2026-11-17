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
