/**
 * The corpus manifest (data/corpus/manifest.json) and the readings the
 * repository ships (data/seed/source-checks.json): what `npm run corpus:build`
 * reads before any corpus file exists.
 */
import manifestFile from "@/data/corpus/manifest.json";
import sourceChecks from "@/data/seed/source-checks.json";
import { SUCCESS_OUTCOMES } from "@/lib/sources/freshness";
import type { CorpusReading } from "./build";
import { corpusManifestSchema } from "./schema";

export const CORPUS_MANIFEST = corpusManifestSchema.parse(manifestFile);

/** The Tier 1 AI Act provisions in the owner's priority order (decision D2(a)). */
export const TIER1_AI_ACT: readonly string[] = CORPUS_MANIFEST.corpora.find((c) => c.sourceId === "eu-ai-act-2024-1689")!.provisions.map((p) => p.provision);

type ShippedCheck = { sourceId: string; checkedAt: string; endpoint: string; outcome: string; documentHash: string | null };

/** The newest successful reading of a record that the repository ships (data/seed/source-checks.json); null when it ships none. */
export function latestShippedReading(sourceId: string): CorpusReading | null {
  const ok = (sourceChecks as { checks: ShippedCheck[] }).checks
    .filter((c) => c.sourceId === sourceId && (SUCCESS_OUTCOMES as readonly string[]).includes(c.outcome) && c.documentHash)
    .sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
  const c = ok.at(-1);
  return c ? { sourceId, endpoint: c.endpoint, checkedAt: c.checkedAt, documentHash: c.documentHash! } : null;
}
