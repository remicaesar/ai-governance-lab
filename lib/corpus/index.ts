/**
 * The committed provision-level corpus (docs/CORPUS.md) and its statuses.
 *
 * The corpus files hold verbatim text and hashes only. A chunk's status is
 * always the Library's, read when it is used: from the reference data here
 * (pure, no database, as TIDE's provision catalogue reads it) or from a study
 * database in lib/services/corpus.ts. Nothing here can make a provision
 * VERIFIED: only a recorded verification does (docs/SOURCE_POLICY.md).
 * Each chunk's freshness (M13, lib/corpus/freshness.ts) is read the same way.
 */
import aiAct from "@/data/corpus/eu-ai-act-2024-1689.json";
import cra from "@/data/corpus/eu-cra-2024-2847.json";
import gdpr from "@/data/corpus/eu-gdpr-2016-679.json";
import pld from "@/data/corpus/eu-pld-2024-2853.json";
import developmentsFile from "@/data/seed/developments.json";
import sourceChecks from "@/data/seed/source-checks.json";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { seedChecks, seedProvisionBasis, seedRecord } from "@/lib/sources/seed-basis";
import { seedDevelopmentsFileSchema } from "@/lib/validation/developments";
import { corpusFreshness, CURRENT, type ChunkFreshness, type FreshnessCheck, type FreshnessInputs } from "./freshness";
import { corpusFileSchema, type CorpusChunk, type CorpusFile } from "./schema";

export { CORPUS_MANIFEST, corpusReading, TIER1_AI_ACT } from "./manifest";

/** Every committed corpus file, validated: the AI Act (v1), then the GDPR, the Cyber Resilience Act and the Product Liability Directive (v2, M12). */
export const CORPORA: readonly CorpusFile[] = [aiAct, gdpr, cra, pld].map((f) => corpusFileSchema.parse(f));

/** A chunk as an agent or a reader receives it: the Library's status and the chunk's freshness (M13), both read when used, never stored. */
export type ChunkWithStatus = CorpusChunk & { status: VerificationStatus; statusReason: string; freshness: ChunkFreshness };

/**
 * What the reference data says about freshness: the developments in
 * data/seed/developments.json (the watch list among them) and the newest
 * shipped reading of each source (data/seed/source-checks.json). The shipped
 * file holds one reading per source, so "changed since verified", which needs
 * the history, is the app's to add (lib/services/corpus.ts).
 */
export const SEED_FRESHNESS_INPUTS: FreshnessInputs = {
  developments: seedDevelopmentsFileSchema.parse(developmentsFile).developments,
  // The JSON's inferred type lists every provision key as optional; each entry is a FreshnessCheck (lib/validation/source-checks.ts validates the file).
  checks: (sourceChecks as unknown as { checks: FreshnessCheck[] }).checks,
};

const SEED_FRESHNESS = new Map(CORPORA.flatMap((f) => [...corpusFreshness(f, SEED_FRESHNESS_INPUTS)]));

/** A committed chunk's freshness as the reference data supports it (what TIDE's checker sends); current for an unknown id. */
export const seedFreshness = (chunkId: string): ChunkFreshness => SEED_FRESHNESS.get(chunkId) ?? CURRENT;

/** The corpus with each chunk's status (deriveProvisionBasis on the chunk's record) and freshness as the reference data supports them today. */
export function corpusWithStatus(file: CorpusFile, inputs: FreshnessInputs = SEED_FRESHNESS_INPUTS): Omit<CorpusFile, "chunks"> & { chunks: ChunkWithStatus[] } {
  const rec = seedRecord(file.sourceId);
  const checks = seedChecks(rec);
  const fresh = corpusFreshness(file, inputs);
  return {
    ...file,
    chunks: file.chunks.map((c) => {
      const basis = seedProvisionBasis(rec, c.reference, checks);
      return { ...c, status: basis.status, statusReason: basis.reason, freshness: fresh.get(c.chunkId)! };
    }),
  };
}

const CHUNKS_BY_ID = new Map(CORPORA.flatMap((f) => f.chunks.map((c) => [c.chunkId, { chunk: c, instrument: f.instrument, sourceId: f.sourceId }] as const)));

/** A committed chunk by its id (`<source id>#<reference>`), with its instrument and record; null when no corpus holds it. */
export function corpusChunk(chunkId: string): { chunk: CorpusChunk; instrument: string; sourceId: string } | null {
  return CHUNKS_BY_ID.get(chunkId) ?? null;
}
