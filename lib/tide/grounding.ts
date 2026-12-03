/**
 * M8 (TIDE 6, docs/TIDE.md "Grounded review"): the deterministic half of the
 * grounded Claude review. Pure functions, no network, no file access.
 *
 * - Selection: for each change sent for review, the obligation-to-signal map
 *   (data/signal-map/v1.json, M7) picks the entries whose signals match the
 *   change, and those entries' corpus chunks (data/corpus, M6) are sent
 *   verbatim with the Library's status and the chunk's freshness (M13,
 *   lib/corpus/freshness.ts), within a token budget. The review
 *   may cite only these chunks, each only for a change it was selected for,
 *   and under the conditions of the entries that selected it for that change.
 * - Verification: every quote Claude returns must occur in what it was sent:
 *   a diff quote on the named line (±2) of the redacted diff's old or new
 *   side, a provision quote in the cited chunk's text, both after whitespace
 *   normalisation only. A claim that fails is removed and counted; the rest
 *   of the review stands (decision D10(a)).
 * - Conditions: `applies_if` must be one the map entries that selected the
 *   chunk for that change carry, and neither it nor the chunk's scope for that
 *   change (every such entry's tier or roles) may be ruled out by the
 *   owner-declared system facts.
 */
import { CORPORA, seedFreshness } from "@/lib/corpus";
import type { ChunkFreshness } from "@/lib/corpus/freshness";
import type { CorpusFile } from "@/lib/corpus/schema";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { seedBasis, SIGNAL_MAP, signalMatches, splitChunkId, type BasisOf } from "@/lib/signal-map";
import type { SignalMapEntry, SignalMapFile, SignalMapRole, SignalMapTier } from "@/lib/signal-map/schema";
import { normaliseQuote } from "./quotes";
import type { AppliesIf } from "./schema";
import type { SystemFacts } from "./system-facts";

export { MIN_PROVISION_QUOTE, normaliseQuote, verifyProvisionQuote } from "./quotes";

/** The provision text sent with one review, at most (an estimate: about 40,000 characters). */
export const MAX_PROVISION_TOKENS = 10_000;
/** A deterministic token estimate (about four characters a token), used only for the budget. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** A diff quote shorter than this (whitespace normalised) proves nothing and is refused. */
export const MIN_EVIDENCE_QUOTE = 4;
/** How far from the named line a diff quote may be. */
export const EVIDENCE_LINE_SLACK = 2;

export type SentChunk = {
  chunkId: string;
  sourceId: string;
  instrument: string;
  reference: string;
  heading: string[];
  text: string;
  /** The Library's status for the reference when the review was built (the checker bundle's reference data). */
  status: VerificationStatus;
  /** Whether the chunk's basis may have changed, and why (M13; the checker bundle's reference data). */
  freshness: ChunkFreshness;
};

/** A chunk sent for one change, with what the map entries that selected it for that change allow. */
export type ChunkScope = {
  chunkId: string;
  /** The conditions the review may state this chunk under for this change. */
  appliesIf: AppliesIf[];
  /** The signal-map entries that selected it for this change, with the tier and roles each states it under. */
  entries: { id: string; tier: SignalMapTier; roles: SignalMapRole[] }[];
};

export type ChangeGrounding = {
  /** The map entries the change matches, with the provisions they rest on that the corpus does not hold yet (named, never citable). */
  entries: { id: string; title: string; notYetInCorpus: string[] }[];
  /** The chunks sent for this change, in the order sent, each with its scope for this change. */
  chunks: ChunkScope[];
  /** Chunks the change's entries name that the budget left out. */
  chunksNotSent: number;
};

export type Selection = { chunks: SentChunk[]; perTarget: Map<string, ChangeGrounding>; chunksNotSent: number; tokens: number };

type TargetLike = { id: string; change: { category: string; subject: string } };

/** The conditions a map entry's tier and roles allow a chunk to be stated under. */
function entryConditions(e: SignalMapEntry): AppliesIf[] {
  const c = e.appliesIf;
  const roles = c.roles.map((r) => r as AppliesIf);
  if (c.tier === "high-risk") return ["high_risk", ...roles];
  if (c.tier === "gpai-model") return ["gpai_provider", ...roles];
  if (c.tier === "any-ai-system") return ["always", ...roles];
  return [];
}

const label = (sourceId: string, reference: string, corpora: readonly CorpusFile[]) => {
  const inst = corpora.find((c) => c.sourceId === sourceId)?.instrument;
  return reference ? `${inst ?? sourceId} ${reference}` : (inst ?? sourceId);
};

/**
 * The chunks to send and, for each change, the entries and chunks it is
 * reviewed against. Deterministic: changes in the order given (high first,
 * as reviewTargets sorts them), then entries in the map's order, then each
 * entry's provisions in order; a chunk is sent once. A chunk that would take
 * the total over the budget is left out (counted) and the next is tried.
 */
export function selectProvisions(
  targets: TargetLike[],
  opts: { budgetTokens?: number; map?: SignalMapFile; corpora?: readonly CorpusFile[]; statusOf?: BasisOf; freshnessOf?: (chunkId: string) => ChunkFreshness } = {},
): Selection {
  const budget = opts.budgetTokens ?? MAX_PROVISION_TOKENS;
  const map = opts.map ?? SIGNAL_MAP;
  const corpora = opts.corpora ?? CORPORA;
  const statusOf = opts.statusOf ?? seedBasis;
  const freshnessOf = opts.freshnessOf ?? seedFreshness;
  const byId = new Map(corpora.flatMap((f) => f.chunks.map((c) => [c.chunkId, { file: f, chunk: c }] as const)));
  const sent = new Map<string, SentChunk>();
  const refused = new Set<string>();
  const perTarget = new Map<string, ChangeGrounding>();
  let tokens = 0;
  for (const t of targets) {
    const entries = map.entries.filter((e) => e.signals.some((s) => signalMatches(s, t.change)));
    const g: ChangeGrounding = { entries: entries.map((e) => ({ id: e.id, title: e.title, notYetInCorpus: e.notYetInCorpus.map((n) => label(n.sourceId, n.reference, corpora)) })), chunks: [], chunksNotSent: 0 };
    for (const e of entries)
      for (const chunkId of e.provisions) {
        const found = byId.get(chunkId);
        if (!found) continue;
        let s = sent.get(chunkId);
        if (!s && !refused.has(chunkId)) {
          const cost = estimateTokens(found.chunk.text);
          if (tokens + cost > budget) refused.add(chunkId);
          else {
            const { sourceId, reference } = splitChunkId(chunkId);
            s = { chunkId, sourceId, instrument: found.file.instrument, reference, heading: found.chunk.heading, text: found.chunk.text, status: statusOf(sourceId, reference).status, freshness: freshnessOf(chunkId) };
            sent.set(chunkId, s);
            tokens += cost;
          }
        }
        if (!s) {
          g.chunksNotSent++;
          continue;
        }
        let scope = g.chunks.find((x) => x.chunkId === chunkId);
        if (!scope) g.chunks.push((scope = { chunkId, appliesIf: ["unknown_needs_facts"], entries: [] }));
        scope.entries.push({ id: e.id, tier: e.appliesIf.tier, roles: e.appliesIf.roles });
        for (const a of entryConditions(e)) if (!scope.appliesIf.includes(a)) scope.appliesIf.push(a);
      }
    perTarget.set(t.id, g);
  }
  return { chunks: [...sent.values()], perTarget, chunksNotSent: refused.size, tokens };
}

export const allowedAppliesIf = (scope: Pick<ChunkScope, "appliesIf">, a: AppliesIf) => scope.appliesIf.includes(a);

const roleContradicts = (role: SignalMapRole, facts: SystemFacts) => (role === "provider" ? facts.role === "deployer" : facts.role === "provider");

/**
 * Whether the owner-declared facts make a claim false (the review should have
 * abstained as not applicable): the stated condition itself, or the chunk's
 * scope, when for every entry that selected it for the change the facts rule
 * out its tier (a high-risk entry on a declared not-high-risk system) or each
 * of its roles.
 */
export function contradictsFacts(a: AppliesIf, scope: Pick<ChunkScope, "entries">, facts: SystemFacts | null): boolean {
  if (!facts) return false;
  if (a === "high_risk" && facts.riskTier === "not-high-risk") return true;
  if ((a === "provider" || a === "gpai_provider") && facts.role === "deployer") return true;
  if (a === "deployer" && facts.role === "provider") return true;
  return (
    scope.entries.length > 0 &&
    scope.entries.every((e) => (e.tier === "high-risk" && facts.riskTier === "not-high-risk") || (e.roles.length > 0 && e.roles.every((r) => roleContradicts(r, facts))))
  );
}

// ---------------------------------------------------------------- quotes

type Side = { old: Map<number, string>; new: Map<number, string> };
/** The diff's lines by file (old and new path both point at the file) and side. */
export type DiffIndex = Map<string, Side>;

const unquote = (p: string) => p.replace(/^"(.*)"$/, "$1");

/** Indexes a unified `git diff`: each file's old-side and new-side lines by line number. */
export function indexDiff(diff: string): DiffIndex {
  const index: DiffIndex = new Map();
  let file: Side | null = null;
  let oldLine = 0;
  let newLine = 0;
  let oldLeft = 0;
  let newLeft = 0;
  const register = (p: string | undefined) => {
    if (!file || !p || p === "/dev/null") return;
    const path = unquote(p).replace(/^[ab]\//, "");
    if (!index.has(path)) index.set(path, file);
  };
  for (const line of diff.split("\n")) {
    if (oldLeft > 0 || newLeft > 0) {
      const tag = line[0];
      const body = line.slice(1);
      if (tag === " " || (line === "" && oldLeft > 0 && newLeft > 0)) {
        file!.old.set(oldLine++, body);
        file!.new.set(newLine++, body);
        oldLeft--;
        newLeft--;
        continue;
      }
      if (tag === "-" && oldLeft > 0) {
        file!.old.set(oldLine++, body);
        oldLeft--;
        continue;
      }
      if (tag === "+" && newLeft > 0) {
        file!.new.set(newLine++, body);
        newLeft--;
        continue;
      }
      if (tag === "\\") continue;
      oldLeft = newLeft = 0;
    }
    const git = /^diff --git (?:"?a\/(.+?)"?) (?:"?b\/(.+?)"?)$/.exec(line);
    if (git) {
      file = { old: new Map(), new: new Map() };
      register(git[1]);
      register(git[2]);
      continue;
    }
    if (!file) continue;
    const header = /^(?:---|\+\+\+) (.+)$/.exec(line);
    if (header) {
      register(header[1].replace(/\t.*$/, ""));
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]);
      oldLeft = hunk[2] === undefined ? 1 : Number(hunk[2]);
      newLine = Number(hunk[3]);
      newLeft = hunk[4] === undefined ? 1 : Number(hunk[4]);
    }
  }
  return index;
}

export type EvidenceCheck = { ok: true; side: "old" | "new"; lines: [number, number] } | { ok: false };

/**
 * A diff quote is grounded when it occurs, whitespace normalised, within the
 * named line ±EVIDENCE_LINE_SLACK on the file's new side (tried first) or old
 * side. `lines` are the lines the match spans, for the prompt-line rule.
 */
export function verifyEvidenceQuote(e: { file: string; line: number; quote: string }, index: DiffIndex): EvidenceCheck {
  const q = normaliseQuote(e.quote);
  const side = index.get(e.file.replace(/^\.?\//, ""));
  if (!side || q.length < MIN_EVIDENCE_QUOTE || !Number.isInteger(e.line) || e.line < 1) return { ok: false };
  for (const name of ["new", "old"] as const) {
    const lines = side[name];
    const window: [number, string][] = [];
    for (let n = e.line - EVIDENCE_LINE_SLACK; n <= e.line + EVIDENCE_LINE_SLACK; n++) if (lines.has(n)) window.push([n, normaliseQuote(lines.get(n)!)]);
    if (!window.length) continue;
    // Join the window's lines with one space and map every offset back to its line.
    let joined = "";
    const starts: number[] = [];
    for (const [, text] of window) {
      if (joined) joined += " ";
      starts.push(joined.length);
      joined += text;
    }
    const at = joined.indexOf(q);
    if (at < 0) continue;
    const lineOf = (offset: number) => {
      let i = 0;
      while (i + 1 < starts.length && starts[i + 1] <= offset) i++;
      return window[i][0];
    };
    return { ok: true, side: name, lines: [lineOf(at), lineOf(at + q.length - 1)] };
  }
  return { ok: false };
}
