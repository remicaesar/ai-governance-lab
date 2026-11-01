import { and, desc, eq, like, or, type SQL } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { sourceRecordSchema, sourcesFileSchema, verificationUpdateSchema, type SourceRecordInput } from "@/lib/validation/sources";
import type { VerificationStatus } from "@/lib/models/taxonomy";

export type SourceRow = typeof s.sources.$inferSelect;

export type SourceFilter = {
  q?: string;
  type?: string;
  jurisdiction?: string;
  status?: string;
  subject?: string;
};

export function listSources(db: DB, f: SourceFilter = {}): SourceRow[] {
  const conds: SQL[] = [];
  if (f.q) {
    const pat = `%${f.q.replace(/[%_]/g, "")}%`;
    conds.push(or(like(s.sources.title, pat), like(s.sources.authority, pat), like(s.sources.notes, pat), like(s.sources.id, pat))!);
  }
  if (f.type) conds.push(eq(s.sources.sourceType, f.type));
  if (f.jurisdiction) conds.push(eq(s.sources.jurisdiction, f.jurisdiction));
  if (f.status) conds.push(eq(s.sources.verificationStatus, f.status));
  if (f.subject) conds.push(like(s.sources.subjects, `%"${f.subject.replace(/[%_"]/g, "")}"%`));
  const q = db.select().from(s.sources);
  return (conds.length ? q.where(and(...conds)) : q).orderBy(s.sources.jurisdiction, s.sources.title).all();
}

export function getSource(db: DB, id: string): SourceRow | null {
  return db.select().from(s.sources).where(eq(s.sources.id, id)).get() ?? null;
}

export function getSourcesByIds(db: DB, ids: string[]): Map<string, SourceRow> {
  const all = db.select().from(s.sources).all();
  const want = new Set(ids);
  return new Map(all.filter((r) => want.has(r.id)).map((r) => [r.id, r]));
}

export function allSubjects(db: DB): string[] {
  const set = new Set<string>();
  for (const r of db.select({ subjects: s.sources.subjects }).from(s.sources).all()) for (const t of r.subjects) set.add(t);
  return [...set].sort();
}

/** Adds a user source. New records always start UNVERIFIED. */
export function createSource(db: DB, input: SourceRecordInput) {
  const parsed = sourceRecordSchema.parse({ ...input, verificationStatus: "UNVERIFIED", verificationNotes: "" });
  if (getSource(db, parsed.id)) throw new Error(`A source with id "${parsed.id}" already exists.`);
  db.insert(s.sources).values({ ...parsed, origin: "user", provenance: "Added manually in the library" }).run();
  return parsed.id;
}

export function updateSourceNotes(db: DB, id: string, notes: string) {
  db.update(s.sources).set({ notes, updatedAt: new Date().toISOString() }).where(eq(s.sources.id, id)).run();
}

/** Manual verification decision by a named person. VERIFIED requires a note describing what was checked. */
export function setVerification(
  db: DB,
  id: string,
  input: { verificationStatus: VerificationStatus; verificationNotes: string; verifiedBy: string },
  today = new Date().toISOString().slice(0, 10),
) {
  const v = verificationUpdateSchema.parse(input);
  db.update(s.sources)
    .set({
      verificationStatus: v.verificationStatus,
      verificationNotes: v.verificationNotes,
      verifiedBy: v.verifiedBy || null,
      lastVerifiedDate: v.verificationStatus === "UNVERIFIED" ? null : today,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(s.sources.id, id))
    .run();
}

// ---------------------------------------------------------------- outdated warnings

export type StalenessWarning = { kind: "never_verified" | "review_overdue" | "requires_update"; message: string };

function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Warnings derived only from recorded metadata — no network checks are implied. */
export function stalenessWarnings(row: Pick<SourceRow, "verificationStatus" | "lastVerifiedDate" | "reviewIntervalMonths">, today = new Date().toISOString().slice(0, 10)): StalenessWarning[] {
  const out: StalenessWarning[] = [];
  if (row.verificationStatus === "REQUIRES_UPDATE") out.push({ kind: "requires_update", message: "Marked as requiring update: evidence indicates it may be superseded or outdated." });
  if (!row.lastVerifiedDate) {
    if (row.verificationStatus !== "UNVERIFIED") out.push({ kind: "never_verified", message: "No verification date recorded." });
  } else {
    const due = addMonths(row.lastVerifiedDate, row.reviewIntervalMonths);
    if (due <= today) out.push({ kind: "review_overdue", message: `Re-verification was due on ${due} (interval ${row.reviewIntervalMonths} months from ${row.lastVerifiedDate}).` });
  }
  return out;
}

// ---------------------------------------------------------------- annotations & citations

export function listAnnotations(db: DB, sourceId: string) {
  return db.select().from(s.sourceAnnotations).where(eq(s.sourceAnnotations.sourceId, sourceId)).orderBy(desc(s.sourceAnnotations.id)).all();
}

export function addAnnotation(db: DB, sourceId: string, locator: string, body: string) {
  if (!body.trim()) throw new Error("Annotation text is required.");
  db.insert(s.sourceAnnotations).values({ sourceId, locator, body }).run();
}

export function listCitations(db: DB, sourceId?: string) {
  const q = db.select().from(s.citationRecords);
  return (sourceId ? q.where(eq(s.citationRecords.sourceId, sourceId)) : q).orderBy(desc(s.citationRecords.id)).all();
}

export function addCitation(db: DB, input: { sourceId: string; pinpoint: string; contextType: string; contextId: string; note: string }) {
  if (!getSource(db, input.sourceId)) throw new Error("Unknown source.");
  db.insert(s.citationRecords).values(input).run();
}

// ---------------------------------------------------------------- import / export

export function exportSources(db: DB) {
  return {
    format: "ai-governance-lab/sources@1",
    exportedAt: new Date().toISOString(),
    sources: db.select().from(s.sources).orderBy(s.sources.id).all(),
  };
}

export const MAX_IMPORT_BYTES = 1_000_000;

/**
 * Imports source records from a JSON document produced by exportSources (or
 * the seed format). Imported records are ALWAYS stored as UNVERIFIED with the
 * original status recorded in the provenance note: an import is not a
 * verification. Existing ids are skipped, never overwritten.
 */
export function importSources(db: DB, jsonText: string, fileLabel: string) {
  if (Buffer.byteLength(jsonText, "utf8") > MAX_IMPORT_BYTES) throw new Error("Import file exceeds the 1 MB limit.");
  let data: unknown;
  try {
    data = JSON.parse(jsonText);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const raw = (data as { sources?: unknown[] })?.sources;
  if (!Array.isArray(raw)) throw new Error('Expected an object with a "sources" array.');
  const parsed = sourcesFileSchema.parse({
    sources: raw.map((r) => {
      const o = r as Record<string, unknown>;
      return {
        ...o,
        subjects: Array.isArray(o.subjects) ? o.subjects : [],
        provisions: Array.isArray(o.provisions) ? o.provisions : [],
      };
    }),
  });
  let imported = 0;
  let skipped = 0;
  db.transaction((tx) => {
    for (const src of parsed.sources) {
      const res = tx
        .insert(s.sources)
        .values({
          ...src,
          verificationStatus: "UNVERIFIED",
          verificationNotes: "",
          lastVerifiedDate: null,
          verifiedBy: null,
          origin: "import",
          provenance: `Imported from ${fileLabel} on ${new Date().toISOString().slice(0, 10)}; status in file: ${src.verificationStatus}. Re-verify before relying on it.`,
        })
        .onConflictDoNothing()
        .run();
      if (res.changes > 0) imported++;
      else skipped++;
    }
  });
  return { imported, skipped };
}
