/**
 * Framework data shipped with the app: the key dates the law ties obligations
 * to (data/frameworks/key-dates.json) and the obligation catalogue proposed
 * after a screening (data/frameworks/obligation-catalogue.json). Both files are
 * validated here when the module loads, so a malformed file fails the build
 * and the tests rather than a page. No file system access: the screening
 * ruleset, which the wizard also runs in the browser, reads its dates here.
 */
import { z } from "zod";
import keyDatesFile from "@/data/frameworks/key-dates.json";
import catalogueFile from "@/data/frameworks/obligation-catalogue.json";

/** A full calendar date, YYYY-MM-DD, that exists. */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in the form YYYY-MM-DD.")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "That date does not exist.");

export const KEY_DATE_KINDS = ["adoption", "entry_into_force", "application"] as const;
export type KeyDateKind = (typeof KEY_DATE_KINDS)[number];
export const KEY_DATE_KIND_LABELS: Record<KeyDateKind, string> = { adoption: "Adoption", entry_into_force: "Entry into force", application: "Applies from" };

const keyDateSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  instrument: z.string().min(1),
  /** The provision of the instrument that fixes the date, as it is cited. */
  provision: z.string().min(1),
  kind: z.enum(KEY_DATE_KINDS),
  date: isoDate,
  label: z.string().min(1),
  condition: z.string(),
  /** The library source, and the provision of it, against which the date can be checked. */
  sourceId: z.string().min(1),
  sourceProvision: z.string().min(1),
  note: z.string(),
});
export type KeyDate = z.infer<typeof keyDateSchema>;

export const keyDatesFileSchema = z
  .object({ version: z.string().min(1), note: z.string(), dates: z.array(keyDateSchema).min(1) })
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const d of f.dates) {
      if (seen.has(d.key)) ctx.addIssue({ code: "custom", message: `duplicate key date ${d.key}` });
      seen.add(d.key);
    }
  });

export const KEY_DATES_FILE = keyDatesFileSchema.parse(keyDatesFile);
export const KEY_DATES: readonly KeyDate[] = KEY_DATES_FILE.dates;
export const KEY_DATES_VERSION = KEY_DATES_FILE.version;

export function findKeyDate(key: string | null | undefined, dates: readonly KeyDate[] = KEY_DATES): KeyDate | null {
  return key ? (dates.find((d) => d.key === key) ?? null) : null;
}

/** A key date that must exist (the screening ruleset's own dates). */
export function keyDate(key: string): KeyDate {
  const d = findKeyDate(key);
  if (!d) throw new Error(`Unknown key date ${key} (data/frameworks/key-dates.json).`);
  return d;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2027-12-02" → "2 December 2027". */
export function formatLegalDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** What a deadline tied to this key date says: "Applies from: AI Act … Art. 113 as amended …, 2027-12-02". */
export function keyDateLabel(d: KeyDate): string {
  return `${KEY_DATE_KIND_LABELS[d.kind]}: ${d.instrument} ${d.provision} — ${d.label}, ${d.date}`;
}

// ---------------------------------------------------------------- obligation catalogue

/**
 * Conditions a catalogue entry can require of a screening. Each is evaluated
 * on the system's latest screening (lib/services/obligation-catalogue.ts);
 * an entry is proposed when all of its conditions hold.
 */
export const CATALOGUE_CONDITIONS = [
  "eu_ai_act_not_ruled_out",
  "high_risk_indicated",
  "provider_not_ruled_out",
  "deployer_role",
  "provider_or_deployer",
  "annex_iii_area_5",
  "interacts_with_people",
  "generates_synthetic_content",
  "personal_data",
  "solely_automated_decisions",
  "consumer_credit",
  "us_credit_decisions",
  "us_colorado_consequential",
] as const;
export type CatalogueCondition = (typeof CATALOGUE_CONDITIONS)[number];

const catalogueEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  when: z.array(z.enum(CATALOGUE_CONDITIONS)).min(1),
  /** "organization": proposed for the organisation as a whole (organisation-level obligation). */
  scope: z.enum(["system", "organization"]),
  sourceId: z.string().min(1),
  provision: z.string().min(1).max(300),
  obligation: z.string().min(1).max(4000),
  actor: z.string().min(1).max(200),
  rationale: z.string().min(1).max(4000),
  suggestedControls: z.string().max(4000),
  suggestedEvidence: z.string().max(4000),
  /** The key date the deadline is tied to; for a high-risk entry, the Annex III date. */
  deadlineKey: z.string().nullable(),
  /** For a high-risk entry: the key date used when the screening's route is Annex I (Art. 6(1)). */
  deadlineKeyAnnexI: z.string().optional(),
  voluntary: z.boolean(),
  openQuestion: z.string().max(4000),
});
export type CatalogueEntry = z.infer<typeof catalogueEntrySchema>;

export const catalogueFileSchema = z
  .object({ version: z.string().min(1), note: z.string(), entries: z.array(catalogueEntrySchema).min(1) })
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const e of f.entries) {
      if (seen.has(e.id)) ctx.addIssue({ code: "custom", message: `duplicate catalogue entry ${e.id}` });
      seen.add(e.id);
      for (const k of [e.deadlineKey, e.deadlineKeyAnnexI]) if (k && !findKeyDate(k)) ctx.addIssue({ code: "custom", message: `catalogue entry ${e.id} names unknown key date ${k}` });
    }
  });

export const CATALOGUE_FILE = catalogueFileSchema.parse(catalogueFile);
export const CATALOGUE: readonly CatalogueEntry[] = CATALOGUE_FILE.entries;
export const CATALOGUE_VERSION = CATALOGUE_FILE.version;

export function findCatalogueEntry(id: string): CatalogueEntry | null {
  return CATALOGUE.find((e) => e.id === id) ?? null;
}
