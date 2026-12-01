/**
 * Provision checks stored per source, and the basis an obligation can claim
 * from them. The parsing and coverage rules live in lib/sources/provisions.ts;
 * this module reads and writes the `source_provisions` table.
 */
import { eq, inArray } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { asVerificationStatus, lowerStatus, type VerificationStatus } from "@/lib/models/taxonomy";
import { deriveProvisionBasis, parseProvisions, type ProvisionBasis } from "@/lib/sources/provisions";

export type ProvisionCheckRow = typeof s.sourceProvisions.$inferSelect;
export type ProvisionCheckInput = { provision: string; status: VerificationStatus; note: string; verifiedBy: string | null; verifiedDate: string | null };

export function listProvisionChecks(db: DB, sourceId: string): ProvisionCheckRow[] {
  return db.select().from(s.sourceProvisions).where(eq(s.sourceProvisions.sourceId, sourceId)).orderBy(s.sourceProvisions.provision).all();
}

export function provisionChecksBySource(db: DB, sourceIds: string[]): Map<string, ProvisionCheckRow[]> {
  const out = new Map<string, ProvisionCheckRow[]>();
  const ids = [...new Set(sourceIds)];
  if (!ids.length) return out;
  for (const r of db.select().from(s.sourceProvisions).where(inArray(s.sourceProvisions.sourceId, ids)).orderBy(s.sourceProvisions.provision).all()) {
    out.set(r.sourceId, [...(out.get(r.sourceId) ?? []), r]);
  }
  return out;
}

/** Canonical references named by free text ("Art. 22(1)-(4); Art. 99(2)" → four plus one). */
export function provisionRefs(text: string): string[] {
  return parseProvisions(text).refs;
}

/**
 * Inserts or updates one check per provision (matched case-insensitively on
 * the canonical reference). Checks for provisions not named are left as they are.
 */
export function upsertProvisionChecks(db: DB, sourceId: string, checks: ProvisionCheckInput[]): void {
  const existing = new Map(listProvisionChecks(db, sourceId).map((r) => [r.provision.toLowerCase(), r]));
  const now = new Date().toISOString();
  for (const c of checks) {
    const prior = existing.get(c.provision.toLowerCase());
    if (prior) {
      db.update(s.sourceProvisions)
        .set({ status: c.status, note: c.note, verifiedBy: c.verifiedBy, verifiedDate: c.verifiedDate, updatedAt: now })
        .where(eq(s.sourceProvisions.id, prior.id))
        .run();
    } else {
      db.insert(s.sourceProvisions).values({ sourceId, ...c }).run();
    }
  }
}

/** Replaces a record's provision checks with exactly the given set (used when copying a snapshot between databases). */
export function replaceProvisionChecks(db: DB, sourceId: string, checks: Omit<ProvisionCheckRow, "id" | "sourceId" | "createdAt" | "updatedAt">[]): void {
  db.delete(s.sourceProvisions).where(eq(s.sourceProvisions.sourceId, sourceId)).run();
  for (const c of checks) db.insert(s.sourceProvisions).values({ sourceId, ...c }).run();
}

/** The basis a provision cited on a source can claim in this database. */
export function provisionBasis(db: DB, sourceId: string | null, provision: string): ProvisionBasis {
  const src = sourceId ? db.select().from(s.sources).where(eq(s.sources.id, sourceId)).get() : undefined;
  if (sourceId && !src) return { status: "UNVERIFIED", refs: [], reason: `Source ${sourceId} is not in this workspace's library.` };
  return deriveProvisionBasis(src ?? null, src ? listProvisionChecks(db, src.id) : [], provision);
}

type BasisFields = { id: number; sourceId: string | null; provision: string; verificationStatus: string };

/**
 * An obligation with its basis as displayed and reported: the lower of the
 * status recorded on the obligation and what its source and cited provision
 * support today (a source downgraded after the obligation was recorded lowers
 * it). `recordedVerificationStatus` keeps the stored value.
 */
export type WithBasis<T extends BasisFields> = T & { recordedVerificationStatus: VerificationStatus; basis: ProvisionBasis };

export function withEffectiveBasis<T extends BasisFields>(db: DB, rows: T[]): WithBasis<T>[] {
  const sourceIds = rows.map((r) => r.sourceId).filter((x): x is string => Boolean(x));
  const sources = new Map(
    sourceIds.length ? db.select().from(s.sources).where(inArray(s.sources.id, [...new Set(sourceIds)])).all().map((r) => [r.id, r]) : [],
  );
  const checks = provisionChecksBySource(db, sourceIds);
  return rows.map((r) => {
    const recorded = asVerificationStatus(r.verificationStatus);
    const src = r.sourceId ? sources.get(r.sourceId) : undefined;
    const basis: ProvisionBasis =
      r.sourceId && !src
        ? { status: "UNVERIFIED", refs: [], reason: `Source ${r.sourceId} is not in this workspace's library.` }
        : deriveProvisionBasis(src ?? null, src ? (checks.get(src.id) ?? []) : [], r.provision);
    return { ...r, verificationStatus: lowerStatus(recorded, basis.status), recordedVerificationStatus: recorded, basis };
  });
}

/** Count of checks per status for one source, for compact display. */
export function provisionCheckSummary(rows: Pick<ProvisionCheckRow, "status">[]): Record<VerificationStatus, number> {
  const out: Record<VerificationStatus, number> = { VERIFIED: 0, UNVERIFIED: 0, REQUIRES_UPDATE: 0 };
  for (const r of rows) out[asVerificationStatus(r.status)]++;
  return out;
}

/**
 * A lesson's provisions table with the basis each row can claim today, so the
 * lesson page shows the provision's status rather than its source record's.
 */
export function withProvisionBasis<T extends { sourceId: string; pinpoint: string }>(db: DB, rows: T[]): (T & { basis: ProvisionBasis })[] {
  return withBasis(db, rows, false);
}

/**
 * A lesson's readings with the status each card can claim. On legislation
 * (see `hasProvisionChecks`) it is the lowest basis across the provisions the
 * pinpoint names, so a reading never reads Verified for a pinpoint that is
 * not. Any other record, and a pinpoint that names no provision ("Whole
 * document", "Timeline"), keeps the source record's own status.
 */
export function withReadingBasis<T extends { sourceId: string; pinpoint: string }>(db: DB, rows: T[]): (T & { basis: ProvisionBasis })[] {
  return withBasis(db, rows, true);
}

const LEGISLATIVE_TYPES = new Set(["binding_legislation", "implementing_delegated_measure", "consolidated_text"]);

/**
 * Whether a record's readings are badged per provision: legislative texts,
 * excluding executive orders (typed binding_legislation in the seed), whose
 * sections are not tracked through provision checks.
 */
function hasProvisionChecks(src: { sourceType: string; title: string }): boolean {
  return LEGISLATIVE_TYPES.has(src.sourceType) && !/\bExecutive Order\b/i.test(src.title);
}

function withBasis<T extends { sourceId: string; pinpoint: string }>(db: DB, rows: T[], recordLevelWhenUnstructured: boolean): (T & { basis: ProvisionBasis })[] {
  const sources = new Map(
    rows.length ? db.select().from(s.sources).where(inArray(s.sources.id, [...new Set(rows.map((r) => r.sourceId))])).all().map((r) => [r.id, r]) : [],
  );
  const checks = provisionChecksBySource(db, [...sources.keys()]);
  return rows.map((r) => {
    const src = sources.get(r.sourceId);
    const basis: ProvisionBasis = !src
      ? { status: "UNVERIFIED", refs: [], reason: `Source ${r.sourceId} is not in this workspace's library.` }
      : recordLevelWhenUnstructured && (!hasProvisionChecks(src) || !parseProvisions(r.pinpoint).structured)
        ? { status: asVerificationStatus(src.verificationStatus), refs: [], reason: "This is the source record's own status: the reading names no provision of legislation." }
        : deriveProvisionBasis(src, checks.get(src.id) ?? [], r.pinpoint);
    return { ...r, basis };
  });
}
