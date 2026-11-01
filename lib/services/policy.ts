import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { COMPARISON_DIMENSIONS, DEVELOPMENT_EVENT_TYPES, NATURES } from "@/lib/models/taxonomy";
import { optionalUrl, partialDate } from "@/lib/validation/common";

export function listComparisonEntries(db: DB) {
  return db.select().from(s.comparisonEntries).orderBy(s.comparisonEntries.jurisdiction, s.comparisonEntries.dimension).all();
}

export const comparisonInputSchema = z.object({
  jurisdiction: z.string().trim().min(2).max(10),
  dimension: z.enum(COMPARISON_DIMENSIONS),
  summary: z.string().trim().min(10).max(4000),
  nature: z.enum(NATURES),
  sourceIds: z.array(z.string()).min(1, "Link at least one source record."),
});

/** Adds a user comparison entry. Always UNVERIFIED until the user verifies its sources and edits the status. */
export function addComparisonEntry(db: DB, input: z.input<typeof comparisonInputSchema>) {
  const v = comparisonInputSchema.parse(input);
  for (const id of v.sourceIds) if (!db.select().from(s.sources).where(eq(s.sources.id, id)).get()) throw new Error(`Unknown source: ${id}`);
  const id = `user-${v.jurisdiction.toLowerCase()}-${v.dimension}-${Date.now()}`;
  db.insert(s.comparisonEntries)
    .values({ id, ...v, asOf: new Date().toISOString().slice(0, 10), verificationStatus: "UNVERIFIED", origin: "user" })
    .run();
  return id;
}

export function listDevelopments(db: DB, opts: { order?: "asc" | "desc"; jurisdiction?: string } = {}) {
  const q = db.select().from(s.regulatoryDevelopments);
  const filtered = opts.jurisdiction ? q.where(eq(s.regulatoryDevelopments.jurisdiction, opts.jurisdiction)) : q;
  return filtered.orderBy(opts.order === "desc" ? desc(s.regulatoryDevelopments.eventDate) : asc(s.regulatoryDevelopments.eventDate)).all();
}

export const developmentInputSchema = z
  .object({
    jurisdiction: z.string().trim().min(2).max(10),
    title: z.string().trim().min(3).max(300),
    eventType: z.enum(DEVELOPMENT_EVENT_TYPES),
    eventDate: partialDate,
    instrumentStatus: z.string().trim().max(300).default(""),
    summary: z.string().trim().max(4000).default(""),
    sourceId: z.string().trim().max(120).transform((v) => v || null),
    url: optionalUrl,
    stakeholders: z.string().max(4000).default(""),
    impactNotes: z.string().max(4000).default(""),
  })
  .refine((v) => v.sourceId || v.url, { message: "Provide a library source or an official URL.", path: ["url"] });

/**
 * Manual "add regulatory development" workflow. Entries are stored as
 * UNVERIFIED with origin "user"; nothing is fetched or monitored automatically.
 */
export function addDevelopment(db: DB, input: z.input<typeof developmentInputSchema>) {
  const v = developmentInputSchema.parse(input);
  if (v.sourceId && !db.select().from(s.sources).where(eq(s.sources.id, v.sourceId)).get()) throw new Error("Unknown source id.");
  return db.insert(s.regulatoryDevelopments).values({ ...v, verificationStatus: "UNVERIFIED", origin: "user" }).returning().get();
}
