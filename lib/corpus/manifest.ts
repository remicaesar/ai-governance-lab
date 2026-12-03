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

/** The Tier 1 AI Act provisions in the owner's priority order (decision D2(a)); the manifest lists them first. */
export const TIER1_AI_ACT: readonly string[] = ["Art. 12", "Art. 14", "Art. 15", "Art. 9", "Art. 10", "Art. 11", "Annex IV", "Art. 13", "Art. 19", "Art. 72", "Art. 73", "Art. 53"];

export type ShippedCheck = { sourceId: string; checkedAt: string; endpoint: string; outcome: string; documentHash: string | null };

const SHIPPED_CHECKS: readonly ShippedCheck[] = (sourceChecks as { checks: ShippedCheck[] }).checks;

/**
 * The reading a corpus of `sourceId` text is cut from: the newest successful
 * shipped reading when it is newer than the one the corpus records and its
 * text differs; otherwise the recorded one. A newest check that failed or
 * was blocked, or a newer reading of the same text, leaves the corpus
 * current. Null when the corpus records none and none is shipped.
 */
export function corpusReading(sourceId: string, recorded: CorpusReading | null, checks: readonly ShippedCheck[] = SHIPPED_CHECKS): CorpusReading | null {
  const ok = checks
    .filter((c) => c.sourceId === sourceId && (SUCCESS_OUTCOMES as readonly string[]).includes(c.outcome) && c.documentHash)
    .sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
  const c = ok.at(-1);
  if (!c || (recorded && (c.documentHash === recorded.documentHash || c.checkedAt <= recorded.checkedAt))) return recorded;
  return { sourceId, endpoint: c.endpoint, checkedAt: c.checkedAt, documentHash: c.documentHash! };
}
