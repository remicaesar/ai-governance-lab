/**
 * The reference developments file (data/seed/developments.json). Pure: no
 * database import, so the TIDE checker bundle and the corpus read it too.
 *
 * A development is pending (M13, docs/CORPUS.md "Freshness") while the
 * instrument it records is expected but has not happened yet: a watch-list
 * item. Its eventDate is then the next expected date and its source the
 * official source to watch. `affects` names the provisions the instrument is
 * expected to change or settle, as "<source id>" (the whole record) or
 * "<source id>#<reference>" (one canonical reference); a corpus chunk within
 * one of them, or containing one, is "basis may have changed" while the item
 * is pending when its `effect` is "basis" (an amendment, corrigendum or
 * delegated act changing or supplementing the instrument itself); when it is
 * "related" (a harmonised standard, guidance, a template, a code of practice,
 * implementing rules, a ratification, a compliance date: nothing that changes
 * the provision's text) the chunk only carries a related-development note.
 * Nothing about a development is ever verified automatically.
 */
import { z } from "zod";
import { DEVELOPMENT_EVENT_TYPES, VERIFICATION_STATUSES } from "@/lib/models/taxonomy";
import { parseProvisions } from "@/lib/sources/provisions";
import { partialDate } from "./common";

const SOURCE_ID = /^[a-z0-9][a-z0-9-]*$/;

/** What a pending development does to the provisions it affects: "basis" changes or supplements their text; "related" does not. */
export const DEVELOPMENT_EFFECTS = ["basis", "related"] as const;
export type DevelopmentEffect = (typeof DEVELOPMENT_EFFECTS)[number];

/** "<source id>" or "<source id>#<reference>", split. */
export function parseAffects(entry: string): { sourceId: string; reference: string | null } {
  const i = entry.indexOf("#");
  return i < 0 ? { sourceId: entry, reference: null } : { sourceId: entry.slice(0, i), reference: entry.slice(i + 1) };
}

/** Why an affects entry is malformed, or null when it is well formed (whether its record exists is checked by the seed loader). */
export function affectsProblem(entry: string): string | null {
  const { sourceId, reference } = parseAffects(entry);
  if (!SOURCE_ID.test(sourceId)) return `"${entry}" does not start with a source id`;
  if (reference === null) return null;
  const parsed = parseProvisions(reference);
  if (!parsed.structured || parsed.refs.length !== 1 || parsed.refs[0] !== reference) return `"${entry}" must name one provision in canonical form (for example "Art. 72(3)")`;
  return null;
}

export const affectsSchema = z
  .array(z.string().max(300))
  .max(50)
  .superRefine((list, ctx) => {
    for (const e of list) {
      const problem = affectsProblem(e);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }
  });

export const seedDevelopmentSchema = z.object({
  key: z.string(),
  rev: z.number().int().min(1).default(1),
  jurisdiction: z.string(),
  title: z.string(),
  eventType: z.enum(DEVELOPMENT_EVENT_TYPES),
  eventDate: partialDate,
  instrumentStatus: z.string(),
  sourceId: z.string(),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  /** A watch-list item: the instrument is expected, not yet adopted or published (eventDate is its next expected date). */
  pending: z.boolean().default(false),
  /** The provisions the pending instrument is expected to change or settle. */
  affects: affectsSchema.default([]),
  /** Whether the pending instrument changes the affected provisions' text ("basis") or only bears on them ("related"). */
  effect: z.enum(DEVELOPMENT_EFFECTS).default("basis"),
});

export const seedDevelopmentsFileSchema = z.object({ developments: z.array(seedDevelopmentSchema) });

export type SeedDevelopment = z.output<typeof seedDevelopmentSchema>;
