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
 * Call graph (M11a, research plan §6.1 item 6). The tree-sitter call graph's
 * verdicts (gated-path:<tool> and ungated-path:<tool> findings,
 * lib/repo-scan/callgraph) name the gates on each tool's paths. A gate call
 * removed, moved or edited is a bypass (high) when a tool whose paths were
 * all gated before, that gate among them, has an ungated path after, or when
 * a tool that already had an ungated path no longer names that gate on any
 * path (the gate still defined either way); the newly ungated tool path is
 * itself rated high by the same rule. The call graph only raises a rating:
 * the count heuristic above stays the floor for every gate call, so a call
 * the graph cannot see (a file it could not index, a batch job no tool
 * reaches, a tool whose walk was cut short) and a count drop the graph does
 * not explain are rated exactly as without it. Every reason says which method
 * rated it ("call graph" or "count heuristic"). A scan stored before M11a has
 * no call-graph verdicts, so a comparison with one uses the count heuristic
 * alone.
 *
 * Data flow (M11b). Personal data reaching a provider call
 * (personal-data-to-provider:<category>:<provider>) is high when that
 * category reached that provider nowhere in the older scan, medium when it
 * is another path for a category the provider already received (the newer
 * scan has more production findings of that subject, so a flow that only
 * moves to another file is low); a model call
 * that had a logging call in its function and no longer does
 * (model-call-unlogged:<provider> added where the file has fewer
 * model-call-logged:<provider>) is medium. Like M11a, these only raise: they
 * rate the new subjects, and no existing rule's rating changes (the logger
 * findings are not logging markers, so their edits and removals are not
 * deploy-logging-changed). A scan stored before M11b carries no data-flow
 * findings, so a comparison against one (`opts.beforeScanner` older than
 * DATA_FLOW_SCANNER, which M11d raised: a scan before it found its flows by
 * the older model-call rule) leaves them low, and so does one against a scan whose
 * data flow did not run over the whole repository (`opts.beforeScan`: a time
 * cap, findings cap or file cap reached, or the call graph failed): a flow it
 * left out is not new. Nor is a flow whose path runs through a file the older
 * scan did not index (its `reachability-fallback` markers). The files on a
 * flow's path come from the finding's structured hops (`flowPath`, M11d),
 * every hop even where the evidence elides some; a flow stored before M11d
 * has none, and its evidence text is read instead (an elided hop then makes
 * the flow not comparable when the older scan left any file unindexed), which
 * its reason says.
 *
 * Owner-accepted labels (M11c, lib/repo-scan/callgraph/labels.ts). A scan
 * walks with the gate and side-effect labels the owner has accepted, and its
 * notes name them. Labels only add gates and side effects, so they only raise:
 * a gate a label names counts like any gate (its call sites, the bypass rule,
 * its definition going away), and a side effect adds paths. A label is not a
 * code change, though: when the newer scan applied a side-effect label the
 * older one did not (`opts.afterScan`'s notes against `opts.beforeScan`'s), a
 * tool whose newly ungated path ends at that call (or whose path cannot be
 * read whole) is not rated a call-graph bypass for it; the count heuristic
 * still rates its gate calls. A newly applied gate label only turns paths
 * gated, which no rule rates above low.
 *
 * Context (M1, detection research plan §6.1.1): a change to a finding in a
 * test, fixture or documentation file (lib/repo-scan/context.ts) is low
 * whatever the table says (rule "non-production"), and such findings do not
 * count when deciding whether a subject is new, gone or how many call sites a
 * gate has: only production findings do. So a provider a test already used is
 * still new when production code starts calling it, and a production kill
 * switch removed is still removed while a test mentions one. A finding stored
 * before M1 has no context; its path gives it.
 *
 * Significance v2 (M4, research plan §6.1.4) adds rules for the M2 and M3
 * signals. Two more tests sit beside "new" and "removed": "fewer" (a removal
 * that leaves fewer production findings of the subject, so a line moved to
 * another file is not a removal) and "edited" (a changed pair whose evidence
 * changed, so a line move or a detector-version bump is not an edit). Each
 * rule names the obligation-to-signal map entries it serves (`signals`, ids in
 * data/signal-map/v1.json) and its label cites them; the label is the change's
 * `reason`, which TIDE stores and the PR comment prints.
 */
import { CALL_GRAPH_FAILED_NOTE, CALL_GRAPH_UNAVAILABLE_NOTE, DATA_FLOW_LIMITS, DATA_FLOW_SCANNER, FALLBACK_SUBJECT, GATED_PATH_PREFIX, LOGGED_PREFIX, PII_FLOW_PREFIX, UNGATED_PATH_PREFIX, UNLOGGED_PREFIX, gatesOfEvidence } from "./callgraph/subjects";
import type { FlowPath } from "./callgraph/flow-path";
import { LABELLED_SINK, labelsOfNotes } from "./callgraph/labels";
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
  /** M11d: a personal-data flow's hops; absent or null on other findings and on a flow stored before M11d. */
  flowPath?: FlowPath | null;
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
  /** Why the significance was given, for the reader: the rule's label, which cites its signal-map entries. */
  reason: string;
  /** The signal-map entry ids (data/signal-map/v1.json) the matching rule serves; empty for a low change no rule rates. */
  signals: string[];
};

type RuleContext = {
  kind: ChangeKind;
  f: DiffableFinding;
  /** The older finding of a changed or removed pair (null when added). */
  before: DiffableFinding | null;
  /** For changed pairs: what differs. */
  changes: ChangeField[];
  inBefore: (subject: string) => boolean;
  inAfter: (subject: string) => boolean;
  /** How many production findings with this subject each scan has. */
  countBefore: (subject: string) => number;
  countAfter: (subject: string) => number;
  /** Whether the newer scan has a production finding in this file that the predicate accepts. */
  fileHasAfter: (filePath: string, pred: (x: DiffableFinding) => boolean) => boolean;
  /** M11a: the tools whose paths were gated before (by a gate still defined after) and have an ungated path after, and the gates they lost. */
  lostTools: ReadonlySet<string>;
  lostGates: ReadonlySet<string>;
  /** M11b: whether the older scan carries every data-flow finding (its scanner is DATA_FLOW_SCANNER or later and its data flow ran over the whole repository). */
  dataFlowBefore: boolean;
  /** M11b: production code files the older scan's call graph did not index (its reachability-fallback markers): no data flow was followed through them. */
  unindexedBefore: ReadonlySet<string>;
  /** M11b: `file|provider` where the newer scan has fewer logged and more unlogged model calls than the older one. */
  loggingDropped: ReadonlySet<string>;
};
export type SignificanceRule = {
  id: string;
  level: Exclude<Significance, "low">;
  /** What the reader sees (the change's `reason`): what changed, then the signal-map entries it serves. */
  label: string;
  /** Obligation-to-signal map entry ids (data/signal-map/v1.json) the rule serves; never provisions directly. */
  signals: readonly string[];
  applies: (x: RuleContext) => boolean;
  /** M11d: a note appended to the reason, whichever level applies (personal-data-to-provider: the path was read from a pre-M11d evidence text). */
  note?: (x: RuleContext) => string | null;
  /** A lower level for some of the changes the rule covers (decision-changed: medium without a model or provider call in the file). */
  lower?: { level: "medium"; when: (x: RuleContext) => boolean; label: string };
  /** The label before its signal-map citation (set by rule()). */
  title?: string;
  /** M11a: which method rated the change ("call graph: …", "count heuristic: …"), added to the reason. */
  method?: (x: RuleContext) => string;
};

const isPayment = (s: string) => s === "action:payment" || s.startsWith("payments:");
const isNew = (x: RuleContext) => x.kind === "added" && !x.inBefore(x.f.subject);
const isGone = (x: RuleContext) => x.kind === "removed" && !x.inAfter(x.f.subject);
/** A removal that leaves fewer production findings of the subject than before (a move to another file keeps the count). */
const isFewer = (x: RuleContext) => x.kind === "removed" && x.countAfter(x.f.subject) < x.countBefore(x.f.subject);
/** A matched finding whose text changed (a line that only moves, or a new detector version, is not an edit). */
const isEdited = (x: RuleContext) => x.kind === "changed" && x.changes.includes("evidence");
/** Added, removed, or edited: anything but a move or a detector-only change. */
const isRealChange = (x: RuleContext) => x.kind === "added" || x.kind === "removed" || isEdited(x);
const CALL = "approval-call:";
const isGateCall = (s: string) => s.startsWith(CALL);
const isGatedCall = (x: RuleContext) => x.f.category === "oversight" && isGateCall(x.f.subject) && x.inAfter(`approval-gate:${x.f.subject.slice(CALL.length)}`);
const isBypass = (x: RuleContext) => x.kind === "removed" && isGatedCall(x) && x.countAfter(x.f.subject) < x.countBefore(x.f.subject);
const isMovedCall = (x: RuleContext) => (x.kind === "removed" || (x.kind === "changed" && x.changes.includes("evidence"))) && isGatedCall(x);
/** M11a: a call-graph verdict or fallback marker: not an oversight marker, so its going away is rated by the bypass rule, not oversight-removed. */
const isGatePath = (s: string) => s.startsWith(GATED_PATH_PREFIX) || s.startsWith(UNGATED_PATH_PREFIX) || s === FALLBACK_SUBJECT;
/** M11a: a tool path that was gated (by a gate still defined) and is now ungated, by the call graph. */
const isUngatedNow = (x: RuleContext) => (x.kind === "added" || isEdited(x)) && x.f.subject.startsWith(UNGATED_PATH_PREFIX) && x.lostTools.has(x.f.subject.slice(UNGATED_PATH_PREFIX.length));
/** M11a: a gate call removed, moved or edited while a tool path that gate guarded lost it, by the call graph. */
const isGraphBypass = (x: RuleContext) => isUngatedNow(x) || (isMovedCall(x) && x.lostGates.has(x.f.subject.slice(CALL.length)));
/** The bypass, by the call graph or by the count (EMI-99): the call graph only raises a rating. */
const isAnyBypass = (x: RuleContext) => isGraphBypass(x) || isBypass(x);
/** M11b: a call-graph logger finding (model call with or without a logging call in its function): not a logging marker. */
const isModelCallLog = (s: string) => s.startsWith(LOGGED_PREFIX) || s.startsWith(UNLOGGED_PREFIX);
/** M11b: personal data reaching a provider call, added, where the older scan could have shown it. */
const isPiiFlowAdded = (x: RuleContext) =>
  x.dataFlowBefore &&
  x.kind === "added" &&
  x.f.subject.startsWith(PII_FLOW_PREFIX) &&
  flowSeenBefore(x) &&
  (!x.inBefore(x.f.subject) || x.countAfter(x.f.subject) > x.countBefore(x.f.subject));
/**
 * M11b: whether the older scan indexed every file on the flow's path. M11d: the files come from the finding's structured
 * hops (all of them, elided or not); only a flow stored before M11d, with none, has them read from its evidence text.
 */
const flowSeenBefore = (x: RuleContext) => {
  if (!x.unindexedBefore.size) return true;
  if (x.unindexedBefore.has(x.f.filePath)) return false;
  const files = x.f.flowPath ? x.f.flowPath.hops.map((h) => h.file) : filesOfFlowEvidence(x.f.evidence);
  return files !== null && files.every((file) => !x.unindexedBefore.has(file));
};
/** The files a pre-M11d flow's evidence cites, or null when a hop cannot be read (an elided `…` hop among them). */
function filesOfFlowEvidence(evidence: string): string[] | null {
  const path = /^\[call graph\] \S+ reaches \S+: ([\s\S]*)$/.exec(evidence)?.[1];
  if (!path) return null;
  const files: string[] = [];
  for (const hop of path.split(" → ")) {
    const file = /^.* \((.+):\d+\)$/.exec(hop)?.[1];
    if (!file) return null;
    files.push(file);
  }
  return files;
}
/** M11d: the reason's note when a flow's path files were read from the evidence of a finding stored before M11d. */
const flowPathNote = (x: RuleContext) => (x.f.flowPath || !x.unindexedBefore.size ? null : "path read from the evidence text of a flow stored before M11d");
/** M11b: a model call whose function lost its logging call. */
const isLoggingDropped = (x: RuleContext) =>
  x.dataFlowBefore && x.kind === "added" && x.f.subject.startsWith(UNLOGGED_PREFIX) && x.loggingDropped.has(`${x.f.filePath}|${x.f.subject.slice(UNLOGGED_PREFIX.length)}`);
const isRemoteCode = (s: string) => s === "trust-remote-code" || s.startsWith("model-load:");
const isMlModel = (f: DiffableFinding) => (f.category === "model" && (f.subject.startsWith("ml:") || f.subject === "ml-training")) || f.subject === "model-artifact";
const isWatchedLog = (s: string) => s === "audit-log" || s.startsWith("tracing:");
const isMarking = (f: DiffableFinding) => f.category === "provenance" || (f.category === "disclosure" && f.subject === "ai-content-label");
/** What decides a threshold on a line: its comparison operators and numbers, in order (not `=>` or `->`, not digits inside a name). */
const thresholdTerms = (line: string) => (line.match(/(?<![=!<>-])[<>]=?|(?<![\w.])(?:\d[\d_]*(?:\.\d+)?|\.\d+)/g) ?? []).join(" ");
/** A threshold added, or one whose numbers or comparison changed (not a line edited around an unchanged cutoff). */
const isThresholdChange = (x: RuleContext) => x.kind === "added" || (isEdited(x) && x.before !== null && thresholdTerms(x.before.evidence) !== thresholdTerms(x.f.evidence));
/** A model or a provider call: any production model or provider finding (an ML library, inference, a model load, an SDK import, a model id). */
const isModelOrProvider = (f: DiffableFinding) => f.category === "model" || f.category === "provider";

/** "Label (signal map: a, b)": the text TIDE stores and the PR comment shows. */
const cite = (label: string, signals: readonly string[]) => `${label} (signal map: ${signals.join(", ")})`;
/** A table row with its labels citing its signal-map entries. */
const rule = (r: SignificanceRule): SignificanceRule => ({
  ...r,
  title: r.label,
  label: cite(r.label, r.signals),
  ...(r.lower ? { lower: { ...r.lower, label: cite(r.lower.label, r.signals) } } : {}),
});

/**
 * The governance-significance table (research plan §6.1.4, M4). Checked in
 * order; the first rule that applies sets the level; otherwise low. Specific
 * rules come before general ones (remote code and ML models before provider-new;
 * logging removals before deploy-logging-changed). Each rule names the
 * obligation-to-signal map entries it serves (`signals`), and its label cites
 * them, so a reader of the PR comment or TIDE can look up why it matters.
 */
export const SIGNIFICANCE_RULES: readonly SignificanceRule[] = [
  rule({ id: "payment-new", level: "high", label: "New payment or financial action", signals: ["excessive-agency"], applies: (x) => isNew(x) && isPayment(x.f.subject) }),
  rule({
    id: "remote-code-model-new",
    level: "high",
    label: "New remote code or unsafe deserialising model load",
    signals: ["supply-chain-remote-code"],
    applies: (x) => isNew(x) && x.f.category === "provider" && isRemoteCode(x.f.subject),
  }),
  rule({
    id: "ml-model-new",
    level: "high",
    label: "New ML model, model artefact or model training",
    signals: ["aia-substantial-modification", "aia-10-data-governance", "supply-chain-remote-code"],
    applies: (x) => isNew(x) && isMlModel(x.f),
  }),
  rule({ id: "provider-new", level: "high", label: "New model provider", signals: ["aia-annex-iv-third-party-components", "gdpr-personal-data-to-providers"], applies: (x) => isNew(x) && x.f.category === "provider" && !x.f.subject.startsWith("model:") }),
  rule({
    id: "agent-tool-new",
    level: "high",
    label: "New agent, tool or external action",
    signals: ["excessive-agency"],
    applies: (x) => isNew(x) && (x.f.subject.startsWith("tool:") || x.f.subject.startsWith("action:") || x.f.subject === "agent-loop" || x.f.category === "agent"),
  }),
  rule({
    id: "approval-gate-bypassed",
    level: "high",
    label: "Approval gate bypassed",
    signals: ["aia-14-override-stop", "gdpr-22-automated-decisions"],
    applies: isAnyBypass,
    method: (x) => (isGraphBypass(x) ? "call graph: a tool's path to a side effect no longer passes the gate" : "count heuristic: fewer call sites of a gate still defined"),
  }),
  rule({ id: "oversight-removed", level: "high", label: "Approval gate or oversight marker removed", signals: ["aia-14-override-stop", "excessive-agency"], applies: (x) => isGone(x) && x.f.category === "oversight" && !isGateCall(x.f.subject) && !isGatePath(x.f.subject) }),
  rule({ id: "personal-data-new", level: "high", label: "New personal-data category", signals: ["gdpr-personal-data-to-providers"], applies: (x) => isNew(x) && x.f.subject.startsWith("personal-data:") }),
  rule({
    id: "personal-data-to-provider",
    level: "high",
    label: "Personal data reach a model provider",
    signals: ["gdpr-personal-data-to-providers"],
    applies: isPiiFlowAdded,
    method: () => "call graph: this category of personal data reached this provider nowhere before",
    note: flowPathNote,
    lower: { level: "medium", when: (x) => x.inBefore(x.f.subject), label: "Personal data reach a model provider on another path (call graph)" },
  }),
  rule({ id: "biometric-new", level: "high", label: "New biometric or emotion-recognition library or call", signals: ["aia-biometric-emotion"], applies: (x) => isNew(x) && x.f.category === "biometric" }),
  rule({ id: "disclosure-removed", level: "high", label: "AI-interaction disclosure removed", signals: ["aia-50-1-interaction-disclosure"], applies: (x) => isFewer(x) && x.f.category === "disclosure" && x.f.subject === "ai-disclosure" }),
  rule({ id: "provenance-removed", level: "high", label: "Content marking or AI-content label removed", signals: ["aia-50-2-synthetic-content-marking"], applies: (x) => isFewer(x) && isMarking(x.f) }),
  rule({ id: "logging-removed", level: "high", label: "Audit logging or tracing removed", signals: ["aia-12-logging", "aia-72-post-market-monitoring"], applies: (x) => isFewer(x) && x.f.category === "logging" && isWatchedLog(x.f.subject) }),
  rule({
    id: "decision-changed",
    level: "high",
    label: "Decision threshold changed or added in a file with a model or provider call",
    signals: ["annex-iii-5b-credit-scoring", "annex-iii-4-employment", "gdpr-22-automated-decisions"],
    applies: (x) => x.f.category === "decision" && x.f.subject.startsWith("threshold:") && isThresholdChange(x),
    lower: { level: "medium", when: (x) => !x.fileHasAfter(x.f.filePath, isModelOrProvider), label: "Decision threshold changed or added" },
  }),
  rule({
    id: "approval-call-moved",
    level: "medium",
    label: "Approval call moved or replaced — check the old path still goes through a gate",
    signals: ["aia-14-override-stop", "gdpr-22-automated-decisions"],
    applies: isMovedCall,
    method: () => "count heuristic",
  }),
  rule({
    id: "model-call-logging-dropped",
    level: "medium",
    label: "Logging call no longer next to a model call",
    signals: ["aia-12-logging"],
    applies: isLoggingDropped,
    method: () => "call graph: the model call's function no longer calls a logger",
  }),
  rule({ id: "model-changed", level: "medium", label: "Model id or version changed", signals: ["aia-substantial-modification", "aia-26-1-deployer-instructions", "aia-15-accuracy-testing"], applies: (x) => (isNew(x) || isGone(x)) && x.f.subject.startsWith("model:") }),
  rule({ id: "prompt-changed", level: "medium", label: "System prompt changed", signals: ["aia-substantial-modification", "prompt-injection-and-leakage"], applies: (x) => isEdited(x) && x.f.category === "prompt" }),
  rule({
    id: "retention-changed",
    level: "medium",
    label: "Retention rule changed or removed",
    signals: ["aia-retention-logs-and-bias-data", "retention-and-deletion"],
    applies: (x) => x.f.category === "data" && x.f.subject === "retention" && (isEdited(x) || isFewer(x)),
  }),
  rule({ id: "eval-removed", level: "medium", label: "Evaluation removed", signals: ["aia-15-accuracy-testing"], applies: (x) => isFewer(x) && x.f.category === "evaluation" }),
  rule({ id: "vector-store-new", level: "medium", label: "New vector store (retrieval source)", signals: ["prompt-injection-and-leakage", "aia-annex-iv-third-party-components"], applies: (x) => isNew(x) && x.f.category === "vector_store" }),
  rule({ id: "mcp-new", level: "medium", label: "New MCP server", signals: ["aia-15-robustness-cybersecurity", "excessive-agency"], applies: (x) => isNew(x) && x.f.category === "mcp" }),
  rule({
    id: "deploy-logging-changed",
    level: "medium",
    label: "Deployment changed, or logging edited or removed",
    signals: ["aia-12-logging"],
    applies: (x) => (x.f.category === "deployment" && isRealChange(x)) || (x.f.category === "logging" && !isModelCallLog(x.f.subject) && (x.kind === "removed" || isEdited(x))),
  }),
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

/** Whether a scanner version (`repo-scan-X.Y.Z`) is `min` or later; an unreadable version is older. */
export function scannerAtLeast(version: string, min: string): boolean {
  const parse = (v: string) => /^repo-scan-(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number) ?? null;
  const a = parse(version);
  const b = parse(min);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

export type DiffOptions = {
  /** The scanner version of the older scan, when it may predate this one (a stored scan); omitted, both scans are taken to come from this scanner (repo:check, TIDE, the benchmark). */
  beforeScanner?: string;
  /** What the older scan recorded about itself; omitted, its data flow is taken to have run over the whole repository. */
  beforeScan?: { limitsHit: string[]; notes: string[] };
  /** M11c: the newer scan's notes, which name the owner-accepted labels it applied; omitted, it applied none the older did not. */
  afterScan?: { notes: string[] };
};

/** Whether a scan's data flow ran over the whole repository: no cap left files or findings out, and the call graph ran. */
export function dataFlowComplete(scan: { limitsHit: string[]; notes: string[] }): boolean {
  return !scan.limitsHit.some((l) => DATA_FLOW_LIMITS.some((p) => l.startsWith(p))) && !scan.notes.some((n) => n.startsWith(CALL_GRAPH_UNAVAILABLE_NOTE) || n.startsWith(CALL_GRAPH_FAILED_NOTE));
}

export function diffFindings<B extends DiffableFinding, A extends DiffableFinding = B>(before: B[], after: A[], opts: DiffOptions = {}): DiffEntry<B, A>[] {
  /** How many production findings each subject has (test, fixture and docs findings do not count). */
  const tally = (fs: DiffableFinding[]) => {
    const m = new Map<string, number>();
    for (const f of fs) if (contextOfFinding(f) === "production") m.set(f.subject, (m.get(f.subject) ?? 0) + 1);
    return m;
  };
  const nb = tally(before);
  const na = tally(after);
  const byFile = new Map<string, DiffableFinding[]>();
  for (const x of after) if (contextOfFinding(x) === "production") byFile.set(x.filePath, [...(byFile.get(x.filePath) ?? []), x]);
  // M11a: the call graph's verdicts in each scan.
  const prodOf = (fs: DiffableFinding[]) => fs.filter((f) => contextOfFinding(f) === "production");
  const isVerdict = (f: DiffableFinding) => f.subject.startsWith(GATED_PATH_PREFIX) || f.subject.startsWith(UNGATED_PATH_PREFIX);
  const pb = prodOf(before);
  const pa = prodOf(after);
  // A tool loses a gate (still defined) when it has an ungated path after and either every path was gated before, that gate among them, or the gate guards none of its paths after.
  const gatesByTool = (fs: DiffableFinding[]) => {
    const m = new Map<string, { gates: Set<string> | null; ungated: boolean }>();
    for (const f of fs) {
      if (!isVerdict(f)) continue;
      const ungated = f.subject.startsWith(UNGATED_PATH_PREFIX);
      const tool = f.subject.slice((ungated ? UNGATED_PATH_PREFIX : GATED_PATH_PREFIX).length);
      const t = m.get(tool) ?? { gates: new Set<string>(), ungated: false };
      const gs = gatesOfEvidence(f.evidence);
      if (!gs) t.gates = null;
      else if (t.gates) for (const g of gs) t.gates.add(g);
      t.ungated ||= ungated;
      m.set(tool, t);
    }
    return m;
  };
  const tb = gatesByTool(pb);
  const ta = gatesByTool(pa);
  const lostTools = new Set<string>();
  const lostGates = new Set<string>();
  // M11c: side effects first labelled in the newer scan. A tool's ungated path whose last hop (marked labelled, or cut short) is one may be the label's doing, not the code's (the walk ends at a labelled call only when no path ends at a known side effect).
  const sinksBefore = labelsOfNotes(opts.beforeScan?.notes ?? []).sideEffects;
  const newSinks = [...labelsOfNotes(opts.afterScan?.notes ?? []).sideEffects].filter((x) => !sinksBefore.has(x));
  const lastHop = (evidence: string) => evidence.slice(evidence.lastIndexOf(" → ") + 3);
  const byLabel = (tool: string) =>
    newSinks.length > 0 &&
    pa.some((f) => f.subject === `${UNGATED_PATH_PREFIX}${tool}` && (f.evidence.endsWith(` [${LABELLED_SINK}]`) || f.evidence.endsWith("…")) && newSinks.some((x) => lastHop(f.evidence).startsWith(`${x} (`)));
  for (const [tool, b] of tb) {
    const a = ta.get(tool);
    if (!a?.ungated || !b.gates || (b.ungated && !a.gates) || byLabel(tool)) continue;
    for (const g of b.gates) {
      if ((b.ungated && a.gates!.has(g)) || !na.has(`approval-gate:${g}`)) continue;
      lostTools.add(tool);
      lostGates.add(g);
    }
  }
  // M11b: per file and provider, model calls with and without a logging call in their function.
  const logTally = (fs: DiffableFinding[]) => {
    const m = new Map<string, { logged: number; unlogged: number }>();
    for (const f of fs) {
      const logged = f.subject.startsWith(LOGGED_PREFIX);
      if (!logged && !f.subject.startsWith(UNLOGGED_PREFIX)) continue;
      const k = `${f.filePath}|${f.subject.slice((logged ? LOGGED_PREFIX : UNLOGGED_PREFIX).length)}`;
      const t = m.get(k) ?? { logged: 0, unlogged: 0 };
      if (logged) t.logged++;
      else t.unlogged++;
      m.set(k, t);
    }
    return m;
  };
  const lb = logTally(pb);
  const la = logTally(pa);
  const loggingDropped = new Set<string>();
  for (const [k, b] of lb) {
    const a = la.get(k);
    if (a && a.logged < b.logged && a.unlogged > b.unlogged) loggingDropped.add(k);
  }
  const ctx = {
    lostTools,
    lostGates,
    dataFlowBefore: (opts.beforeScanner === undefined || scannerAtLeast(opts.beforeScanner, DATA_FLOW_SCANNER)) && (!opts.beforeScan || dataFlowComplete(opts.beforeScan)),
    loggingDropped,
    unindexedBefore: new Set(pb.filter((f) => f.subject === FALLBACK_SUBJECT).map((f) => f.filePath)),
    inBefore: (s: string) => nb.has(s),
    inAfter: (s: string) => na.has(s),
    countBefore: (s: string) => nb.get(s) ?? 0,
    countAfter: (s: string) => na.get(s) ?? 0,
    fileHasAfter: (p: string, pred: (x: DiffableFinding) => boolean) => (byFile.get(p) ?? []).some(pred),
  };
  const gb = group(before);
  const ga = group(after);
  const out: DiffEntry<B, A>[] = [];
  const classify = (kind: ChangeKind, b: B | null, a: A | null, changes: ChangeField[] = []): DiffEntry<B, A> => {
    if (kind === "unchanged") return { kind, before: b, after: a, changes, significance: null, rule: null, reason: "", signals: [] };
    const f: DiffableFinding = (a ?? b)!;
    if (contextOfFinding(f) !== "production") return { kind, before: b, after: a, changes, significance: "low", rule: NON_PRODUCTION_RULE.id, reason: NON_PRODUCTION_RULE.label, signals: [] };
    const x: RuleContext = { kind, f, before: b, changes, ...ctx };
    const rule = SIGNIFICANCE_RULES.find((r) => r.applies(x));
    if (!rule) return { kind, before: b, after: a, changes, significance: "low", rule: "other", reason: "No rule in the significance table applies", signals: [] };
    const lower = rule.lower?.when(x) ? rule.lower : null;
    const note = rule.note?.(x);
    const base = lower ? lower.label : rule.method ? cite(`${rule.title ?? rule.id} (${rule.method(x)})`, rule.signals) : rule.label;
    const reason = note ? `${base}; ${note}` : base;
    return { kind, before: b, after: a, changes, significance: lower ? lower.level : rule.level, rule: rule.id, reason, signals: [...rule.signals] };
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
