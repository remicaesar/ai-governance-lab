/**
 * M13 (docs/CORPUS.md, "Freshness"): chunk-level freshness. Pure: the caller
 * loads the developments and source checks (from the reference data in the
 * TIDE checker, from a study database in the app).
 *
 * A chunk is "basis may have changed" when, for its record (the record whose
 * status it takes, or the record its text was cut from: both number their
 * provisions as the chunk does; an amending act it is also cited as does not):
 *
 * - a pending development (a watch-list item) whose effect is "basis" (an
 *   amendment, corrigendum or delegated act changing or supplementing the
 *   instrument itself) names, in `affects`, the whole record, or a provision
 *   that contains the chunk or that the chunk contains;
 * - the newest successful reading of the text it was cut from is newer than
 *   the reading it was cut from and has different text: then, when that
 *   reading hashes the chunk's provision and the build recorded the hash the
 *   refresh gives it (`refreshHash`), only if the two differ or the
 *   provision could no longer be located (each with its own note); otherwise
 *   the document as a whole;
 * - the Library's own freshness (lib/sources/freshness.ts) found a provision
 *   covering it changed since verified (the app supplies this).
 *
 * A pending development whose effect is "related" (a harmonised standard,
 * guidance, a template, a code of practice, implementing rules, a
 * ratification, a compliance date) does not change the provision's text: it
 * is listed under `related` with its own note and never changes the state.
 *
 * Freshness is a caveat for whoever reads the chunk, never a status: nothing
 * here changes a verification status or marks anything verified. It takes no
 * clock: a watch-list item is pending until a person records otherwise, not
 * until its expected date passes.
 */
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { SUCCESS_OUTCOMES } from "@/lib/sources/freshness";
import { covers } from "@/lib/sources/provisions";
import { parseAffects, type DevelopmentEffect } from "@/lib/validation/developments";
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
  effect: DevelopmentEffect;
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
};

/** A pending development as it concerns one chunk: which item, when it is expected, and the affects entry that matched. */
export type WatchedDevelopment = { key: string | null; title: string; expected: string; sourceId: string | null; verificationStatus: VerificationStatus; affects: string };

export type FreshnessReason =
  | ({ kind: "pending_development" } & WatchedDevelopment)
  | { kind: "provision_changed"; sourceId: string; checkedAt: string }
  | { kind: "provision_not_located"; sourceId: string; checkedAt: string }
  | { kind: "document_changed"; sourceId: string; checkedAt: string }
  | { kind: "changed_since_verified"; sourceId: string; provision: string };

export type ChunkFreshness = {
  state: ChunkFreshnessState;
  /** Why, in a fixed order: pending developments (in the order given), then the text, then the Library's findings. */
  reasons: FreshnessReason[];
  /** One sentence for an agent's input or a reader; "" when current. */
  note: string;
  /** Pending related developments (effect "related"): context only, never a reason, whatever the state. */
  related: WatchedDevelopment[];
  /** One sentence on them; "" when none. */
  relatedNote: string;
};

export const CURRENT: ChunkFreshness = Object.freeze({ state: "current", reasons: [], note: "", related: [], relatedNote: "" }) as ChunkFreshness;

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

const watched = (d: WatchedDevelopment) => `"${d.title}" (watch list, expected ${d.expected}, ${STATUS_WORD[d.verificationStatus]})`;

function noteOf(reasons: FreshnessReason[]): string {
  const parts = reasons.map((r) => {
    switch (r.kind) {
      case "pending_development":
        return `pending development ${watched(r)}`;
      case "provision_changed":
        return `a newer reading of the source text (${r.checkedAt.slice(0, 10)}) has different text for this provision`;
      case "provision_not_located":
        return `a newer reading of the source text (${r.checkedAt.slice(0, 10)}) could not locate this provision`;
      case "document_changed":
        return `a newer reading of the source text (${r.checkedAt.slice(0, 10)}) differs from the text this chunk was cut from`;
      case "changed_since_verified":
        return `the Library found ${r.provision} changed since it was verified`;
    }
  });
  return parts.length ? `Basis may have changed: ${parts.join("; ")}.` : "";
}

const relatedNoteOf = (related: WatchedDevelopment[]) =>
  related.length ? `Related development pending (it does not change this provision's text): ${related.map(watched).join("; ")}.` : "";

function freshnessWith(file: CorpusFile, chunk: CorpusChunk, inputs: FreshnessInputs, records: Set<string>, newer: FreshnessCheck | null): ChunkFreshness {
  const reasons: FreshnessReason[] = [];
  const related: WatchedDevelopment[] = [];
  for (const d of inputs.developments) {
    if (!d.pending) continue;
    const hit = d.affects.find((a) => {
      const { sourceId, reference } = parseAffects(a);
      return records.has(sourceId) && (reference === null || overlaps(reference, chunk.reference));
    });
    if (!hit) continue;
    const w: WatchedDevelopment = { key: d.key, title: d.title, expected: d.eventDate, sourceId: d.sourceId, verificationStatus: asStatus(d.verificationStatus), affects: hit };
    if (d.effect === "related") related.push(w);
    else reasons.push({ kind: "pending_development", ...w });
  }
  if (newer) {
    const h = newer.provisionHashes[chunk.reference];
    const at = { sourceId: newer.sourceId, checkedAt: newer.checkedAt };
    if (h === undefined || chunk.refreshHash === null) reasons.push({ kind: "document_changed", ...at });
    else if (h === null) reasons.push({ kind: "provision_not_located", ...at });
    else if (h !== chunk.refreshHash) reasons.push({ kind: "provision_changed", ...at });
  }
  for (const c of inputs.changedSinceVerified ?? []) {
    if (!records.has(c.sourceId)) continue;
    for (const p of c.provisions) if (overlaps(p, chunk.reference)) reasons.push({ kind: "changed_since_verified", sourceId: c.sourceId, provision: p });
  }
  if (!reasons.length && !related.length) return CURRENT;
  return { state: reasons.length ? BASIS_MAY_HAVE_CHANGED : "current", reasons, note: noteOf(reasons), related, relatedNote: relatedNoteOf(related) };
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
