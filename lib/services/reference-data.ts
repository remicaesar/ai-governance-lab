/**
 * Versioned reference data: library sources, regulatory developments and
 * comparison entries shipped in data/seed and data/jurisdictions.
 *
 * Every seed record carries a revision (`rev`). The database stores, per
 * record, the revision last applied (`seed_rev`) and a hash of the
 * seed-managed fields right after it was applied (`seed_hash`). On start:
 *
 * - a missing record is inserted;
 * - when the seed has a newer revision and the stored managed fields still
 *   match the hash (nobody edited them locally), the update is applied and
 *   recorded in the record's history ("reference update rev N");
 * - when the record was edited locally, nothing is overwritten: the update is
 *   listed as "newer reference version available" with a field diff until the
 *   user accepts it.
 *
 * A source revision whose `legalStatus` differs from the revision last applied
 * (stored as seed_legal_status / seed_verification_status), while both are
 * VERIFIED, is refused, automatically and on acceptance; local edits never
 * count as the revision's change: a
 * verification covers only what it checked, so a new legal-status statement
 * passes only with a non-VERIFIED status (REQUIRES_UPDATE) in the same
 * revision; a re-verification that keeps VERIFIED does not unblock it.
 *
 * Records seeded before revisions were tracked (seed_rev null) are compared
 * with the current seed on the fields the old app could hold: if they match,
 * the current revision is applied; otherwise they count as locally edited.
 *
 * Only records whose origin is "seed" are ever updated. Notes, annotations,
 * citations and user records are never touched. Matter files are never seeded;
 * their copies of library sources are refreshed explicitly (library.ts).
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import sourcesFile from "@/data/seed/sources.json";
import developmentsFile from "@/data/seed/developments.json";
import comparisonFile from "@/data/jurisdictions/comparison.json";
import { COMPARISON_DIMENSIONS, NATURES, VERIFICATION_STATUSES, type VerificationStatus } from "@/lib/models/taxonomy";
import { parseProvisions } from "@/lib/sources/provisions";
import { parseAffects, seedDevelopmentsFileSchema, type SeedDevelopment } from "@/lib/validation/developments";
import { seedSourcesFileSchema, type SeedSourceRecord, type SeedSourcesFile } from "@/lib/validation/sources";
import {
  diffSourceState,
  getSource,
  logReferenceChange,
  sourceState,
  stateHash,
  verificationChanged,
  writeSourceState,
  type FieldChange,
  type ProvisionCheckState,
  type SourceRow,
  type SourceState,
} from "./library";

// ---------------------------------------------------------------- seed files

const comparisonSchema = z.object({
  asOf: z.string(),
  entries: z.array(
    z.object({
      id: z.string(),
      rev: z.number().int().min(1).default(1),
      jurisdiction: z.string(),
      dimension: z.enum(COMPARISON_DIMENSIONS),
      summary: z.string(),
      nature: z.enum(NATURES),
      sourceIds: z.array(z.string()),
      verificationStatus: z.enum(VERIFICATION_STATUSES),
    }),
  ),
});

export type { SeedDevelopment };
export type SeedComparison = z.output<typeof comparisonSchema>["entries"][number] & { asOf: string };

export type ReferenceSeed = {
  /** Identifies the content of all three files; stored in meta.seed_version once applied. */
  version: string;
  run: SeedSourcesFile["verificationRun"];
  sources: SeedSourceRecord[];
  developments: SeedDevelopment[];
  comparison: SeedComparison[];
};

export function buildReferenceSeed(raw: { sources: unknown; developments: unknown; comparison: unknown }): ReferenceSeed {
  const src = seedSourcesFileSchema.parse(raw.sources);
  const dev = seedDevelopmentsFileSchema.parse(raw.developments).developments;
  const cmp = comparisonSchema.parse(raw.comparison);
  const comparison = cmp.entries.map((e) => ({ ...e, asOf: cmp.asOf }));
  const sourceIds = new Set(src.sources.map((x) => x.id));
  for (const e of comparison) {
    const unknown = e.sourceIds.filter((id) => !sourceIds.has(id));
    if (unknown.length) throw new Error(`comparison entry ${e.id} references unknown sources: ${unknown.join(", ")}`);
  }
  for (const d of dev) {
    if (!sourceIds.has(d.sourceId)) throw new Error(`development ${d.key} references unknown source ${d.sourceId}`);
    for (const a of d.affects) if (!sourceIds.has(parseAffects(a).sourceId)) throw new Error(`development ${d.key} affects unknown source ${parseAffects(a).sourceId}`);
  }
  const revs = JSON.stringify([src.sources.map((x) => [x.id, x.rev]), dev.map((x) => [x.key, x.rev]), comparison.map((x) => [x.id, x.rev])]);
  const version = `${src.seedVersion ?? 1}.${stateHash(revs).slice(0, 12)}`;
  return { version, run: src.verificationRun, sources: src.sources, developments: dev, comparison };
}

let cached: ReferenceSeed | null = null;

/** The reference data shipped with this version of the app. */
export function loadReferenceSeed(): ReferenceSeed {
  cached ??= buildReferenceSeed({ sources: sourcesFile, developments: developmentsFile, comparison: comparisonFile });
  return cached;
}

// ---------------------------------------------------------------- what a seed record says

/** The provision checks a seed record declares, expanded to canonical references (later entries win). */
export function seedProvisionChecks(rec: SeedSourceRecord, run: ReferenceSeed["run"]): ProvisionCheckState[] {
  const out = new Map<string, ProvisionCheckState>();
  for (const entry of rec.verifiedProvisions) {
    const e: { provision: string; status: VerificationStatus; note: string; verifiedBy?: string; date?: string } = typeof entry === "string" ? { provision: entry, status: "VERIFIED", note: "" } : entry;
    const verifiedBy = e.verifiedBy ?? rec.verification?.verifier ?? run.verifier;
    const verifiedDate = e.date ?? rec.verification?.date ?? run.date;
    for (const ref of parseProvisions(e.provision).refs) out.set(ref.toLowerCase(), { provision: ref, status: e.status, note: e.note, verifiedBy, verifiedDate });
  }
  return [...out.values()].sort((a, b) => a.provision.toLowerCase().localeCompare(b.provision.toLowerCase()));
}

export function seedSourceState(rec: SeedSourceRecord, run: ReferenceSeed["run"]): SourceState {
  const unverified = rec.verificationStatus === "UNVERIFIED";
  return {
    title: rec.title,
    authority: rec.authority,
    jurisdiction: rec.jurisdiction,
    subJurisdiction: rec.subJurisdiction,
    sourceType: rec.sourceType,
    legalStatus: rec.legalStatus,
    publicationDate: rec.publicationDate,
    effectiveDate: rec.effectiveDate,
    url: rec.url,
    subjects: rec.subjects,
    provisions: rec.provisions,
    reviewIntervalMonths: rec.reviewIntervalMonths,
    verificationStatus: rec.verificationStatus,
    verificationNotes: rec.verificationNotes,
    verifiedBy: unverified ? null : (rec.verification?.verifier ?? run.verifier),
    lastVerifiedDate: unverified ? null : (rec.verification?.date ?? run.date),
    provisionChecks: seedProvisionChecks(rec, run),
  };
}

/** Fields an app version without revisions could hold; used to decide whether such a record was edited. */
const LEGACY_SOURCE_FIELDS = ["title", "authority", "jurisdiction", "sourceType", "legalStatus", "publicationDate", "effectiveDate", "url", "subjects", "provisions", "reviewIntervalMonths", "verificationStatus", "verificationNotes", "verifiedBy", "lastVerifiedDate"] as const;

/** Stored as seed_hash when a record was edited before revisions were tracked: it never matches a real hash. */
export const LOCAL_EDIT_MARK = "edited-before-revisions";

// ---------------------------------------------------------------- one adapter per kind of reference record

type Entity = "source" | "development" | "comparison";
type Meta = { origin: string; seedRev: number | null; seedHash: string | null };

type Adapter<Rec, Row extends Meta, State> = {
  entity: Entity;
  key(rec: Rec): string;
  label(rec: Rec): string;
  rev(rec: Rec): number;
  find(db: DB, key: string): Row | undefined;
  state(db: DB, row: Row): State;
  incoming(rec: Rec, seed: ReferenceSeed): State;
  /** Fields compared for a record seeded before revisions were tracked. */
  legacyView(state: State): unknown;
  diff(current: State, incoming: State): FieldChange[];
  /** Why this update may not be applied over the current state, if it may not. */
  refusal?(row: Row, current: State, incoming: State): string | null;
  insert(db: DB, rec: Rec, state: State, seed: ReferenceSeed): void;
  write(db: DB, row: Row, rec: Rec, state: State, seed: ReferenceSeed): void;
  /** Records the revision applied and the state it left (null: a local edit made before revisions were tracked). */
  setMeta(db: DB, key: string, rev: number, applied: State | null): void;
};

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function genericDiff<T extends Record<string, unknown>>(current: T, incoming: T): FieldChange[] {
  return Object.keys(incoming)
    .filter((k) => !sameJson(current[k], incoming[k]))
    .map((k) => ({ field: k, from: current[k], to: incoming[k] }));
}

function appendSeedVerification(db: DB, rec: SeedSourceRecord, state: SourceState, seed: ReferenceSeed) {
  if (state.verificationStatus === "UNVERIFIED" && !state.verifiedBy) return;
  db.insert(s.sourceVerifications)
    .values({
      sourceId: rec.id,
      scope: "source",
      status: state.verificationStatus,
      note: state.verificationNotes,
      verifiedBy: state.verifiedBy,
      method: rec.verification?.method ?? "build-session",
      provisions: state.provisionChecks.filter((c) => c.status === "VERIFIED").map((c) => c.provision),
      verifiedDate: state.lastVerifiedDate ?? seed.run.date,
    })
    .run();
}

const metaHash = (applied: unknown) => (applied === null ? LOCAL_EDIT_MARK : stateHash(applied));

/**
 * A seed revision may not change the legal status of a record that stays VERIFIED: its verification never covered the new
 * statement. Compared with the revision last applied, never with local edits; when that revision's state is not recorded,
 * an untouched record's current state stands for it, and an edited one is left to the owner's decision.
 */
export function verifiedLegalStatusRefusal(row: SourceRow, current: SourceState, incoming: SourceState): string | null {
  const prior = row.seedVerificationStatus !== null ? { legalStatus: row.seedLegalStatus, verificationStatus: row.seedVerificationStatus } : stateHash(current) === row.seedHash ? current : null;
  if (!prior || prior.verificationStatus !== "VERIFIED" || incoming.verificationStatus !== "VERIFIED" || sameJson(prior.legalStatus, incoming.legalStatus)) return null;
  return "This reference version changes the legal status of a record that stays VERIFIED, which its verification does not cover; it can be applied only with a revision that also sets a non-VERIFIED status (REQUIRES_UPDATE); a re-verification that keeps VERIFIED does not unblock it.";
}

const sourceAdapter: Adapter<SeedSourceRecord, SourceRow, SourceState> = {
  entity: "source",
  key: (r) => r.id,
  label: (r) => r.title,
  rev: (r) => r.rev,
  find: (db, key) => getSource(db, key) ?? undefined,
  state: (db, row) => sourceState(db, row),
  incoming: (rec, seed) => seedSourceState(rec, seed.run),
  legacyView: (st) => LEGACY_SOURCE_FIELDS.map((f) => st[f]),
  diff: (a, b) => diffSourceState(a, b, { includeRemovals: true }),
  refusal: verifiedLegalStatusRefusal,
  insert(db, rec, st, seed) {
    const { provisionChecks, ...fields } = st;
    db.insert(s.sources)
      .values({ id: rec.id, ...fields, ...seedRecipeFields(rec), localFile: rec.localFile, notes: rec.notes, origin: "seed", provenance: "data/seed/sources.json" })
      .run();
    for (const c of provisionChecks) db.insert(s.sourceProvisions).values({ sourceId: rec.id, ...c }).run();
    appendSeedVerification(db, rec, st, seed);
  },
  write(db, row, rec, st, seed) {
    const before = sourceState(db, row);
    writeSourceState(db, row.id, st, { replaceChecks: true });
    if (verificationChanged(before, st)) appendSeedVerification(db, rec, st, seed);
  },
  setMeta: (db, key, rev, applied) =>
    void db
      .update(s.sources)
      .set({ seedRev: rev, seedHash: metaHash(applied), seedLegalStatus: applied?.legalStatus ?? null, seedVerificationStatus: applied?.verificationStatus ?? null })
      .where(eq(s.sources.id, key))
      .run(),
};

type DevRow = typeof s.regulatoryDevelopments.$inferSelect;
type DevFields = Pick<DevRow, "jurisdiction" | "title" | "eventType" | "eventDate" | "instrumentStatus" | "sourceId" | "verificationStatus">;
/**
 * The seed-managed fields of a development. The watch-list fields (M13) are
 * present only when set (pending, or naming what it affects; the effect only
 * when it is not the default "basis"), so a record that is not on the watch
 * list hashes exactly as it did before they existed and never counts as
 * edited locally.
 */
type DevEffect = DevRow["effect"];
type DevState = DevFields & { pending?: boolean; affects?: string[]; effect?: DevEffect };
const devState = (r: DevFields & { pending?: boolean | null; affects?: string[] | null; effect?: DevEffect | null }): DevState => {
  const st: DevState = {
    jurisdiction: r.jurisdiction,
    title: r.title,
    eventType: r.eventType,
    eventDate: r.eventDate,
    instrumentStatus: r.instrumentStatus,
    sourceId: r.sourceId,
    verificationStatus: r.verificationStatus,
  };
  if (r.pending || r.affects?.length) Object.assign(st, { pending: Boolean(r.pending), affects: r.affects ?? [] });
  if (r.effect === "related") st.effect = "related";
  return st;
};
/** Every column the state stands for, the watch-list fields filled in: what is written and compared. */
const devColumns = (st: DevState) => ({ ...st, pending: st.pending ?? false, affects: st.affects ?? [], effect: st.effect ?? "basis" });

/** The hash stored as a seeded development's seed_hash (exported for the tests of the watch-list fields). */
export const stateHashOfDevelopment = (row: DevFields & { pending?: boolean | null; affects?: string[] | null; effect?: DevEffect | null }) => stateHash(devState(row));

const developmentAdapter: Adapter<SeedDevelopment, DevRow, DevState> = {
  entity: "development",
  key: (r) => r.key,
  label: (r) => r.title,
  rev: (r) => r.rev,
  find: (db, key) => db.select().from(s.regulatoryDevelopments).where(eq(s.regulatoryDevelopments.seedKey, key)).get(),
  state: (_db, row) => devState(row),
  incoming: (rec) => devState(rec),
  legacyView: (st) => st,
  diff: (a, b) => genericDiff(devColumns(a), devColumns(b)),
  insert: (db, rec, st) => void db.insert(s.regulatoryDevelopments).values({ ...devColumns(st), origin: "seed", seedKey: rec.key }).run(),
  write: (db, row, _rec, st) => void db.update(s.regulatoryDevelopments).set(devColumns(st)).where(eq(s.regulatoryDevelopments.id, row.id)).run(),
  setMeta: (db, key, rev, applied) => void db.update(s.regulatoryDevelopments).set({ seedRev: rev, seedHash: metaHash(applied) }).where(eq(s.regulatoryDevelopments.seedKey, key)).run(),
};

type CmpRow = typeof s.comparisonEntries.$inferSelect;
type CmpState = Pick<CmpRow, "jurisdiction" | "dimension" | "summary" | "nature" | "sourceIds" | "asOf" | "verificationStatus">;
const cmpState = (r: CmpState): CmpState => ({
  jurisdiction: r.jurisdiction,
  dimension: r.dimension,
  summary: r.summary,
  nature: r.nature,
  sourceIds: r.sourceIds,
  asOf: r.asOf,
  verificationStatus: r.verificationStatus,
});

const comparisonAdapter: Adapter<SeedComparison, CmpRow, CmpState> = {
  entity: "comparison",
  key: (r) => r.id,
  label: (r) => `${r.jurisdiction} · ${r.dimension}`,
  rev: (r) => r.rev,
  find: (db, key) => db.select().from(s.comparisonEntries).where(eq(s.comparisonEntries.id, key)).get(),
  state: (_db, row) => cmpState(row),
  incoming: (rec) => cmpState(rec),
  legacyView: (st) => st,
  diff: (a, b) => genericDiff(a, b),
  insert: (db, rec, st) => void db.insert(s.comparisonEntries).values({ id: rec.id, ...st, origin: "seed" }).run(),
  write: (db, row, _rec, st) => void db.update(s.comparisonEntries).set(st).where(eq(s.comparisonEntries.id, row.id)).run(),
  setMeta: (db, key, rev, applied) => void db.update(s.comparisonEntries).set({ seedRev: rev, seedHash: metaHash(applied) }).where(eq(s.comparisonEntries.id, key)).run(),
};

// ---------------------------------------------------------------- fetch recipes

/** The recipe columns a seed record declares (all null when it declares none). */
function seedRecipeFields(rec: SeedSourceRecord) {
  return rec.fetch
    ? { fetchRecipe: rec.fetch.recipe, fetchTarget: rec.fetch.target, licenceClass: rec.fetch.licence, fetchRecipeOrigin: "seed" }
    : { fetchRecipe: null, fetchTarget: null, licenceClass: null, fetchRecipeOrigin: "default" };
}

/**
 * Keeps the fetch recipe of every seed record in step with the seed, unless
 * the user set it in the app (fetchRecipeOrigin "user"). Recipes sit outside
 * the revision hash on purpose: a recipe says how to read a source, not what
 * it says, so changing one neither needs a revision nor makes the record
 * count as edited. A change to an existing recipe is noted in the record's
 * history. Returns the number of records changed.
 */
export function applySeedRecipes(db: DB, seed: ReferenceSeed): number {
  let changed = 0;
  for (const rec of seed.sources) {
    const row = getSource(db, rec.id);
    if (!row || row.origin !== "seed" || row.fetchRecipeOrigin === "user") continue;
    const want = seedRecipeFields(rec);
    const fields = ["fetchRecipe", "fetchTarget", "licenceClass", "fetchRecipeOrigin"] as const;
    const changes = fields.filter((f) => (row[f] ?? null) !== (want[f] ?? null)).map((f) => ({ field: f, from: row[f], to: want[f] }));
    if (!changes.length) continue;
    db.update(s.sources).set(want).where(eq(s.sources.id, rec.id)).run();
    if (row.fetchRecipe !== null) {
      logReferenceChange(db, { entity: "source", entityKey: rec.id, action: "reference_update", changes, actor: "reference data", note: "Fetch recipe updated from reference data; content and verification unchanged." });
    }
    changed++;
  }
  return changed;
}

// ---------------------------------------------------------------- applying the seed

export type ApplyResult = { inserted: number; updated: number; flagged: number };

function applyAll<Rec, Row extends Meta, State>(db: DB, a: Adapter<Rec, Row, State>, records: Rec[], seed: ReferenceSeed, opts: { logInserts: boolean; checkExisting: boolean }, res: ApplyResult) {
  for (const rec of records) {
    const key = a.key(rec);
    const row = a.find(db, key);
    const incoming = a.incoming(rec, seed);
    if (!row) {
      a.insert(db, rec, incoming, seed);
      a.setMeta(db, key, a.rev(rec), a.state(db, a.find(db, key)!));
      if (opts.logInserts) logReferenceChange(db, { entity: a.entity, entityKey: key, action: "reference_insert", changes: [], actor: "reference data", note: `Added from reference data rev ${a.rev(rec)}.` });
      res.inserted++;
      continue;
    }
    if (!opts.checkExisting || row.origin !== "seed") continue;
    const current = a.state(db, row);
    if (row.seedRev === null) {
      // Seeded before revisions were tracked: adopt the current revision only if nothing the old app could edit differs.
      if (sameJson(a.legacyView(current), a.legacyView(incoming))) {
        const changes = a.diff(current, incoming);
        if (changes.length) {
          a.write(db, row, rec, incoming, seed);
          logReferenceChange(db, { entity: a.entity, entityKey: key, action: "reference_update", changes, actor: "reference data", note: `Reference data rev ${a.rev(rec)} applied to a record seeded before revisions were tracked.` });
          res.updated++;
        }
        a.setMeta(db, key, a.rev(rec), a.state(db, a.find(db, key)!));
      } else {
        a.setMeta(db, key, 0, null);
        res.flagged++;
      }
      continue;
    }
    if (a.rev(rec) <= row.seedRev) continue;
    if (a.refusal?.(row, current, incoming)) {
      res.flagged++;
      continue;
    }
    const changes = a.diff(current, incoming);
    if (stateHash(current) !== row.seedHash) {
      // Edited locally: never overwritten here; listed by pendingReferenceUpdates. A local
      // version that already equals the new revision needs no decision, so it is adopted.
      if (changes.length) res.flagged++;
      else a.setMeta(db, key, a.rev(rec), current);
      continue;
    }
    a.write(db, row, rec, incoming, seed);
    logReferenceChange(db, { entity: a.entity, entityKey: key, action: "reference_update", changes, actor: "reference data", note: `Reference update rev ${a.rev(rec)}.` });
    a.setMeta(db, key, a.rev(rec), a.state(db, a.find(db, key)!));
    res.updated++;
  }
}

export const SEED_VERSION_KEY = "seed_version";

export function storedSeedVersion(db: DB): string | null {
  return db.select().from(s.meta).where(eq(s.meta.key, SEED_VERSION_KEY)).get()?.value ?? null;
}

/**
 * Applies the reference seed to a study database: inserts missing records and,
 * when the stored seed version differs from the seed's, applies newer
 * revisions to records nobody edited. Runs in the caller's transaction.
 */
export function applyReferenceSeed(db: DB, seed: ReferenceSeed): ApplyResult {
  const stored = storedSeedVersion(db);
  const opts = { logInserts: stored !== null, checkExisting: stored !== seed.version };
  const res: ApplyResult = { inserted: 0, updated: 0, flagged: 0 };
  applyAll(db, sourceAdapter, seed.sources, seed, opts, res);
  applySeedRecipes(db, seed);
  applyAll(db, comparisonAdapter, seed.comparison, seed, opts, res);
  applyAll(db, developmentAdapter, seed.developments, seed, opts, res);
  db.insert(s.meta)
    .values({ key: SEED_VERSION_KEY, value: seed.version })
    .onConflictDoUpdate({ target: s.meta.key, set: { value: seed.version } })
    .run();
  return res;
}

// ---------------------------------------------------------------- updates waiting to be accepted

export type PendingUpdate = { entity: Entity; key: string; label: string; fromRev: number; toRev: number; changes: FieldChange[]; refused?: string };

function pendingFor<Rec, Row extends Meta, State>(db: DB, a: Adapter<Rec, Row, State>, records: Rec[], seed: ReferenceSeed): PendingUpdate[] {
  const out: PendingUpdate[] = [];
  for (const rec of records) {
    const key = a.key(rec);
    const row = a.find(db, key);
    if (!row || row.origin !== "seed" || row.seedRev === null || a.rev(rec) <= row.seedRev) continue;
    const current = a.state(db, row);
    const incoming = a.incoming(rec, seed);
    const refused = a.refusal?.(row, current, incoming);
    out.push({ entity: a.entity, key, label: a.label(rec), fromRev: row.seedRev, toRev: a.rev(rec), changes: a.diff(current, incoming), ...(refused ? { refused } : {}) });
  }
  return out;
}

/** Newer reference versions of records that were edited locally (so not applied automatically). */
export function pendingReferenceUpdates(db: DB, seed: ReferenceSeed = loadReferenceSeed(), filter?: { entity: Entity; key: string }): PendingUpdate[] {
  const all = [...pendingFor(db, sourceAdapter, seed.sources, seed), ...pendingFor(db, developmentAdapter, seed.developments, seed), ...pendingFor(db, comparisonAdapter, seed.comparison, seed)];
  return filter ? all.filter((p) => p.entity === filter.entity && p.key === filter.key) : all;
}

function resolve<Rec, Row extends Meta, State>(db: DB, a: Adapter<Rec, Row, State>, records: Rec[], seed: ReferenceSeed, key: string, actor: string): FieldChange[] {
  const rec = records.find((r) => a.key(r) === key);
  const row = a.find(db, key);
  if (!rec || !row || row.origin !== "seed") throw new Error("No reference update is available for that record.");
  if (row.seedRev !== null && a.rev(rec) <= row.seedRev) throw new Error("That reference update has already been accepted.");
  const refused = a.refusal?.(row, a.state(db, row), a.incoming(rec, seed));
  if (refused) throw new Error(refused);
  const changes = a.diff(a.state(db, row), a.incoming(rec, seed));
  db.transaction((tx) => {
    const t = tx as unknown as DB;
    a.write(t, row, rec, a.incoming(rec, seed), seed);
    a.setMeta(t, key, a.rev(rec), a.state(t, a.find(t, key)!));
    logReferenceChange(t, { entity: a.entity, entityKey: key, action: "reference_accepted", changes, actor, note: `Reference version rev ${a.rev(rec)} accepted over the local version.` });
  });
  return changes;
}

/** Applies a pending reference update over the local version, recording the decision. */
export function decideReferenceUpdate(db: DB, entity: Entity, key: string, actor = "owner", seed: ReferenceSeed = loadReferenceSeed()): FieldChange[] {
  if (entity === "source") return resolve(db, sourceAdapter, seed.sources, seed, key, actor);
  if (entity === "development") return resolve(db, developmentAdapter, seed.developments, seed, key, actor);
  return resolve(db, comparisonAdapter, seed.comparison, seed, key, actor);
}

export type ReferenceDataStatus = { applied: string | null; current: string; upToDate: boolean; pending: number; refused: number };

/** What the Settings page reports: the reference-data version applied to this database, the updates awaiting a decision and the updates refused by the legal-status guard. */
export function referenceDataStatus(db: DB, seed: ReferenceSeed = loadReferenceSeed()): ReferenceDataStatus {
  const applied = storedSeedVersion(db);
  const all = pendingReferenceUpdates(db, seed);
  const refused = all.filter((p) => p.refused).length;
  return { applied, current: seed.version, upToDate: applied === seed.version, pending: all.length - refused, refused };
}

/** For tests and diagnostics: the stored revision bookkeeping of one source. */
export function sourceSeedMeta(db: DB, id: string) {
  return db.select({ seedRev: s.sources.seedRev, seedHash: s.sources.seedHash }).from(s.sources).where(and(eq(s.sources.id, id), eq(s.sources.origin, "seed"))).get() ?? null;
}
