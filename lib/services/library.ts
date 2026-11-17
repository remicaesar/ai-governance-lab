import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, like, or, type SQL } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import {
  SOURCE_METADATA_FIELDS,
  sourceMetadataSchema,
  sourceRecordSchema,
  sourcesFileSchema,
  verificationUpdateSchema,
  type SourceMetadataInput,
  type SourceRecordInput,
  type VerificationUpdateInput,
} from "@/lib/validation/sources";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { listProvisionChecks, provisionRefs, replaceProvisionChecks, upsertProvisionChecks, type ProvisionCheckRow } from "./provisions";

export type SourceRow = typeof s.sources.$inferSelect;
export type VerificationRow = typeof s.sourceVerifications.$inferSelect;
export type ReferenceChangeRow = typeof s.referenceChanges.$inferSelect;
export type FieldChange = { field: string; from: unknown; to: unknown };

export type SourceFilter = {
  q?: string;
  type?: string;
  jurisdiction?: string;
  /** e.g. "US-CO"; matches only records of that sub-jurisdiction. */
  subJurisdiction?: string;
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
  if (f.subJurisdiction) conds.push(eq(s.sources.subJurisdiction, f.subJurisdiction.toUpperCase()));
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

/** Sub-jurisdiction codes in use, for the library filter. */
export function allSubJurisdictions(db: DB): string[] {
  const rows = db.selectDistinct({ v: s.sources.subJurisdiction }).from(s.sources).where(isNotNull(s.sources.subJurisdiction)).all();
  return rows.map((r) => r.v!).sort();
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

// ---------------------------------------------------------------- verification decisions and history

/**
 * Records a verification decision and appends it to the source's history.
 *
 * - scope "source": sets the record's status, note, verifier and date (the
 *   latest source-scope decision always drives the status); any provisions
 *   named get the same status.
 * - scope "provisions": records the decision for the named provisions only;
 *   the record's own status is unchanged.
 *
 * VERIFIED requires a note describing the check and a verifier (validation).
 * Returns the canonical provisions the decision was recorded for.
 */
export function recordVerification(db: DB, id: string, input: VerificationUpdateInput, today = new Date().toISOString().slice(0, 10)): { provisions: string[] } {
  const v = verificationUpdateSchema.parse(input);
  if (!getSource(db, id)) throw new Error("Unknown source.");
  const refs = v.provisions.trim() ? provisionRefs(v.provisions) : [];
  db.transaction((tx) => {
    const t = tx as unknown as DB;
    if (v.scope === "source") {
      t.update(s.sources)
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
    if (refs.length) {
      upsertProvisionChecks(
        t,
        id,
        refs.map((provision) => ({ provision, status: v.verificationStatus, note: v.verificationNotes, verifiedBy: v.verifiedBy || null, verifiedDate: today })),
      );
    }
    t.insert(s.sourceVerifications)
      .values({ sourceId: id, scope: v.scope, status: v.verificationStatus, note: v.verificationNotes, verifiedBy: v.verifiedBy || null, method: v.method, provisions: refs, verifiedDate: today })
      .run();
  });
  return { provisions: refs };
}

/** Manual whole-record verification decision by a named person (kept for existing callers). */
export function setVerification(
  db: DB,
  id: string,
  input: { verificationStatus: VerificationStatus; verificationNotes: string; verifiedBy: string },
  today = new Date().toISOString().slice(0, 10),
) {
  recordVerification(db, id, { ...input, scope: "source", method: "manual" }, today);
}

export function listVerificationHistory(db: DB, sourceId: string): VerificationRow[] {
  return db.select().from(s.sourceVerifications).where(eq(s.sourceVerifications.sourceId, sourceId)).orderBy(desc(s.sourceVerifications.id)).all();
}

// ---------------------------------------------------------------- record history (edits, reference updates, snapshots)

export function logReferenceChange(db: DB, entry: { entity: "source" | "development" | "comparison"; entityKey: string; action: string; changes: FieldChange[]; actor?: string; note?: string }) {
  db.insert(s.referenceChanges).values({ actor: "", note: "", ...entry }).run();
}

export function listReferenceChanges(db: DB, entity: string, entityKey: string): ReferenceChangeRow[] {
  return db
    .select()
    .from(s.referenceChanges)
    .where(and(eq(s.referenceChanges.entity, entity), eq(s.referenceChanges.entityKey, entityKey)))
    .orderBy(desc(s.referenceChanges.id))
    .all();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Edits a record's descriptive metadata and records what changed. Never
 * touches the verification status, note or verifier. Returns the changes
 * (empty when nothing differed, in which case nothing is written).
 */
export function updateSourceMetadata(db: DB, id: string, input: SourceMetadataInput, actor = "owner"): FieldChange[] {
  const before = getSource(db, id);
  if (!before) throw new Error("Unknown source.");
  const v = sourceMetadataSchema.parse(input);
  const changes: FieldChange[] = SOURCE_METADATA_FIELDS.filter((f) => !same(before[f], v[f])).map((f) => ({ field: f, from: before[f], to: v[f] }));
  if (!changes.length) return changes;
  db.transaction((tx) => {
    const t = tx as unknown as DB;
    t.update(s.sources)
      .set({ ...v, updatedAt: new Date().toISOString() })
      .where(eq(s.sources.id, id))
      .run();
    logReferenceChange(t, { entity: "source", entityKey: id, action: "edit", changes, actor, note: "Metadata edited in the library; verification status unchanged." });
  });
  return changes;
}

// ---------------------------------------------------------------- managed state (reference updates and matter snapshots)

/** Fields a reference-data update or a matter snapshot carries. Notes and annotations stay local. */
export const SOURCE_STATE_FIELDS = [
  "title",
  "authority",
  "jurisdiction",
  "subJurisdiction",
  "sourceType",
  "legalStatus",
  "publicationDate",
  "effectiveDate",
  "url",
  "subjects",
  "provisions",
  "reviewIntervalMonths",
  "verificationStatus",
  "verificationNotes",
  "verifiedBy",
  "lastVerifiedDate",
] as const;
export type SourceStateField = (typeof SOURCE_STATE_FIELDS)[number];

export type ProvisionCheckState = Pick<ProvisionCheckRow, "provision" | "status" | "note" | "verifiedBy" | "verifiedDate">;
export type SourceState = Pick<SourceRow, SourceStateField> & { provisionChecks: ProvisionCheckState[] };

const checkKey = (p: string) => p.toLowerCase();
const sortChecks = (rows: ProvisionCheckState[]) => [...rows].sort((a, b) => checkKey(a.provision).localeCompare(checkKey(b.provision)));

export function sourceState(db: DB, row: SourceRow): SourceState {
  const state = Object.fromEntries(SOURCE_STATE_FIELDS.map((f) => [f, row[f]])) as Pick<SourceRow, SourceStateField>;
  const provisionChecks = sortChecks(listProvisionChecks(db, row.id).map(({ provision, status, note, verifiedBy, verifiedDate }) => ({ provision, status, note, verifiedBy, verifiedDate })));
  return { ...state, provisionChecks };
}

export function stateHash(state: unknown): string {
  return createHash("sha256").update(JSON.stringify(state)).digest("hex");
}

export function describeCheck(c: ProvisionCheckState | undefined): string | null {
  if (!c) return null;
  return [c.status, c.verifiedDate, c.verifiedBy].filter(Boolean).join(", ") + (c.note ? ` — ${c.note}` : "");
}

/**
 * Field-by-field differences from `current` to `incoming`. Provision checks are
 * compared per provision ("provision Art. 14"); a check missing from
 * `incoming` is listed only when `includeRemovals` is set.
 */
export function diffSourceState(current: SourceState, incoming: SourceState, opts: { includeRemovals?: boolean } = {}): FieldChange[] {
  const out: FieldChange[] = SOURCE_STATE_FIELDS.filter((f) => !same(current[f], incoming[f])).map((f) => ({ field: f, from: current[f], to: incoming[f] }));
  const cur = new Map(current.provisionChecks.map((c) => [checkKey(c.provision), c]));
  const inc = new Map(incoming.provisionChecks.map((c) => [checkKey(c.provision), c]));
  for (const [k, c] of inc) {
    const before = describeCheck(cur.get(k));
    const after = describeCheck(c);
    if (before !== after) out.push({ field: `provision ${c.provision}`, from: before, to: after });
  }
  if (opts.includeRemovals) for (const [k, c] of cur) if (!inc.has(k)) out.push({ field: `provision ${c.provision}`, from: describeCheck(c), to: null });
  return out;
}

/** True when two states differ in the verification decision itself (status, note, verifier or date). */
export function verificationChanged(a: SourceState, b: SourceState): boolean {
  return (["verificationStatus", "verificationNotes", "verifiedBy", "lastVerifiedDate"] as const).some((f) => !same(a[f], b[f]));
}

/**
 * Writes a state onto an existing record. Provision checks are merged (named
 * checks are inserted or updated, others kept) unless `replaceChecks` is set,
 * which makes the record's checks exactly the given set.
 */
export function writeSourceState(db: DB, id: string, state: SourceState, opts: { replaceChecks?: boolean; provenance?: string } = {}) {
  const fields = Object.fromEntries(SOURCE_STATE_FIELDS.map((f) => [f, state[f]])) as Pick<SourceRow, SourceStateField>;
  db.update(s.sources)
    .set({ ...fields, ...(opts.provenance !== undefined ? { provenance: opts.provenance } : {}), updatedAt: new Date().toISOString() })
    .where(eq(s.sources.id, id))
    .run();
  if (opts.replaceChecks) replaceProvisionChecks(db, id, state.provisionChecks.map((c) => ({ ...c, excerptHash: null })));
  else upsertProvisionChecks(db, id, state.provisionChecks.map((c) => ({ ...c, status: c.status as VerificationStatus })));
}

// ---------------------------------------------------------------- matter snapshots of library sources

/**
 * Copies a study-library record into another database (a matter file) the
 * first time the matter cites or annotates it, with its provision checks, so
 * the matter is complete on its own. Returns the row now present, or null when
 * the library does not hold it.
 */
export function copySourceSnapshot(db: DB, library: DB, sourceId: string): SourceRow | null {
  const src = getSource(library, sourceId);
  if (!src) return null;
  const today = new Date().toISOString().slice(0, 10);
  const checks = listProvisionChecks(library, sourceId);
  let row: SourceRow | null = null;
  db.transaction((tx) => {
    const t = tx as unknown as DB;
    row = t
      .insert(s.sources)
      .values({
        ...src,
        seedRev: null,
        seedHash: null,
        origin: "library-snapshot",
        provenance: `Copied from the study library on ${today}; verification status at copy time: ${src.verificationStatus}. ${src.provenance}`.trim(),
      })
      .returning()
      .get();
    replaceProvisionChecks(t, sourceId, checks.map(({ provision, status, note, verifiedBy, verifiedDate, excerptHash }) => ({ provision, status, note, verifiedBy, verifiedDate, excerptHash })));
  });
  return row;
}

export type SnapshotDrift = { sourceId: string; title: string; changes: FieldChange[] };

/** Records held in a matter file whose snapshot no longer matches the study library. */
export function snapshotDrift(matterDb: DB, library: DB, sourceIds?: string[]): SnapshotDrift[] {
  const want = sourceIds ? new Set(sourceIds) : null;
  const out: SnapshotDrift[] = [];
  for (const row of listSources(matterDb)) {
    if (want && !want.has(row.id)) continue;
    const lib = getSource(library, row.id);
    if (!lib) continue;
    const changes = diffSourceState(sourceState(matterDb, row), sourceState(library, lib), { includeRemovals: true });
    if (changes.length) out.push({ sourceId: row.id, title: row.title, changes });
  }
  return out;
}

/**
 * Brings a matter's copy of a source up to date with the study library and
 * records what changed in the matter's own history. Notes and annotations
 * held in the matter are kept.
 */
export function refreshSnapshot(matterDb: DB, library: DB, sourceId: string, actor = "owner", today = new Date().toISOString().slice(0, 10)): FieldChange[] {
  const mine = getSource(matterDb, sourceId);
  const lib = getSource(library, sourceId);
  if (!mine) throw new Error("This matter holds no copy of that source.");
  if (!lib) throw new Error("The study library no longer holds that source.");
  const incoming = sourceState(library, lib);
  const changes = diffSourceState(sourceState(matterDb, mine), incoming, { includeRemovals: true });
  if (!changes.length) return changes;
  matterDb.transaction((tx) => {
    const t = tx as unknown as DB;
    writeSourceState(t, sourceId, incoming, {
      replaceChecks: true,
      provenance: `Copied from the study library; snapshot refreshed on ${today}; verification status at refresh: ${lib.verificationStatus}. ${lib.provenance}`.trim(),
    });
    logReferenceChange(t, { entity: "source", entityKey: sourceId, action: "snapshot_refresh", changes, actor, note: `Snapshot refreshed from the study library on ${today}.` });
  });
  return changes;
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
