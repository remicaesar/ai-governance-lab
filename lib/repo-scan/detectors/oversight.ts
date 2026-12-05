/**
 * Human-oversight and logging markers. Every finding here is a heuristic on
 * names (basis "inferred"): a function called approveRefund suggests an
 * approval gate, it does not prove one is enforced. Comments and docstrings
 * are not read (./comments.ts); since M1 a gate is a function definition (not
 * a variable holding an answer), and a kill-switch flag counts only where it
 * is checked, not where it is declared.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { contextOf } from "../context";
import { codeLines } from "./comments";
import { escapeRe, hit, isCode } from "./util";
import { LABEL_GATE_DETECTOR } from "../callgraph/labels";

const GATE_NAME = /[A-Za-z_]*(?:[Aa]pprov|[Cc]onfirm[A-Z_]|[Hh]uman_?[Rr]eview|[Mm]anual_?[Rr]eview|[Ss]ign_?[Oo]ff|[Ee]scalat)[A-Za-z0-9_]*/;
/** A function definition: `function f`, `def f`, or a const/let/var whose value is a function (M1: a variable holding a gate's answer is not a gate). */
const APPROVAL_DEF = new RegExp(
  `\\b(?:(?:function|def)\\s+(${GATE_NAME.source})|(?:const|let|var)\\s+(${GATE_NAME.source})\\s*(?::[^=]{1,200})?=\\s*(?:async\\b\\s*)?(?:function\\b|\\([^)]{0,400}\\)\\s*(?::[^=]{1,200})?=>|[A-Za-z_$][\\w$]*\\s*=>|\\(\\s*$))`,
);
const APPROVAL_MARKER = /\b(interrupt_before|interrupt_after|human_in_the_loop|humanInTheLoop|HumanApproval|requires?_approval|requireApproval|needsApproval|needs_approval)\b/;
/** The approve verb as the name's first word: approve, approved, approveInvoice, approve_loan. */
const APPROVE_VERB = /^_*[Aa]pproved?(?:[A-Z0-9_]|$)/;
/** The return type declared on a definition line: TypeScript `): T {` or Python `) -> T:`. */
const RETURN_TYPE = /\)\s*(?::|->)\s*([^{=]+?)\s*(?:\{|:|=>|$)/;
const YES_NO = /^(?:Promise\s*<\s*)?(?:boolean|bool)\b/;
/** Last words that name data about approvals, not a gate: approvalGateNames, approvalCallPattern, detectApprovalCalls. */
const DATA_WORDS = new Set(["names", "pattern", "patterns", "regex", "prefix", "label", "labels", "schema", "status", "statuses", "type", "types", "count", "counts", "calls"]);
const lastWord = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split("_").filter(Boolean).pop() ?? "";

/**
 * Whether a defined name is an approval gate (M1, still inferred). Not a gate:
 * a name for data about approvals (its last word is names, pattern, calls…),
 * and an approve-verb function (approve, approveInvoice, approve_loan) whose
 * definition declares a return type other than a yes/no answer: it performs
 * an approval (records an outcome, updates a row), it does not wait for one.
 * An approve-verb function returning a boolean (approveRefund(): Promise<boolean>),
 * or with no declared return type, is still a gate.
 */
function isGateDefinition(name: string, line: string): boolean {
  if (DATA_WORDS.has(lastWord(name))) return false;
  if (!APPROVE_VERB.test(name)) return true;
  const ret = RETURN_TYPE.exec(line.slice(line.indexOf(name) + name.length))?.[1];
  return ret === undefined || YES_NO.test(ret);
}

function approval(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    const d = APPROVAL_DEF.exec(line);
    const name = d ? (d[1] ?? d[2]) : APPROVAL_MARKER.exec(line)?.[1];
    if (name && (!d || isGateDefinition(name, line))) out.push(hit(file, { category: "oversight", subject: `approval-gate:${name}`, line: i + 1, basis: "inferred", confidence: "medium" }));
  });
  return out;
}

/** A kill-switch or AI on/off flag by name. */
const KILL_FLAG = /kill[\s_-]?switch|\bKILL_SWITCH\b|\b[A-Z_]*(?:AGENT|AI|LLM|BOT|MODEL)_(?:ENABLED|DISABLED)\b/i;
/** Emergency stops and circuit breakers: mechanisms, not flags, so they count wherever they appear in code. */
const STOP_MECHANISM = /\bemergency[_ ]stop\b|\bcircuit[_ ]?breaker\b/i;
/**
 * A check of a flag on the line: a condition, a comparison, a negation, a
 * ternary, a boolean operator, a return or assert, or a read from the
 * environment or a flag store. A declaration (a schema column, a field type,
 * `const AI_ENABLED = true`) has none of these (M1).
 */
const FLAG_CHECK = /\b(?:if|elif|while|unless|when|assert|return|not)\b|[!=]==?|!\s*[\w$.(]|\?(?![?.:])|&&|\|\||\bprocess\.env\b|\bos\.environ\b|\bgetenv\b|\bGetenv\b|\bENV\[|\.(?:get|isEnabled|is_enabled|enabled|getBoolean|getFlag|variation)\s*\(/;

function killSwitch(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    if ((KILL_FLAG.test(line) && FLAG_CHECK.test(line)) || STOP_MECHANISM.test(line)) out.push(hit(file, { category: "oversight", subject: "kill-switch", line: i + 1, basis: "inferred", confidence: "medium" }));
  });
  return out;
}

const AUDIT_LOG = /\b(audit_?log|auditLog|audit_trail|auditTrail|log_?decision|logDecision|logToolCall|log_tool_call)\b/i;

function logging(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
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
 * Only production files are searched (lib/repo-scan/context.ts; M1, before it
 * tests/, test/, __tests__/, *.test.* and *.spec.*): a test, fixture or example
 * calling the gate must not stand in for a production call that a pull request
 * drops. Gate names come only from gates defined in production files.
 * One finding per gate per call line, subject approval-call:<name>, fingerprinted like
 * every other finding (detector, subject, file), so the M11.2 diff can see a
 * call disappear while its gate stays defined ("approval gate bypassed").
 */
export const APPROVAL_CALL_DETECTOR = { id: "oversight.approval-call", version: "2", category: "oversight" } as const;
export const APPROVAL_GATE_PREFIX = "approval-gate:";
export const APPROVAL_CALL_PREFIX = "approval-call:";
/** At most this many gate names are looked for (they come from the scan's own findings). */
export const MAX_GATE_NAMES = 100;
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** The gate names to look for, from a scan's approval-gate findings, and how many were left out beyond MAX_GATE_NAMES. */
export function approvalGateNames(findings: { detectorId: string; subject: string; filePath?: string }[]): { names: string[]; dropped: number } {
  const names = new Set<string>();
  for (const f of findings) {
    // M11c: a gate an owner-accepted label names counts like a gate the detector found.
    if ((f.detectorId !== "oversight.approval" && f.detectorId !== LABEL_GATE_DETECTOR.id) || !f.subject.startsWith(APPROVAL_GATE_PREFIX)) continue;
    // M1: a gate defined only in a test, fixture or example does not make production calls of the same name gate calls.
    if (f.filePath !== undefined && contextOf(f.filePath) !== "production") continue;
    const name = f.subject.slice(APPROVAL_GATE_PREFIX.length);
    if (IDENT.test(name)) names.add(name);
  }
  const all = [...names].sort();
  return { names: all.slice(0, MAX_GATE_NAMES), dropped: Math.max(0, all.length - MAX_GATE_NAMES) };
}

/**
 * A definition of `name` on a line, whatever the name (M11c: a gate an
 * owner-accepted label names need not look like one): `function name(`,
 * `def name(`, Go `func (r *T) name(`, a const/let/var holding a function, a
 * class method (`async name(args): T {`) or a class field holding an arrow
 * function (`name = async (args) =>`).
 */
export function definitionPattern(name: string): RegExp {
  const n = escapeRe(name);
  return new RegExp(
    `\\b(?:function\\*?|def|func)\\s+(?:\\([^)]{0,200}\\)\\s*)?${n}\\s*[(<\\[]|\\b(?:const|let|var)\\s+${n}\\s*(?::[^=]{1,200})?=\\s*(?:async\\b\\s*)?(?:function\\b|\\(|[A-Za-z_$][\\w$]*\\s*=>)|^\\s*(?:(?:public|private|protected|static|async|override|readonly)\\s+)*${n}\\s*(?:\\([^)]{0,400}\\)\\s*(?::[^{;]{1,200})?\\{|(?::[^=]{1,200})?=\\s*(?:async\\b\\s*)?(?:function\\b|\\([^)]{0,400}\\)\\s*(?::[^=]{1,200})?=>|[A-Za-z_$][\\w$]*\\s*=>))`,
  );
}

/**
 * The definitions, in one production code file, of the gates owner-accepted
 * labels name (M11c): one `approval-gate:<name>` hit per definition line,
 * its evidence naming the accepted suggestion (`[owner-accepted label S12]`).
 * Inferred like every gate: the owner accepted a model's label for the name.
 */
export function labelGateDefinitions(file: ScanFile, gates: { name: string; ref: string }[]): DetectorHit[] {
  if (!gates.length || !isCode(file.path) || contextOf(file.path) !== "production") return [];
  const defs = gates.map((g) => ({ ...g, re: definitionPattern(g.name) }));
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    for (const g of defs) {
      if (!line.includes(g.name) || !g.re.test(line)) continue;
      out.push(hit(file, { category: "oversight", subject: `${APPROVAL_GATE_PREFIX}${g.name}`, line: i + 1, basis: "inferred", confidence: "medium", evidence: `[owner-accepted label ${g.ref}] ${line.trim()}` }));
    }
  });
  return out;
}

/** A matcher for calls of any of `names` (null when there are none). */
export function approvalCallPattern(names: string[]): RegExp | null {
  return names.length ? new RegExp(`(?<![A-Za-z0-9_$])(${names.map(escapeRe).join("|")})\\s*\\(`, "g") : null;
}

/** The call sites in one code file of the gates `call` matches (see approvalCallPattern). */
export function approvalCalls(file: ScanFile, call: RegExp | null, labelled: ReadonlyMap<string, RegExp> = new Map()): DetectorHit[] {
  if (!call || !isCode(file.path) || contextOf(file.path) !== "production") return [];
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    const d = APPROVAL_DEF.exec(line);
    const def = d ? (d[1] ?? d[2]) : undefined;
    for (const m of line.matchAll(call)) {
      if (m[1] === def) continue; // the gate's own definition
      if (labelled.get(m[1])?.test(line)) continue; // M11c: a labelled gate's own definition
      out.push(hit(file, { category: APPROVAL_CALL_DETECTOR.category, subject: `${APPROVAL_CALL_PREFIX}${m[1]}`, line: i + 1, basis: "inferred", confidence: "medium" }));
    }
  });
  return out;
}

export const oversightDetectors: Detector[] = [
  { id: "oversight.approval", version: "2", categories: ["oversight"], matches: isCode, detect: approval },
  { id: "oversight.kill-switch", version: "2", categories: ["oversight"], matches: isCode, detect: killSwitch },
  { id: "oversight.logging", version: "2", categories: ["logging"], matches: isCode, detect: logging },
];
