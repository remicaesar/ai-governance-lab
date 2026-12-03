/**
 * The provision-level corpus with statuses from a study database (or a
 * matter's): each chunk takes the basis its reference has on the chunk's
 * Library record there, so a verification recorded in the app is reflected
 * at once. Read-only.
 */
import type { DB } from "@/lib/db/open";
import { CORPORA, type ChunkWithStatus } from "@/lib/corpus";
import { provisionBasis } from "./provisions";

/** The chunks of the corpus for `sourceId`, in document order, with this database's status for each; empty when no corpus exists for it. */
export function corpusChunksWithStatus(db: DB, sourceId: string): ChunkWithStatus[] {
  const file = CORPORA.find((c) => c.sourceId === sourceId);
  if (!file) return [];
  return file.chunks.map((c) => {
    const basis = provisionBasis(db, sourceId, c.reference);
    return { ...c, status: basis.status, statusReason: basis.reason };
  });
}
