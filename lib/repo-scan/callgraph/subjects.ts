/**
 * The gate-path finding's identity (M11a), in a module of its own so the diff
 * (lib/repo-scan/diff.ts) can read gate-path findings without loading the
 * parser. See ./index.ts for what produces them.
 */
export const GATE_PATH_DETECTOR = { id: "oversight.gate-path", version: "1", category: "oversight" } as const;
/** Every path the call graph found from the tool's handlers to a side effect passes a gate. */
export const GATED_PATH_PREFIX = "gated-path:";
/** At least one path from the tool's handlers to a side effect passes no gate. */
export const UNGATED_PATH_PREFIX = "ungated-path:";
/** A file the call graph could not index; approval-gate findings in it are rated by the count heuristic. */
export const FALLBACK_SUBJECT = "reachability-fallback";
export const CALL_GRAPH_LABEL = "[call graph]";
export const COUNT_HEURISTIC_LABEL = "[count heuristic]";
/**
 * The gates a gate-path finding's evidence names: the gate of a gated path
 * and any others (`[call graph] gated by X (file:line); other gates: Y, Z: …`, or `gated by X via wrapper (file:line)`;
 * the wrapper and location are left out when the gate names would not fit),
 * or the gates on other paths of an ungated one (`[call graph] no approval
 * gate; gates on other paths: X: …`). A member call's gate is its last name.
 * null when the list cannot be read whole (cut, or elided with `…`): the
 * gates are unknown, not none.
 */
export function gatesOfEvidence(evidence: string): string[] | null {
  const m = /^\[call graph\] (?:gated by ([^\s(;:]+)(?: via [^\s(]+)?(?: \(.*?:\d+\))?|no approval gate)(?:; (?:other gates|gates on other paths): ([^:]+))?:/.exec(evidence);
  if (!m) return null;
  const names = [m[1], ...(m[2] ?? "").split(", ")].filter((n): n is string => !!n);
  if (names.includes("…")) return null;
  return [...new Set(names.map((n) => n.split(".").pop()!))];
}

/**
 * M11b. Personal data reaching a model-provider call, found on the call graph
 * (./dataflow.ts): one finding per provider call and personal-data category,
 * at the call, its evidence citing the path. Subject
 * `personal-data-to-provider:<category>:<provider>`.
 */
export const DATA_FLOW_DETECTOR = { id: "data.provider-flow", version: "2", category: "data" } as const;
export const PII_FLOW_PREFIX = "personal-data-to-provider:";
/**
 * M11b. Whether a logging call sits in the same function as a model call: a
 * record-keeping signal (inferred), one finding per model call, at the call.
 */
export const MODEL_CALL_LOG_DETECTOR = { id: "logging.model-call", version: "2", category: "logging" } as const;
export const LOGGED_PREFIX = "model-call-logged:";
export const UNLOGGED_PREFIX = "model-call-unlogged:";
/**
 * The first scanner version whose data-flow and logger findings the current rules compare with: M11b
 * (`repo-scan-0.8.0`) added them, and M11d (`repo-scan-0.10.0`) changed which calls are model calls (SDK or
 * wrapper, from bindings), so an older scan has none, or ones found by another rule, and a flow it lacks is not new.
 */
export const DATA_FLOW_SCANNER = "repo-scan-0.10.0";
/** How a scan's notes begin when the call graph could not start or failed: that scan has no data-flow findings. */
export const CALL_GRAPH_UNAVAILABLE_NOTE = "Call graph (tree-sitter) could not start";
export const CALL_GRAPH_FAILED_NOTE = "Call graph (tree-sitter) failed on this repository";
/** How a scan's limitsHit entries begin for the caps that leave files unread, unindexed or unreported, and so leave data flows out. */
export const DATA_FLOW_LIMITS = ["time cap", "findings cap", "file-count cap", "total-bytes cap"] as const;
