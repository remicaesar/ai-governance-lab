/**
 * The obligation-to-signal map v1 and the crosswalk scaffold (docs/SIGNAL_MAP.md).
 *
 * The map links corpus provisions to detector signals. It is lab
 * interpretation (a draft view): a matching finding is evidence to look at,
 * a missing one proves nothing, and no signal ever sets an obligation's
 * status. Statuses are read from the Library when the map is used: from the
 * reference data here (pure, no database), or from a study database in
 * lib/services/signal-map.ts.
 */
import mapJson from "@/data/signal-map/v1.json";
import crosswalkJson from "@/data/frameworks/crosswalk.json";
import { QUESTIONS, type Indication, type ScreeningAnswers, type ScreeningResult } from "@/lib/assessment/classification";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { DETECTORS } from "@/lib/repo-scan/detectors/registry";
import { APPROVAL_CALL_DETECTOR } from "@/lib/repo-scan/detectors/oversight";
import type { FindingCategory } from "@/lib/repo-scan/types";
import { seedProvisionBasis, seedRecord } from "@/lib/sources/seed-basis";
import type { ProvisionBasis } from "@/lib/sources/provisions";
import { crosswalkFileSchema, signalMapFileSchema, type CrosswalkFile, type CrosswalkNode, type SignalMapEntry, type SignalMapFile } from "./schema";

export const SIGNAL_MAP: SignalMapFile = signalMapFileSchema.parse(mapJson);
export const CROSSWALK: CrosswalkFile = crosswalkFileSchema.parse(crosswalkJson);

/** Every finding category a registered detector declares, including the scan-level approval-call pass. */
export function registryCategories(): Set<FindingCategory> {
  return new Set<FindingCategory>([...DETECTORS.flatMap((d) => d.categories), APPROVAL_CALL_DETECTOR.category]);
}

/** Whether a finding matches a signal: same category, and the subject exactly, by prefix (pattern ending in `*`) or any (`*`). */
export function signalMatches(signal: { category: FindingCategory; subject: string }, finding: { category: string; subject: string }): boolean {
  if (signal.category !== finding.category) return false;
  return signal.subject.endsWith("*") ? finding.subject.startsWith(signal.subject.slice(0, -1)) : finding.subject === signal.subject;
}

// ---------------------------------------------------------------- applies-if

/** Whether the screening asks a question on these answers: one it does not ask (a US question without a US nexus) cannot hold. */
const asked = (question: string, answers: ScreeningAnswers) => QUESTIONS.find((q) => q.id === question)?.relevantIf?.(answers) ?? true;

const fromAnswer = (v: string | undefined, accepted: string[]): Indication => (v === undefined || v === "" || v === "unknown" ? "undetermined" : accepted.includes(v) ? "indicated" : "not_indicated_on_answers");

/** All of: any not indicated makes the whole not indicated; otherwise any undetermined makes it undetermined. */
function all(parts: Indication[]): Indication {
  if (parts.includes("not_indicated_on_answers")) return "not_indicated_on_answers";
  return parts.includes("undetermined") ? "undetermined" : "indicated";
}

/** Any of: one indicated is enough; otherwise undetermined if one is. */
function any(parts: Indication[]): Indication {
  if (parts.includes("indicated")) return "indicated";
  return parts.includes("undetermined") ? "undetermined" : "not_indicated_on_answers";
}

/**
 * Whether an entry's condition holds on a saved screening: its screening
 * answers (all of, or any of), and for an AI Act tier also its roles (any
 * of) and the tier. The `screening-answers` tier reads the answers alone, so
 * an obligation outside the AI Act does not depend on the AI Act applying.
 * The result is a screening indication, never a legal classification.
 */
export function entryApplies(entry: SignalMapEntry, result: ScreeningResult, answers: ScreeningAnswers): Indication {
  const c = entry.appliesIf;
  const parts = c.answers.map((a) => (asked(a.question, answers) ? fromAnswer(answers[a.question], a.oneOf) : "not_indicated_on_answers"));
  const answered = c.answersMatch === "any" ? any(parts) : all(parts);
  if (c.tier === "screening-answers") return answered;
  const role = any(c.roles.map((r) => result.roles[r]));
  // The screening rates the high-risk route on its own facts, so a high-risk duty also needs the AI Act to apply.
  // A general-purpose AI model is not an AI system, so the GPAI tier needs the AI Act's reach (EU nexus, no Art. 2 exclusion), not applicability.
  const gpaiReach = () => all([result.euNexus?.status ?? "undetermined", fromAnswer(answers["excluded_scope"], ["no"]), fromAnswer(answers["g_is_gpai_model"], ["yes"])]);
  const tier = c.tier === "high-risk" ? all([result.applicability, result.highRisk.status]) : c.tier === "gpai-model" ? gpaiReach() : result.applicability;
  return all([role, tier, answered]);
}

// ---------------------------------------------------------------- statuses

export type ProvisionWithStatus = { chunkId: string; sourceId: string; reference: string; status: VerificationStatus; statusReason: string };
export type GapWithStatus = SignalMapEntry["notYetInCorpus"][number] & { status: VerificationStatus; statusReason: string };
export type EntryWithStatus = Omit<SignalMapEntry, "provisions" | "notYetInCorpus"> & {
  provisions: ProvisionWithStatus[];
  notYetInCorpus: GapWithStatus[];
  /** False when the entry rests only on provisions the corpus does not hold yet: nothing in it can be cited until the corpus adds them. */
  citable: boolean;
};
export type BasisOf = (sourceId: string, reference: string) => ProvisionBasis;

/** The reference data's basis for a provision (deriveProvisionBasis on the seed record). */
export const seedBasis: BasisOf = (sourceId, reference) => seedProvisionBasis(seedRecord(sourceId), reference);

export const splitChunkId = (chunkId: string) => {
  const i = chunkId.indexOf("#");
  return { sourceId: chunkId.slice(0, i), reference: chunkId.slice(i + 1) };
};

/** The map with each provision's status as `basisOf` reads it (default: the Library's reference data). */
export function signalMapWithStatus(basisOf: BasisOf = seedBasis, map: SignalMapFile = SIGNAL_MAP): Omit<SignalMapFile, "entries"> & { entries: EntryWithStatus[] } {
  return {
    ...map,
    entries: map.entries.map((e) => ({
      ...e,
      provisions: e.provisions.map((chunkId) => {
        const { sourceId, reference } = splitChunkId(chunkId);
        const b = basisOf(sourceId, reference);
        return { chunkId, sourceId, reference, status: b.status, statusReason: b.reason };
      }),
      notYetInCorpus: e.notYetInCorpus.map((g) => {
        const b = basisOf(g.sourceId, g.reference);
        return { ...g, status: b.status, statusReason: b.reason };
      }),
      citable: e.provisions.length > 0,
    })),
  };
}

export type NodeWithStatus = CrosswalkNode & { status: VerificationStatus; statusReason: string };

/** The crosswalk with each node's status as `basisOf` reads it on its Library record. */
export function crosswalkWithStatus(basisOf: BasisOf = seedBasis, cw: CrosswalkFile = CROSSWALK): Omit<CrosswalkFile, "nodes"> & { nodes: NodeWithStatus[] } {
  return {
    ...cw,
    nodes: cw.nodes.map((n) => {
      const b = basisOf(n.sourceId, n.ref);
      return { ...n, status: b.status, statusReason: b.reason };
    }),
  };
}
