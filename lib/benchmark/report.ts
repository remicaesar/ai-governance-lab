/**
 * Renders benchmark results as plain text (the terminal) or Markdown (a CI job
 * summary), with deltas against a stored baseline when one is given. The
 * report never says a repository or system is compliant: it measures the
 * scanner against gold that is itself a proposal until the owner adjudicates
 * it, and it says so.
 */
import { z } from "zod";
import type { GateResult } from "./gate";
import { PROPOSED_NOTE } from "./gold";
import { LEVELS, type Summary } from "./metrics";
import { RESULTS_SCHEMA_ID, type BenchmarkResults } from "./run";

/** Loose check of a stored results file: enough to compare against, without re-validating every field. */
export const storedResultsSchema = z.object({ schema: z.literal(RESULTS_SCHEMA_ID), casesDigest: z.string(), scannerVersion: z.string(), summary: z.object({ all: z.unknown(), dev: z.unknown(), test: z.unknown() }) }).passthrough();

const pct = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`);
const num = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : x.toFixed(3));
function delta(now: number | null | undefined, then: number | null | undefined, asPct = true): string {
  if (now === null || now === undefined || then === null || then === undefined) return "";
  const d = now - then;
  if (Math.abs(d) < 1e-9) return " (=)";
  return asPct ? ` (${d > 0 ? "+" : ""}${(d * 100).toFixed(1)} pts)` : ` (${d > 0 ? "+" : ""}${d.toFixed(3)})`;
}
function countDelta(now: number, then: number | undefined): string {
  if (then === undefined) return "";
  const d = now - then;
  return d === 0 ? " (=)" : ` (${d > 0 ? "+" : ""}${d})`;
}

export type LabelMoves = { mustFindNowFound: string[]; mustFindNowMissed: string[]; newViolations: string[]; resolvedViolations: string[]; levelChanges: string[] };

/** Which labels moved between the baseline and this run, by case and label id. */
export function labelMoves(now: BenchmarkResults, then: BenchmarkResults): LabelMoves {
  const m: LabelMoves = { mustFindNowFound: [], mustFindNowMissed: [], newViolations: [], resolvedViolations: [], levelChanges: [] };
  const old = new Map(then.repos.map((r) => [r.id, r]));
  for (const r of now.repos) {
    const o = old.get(r.id);
    if (!o) continue;
    const was = new Set(o.missed);
    const is = new Set(r.missed);
    for (const id of o.missed) if (!is.has(id)) m.mustFindNowFound.push(`${r.id}/${id}`);
    for (const id of r.missed) if (!was.has(id)) m.mustFindNowMissed.push(`${r.id}/${id}`);
    const key = (v: { labelId: string; line: number }) => `${v.labelId}@${v.line}`;
    const ov = new Set(o.violations.map(key));
    const nv = new Set(r.violations.map(key));
    for (const v of r.violations) if (!ov.has(key(v))) m.newViolations.push(`${r.id}/${v.labelId} (${v.file}:${v.line})`);
    for (const v of o.violations) if (!nv.has(key(v))) m.resolvedViolations.push(`${r.id}/${v.labelId} (${v.file}:${v.line})`);
  }
  const oldPr = new Map(then.prs.map((p) => [p.id, p]));
  for (const p of now.prs) {
    const o = oldPr.get(p.id);
    if (!o) continue;
    const prev = new Map(o.expected.map((e) => [e.id, e.scanner]));
    for (const e of p.expected) {
      const was = prev.get(e.id);
      if (was !== undefined && was !== e.scanner) m.levelChanges.push(`${p.id}/${e.id}: ${was} → ${e.scanner} (gold ${e.gold})`);
    }
  }
  return m;
}

type Row = string[];
function textTable(head: Row, rows: Row[]): string {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: Row) => r.map((c, i) => c.padEnd(w[i])).join("  ").trimEnd();
  return [line(head), line(w.map((n) => "-".repeat(n))), ...rows.map(line)].join("\n");
}
const mdTable = (head: Row, rows: Row[]) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");

function sections(r: BenchmarkResults, base: BenchmarkResults | null, gate: GateResult | null) {
  const all = r.summary.all;
  const b: Summary | null = base ? (base.summary.all as Summary) : null;
  const d = all.detection;
  const s = all.significance;
  const header = [
    `Detection benchmark (eval:detect): scanner ${r.scannerVersion}, ${d.cases} repo case(s), ${s.cases} PR case(s).`,
    `Gold labels: ${r.labels.proposed + r.labels.adjudicated} (${r.labels.adjudicated} adjudicated by the owner, ${r.labels.proposed} ${PROPOSED_NOTE}).`,
    base
      ? base.casesDigest === r.casesDigest
        ? `Compared with the stored baseline (scanner ${base.scannerVersion}); the cases are unchanged, so a move comes from the scanner.`
        : `Compared with the stored baseline (scanner ${base.scannerVersion}); the CASES CHANGED since it was stored, so a move may come from the gold or fixtures, not the scanner.`
      : "No baseline to compare with.",
    gate
      ? `Gate (decision D1(a)): ${gate.pass ? "pass" : "FAIL"}. The build fails on a must-find lost, an expected or gold-high change lost, or a new must-not-find or rule violation against the baseline; everything else is advisory. None of it says a repository or system is compliant.`
      : "Metrics only: nothing here fails the build (run with --gate for the CI gate), and none of it says a repository or system is compliant.",
  ];
  const detectionLines = [
    `Precision ${pct(d.overall.precision)}${delta(d.overall.precision, b?.detection.overall.precision)}, recall ${pct(d.overall.recall)}${delta(d.overall.recall, b?.detection.overall.recall)}, F1 ${pct(d.overall.f1)}${delta(d.overall.f1, b?.detection.overall.f1)}.`,
    `Must-finds found: ${d.mustFind.found}/${d.mustFind.total}${countDelta(d.mustFind.found, b?.detection.mustFind.found)}. Must-not-find violations: ${d.violations}${countDelta(d.violations, b?.detection.violations)}. Unlabelled findings (counted as false positives): ${d.unlabelled}${countDelta(d.unlabelled, b?.detection.unlabelled)}. Acceptable (may-find): ${d.acceptable}.`,
  ];
  const catHead = ["category", "gold found", "recall", "reported correct", "precision"];
  const catRows = Object.entries(d.byCategory).map(([c, v]) => {
    const o = b?.detection.byCategory[c];
    return [c, `${v.goldFound}/${v.goldFound + v.goldMissed}`, `${pct(v.recall)}${delta(v.recall, o?.recall)}`, `${v.reportedCorrect}/${v.reportedCorrect + v.reportedWrong}`, `${pct(v.precision)}${delta(v.precision, o?.precision)}`];
  });
  const detHead = ["detector", "reported correct", "precision"];
  const detRows = Object.entries(d.byDetector).map(([k, v]) => [k, `${v.reportedCorrect}/${v.reportedCorrect + v.reportedWrong}`, `${pct(v.precision)}${delta(v.precision, b?.detection.byDetector[k]?.precision)}`]);
  const sigLines = [
    `Recall of gold-high changes: ${pct(s.goldHighRecall)}${delta(s.goldHighRecall, b?.significance.goldHighRecall)}. False highs: ${s.falseHigh}${countDelta(s.falseHigh, b?.significance.falseHigh)}.`,
    `Exact agreement on expected changes: ${pct(s.exactAgreement)}${delta(s.exactAgreement, b?.significance.exactAgreement)}. Weighted kappa: ${num(s.weightedKappa)}${delta(s.weightedKappa, b?.significance.weightedKappa, false)}.`,
    `Expected changes reported: ${s.changes.found}/${s.changes.expected}${countDelta(s.changes.found, b?.significance.changes.found)}. Rule violations (not-rule and must-not-fire): ${s.ruleViolations}${countDelta(s.ruleViolations, b?.significance.ruleViolations)}.`,
  ];
  const mxHead = ["gold \\ scanner", ...LEVELS];
  const mxRows = LEVELS.map((g) => [g, ...LEVELS.map((x) => String(s.matrix[g][x]))]);
  const ruleHead = ["gold rule", "expected", "level agreed"];
  const ruleRows = Object.entries(s.byRule).map(([k, v]) => [k, String(v.expected), String(v.levelAgreed)]);
  const oldRules = (b?.significance as { rules?: Summary["significance"]["rules"] } | undefined)?.rules;
  const perRuleHead = ["rule", "expected", "rated by it", "recall", "fired", "fired correctly", "precision"];
  const perRuleRows = Object.entries(s.rules ?? {}).map(([k, v]) => [k, String(v.expected), String(v.recalled), `${pct(v.recall)}${delta(v.recall, oldRules?.[k]?.recall)}`, String(v.fired), String(v.firedCorrect), `${pct(v.precision)}${delta(v.precision, oldRules?.[k]?.precision)}`]);
  const splitHead = ["split", "repo cases", "precision", "recall", "must-finds", "PR cases", "gold-high recall", "agreement"];
  const splitRows = (["dev", "test"] as const).map((k) => {
    const x = r.summary[k];
    return [k, String(x.detection.cases), pct(x.detection.overall.precision), pct(x.detection.overall.recall), `${x.detection.mustFind.found}/${x.detection.mustFind.total}`, String(x.significance.cases), pct(x.significance.goldHighRecall), pct(x.significance.exactAgreement)];
  });
  const archHead = ["archetype", "repo cases", "precision", "recall", "must-finds", "violations", "PR cases", "gold-high recall", "agreement", "rule violations"];
  const archRows = Object.entries(r.archetypes).map(([k, x]) => [
    k,
    String(x.repoCases),
    pct(x.precision),
    pct(x.recall),
    `${x.mustFind.found}/${x.mustFind.total}`,
    String(x.violations),
    String(x.prCases),
    pct(x.goldHighRecall),
    pct(x.exactAgreement),
    String(x.ruleViolations),
  ]);
  const repoHead = ["repo case", "split", "tp", "fp", "fn", "must-finds", "violations", "unlabelled"];
  const repoRows = r.repos.map((c) => [c.id, c.split, String(c.counts.tp), String(c.counts.fp), String(c.counts.fn), `${c.mustFind.found}/${c.mustFind.total}`, String(c.violations.length), String(c.unlabelled.length)]);
  const prHead = ["PR case", "split", "expected", "reported", "level agreed", "unexpected", "rule violations"];
  const prRows = r.prs.map((p) => [
    p.id,
    p.split,
    String(p.expected.length),
    String(p.expected.filter((e) => e.scanner !== "none").length),
    String(p.expected.filter((e) => (e.scanner === "none" ? "low" : e.scanner) === e.gold).length),
    String(p.unexpected.length),
    String(p.notRuleViolations.length + p.mustNotFireViolations.length),
  ]);
  const moves = base ? labelMoves(r, base) : null;
  const gateLines = gate ? gateText(gate) : null;
  return { gateLines, header, detectionLines, catHead, catRows, detHead, detRows, sigLines, mxHead, mxRows, ruleHead, ruleRows, perRuleHead, perRuleRows, splitHead, splitRows, archHead, archRows, repoHead, repoRows, prHead, prRows, moves };
}

function gateText(g: GateResult): string[] {
  const out = [g.pass ? "GATE: PASS (nothing the baseline found or kept clean regressed)." : `GATE: FAIL (${g.blocking.length} blocking regression(s) against the baseline).`];
  if (g.blocking.length) out.push(`Blocking (${g.blocking.length}):`, ...g.blocking.map((x) => `  - ${x}`));
  if (g.advisory.length) out.push(`Advisory, not blocking (${g.advisory.length}):`, ...g.advisory.map((x) => `  - ${x}`));
  if (!g.pass) out.push("If the move is intended (an adjudicated gold change, or a deliberate trade-off the owner accepts), re-baseline in the same pull request: npm run eval:detect -- --update-baseline (docs/BENCHMARK.md, \"CI gate\").");
  return out;
}

function moveLines(m: LabelMoves): string[] {
  const out: string[] = [];
  const list = (title: string, xs: string[]) => {
    if (xs.length) out.push(`${title} (${xs.length}):`, ...xs.map((x) => `  - ${x}`));
  };
  list("Must-finds now found", m.mustFindNowFound);
  list("Must-finds now missed", m.mustFindNowMissed);
  list("New must-not-find violations", m.newViolations);
  list("Resolved must-not-find violations", m.resolvedViolations);
  list("Significance changed on expected changes", m.levelChanges);
  return out.length ? out : ["No label moved."];
}

export function formatText(r: BenchmarkResults, base: BenchmarkResults | null = null, gate: GateResult | null = null): string {
  const x = sections(r, base, gate);
  return [
    ...x.header,
    "",
    "DETECTION",
    ...x.detectionLines,
    "",
    textTable(x.catHead, x.catRows),
    "",
    textTable(x.detHead, x.detRows),
    "",
    "SIGNIFICANCE",
    ...x.sigLines,
    "",
    textTable(x.mxHead, x.mxRows),
    "",
    textTable(x.ruleHead, x.ruleRows),
    "",
    textTable(x.perRuleHead, x.perRuleRows),
    "",
    "SPLITS",
    textTable(x.splitHead, x.splitRows),
    "",
    "ARCHETYPES",
    textTable(x.archHead, x.archRows),
    "",
    "CASES",
    textTable(x.repoHead, x.repoRows),
    "",
    textTable(x.prHead, x.prRows),
    ...(x.moves ? ["", "SINCE THE BASELINE", ...moveLines(x.moves)] : []),
    ...(x.gateLines ? ["", ...x.gateLines] : []),
    "",
  ].join("\n");
}

export function formatMarkdown(r: BenchmarkResults, base: BenchmarkResults | null = null, gate: GateResult | null = null): string {
  const x = sections(r, base, gate);
  return [
    "## Detection benchmark",
    "",
    ...(gate ? [`**Gate: ${gate.pass ? "pass" : "FAIL"}** (decision D1(a)).`, "", ...(x.gateLines && x.gateLines.length > 1 ? ["```", ...x.gateLines.slice(1), "```", ""] : [])] : []),
    ...x.header.map((l) => `${l}  `),
    "",
    "### Detection",
    "",
    ...x.detectionLines.map((l) => `${l}  `),
    "",
    mdTable(x.catHead, x.catRows),
    "",
    "<details><summary>Per detector</summary>",
    "",
    mdTable(x.detHead, x.detRows),
    "",
    "</details>",
    "",
    "### Significance",
    "",
    ...x.sigLines.map((l) => `${l}  `),
    "",
    mdTable(x.mxHead, x.mxRows),
    "",
    mdTable(x.ruleHead, x.ruleRows),
    "",
    "<details><summary>Per rule: recall and precision</summary>",
    "",
    mdTable(x.perRuleHead, x.perRuleRows),
    "",
    "</details>",
    "",
    "### Splits",
    "",
    mdTable(x.splitHead, x.splitRows),
    "",
    "<details><summary>Per archetype</summary>",
    "",
    mdTable(x.archHead, x.archRows),
    "",
    "</details>",
    "",
    "<details><summary>Per case</summary>",
    "",
    mdTable(x.repoHead, x.repoRows),
    "",
    mdTable(x.prHead, x.prRows),
    "",
    "</details>",
    ...(x.moves ? ["", "### Since the baseline", "", "```", ...moveLines(x.moves), "```"] : []),
    "",
  ].join("\n");
}
