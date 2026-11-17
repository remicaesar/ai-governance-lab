/**
 * Source checks and the review queue: reading and writing `source_checks`
 * and `source_review_items`, the freshness of each record, the export of the
 * newest checks to data/seed/source-checks.json and their import on start.
 *
 * Nothing in this module fetches anything, and nothing here changes a
 * record's verification status, note, verifier or date: a check is evidence
 * for a person to act on, through "Record a verification".
 */
import fs from "node:fs";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { freshness, previousReading, sortChecks, type CheckLike, type Freshness } from "@/lib/sources/freshness";
import { covers, parseProvisions, recordInstrument } from "@/lib/sources/provisions";
import { effectiveRecipe } from "@/lib/sources/recipes";
import { openNewerVersions, type CandidateRow } from "./monitoring";
import {
  manualCheckSchema,
  resolveReviewItemSchema,
  sourceChecksFileSchema,
  type ExportedCheck,
  type ManualCheckInput,
  type ResolveReviewItemInput,
  type SourceChecksFile,
} from "@/lib/validation/source-checks";

export type CheckRow = typeof s.sourceChecks.$inferSelect;
export type CheckInsert = typeof s.sourceChecks.$inferInsert;
export type ReviewItemRow = typeof s.sourceReviewItems.$inferSelect;
export type ReviewKind = "content_changed" | "provision_changed" | "check_failing";

export const REVIEW_KIND_LABELS: Record<ReviewKind, string> = {
  content_changed: "Content changed",
  provision_changed: "Provision changed",
  check_failing: "Check failing",
};

const today = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- checks

export function listChecks(db: DB, sourceId: string): CheckRow[] {
  return db.select().from(s.sourceChecks).where(eq(s.sourceChecks.sourceId, sourceId)).orderBy(desc(s.sourceChecks.checkedAt), desc(s.sourceChecks.id)).all();
}

export function checksBySource(db: DB): Map<string, CheckRow[]> {
  const out = new Map<string, CheckRow[]>();
  for (const c of db.select().from(s.sourceChecks).all()) out.set(c.sourceId, [...(out.get(c.sourceId) ?? []), c]);
  return out;
}

export function insertCheck(db: DB, values: CheckInsert): CheckRow {
  return db.insert(s.sourceChecks).values(values).returning().get();
}

export function getCheck(db: DB, id: number): CheckRow | null {
  return db.select().from(s.sourceChecks).where(eq(s.sourceChecks.id, id)).get() ?? null;
}

/** The newest refresh run: its id, time and outcome counts; null when no refresh has run here. */
export function latestRun(db: DB): { runId: string; checkedAt: string; counts: Record<string, number> } | null {
  const last = db.select().from(s.sourceChecks).where(eq(s.sourceChecks.origin, "refresh")).orderBy(desc(s.sourceChecks.checkedAt), desc(s.sourceChecks.id)).get();
  if (!last) return null;
  const rows = db.select().from(s.sourceChecks).where(and(eq(s.sourceChecks.origin, "refresh"), eq(s.sourceChecks.runId, last.runId))).all();
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
  return { runId: last.runId, checkedAt: last.checkedAt, counts };
}

/** Records a check made by hand (for a manual source, or any source a person looked at). A "changed" finding opens a review item. */
export function recordManualCheck(db: DB, sourceId: string, input: ManualCheckInput, now = new Date()): { check: CheckRow; item: ReviewItemRow | null } {
  const v = manualCheckSchema.parse(input);
  const src = db.select().from(s.sources).where(eq(s.sources.id, sourceId)).get();
  if (!src) throw new Error("Unknown source.");
  const recipe = effectiveRecipe(src);
  return db.transaction((tx) => {
    const t = tx as unknown as DB;
    const check = insertCheck(t, {
      sourceId,
      runId: "",
      checkedAt: now.toISOString(),
      origin: "manual",
      recipe: recipe.recipe,
      endpoint: src.url ?? "",
      outcome: v.outcome,
      detail: v.note,
      checkedBy: v.checkedBy,
      diffSummary: v.outcome === "changed" ? "Change reported in a manual check." : "",
    });
    const item = v.outcome === "changed" ? createReviewItem(t, { sourceId, checkId: check.id, kind: "content_changed", summary: `Manual check by ${v.checkedBy}: ${v.note}` }) : null;
    return { check, item };
  });
}

// ---------------------------------------------------------------- review queue

export function createReviewItem(db: DB, v: { sourceId: string; checkId: number | null; kind: ReviewKind; summary: string }): ReviewItemRow {
  return db.insert(s.sourceReviewItems).values(v).returning().get();
}

export function listReviewItems(db: DB, f: { status?: "open" | "resolved"; sourceId?: string } = {}): ReviewItemRow[] {
  const conds = [f.status ? eq(s.sourceReviewItems.status, f.status) : undefined, f.sourceId ? eq(s.sourceReviewItems.sourceId, f.sourceId) : undefined].filter(Boolean);
  const q = db.select().from(s.sourceReviewItems);
  return (conds.length ? q.where(and(...conds)) : q).orderBy(desc(s.sourceReviewItems.id)).all();
}

export function hasOpenItem(db: DB, sourceId: string, kind: ReviewKind): boolean {
  return Boolean(db.select({ id: s.sourceReviewItems.id }).from(s.sourceReviewItems).where(and(eq(s.sourceReviewItems.sourceId, sourceId), eq(s.sourceReviewItems.kind, kind), eq(s.sourceReviewItems.status, "open"))).get());
}

/** Closes a review item with a reason. The source's verification status is not touched. */
export function resolveReviewItem(db: DB, id: number, input: ResolveReviewItemInput, now = new Date()): ReviewItemRow {
  const v = resolveReviewItemSchema.parse(input);
  const item = db.select().from(s.sourceReviewItems).where(eq(s.sourceReviewItems.id, id)).get();
  if (!item) throw new Error("Unknown review item.");
  if (item.status !== "open") throw new Error("That review item is already resolved.");
  return db
    .update(s.sourceReviewItems)
    .set({ status: "resolved", resolution: v.reason, resolvedBy: v.resolvedBy, resolvedAt: now.toISOString() })
    .where(eq(s.sourceReviewItems.id, id))
    .returning()
    .get();
}

// ---------------------------------------------------------------- freshness

export type SourceFreshness = Freshness & { openItems: number };

/** The newer_version_available warning: discovery found an amending act or a newer consolidated version that nobody has decided on yet. */
function withNewerVersions(f: Freshness, candidates: CandidateRow[] | undefined): Freshness {
  if (!candidates?.length) return f;
  const list = candidates.map((c) => `${c.title} (${c.eventDate})`).join("; ");
  return { ...f, warnings: [...f.warnings, { kind: "newer_version_available", message: `Discovery found ${candidates.length === 1 ? "a newer version or an amending act" : `${candidates.length} newer versions or amending acts`}: ${list}. Review it in the discovery queue (Policy Observatory) and re-check the record.` }] };
}

/** Freshness of every record in one pass (the library list and the dashboard). */
export function freshnessIndex(db: DB, day = today()): Map<string, SourceFreshness> {
  const checks = checksBySource(db);
  const provisions = new Map<string, (typeof s.sourceProvisions.$inferSelect)[]>();
  for (const p of db.select().from(s.sourceProvisions).all()) provisions.set(p.sourceId, [...(provisions.get(p.sourceId) ?? []), p]);
  const verifications = new Map<string, (typeof s.sourceVerifications.$inferSelect)[]>();
  for (const v of db.select().from(s.sourceVerifications).all()) verifications.set(v.sourceId, [...(verifications.get(v.sourceId) ?? []), v]);
  const open = new Map<string, number>();
  for (const i of listReviewItems(db, { status: "open" })) open.set(i.sourceId, (open.get(i.sourceId) ?? 0) + 1);
  const newer = openNewerVersions(db);
  const out = new Map<string, SourceFreshness>();
  for (const row of db.select().from(s.sources).all()) {
    out.set(row.id, { ...withNewerVersions(freshness(row, provisions.get(row.id) ?? [], checks.get(row.id) ?? [], day, verifications.get(row.id) ?? []), newer.get(row.id)), openItems: open.get(row.id) ?? 0 });
  }
  return out;
}

export function sourceFreshness(db: DB, sourceId: string, day = today()): SourceFreshness | null {
  const row = db.select().from(s.sources).where(eq(s.sources.id, sourceId)).get();
  if (!row) return null;
  const provisions = db.select().from(s.sourceProvisions).where(eq(s.sourceProvisions.sourceId, sourceId)).all();
  const verifications = db.select().from(s.sourceVerifications).where(eq(s.sourceVerifications.sourceId, sourceId)).all();
  return { ...withNewerVersions(freshness(row, provisions, listChecks(db, sourceId), day, verifications), openNewerVersions(db, sourceId).get(sourceId)), openItems: listReviewItems(db, { status: "open", sourceId }).length };
}

/** A record needs attention when it carries any warning or an open review item. */
export function needsAttention(f: SourceFreshness): boolean {
  return f.warnings.length > 0 || f.openItems > 0;
}

/**
 * The verified provisions of a library source, among those an obligation
 * cites, that the refresh found changed since they were verified ("basis may
 * have changed"). Reads the study library, where checks are recorded.
 */
export function changedCitedProvisions(library: DB, sourceId: string | null, cited: string, day = today()): string[] {
  if (!sourceId) return [];
  const f = sourceFreshness(library, sourceId, day);
  if (!f || !f.changedProvisions.length) return [];
  const src = library.select({ title: s.sources.title }).from(s.sources).where(eq(s.sources.id, sourceId)).get();
  const own = recordInstrument(src?.title);
  const parsed = parseProvisions(cited);
  return f.changedProvisions.filter((p) => parsed.refs.some((ref) => covers(p, ref, parsed.structured, own) || (parsed.structured && covers(ref, p, true, own))));
}

// ---------------------------------------------------------------- data/seed/source-checks.json

const EXPORT_TEXT_MAX = 2000;
const EXPORT_PROVISION_MAX = 300;

/**
 * The newest check of each reference (seed) source, for the committed
 * data/seed/source-checks.json. Checks carried in from that file are not
 * exported again as if they were new: only refresh and manual checks count.
 */
export function exportSourceChecks(db: DB, now = new Date()): SourceChecksFile {
  const seedIds = new Set(db.select({ id: s.sources.id }).from(s.sources).where(eq(s.sources.origin, "seed")).all().map((r) => r.id));
  const out: ExportedCheck[] = [];
  for (const [sourceId, rows] of checksBySource(db)) {
    if (!seedIds.has(sourceId)) continue;
    const newest = sortChecks(rows.filter((r) => r.origin !== "reference")).at(-1);
    if (!newest) continue;
    out.push({
      sourceId,
      checkedAt: newest.checkedAt,
      recipe: newest.recipe as ExportedCheck["recipe"],
      endpoint: newest.endpoint.slice(0, EXPORT_TEXT_MAX),
      httpStatus: newest.httpStatus,
      outcome: newest.outcome as ExportedCheck["outcome"],
      documentHash: newest.documentHash,
      provisionHashes: Object.fromEntries(Object.entries(newest.provisionHashes).filter(([k]) => k.length <= EXPORT_PROVISION_MAX)),
      diffSummary: newest.diffSummary.slice(0, EXPORT_TEXT_MAX),
      detail: newest.detail.slice(0, EXPORT_TEXT_MAX),
    });
  }
  out.sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  return sourceChecksFileSchema.parse({ format: "ai-governance-lab/source-checks@1", exportedAt: now.toISOString(), note: "Newest check per reference source, written by npm run sources:export-checks. Imported on start when newer than the local checks; never changes a verification status.", checks: out });
}

/**
 * Carries the checks in data/seed/source-checks.json into a study database:
 * an entry is inserted only when the database holds the source and has no
 * check of it at or after the entry's time, so a newer local check is never
 * overwritten or outranked. Imported rows raise no review items. A file that
 * fails validation is not imported at all (`invalid` is true), so a bad export
 * never stops the database from opening.
 */
export function importSourceChecks(db: DB, file: unknown): { imported: number; skipped: number; invalid: boolean } {
  const result = sourceChecksFileSchema.safeParse(file);
  if (!result.success) return { imported: 0, skipped: 0, invalid: true };
  const parsed = result.data;
  const known = new Set(db.select({ id: s.sources.id }).from(s.sources).all().map((r) => r.id));
  const newest = new Map<string, string>();
  for (const c of db.select({ sourceId: s.sourceChecks.sourceId, checkedAt: s.sourceChecks.checkedAt }).from(s.sourceChecks).all()) {
    if ((newest.get(c.sourceId) ?? "") < c.checkedAt) newest.set(c.sourceId, c.checkedAt);
  }
  let imported = 0;
  let skipped = 0;
  for (const c of parsed.checks) {
    if (!known.has(c.sourceId) || (newest.get(c.sourceId) ?? "") >= c.checkedAt) {
      skipped++;
      continue;
    }
    insertCheck(db, { ...c, runId: `reference:${parsed.exportedAt ?? ""}`, origin: "reference", detail: c.detail || "Carried in from data/seed/source-checks.json." });
    newest.set(c.sourceId, c.checkedAt);
    imported++;
  }
  return { imported, skipped, invalid: false };
}

// ---------------------------------------------------------------- cached text and diffs (open-licence sources only)

const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,119}$/;

/** Directory of one source's cached text, excerpts and diffs; null for an id that is not a plain slug. */
export function sourceCacheDir(cacheDir: string, sourceId: string): string | null {
  return SAFE_ID.test(sourceId) ? path.join(cacheDir, "sources", sourceId) : null;
}

const SHA256 = /^[0-9a-f]{64}$/;

/** File name of the diff between two readings, by content: `<previous hash>-<new hash>.diff`; null unless both are SHA-256 hashes. */
export function diffFileName(fromHash: string | null, toHash: string | null): string | null {
  return fromHash && toHash && SHA256.test(fromHash) && SHA256.test(toHash) ? `${fromHash}-${toHash}.diff` : null;
}

/**
 * The unified diff a refresh stored for a changed check, when the source's
 * licence allowed storing text: the diff from the previous reading from the
 * same endpoint and recipe (found in `checks`, the source's check history) to
 * this one.
 */
export function readCheckDiff<T extends CheckLike>(cacheDir: string, sourceId: string, check: T, checks: T[]): string | null {
  const dir = sourceCacheDir(cacheDir, sourceId);
  const asc = sortChecks(checks);
  const at = asc.findIndex((c) => c.id === check.id);
  const name = at >= 0 ? diffFileName(previousReading(asc.slice(0, at), check.endpoint, check.recipe)?.documentHash ?? null, check.documentHash) : null;
  if (!dir || !name) return null;
  const file = path.join(dir, "diffs", name);
  try {
    return fs.readFileSync(/* turbopackIgnore: true */ file, "utf8");
  } catch {
    return null;
  }
}
