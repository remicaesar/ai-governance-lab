/**
 * Comparing two scans of one repository (M11.2; docs/REPO_ASSESSMENT.md,
 * "Rescan and diff"). Pure and deterministic: no database, no I/O.
 *
 * Findings are matched by fingerprint (detector, subject and path — not the
 * line). Within one fingerprint, findings are paired in three passes so a
 * moved line is never reported as a new finding:
 *   1. same line range and same evidence;
 *   2. same evidence on another line (the line moved);
 *   3. what is left, in line order (the evidence changed).
 * Anything still unpaired is added (only in the newer scan) or removed (only in
 * the older one). A pair is unchanged only when line range, evidence, detector
 * version, basis and confidence are all the same; otherwise it is changed and
 * lists what differs.
 *
 * Each difference gets a governance significance from SIGNIFICANCE_RULES, a
 * fixed table checked in order (first match wins; anything else is low).
 * "New" in a rule means the subject appears nowhere in the older scan;
 * "removed" means it appears nowhere in the newer one — so a dependency that
 * merely moves to another file is low, not a new provider.
 *
 * "Approval gate bypassed" (EMI-99) compares call sites of a gate
 * (approval-call:<name> findings) by count: a removed call site is high when
 * the gate is still defined in the newer scan (approval-gate:<name>) and the
 * newer scan has fewer call sites of it than the older one. A call that leaves
 * its file while the count holds (moved, or replaced by a call elsewhere) is
 * medium (approval-call-moved): the count cannot tell a move from a bypass plus
 * an unrelated new call. Within one file, leftover call sites are paired by
 * position, so a dropped call plus a different call added in the same file is
 * a changed pair: when its evidence changed it is also approval-call-moved
 * (medium); a call that only shifts lines is low. Calls in test and spec files
 * are not recorded by the scanner, so a new test calling the gate cannot hold
 * the count. When the gate definition goes too, the definition is rated by
 * oversight-removed and the dropped call is low. Matching is by count and
 * position, not call flow: these ratings are a review signal about whether the
 * action is still gated, not proof either way.
 *
 * Context (M1, detection research plan §6.1.1): a change to a finding in a
 * test, fixture or documentation file (lib/repo-scan/context.ts) is low
 * whatever the table says (rule "non-production"), and such findings do not
 * count when deciding whether a subject is new, gone or how many call sites a
 * gate has: only production findings do. So a provider a test already used is
 * still new when production code starts calling it, and a production kill
 * switch removed is still removed while a test mentions one. A finding stored
 * before M1 has no context; its path gives it.
 */
import { contextOfFinding } from "./context";
import { fingerprint } from "./scan";
import type { Confidence, FindingBasis, FindingCategory } from "./types";

export type DiffableFinding = {
  detectorId: string;
  detectorVersion: string;
  category: FindingCategory | string;
  subject: string;
  filePath: string;
  lineStart: number;
  lineEnd: number;
  evidence: string;
  confidence: Confidence | string;
  basis: FindingBasis | string;
  /** production | test | fixture | docs (M1); absent on a finding stored before M1, when the path decides. */
  context?: string | null;
};

export const CHANGE_KINDS = ["added", "removed", "changed", "unchanged"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = { added: "Added", removed: "Removed", changed: "Changed", unchanged: "Unchanged" };

export const SIGNIFICANCES = ["high", "medium", "low"] as const;
export type Significance = (typeof SIGNIFICANCES)[number];
export const SIGNIFICANCE_LABELS: Record<Significance, string> = { high: "High", medium: "Medium", low: "Low" };

/** What differs within a matched pair. */
export type ChangeField = "line" | "evidence" | "detector_version" | "basis" | "confidence";
export const CHANGE_FIELD_LABELS: Record<ChangeField, string> = { line: "line moved", evidence: "evidence changed", detector_version: "detector version changed", basis: "basis changed", confidence: "confidence changed" };

export type DiffEntry<B extends DiffableFinding, A extends DiffableFinding = B> = {
  kind: ChangeKind;
  /** The finding in the older scan (null when added). */
  before: B | null;
  /** The finding in the newer scan (null when removed). */
  after: A | null;
  /** For changed pairs: what differs. Empty otherwise. */
  changes: ChangeField[];
  /** null for unchanged findings. */
  significance: Significance | null;
  /** The SIGNIFICANCE_RULES id that matched, "non-production" for a test, fixture or docs change (always low), "other" for any other low change, null for unchanged. */
  rule: string | null;
  /** Why the significance was given, for the reader. */
  reason: string;
};

type RuleContext = {
  kind: ChangeKind;
  f: DiffableFinding;
  /** For changed pairs: what differs. */
  changes: ChangeField[];
  inBefore: (subject: string) => boolean;
  inAfter: (subject: string) => boolean;
  /** How many findings with this subject each scan has. */
  countBefore: (subject: string) => number;
  countAfter: (subject: string) => number;
};
export type SignificanceRule = { id: string; level: Exclude<Significance, "low">; label: string; applies: (x: RuleContext) => boolean };

const isPayment = (s: string) => s === "action:payment" || s.startsWith("payments:");
const isNew = (x: RuleContext) => x.kind === "added" && !x.inBefore(x.f.subject);
const isGone = (x: RuleContext) => x.kind === "removed" && !x.inAfter(x.f.subject);
const CALL = "approval-call:";
const isGateCall = (s: string) => s.startsWith(CALL);
const isGatedCall = (x: RuleContext) => x.f.category === "oversight" && isGateCall(x.f.subject) && x.inAfter(`approval-gate:${x.f.subject.slice(CALL.length)}`);
const isBypass = (x: RuleContext) => x.kind === "removed" && isGatedCall(x) && x.countAfter(x.f.subject) < x.countBefore(x.f.subject);
const isMovedCall = (x: RuleContext) => (x.kind === "removed" || (x.kind === "changed" && x.changes.includes("evidence"))) && isGatedCall(x);

/** The governance-significance table. Checked in order; the first rule that applies sets the level; otherwise low. */
export const SIGNIFICANCE_RULES: readonly SignificanceRule[] = [
  { id: "payment-new", level: "high", label: "New payment or financial action", applies: (x) => isNew(x) && isPayment(x.f.subject) },
  { id: "provider-new", level: "high", label: "New model provider", applies: (x) => isNew(x) && x.f.category === "provider" && !x.f.subject.startsWith("model:") },
  {
    id: "agent-tool-new",
    level: "high",
    label: "New agent, tool or external action",
    applies: (x) => isNew(x) && (x.f.subject.startsWith("tool:") || x.f.subject.startsWith("action:") || x.f.subject === "agent-loop" || x.f.category === "agent"),
  },
  { id: "approval-gate-bypassed", level: "high", label: "Approval gate bypassed", applies: isBypass },
  { id: "oversight-removed", level: "high", label: "Approval gate or oversight marker removed", applies: (x) => isGone(x) && x.f.category === "oversight" && !isGateCall(x.f.subject) },
  { id: "personal-data-new", level: "high", label: "New personal-data category", applies: (x) => isNew(x) && x.f.subject.startsWith("personal-data:") },
  { id: "approval-call-moved", level: "medium", label: "Approval call moved or replaced — check the old path still goes through a gate", applies: isMovedCall },
  { id: "model-changed", level: "medium", label: "Model id or version changed", applies: (x) => (isNew(x) || isGone(x)) && x.f.subject.startsWith("model:") },
  { id: "mcp-new", level: "medium", label: "New MCP server", applies: (x) => isNew(x) && x.f.category === "mcp" },
  { id: "deploy-logging-changed", level: "medium", label: "Deployment or logging configuration changed", applies: (x) => x.kind !== "unchanged" && (x.f.category === "deployment" || x.f.category === "logging") },
];

const changesOf = (a: DiffableFinding, b: DiffableFinding): ChangeField[] => {
  const out: ChangeField[] = [];
  if (a.lineStart !== b.lineStart || a.lineEnd !== b.lineEnd) out.push("line");
  if (a.evidence !== b.evidence) out.push("evidence");
  if (a.detectorVersion !== b.detectorVersion) out.push("detector_version");
  if (a.basis !== b.basis) out.push("basis");
  if (a.confidence !== b.confidence) out.push("confidence");
  return out;
};

const byLine = (a: DiffableFinding, b: DiffableFinding) => a.lineStart - b.lineStart || a.lineEnd - b.lineEnd;

function group<F extends DiffableFinding>(fs: F[]): Map<string, F[]> {
  const m = new Map<string, F[]>();
  for (const f of fs) {
    const k = fingerprint(f);
    m.set(k, [...(m.get(k) ?? []), f]);
  }
  for (const xs of m.values()) xs.sort(byLine);
  return m;
}

/** Pairs the findings of one fingerprint (see the module comment for the passes). */
function pairUp<B extends DiffableFinding, A extends DiffableFinding>(before: B[], after: A[]): { pairs: [B, A][]; removed: B[]; added: A[] } {
  const b = [...before];
  const a = [...after];
  const pairs: [B, A][] = [];
  const take = (match: (x: B, y: A) => boolean) => {
    for (let i = 0; i < b.length; ) {
      const j = a.findIndex((y) => match(b[i], y));
      if (j < 0) {
        i++;
        continue;
      }
      pairs.push([b[i], a[j]]);
      b.splice(i, 1);
      a.splice(j, 1);
    }
  };
  take((x, y) => x.lineStart === y.lineStart && x.lineEnd === y.lineEnd && x.evidence === y.evidence);
  take((x, y) => x.evidence === y.evidence);
  while (b.length && a.length) pairs.push([b.shift()!, a.shift()!]);
  return { pairs, removed: b, added: a };
}

/** Compares the findings of an older scan (`before`) with a newer one (`after`). */
export const NON_PRODUCTION_RULE = { id: "non-production", label: "Test, fixture or documentation context: never above low" } as const;

export function diffFindings<B extends DiffableFinding, A extends DiffableFinding = B>(before: B[], after: A[]): DiffEntry<B, A>[] {
  /** How many production findings each subject has (test, fixture and docs findings do not count). */
  const tally = (fs: DiffableFinding[]) => {
    const m = new Map<string, number>();
    for (const f of fs) if (contextOfFinding(f) === "production") m.set(f.subject, (m.get(f.subject) ?? 0) + 1);
    return m;
  };
  const nb = tally(before);
  const na = tally(after);
  const ctx = { inBefore: (s: string) => nb.has(s), inAfter: (s: string) => na.has(s), countBefore: (s: string) => nb.get(s) ?? 0, countAfter: (s: string) => na.get(s) ?? 0 };
  const gb = group(before);
  const ga = group(after);
  const out: DiffEntry<B, A>[] = [];
  const classify = (kind: ChangeKind, b: B | null, a: A | null, changes: ChangeField[] = []): DiffEntry<B, A> => {
    if (kind === "unchanged") return { kind, before: b, after: a, changes, significance: null, rule: null, reason: "" };
    const f: DiffableFinding = (a ?? b)!;
    if (contextOfFinding(f) !== "production") return { kind, before: b, after: a, changes, significance: "low", rule: NON_PRODUCTION_RULE.id, reason: NON_PRODUCTION_RULE.label };
    const rule = SIGNIFICANCE_RULES.find((r) => r.applies({ kind, f, changes, ...ctx }));
    return rule
      ? { kind, before: b, after: a, changes, significance: rule.level, rule: rule.id, reason: rule.label }
      : { kind, before: b, after: a, changes, significance: "low", rule: "other", reason: "No rule in the significance table applies" };
  };
  for (const key of [...new Set([...gb.keys(), ...ga.keys()])]) {
    const { pairs, removed, added } = pairUp(gb.get(key) ?? [], ga.get(key) ?? []);
    for (const [b, a] of pairs) {
      const changes = changesOf(b, a);
      out.push(classify(changes.length ? "changed" : "unchanged", b, a, changes));
    }
    for (const b of removed) out.push(classify("removed", b, null));
    for (const a of added) out.push(classify("added", null, a));
  }
  const rank = (e: DiffEntry<B, A>) => (e.significance ? SIGNIFICANCES.indexOf(e.significance) : SIGNIFICANCES.length);
  const at = (e: DiffEntry<B, A>): DiffableFinding => (e.after ?? e.before)!;
  return out.sort((x, y) => rank(x) - rank(y) || at(x).filePath.localeCompare(at(y).filePath) || at(x).lineStart - at(y).lineStart || at(x).subject.localeCompare(at(y).subject));
}

export type DiffCounts = Record<ChangeKind, number> & Record<Significance, number>;

export function countDiff(entries: { kind: ChangeKind; significance: Significance | null }[]): DiffCounts {
  const c: DiffCounts = { added: 0, removed: 0, changed: 0, unchanged: 0, high: 0, medium: 0, low: 0 };
  for (const e of entries) {
    c[e.kind]++;
    if (e.significance) c[e.significance]++;
  }
  return c;
}
