/**
 * Human-oversight and logging markers. Every finding here is a heuristic on
 * names (basis "inferred"): a function called approveRefund suggests an
 * approval gate, it does not prove one is enforced.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { hit, isCode } from "./util";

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

export const oversightDetectors: Detector[] = [
  { id: "oversight.approval", version: "1", categories: ["oversight"], matches: isCode, detect: approval },
  { id: "oversight.kill-switch", version: "1", categories: ["oversight"], matches: isCode, detect: killSwitch },
  { id: "oversight.logging", version: "1", categories: ["logging"], matches: isCode, detect: logging },
];
