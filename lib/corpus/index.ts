/**
 * The committed provision-level corpus (docs/CORPUS.md) and its statuses.
 *
 * The corpus files hold verbatim text and hashes only. A chunk's status is
 * always the Library's, read when it is used: from the reference data here
 * (pure, no database, as TIDE's provision catalogue reads it) or from a study
 * database in lib/services/corpus.ts. Nothing here can make a provision
 * VERIFIED: only a recorded verification does (docs/SOURCE_POLICY.md).
 */
import aiAct from "@/data/corpus/eu-ai-act-2024-1689.json";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { seedChecks, seedProvisionBasis, seedRecord } from "@/lib/sources/seed-basis";
import { corpusFileSchema, type CorpusChunk, type CorpusFile } from "./schema";

export { CORPUS_MANIFEST, corpusReading, TIER1_AI_ACT } from "./manifest";

/** Every committed corpus file, validated. */
export const CORPORA: readonly CorpusFile[] = [corpusFileSchema.parse(aiAct)];

export type ChunkWithStatus = CorpusChunk & { status: VerificationStatus; statusReason: string };

/** The corpus with each chunk's status as the reference data supports it today (deriveProvisionBasis on the chunk's record). */
export function corpusWithStatus(file: CorpusFile): Omit<CorpusFile, "chunks"> & { chunks: ChunkWithStatus[] } {
  const rec = seedRecord(file.sourceId);
  const checks = seedChecks(rec);
  return {
    ...file,
    chunks: file.chunks.map((c) => {
      const basis = seedProvisionBasis(rec, c.reference, checks);
      return { ...c, status: basis.status, statusReason: basis.reason };
    }),
  };
}

const CHUNKS_BY_ID = new Map(CORPORA.flatMap((f) => f.chunks.map((c) => [c.chunkId, { chunk: c, instrument: f.instrument, sourceId: f.sourceId }] as const)));

/** A committed chunk by its id (`<source id>#<reference>`), with its instrument and record; null when no corpus holds it. */
export function corpusChunk(chunkId: string): { chunk: CorpusChunk; instrument: string; sourceId: string } | null {
  return CHUNKS_BY_ID.get(chunkId) ?? null;
}
