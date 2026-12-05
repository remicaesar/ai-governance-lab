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
