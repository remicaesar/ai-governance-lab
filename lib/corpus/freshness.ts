/**
 * M13 (docs/CORPUS.md, "Freshness"): chunk-level freshness. Pure: the caller
 * loads the developments and source checks (from the reference data in the
 * TIDE checker, from a study database in the app).
 *
 * A chunk is "basis may have changed" when, for its record (the record whose
 * status it takes, or the record its text was cut from: both number their
 * provisions as the chunk does; an amending act it is also cited as does not):
 *
 * - a pending development (a watch-list item) names, in `affects`, the whole
 *   record, or a provision that contains the chunk or that the chunk contains;
 * - the newest successful reading of the text it was cut from is newer than
 *   the reading it was cut from and has different text: then, when that
 *   reading hashes the chunk's provision, only if the hash differs from the
 *   chunk's (or the provision could no longer be located); otherwise the
 *   document as a whole;
 * - the Library's own freshness (lib/sources/freshness.ts) found a provision
 *   covering it changed since verified, or a newer version of the record
 *   awaits a decision in the discovery queue (the app supplies these).
 *
 * Freshness is a caveat for whoever reads the chunk, never a status: nothing
 * here changes a verification status or marks anything verified. It takes no
 * clock: a watch-list item is pending until a person records otherwise, not
 * until its expected date passes.
 */
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { SUCCESS_OUTCOMES } from "@/lib/sources/freshness";
import { covers } from "@/lib/sources/provisions";
import { parseAffects } from "@/lib/validation/developments";
import type { CorpusChunk, CorpusFile } from "./schema";

export const BASIS_MAY_HAVE_CHANGED = "basis_may_have_changed";
export const CHUNK_FRESHNESS_STATES = ["current", BASIS_MAY_HAVE_CHANGED] as const;
export type ChunkFreshnessState = (typeof CHUNK_FRESHNESS_STATES)[number];

/** A development as freshness reads it (a seed record or a database row). */
export type FreshnessDevelopment = {
  key: string | null;
  title: string;
  eventType: string;
  eventDate: string;
  sourceId: string | null;
  verificationStatus: string;
  pending: boolean;
  affects: string[];
};

/** A source check as freshness reads it. */
export type FreshnessCheck = {
  sourceId: string;
  checkedAt: string;
  outcome: string;
  endpoint: string;
  documentHash: string | null;
  provisionHashes: Record<string, string | null>;
};

export type FreshnessInputs = {
  developments: readonly FreshnessDevelopment[];
  checks: readonly FreshnessCheck[];
  /** Provisions the Library found changed since verified, per record (the app's freshness index). */
  changedSinceVerified?: readonly { sourceId: string; provisions: readonly string[] }[];
  /** Newer versions or amending acts awaiting a decision in the discovery queue, per record. */
  newerVersions?: readonly { sourceId: string; title: string; eventDate: string }[];
};

export type FreshnessReason =
  | { kind: "pending_development"; key: string | null; title: string; expected: string; sourceId: string | null; verificationStatus: VerificationStatus; affects: string }
  | { kind: "provision_changed"; sourceId: string; checkedAt: string }
  | { kind: "document_changed"; sourceId: string; checkedAt: string }
  | { kind: "changed_since_verified"; sourceId: string; provision: string }
  | { kind: "newer_version_available"; sourceId: string; title: string; eventDate: string };

export type ChunkFreshness = {
  state: ChunkFreshnessState;
  /** Why, in a fixed order: pending developments (in the order given), then the text, then the Library's findings. */
  reasons: FreshnessReason[];
  /** One sentence for an agent's input or a reader; "" when current. */
  note: string;
};

export const CURRENT: ChunkFreshness = Object.freeze({ state: "current", reasons: [], note: "" }) as ChunkFreshness;

const asStatus = (v: string): VerificationStatus => (v === "VERIFIED" || v === "REQUIRES_UPDATE" ? v : "UNVERIFIED");
const STATUS_WORD: Record<VerificationStatus, string> = { VERIFIED: "verified", UNVERIFIED: "unverified", REQUIRES_UPDATE: "requires update" };
const isSuccess = (c: FreshnessCheck) => (SUCCESS_OUTCOMES as readonly string[]).includes(c.outcome) && c.documentHash !== null;

/** Two canonical references overlap when one contains the other ("Art. 14(4)" and "Art. 14(4)(e)"). */
const overlaps = (a: string, b: string) => covers(a, b) || covers(b, a);

/** The records whose provision numbers are the chunk's: its status record and the record its text was cut from (an amending act it is cited as numbers its own articles). */
const recordsOf = (file: CorpusFile) => new Set([file.sourceId, file.textFrom.sourceId]);

/** The newest successful reading of the corpus's text record that is newer than the reading it was cut from and has different text; null when none. */
function newerText(file: CorpusFile, checks: readonly FreshnessCheck[]): FreshnessCheck | null {
  const ok = checks.filter((c) => c.sourceId === file.textFrom.sourceId && isSuccess(c)).sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
  const c = ok.at(-1);
  if (!c || c.checkedAt <= file.textFrom.checkedAt || c.documentHash === file.textFrom.documentHash) return null;
  return c;
}

function noteOf(reasons: FreshnessReason[]): string {
  const parts = reasons.map((r) => {
    switch (r.kind) {
      case "pending_development":
        return `pending development "${r.title}" (watch list, expected ${r.expected}, ${STATUS_WORD[r.verificationStatus]})`;
      case "provision_changed":
        return `a newer reading of the source text (${r.checkedAt.slice(0, 10)}) has different text for this provision`;
      case "document_changed":
        return `a newer reading of the source text (${r.checkedAt.slice(0, 10)}) differs from the text this chunk was cut from`;
      case "changed_since_verified":
        return `the Library found ${r.provision} changed since it was verified`;
      case "newer_version_available":
        return `a newer version or amending act awaits review ("${r.title}", ${r.eventDate})`;
    }
  });
  return parts.length ? `Basis may have changed: ${parts.join("; ")}.` : "";
}

function freshnessWith(file: CorpusFile, chunk: CorpusChunk, inputs: FreshnessInputs, records: Set<string>, newer: FreshnessCheck | null): ChunkFreshness {
  const reasons: FreshnessReason[] = [];
  for (const d of inputs.developments) {
    if (!d.pending) continue;
    const hit = d.affects.find((a) => {
      const { sourceId, reference } = parseAffects(a);
      return records.has(sourceId) && (reference === null || overlaps(reference, chunk.reference));
    });
    if (hit) reasons.push({ kind: "pending_development", key: d.key, title: d.title, expected: d.eventDate, sourceId: d.sourceId, verificationStatus: asStatus(d.verificationStatus), affects: hit });
  }
  if (newer) {
    const h = newer.provisionHashes[chunk.reference];
    if (h === undefined) reasons.push({ kind: "document_changed", sourceId: newer.sourceId, checkedAt: newer.checkedAt });
    else if (h !== chunk.sha256) reasons.push({ kind: "provision_changed", sourceId: newer.sourceId, checkedAt: newer.checkedAt });
  }
  for (const c of inputs.changedSinceVerified ?? []) {
    if (!records.has(c.sourceId)) continue;
    for (const p of c.provisions) if (overlaps(p, chunk.reference)) reasons.push({ kind: "changed_since_verified", sourceId: c.sourceId, provision: p });
  }
  for (const n of inputs.newerVersions ?? []) if (records.has(n.sourceId)) reasons.push({ kind: "newer_version_available", sourceId: n.sourceId, title: n.title, eventDate: n.eventDate });
  return reasons.length ? { state: BASIS_MAY_HAVE_CHANGED, reasons, note: noteOf(reasons) } : CURRENT;
}

/** One chunk's freshness. */
export function chunkFreshness(file: CorpusFile, chunk: CorpusChunk, inputs: FreshnessInputs): ChunkFreshness {
  return freshnessWith(file, chunk, inputs, recordsOf(file), newerText(file, inputs.checks));
}

/** Every chunk's freshness, by chunk id, in document order. */
export function corpusFreshness(file: CorpusFile, inputs: FreshnessInputs): Map<string, ChunkFreshness> {
  const records = recordsOf(file);
  const newer = newerText(file, inputs.checks);
  return new Map(file.chunks.map((c) => [c.chunkId, freshnessWith(file, c, inputs, records, newer)]));
}
