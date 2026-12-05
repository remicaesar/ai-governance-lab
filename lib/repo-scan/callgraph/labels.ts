/**
 * Owner-accepted call-graph labels (M11c; detection research plan §6.1 item
 * 6, the IRIS pattern). In a module of its own, without the parser, so the
 * diff (lib/repo-scan/diff.ts) and the workspace services can read it.
 *
 * - Candidates. The call graph (./index.ts) lists, deterministically, the
 *   functions on a tool's path to a side effect whose names the gate detector
 *   does not classify (gate candidates: "is checkWithSupervisor an approval
 *   gate?") and the library calls a tool reaches that no sink pattern, logger
 *   or model-call shape classifies (side-effect candidates: "is
 *   sms.messages.create a side effect?"). They are stored with the scan.
 * - Suggestions. Only `npm run assist -- <scan> --task label` sends
 *   candidates to a model (lib/services/model-assist.ts); a yes is stored as
 *   a pending model suggestion with the model's reason, and changes nothing.
 * - Labels. A suggestion the owner accepts is a label for that repository
 *   (connection). The next scan of it walks with every accepted label: a gate
 *   label makes the function an approval gate (a definition finding from
 *   LABEL_GATE_DETECTOR, and its call sites count like any gate's), a
 *   side-effect label makes the library call a sink of kind LABELLED_SINK.
 *   The scan's notes name the labels it applied (labelsNote), so a later
 *   comparison knows which ones were new.
 *
 * Labels only add gates and side effects, so they can only raise a rating
 * (decision 1a, M11a): the count heuristic stays the floor for every gate
 * call, and a side effect only adds paths. Pending and rejected suggestions
 * are never read by a scan.
 */
import { z } from "zod";

export const LABEL_KINDS = ["gate", "side-effect"] as const;
export type LabelKind = (typeof LABEL_KINDS)[number];
export const LABEL_KIND_LABELS: Record<LabelKind, string> = { gate: "approval gate", "side-effect": "side effect" };

/** The labels a scan applies: gate function names and side-effecting library callees, each with the accepted suggestion it comes from (S12). */
export type CallGraphLabels = { gates: { name: string; ref: string }[]; sideEffects: { callee: string; ref: string }[] };

/** The definition finding of a function an accepted gate label names. */
export const LABEL_GATE_DETECTOR = { id: "oversight.approval-label", version: "1", category: "oversight" } as const;
/** The sink kind of a library call an accepted side-effect label names. */
export const LABELLED_SINK = "labelled";

/** A function name (gate) or a library callee of plain names joined by dots (side effect). */
export const GATE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
export const CALLEE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*){0,7}$/;
const MAX_NAME = 200;

/** Bounds on what one scan stores: candidates, tools named per candidate, lines of code per candidate. */
export const MAX_LABEL_CANDIDATES = 60;
export const MAX_CANDIDATE_TOOLS = 5;
export const MAX_CANDIDATE_CODE_LINES = 8;
/** At most this many accepted labels of each kind are applied to a scan. */
export const MAX_LABELS = 100;

export const labelCandidateSchema = z
  .object({
    kind: z.enum(LABEL_KINDS),
    /** The function's name (gate) or the call's callee text (side effect). */
    name: z.string().min(1).max(MAX_NAME),
    /** Where the gate is defined, or where the call is made. */
    file: z.string().min(1).max(1000),
    line: z.number().int().positive(),
    /** The tools whose paths it is on (sorted, capped). */
    tools: z.array(z.string().max(200)).max(MAX_CANDIDATE_TOOLS),
    /** A short excerpt: the definition's first lines, or the call's line; each line redacted and cut like any evidence snippet. */
    code: z.array(z.string().max(400)).max(MAX_CANDIDATE_CODE_LINES),
  })
  .strict();
export type LabelCandidate = z.infer<typeof labelCandidateSchema>;

export const isLabelName = (kind: LabelKind, name: string) => name.length <= MAX_NAME && (kind === "gate" ? GATE_NAME : CALLEE_NAME).test(name);

/** The labels to apply: well-formed names only, one entry per name (the lowest suggestion kept), sorted, capped. */
export function normaliseLabels(labels: CallGraphLabels | undefined): CallGraphLabels {
  const pick = <K extends "name" | "callee">(xs: ({ ref: string } & Record<K, string>)[], key: K, kind: LabelKind) => {
    const by = new Map<string, { ref: string } & Record<K, string>>();
    for (const x of xs) {
      if (!isLabelName(kind, x[key]) || !/^S\d+$/.test(x.ref)) continue;
      const had = by.get(x[key]);
      if (!had || Number(x.ref.slice(1)) < Number(had.ref.slice(1))) by.set(x[key], x);
    }
    return [...by.values()].sort((a, b) => a[key].localeCompare(b[key])).slice(0, MAX_LABELS);
  };
  return { gates: pick(labels?.gates ?? [], "name", "gate"), sideEffects: pick(labels?.sideEffects ?? [], "callee", "side-effect") };
}

const NOTE_PREFIX = "Owner-accepted call-graph labels (M11c) applied: ";

/** The scan note naming the labels a scan applied, or null when it applied none. */
export function labelsNote(labels: CallGraphLabels): string | null {
  const parts = [...labels.gates.map((g) => `gate ${g.name} (${g.ref})`), ...labels.sideEffects.map((x) => `side effect ${x.callee} (${x.ref})`)];
  return parts.length ? `${NOTE_PREFIX}${parts.join("; ")}.` : null;
}

/** The labels a scan applied, read back from its notes (a scan before M11c, or one with no accepted label, applied none). */
export function labelsOfNotes(notes: readonly string[]): { gates: Set<string>; sideEffects: Set<string> } {
  const out = { gates: new Set<string>(), sideEffects: new Set<string>() };
  for (const n of notes) {
    if (!n.startsWith(NOTE_PREFIX) || !n.endsWith(".")) continue;
    for (const part of n.slice(NOTE_PREFIX.length, -1).split("; ")) {
      const m = /^(gate|side effect) (\S+) \(S\d+\)$/.exec(part);
      if (!m) continue;
      if (m[1] === "gate") out.gates.add(m[2]);
      else out.sideEffects.add(m[2]);
    }
  }
  return out;
}
