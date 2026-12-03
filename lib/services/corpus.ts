/**
 * The provision-level corpus with statuses and freshness from a study
 * database (or a matter's): each chunk takes the basis its reference has on
 * the chunk's Library record there, so a verification recorded in the app is
 * reflected at once, and its freshness (M13, lib/corpus/freshness.ts) from
 * that database's developments (the watch list among them), source checks,
 * Library freshness and discovery queue. Read-only.
 */
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { CORPORA, type ChunkWithStatus } from "@/lib/corpus";
import { corpusFreshness, type FreshnessInputs } from "@/lib/corpus/freshness";
import type { CorpusFile } from "@/lib/corpus/schema";
import { openNewerVersions } from "./monitoring";
import { provisionBasis } from "./provisions";
import { freshnessIndex } from "./source-checks";

/** What the database says about the freshness of `file`'s chunks. */
export function corpusFreshnessInputs(db: DB, file: CorpusFile): FreshnessInputs {
  const records = [file.sourceId, file.textFrom.sourceId];
  const index = freshnessIndex(db);
  const newer = openNewerVersions(db);
  return {
    developments: db
      .select()
      .from(s.regulatoryDevelopments)
      .all()
      .map((d) => ({ key: d.seedKey, title: d.title, eventType: d.eventType, eventDate: d.eventDate, sourceId: d.sourceId, verificationStatus: d.verificationStatus, pending: d.pending, affects: d.affects }))
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title)),
    checks: db.select().from(s.sourceChecks).all(),
    changedSinceVerified: records.map((sourceId) => ({ sourceId, provisions: index.get(sourceId)?.changedProvisions ?? [] })),
    newerVersions: records.flatMap((sourceId) => (newer.get(sourceId) ?? []).map((c) => ({ sourceId, title: c.title, eventDate: c.eventDate }))),
  };
}

/** The chunks of the corpus for `sourceId`, in document order, with this database's status and freshness for each; empty when no corpus exists for it. */
export function corpusChunksWithStatus(db: DB, sourceId: string): ChunkWithStatus[] {
  const file = CORPORA.find((c) => c.sourceId === sourceId);
  if (!file) return [];
  const fresh = corpusFreshness(file, corpusFreshnessInputs(db, file));
  return file.chunks.map((c) => {
    const basis = provisionBasis(db, sourceId, c.reference);
    return { ...c, status: basis.status, statusReason: basis.reason, freshness: fresh.get(c.chunkId)! };
  });
}
