/**
 * Human-oversight and logging markers. Every finding here is a heuristic on
 * names (basis "inferred"): a function called approveRefund suggests an
 * approval gate, it does not prove one is enforced.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { escapeRe, hit, isCode, isCommentLine } from "./util";

const APPROVAL_DEF = /\b(?:function|def|const|let|var)\s+([A-Za-z_]*(?:[Aa]pprov|[Cc]onfirm[A-Z_]|[Hh]uman_?[Rr]eview|[Mm]anual_?[Rr]eview|[Ss]ign_?[Oo]ff|[Ee]scalat)[A-Za-z0-9_]*)/;
const APPROVAL_MARKER = /\b(interrupt_before|interrupt_after|human_in_the_loop|humanInTheLoop|HumanApproval|requires?_approval|requireApproval|needsApproval|needs_approval)\b/;
const KILL_SWITCH = /kill[\s_-]?switch|\bKILL_SWITCH\b|\b[A-Z_]*(?:AGENT|AI|LLM|BOT|MODEL)_(?:ENABLED|DISABLED)\b|\bemergency[_ ]stop\b|\bcircuit[_ ]?breaker\b/i;
const AUDIT_LOG = /\b(audit_?log|auditLog|audit_trail|auditTrail|log_?decision|logDecision|logToolCall|log_tool_call)\b/i;

function approval(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    const d = APPROVAL_DEF.exec(line) ?? APPROVAL_MARKER.exec(line);
    if (d) out.push(hit(file, { category: "oversight", subject: `approval-gate:${d[1]}`, line: i + 1, basis: "inferred", confidence: "medium" }));
  });
  return out;
}

function killSwitch(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (KILL_SWITCH.test(line)) out.push(hit(file, { category: "oversight", subject: "kill-switch", line: i + 1, basis: "inferred", confidence: "medium" }));
  });
  return out;
}

function logging(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (AUDIT_LOG.test(line)) out.push(hit(file, { category: "logging", subject: "audit-log", line: i + 1, basis: "inferred", confidence: "low" }));
  });
  return out;
}

/**
 * Call sites of approval gates (EMI-99). Unlike the detectors above this needs
 * the whole scan: the gate names come from the approval-gate findings of the
 * same scan (a gate defined in one file, called in another), so the scanner
 * runs it after every file has been read (scan.ts). A call site is a call of
 * a gate name on a line that is not a comment; every gate called on a line is
 * recorded, except the gate a definition on that line defines.
 * Inferred: a call on the line does not prove it runs on every path.
 * Test and spec files (tests/, test/, __tests__/, *.test.*, *.spec.*) are not
 * searched: a test calling the gate must not stand in for a production call
 * that a pull request drops.
 * One finding per gate per call line, subject approval-call:<name>, fingerprinted like
 * every other finding (detector, subject, file), so the M11.2 diff can see a
 * call disappear while its gate stays defined ("approval gate bypassed").
 */
export const APPROVAL_CALL_DETECTOR = { id: "oversight.approval-call", version: "1", category: "oversight" } as const;
export const APPROVAL_GATE_PREFIX = "approval-gate:";
export const APPROVAL_CALL_PREFIX = "approval-call:";
/** At most this many gate names are looked for (they come from the scan's own findings). */
export const MAX_GATE_NAMES = 100;
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const TEST_PATH = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[^/]+$/i;

/** The gate names to look for, from a scan's approval-gate findings, and how many were left out beyond MAX_GATE_NAMES. */
export function approvalGateNames(findings: { detectorId: string; subject: string }[]): { names: string[]; dropped: number } {
  const names = new Set<string>();
  for (const f of findings) {
    if (f.detectorId !== "oversight.approval" || !f.subject.startsWith(APPROVAL_GATE_PREFIX)) continue;
    const name = f.subject.slice(APPROVAL_GATE_PREFIX.length);
    if (IDENT.test(name)) names.add(name);
  }
  const all = [...names].sort();
  return { names: all.slice(0, MAX_GATE_NAMES), dropped: Math.max(0, all.length - MAX_GATE_NAMES) };
}

/** A matcher for calls of any of `names` (null when there are none). */
export function approvalCallPattern(names: string[]): RegExp | null {
  return names.length ? new RegExp(`(?<![A-Za-z0-9_$])(${names.map(escapeRe).join("|")})\\s*\\(`, "g") : null;
}

/** The call sites in one code file of the gates `call` matches (see approvalCallPattern). */
export function approvalCalls(file: ScanFile, call: RegExp | null): DetectorHit[] {
  if (!call || !isCode(file.path) || TEST_PATH.test(file.path)) return [];
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (isCommentLine(line)) return;
    const def = APPROVAL_DEF.exec(line)?.[1];
    for (const m of line.matchAll(call)) {
      if (m[1] === def) continue; // the gate's own definition
      out.push(hit(file, { category: APPROVAL_CALL_DETECTOR.category, subject: `${APPROVAL_CALL_PREFIX}${m[1]}`, line: i + 1, basis: "inferred", confidence: "medium" }));
    }
  });
  return out;
}

export const oversightDetectors: Detector[] = [
  { id: "oversight.approval", version: "1", categories: ["oversight"], matches: isCode, detect: approval },
  { id: "oversight.kill-switch", version: "1", categories: ["oversight"], matches: isCode, detect: killSwitch },
  { id: "oversight.logging", version: "1", categories: ["logging"], matches: isCode, detect: logging },
];
