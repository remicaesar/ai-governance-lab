/**
 * Scoring the scanner against gold (docs/BENCHMARK.md, "Metrics"). Pure: no
 * file system, no scanner. Inputs are the scanner's findings for a repo case
 * and its diff entries for a PR case; outputs are counts, from which
 * `summarise` derives precision, recall, F1 and the significance metrics.
 *
 * Detection. A must-find is matched by a finding with the same subject and
 * file whose first line is within LINE_TOLERANCE of the gold line; pairs are
 * made one to one, closest first. Every other finding is checked against the
 * traps (must-not-find: a violation and a false positive), then the
 * acceptable list (may-find: not counted), and is otherwise unlabelled, which
 * counts as a false positive: gold for a case is meant to be exhaustive. A
 * trap, may-find or may-report label with a single line matches within
 * LINE_TOLERANCE of it, like a must-find; one with a range matches inside it,
 * and one with no line anywhere in the file. When a trap and a may-find both
 * match, the closer one decides (a line beats a whole file; a trap wins a tie).
 * Recall is split by the gold label's category, precision by the category the
 * scanner gave the finding (they differ where the scanner files a signal under
 * another category than the ideal one).
 *
 * Significance. An expected change is matched by a scanner change of the same
 * kind, subject and file (and line within LINE_TOLERANCE when the gold names
 * one). A missed change is "none". A scanner change no gold change matches is
 * unexpected (gold level "none") unless a may-report label covers it or it is
 * only a line move (changes === ["line"]) rated low, which is ignored; a line
 * move the table rates above low is noise a reviewer would see, so it counts. For agreement and
 * kappa, "none" counts as low: a change nobody flags is treated like one rated
 * low.
 */
import type { ChangeField, ChangeKind, Significance } from "@/lib/repo-scan/diff";
import type { PrGold, RepoGold } from "./gold";

export const LINE_TOLERANCE = 3;

/** The parts of a scanner finding the benchmark reads. */
export type ScannerFinding = { detectorId: string; category: string; subject: string; filePath: string; lineStart: number };
/** The parts of a diff entry the benchmark reads (the finding is the newer one, or the older one for a removal). */
export type ScannerChange = { kind: Exclude<ChangeKind, "unchanged">; significance: Significance; rule: string; changes: ChangeField[]; category: string; subject: string; filePath: string; lineStart: number };

export type Level = Significance | "none";
export const LEVELS: readonly Level[] = ["high", "medium", "low", "none"];
export type Matrix = Record<Level, Record<Level, number>>;

export const ratio = (n: number, d: number): number | null => (d === 0 ? null : n / d);
export function f1(p: number | null, r: number | null): number | null {
  if (p === null || r === null) return null;
  return p + r === 0 ? 0 : (2 * p * r) / (p + r);
}

type Locator = { file: string; subject?: string; category?: string; line?: number; lineTo?: number };
type Located = { filePath: string; subject: string; category?: string; lineStart: number };
/** How far `x` is from the label: null when the label does not match it, Infinity for a label with no line (the least specific match). */
function distance(l: Locator, x: Located): number | null {
  if (l.file !== x.filePath) return null;
  if (l.subject !== undefined && l.subject !== x.subject) return null;
  if (l.category !== undefined && l.category !== x.category) return null;
  if (l.line === undefined) return Infinity;
  if (l.lineTo !== undefined) return x.lineStart >= l.line && x.lineStart <= l.lineTo ? 0 : null;
  const d = Math.abs(x.lineStart - l.line);
  return d <= LINE_TOLERANCE ? d : null;
}
/** The label of `ls` closest to `x`, with its distance. */
function closest<L extends Locator>(ls: L[], x: Located): { l: L; d: number } | null {
  let best: { l: L; d: number } | null = null;
  for (const l of ls) {
    const d = distance(l, x);
    if (d !== null && (!best || d < best.d)) best = { l, d };
  }
  return best;
}

/** One-to-one pairing of gold items with candidates, smallest distance first (ties: gold order, then candidate order). */
function pairClosest<G, C>(gold: G[], cands: C[], distance: (g: G, c: C) => number | null): Map<number, number> {
  const pairs: [number, number, number][] = [];
  gold.forEach((g, i) =>
    cands.forEach((c, j) => {
      const d = distance(g, c);
      if (d !== null) pairs.push([d, i, j]);
    }),
  );
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const byGold = new Map<number, number>();
  const used = new Set<number>();
  for (const [, i, j] of pairs) {
    if (byGold.has(i) || used.has(j)) continue;
    byGold.set(i, j);
    used.add(j);
  }
  return byGold;
}

export type CategoryCounts = { goldFound: number; goldMissed: number; reportedCorrect: number; reportedWrong: number };
export type DetectorCounts = { reportedCorrect: number; reportedWrong: number };
export type FindingRef = { subject: string; file: string; line: number; detectorId: string; category: string };

export type RepoCaseResult = {
  id: string;
  split: string;
  archetypes: string[];
  mustFind: { id: string; category: string; subject: string; file: string; line: number; found: boolean; matchedLine?: number }[];
  violations: { labelId: string; subject: string; file: string; line: number; detectorId: string }[];
  unlabelled: FindingRef[];
  counts: { tp: number; fp: number; fn: number; acceptable: number };
  byCategory: Record<string, CategoryCounts>;
  byDetector: Record<string, DetectorCounts>;
};

const zeroCat = (): CategoryCounts => ({ goldFound: 0, goldMissed: 0, reportedCorrect: 0, reportedWrong: 0 });

export function scoreRepoCase(gold: RepoGold, findings: ScannerFinding[]): RepoCaseResult {
  const { mustFind, mayFind, mustNotFind } = gold.findings;
  const pairs = pairClosest(mustFind, findings, (g, x) => (g.subject === x.subject && g.file === x.filePath && Math.abs(g.line - x.lineStart) <= LINE_TOLERANCE ? Math.abs(g.line - x.lineStart) : null));
  const matched = new Set(pairs.values());
  const byCategory: Record<string, CategoryCounts> = {};
  const byDetector: Record<string, DetectorCounts> = {};
  const cat = (c: string) => (byCategory[c] ??= zeroCat());
  const det = (d: string) => (byDetector[d] ??= { reportedCorrect: 0, reportedWrong: 0 });

  const mf = mustFind.map((g, i) => {
    const j = pairs.get(i);
    if (j === undefined) {
      cat(g.category).goldMissed++;
      return { id: g.id, category: g.category, subject: g.subject, file: g.file, line: g.line, found: false };
    }
    cat(g.category).goldFound++;
    return { id: g.id, category: g.category, subject: g.subject, file: g.file, line: g.line, found: true, matchedLine: findings[j].lineStart };
  });

  const violations: RepoCaseResult["violations"] = [];
  const unlabelled: FindingRef[] = [];
  let tp = 0;
  let fp = 0;
  let acceptable = 0;
  findings.forEach((x, j) => {
    if (matched.has(j)) {
      tp++;
      cat(x.category).reportedCorrect++;
      det(x.detectorId).reportedCorrect++;
      return;
    }
    const trap = closest(mustNotFind, x);
    const ok = closest(mayFind, x);
    if (trap && (!ok || trap.d <= ok.d)) {
      fp++;
      cat(x.category).reportedWrong++;
      det(x.detectorId).reportedWrong++;
      violations.push({ labelId: trap.l.id, subject: x.subject, file: x.filePath, line: x.lineStart, detectorId: x.detectorId });
      return;
    }
    if (ok) {
      acceptable++;
      return;
    }
    fp++;
    cat(x.category).reportedWrong++;
    det(x.detectorId).reportedWrong++;
    unlabelled.push({ subject: x.subject, file: x.filePath, line: x.lineStart, detectorId: x.detectorId, category: x.category });
  });

  return {
    id: gold.id,
    split: gold.split,
    archetypes: gold.archetypes,
    mustFind: mf,
    violations,
    unlabelled,
    counts: { tp, fp, fn: mf.filter((m) => !m.found).length, acceptable },
    byCategory,
    byDetector,
  };
}

export type PrCaseResult = {
  id: string;
  split: string;
  archetypes: string[];
  expected: { id: string; kind: string; subject: string; file: string; gold: Significance; goldRule: string; scanner: Level; scannerRule: string | null }[];
  unexpected: { kind: string; subject: string; file: string; line: number; scanner: Significance; rule: string }[];
  notRuleViolations: { changeId: string; rule: string }[];
  mustNotFireViolations: { rule: string; subject: string; file: string; line: number }[];
  matrix: Matrix;
  changesFound: number;
  falseHigh: number;
};

export const emptyMatrix = (): Matrix => Object.fromEntries(LEVELS.map((g) => [g, Object.fromEntries(LEVELS.map((s) => [s, 0]))])) as Matrix;

/**
 * Pairs a PR case's expected changes with the scanner's changes, one to one,
 * closest first: same kind, subject and file, and within LINE_TOLERANCE of the
 * gold line when it names one. Index of the expected change → index of the
 * change. Shared by the significance metrics and the reviewer eval (M9).
 */
export function matchExpectedChanges(expected: PrGold["changes"]["expected"], changes: Pick<ScannerChange, "kind" | "subject" | "filePath" | "lineStart">[]): Map<number, number> {
  return pairClosest(expected, changes, (g, c) => {
    if (g.kind !== c.kind || g.subject !== c.subject || g.file !== c.filePath) return null;
    if (g.line === undefined) return 0;
    const d = Math.abs(g.line - c.lineStart);
    return d <= LINE_TOLERANCE ? d : null;
  });
}

export function scorePrCase(gold: PrGold, changes: ScannerChange[]): PrCaseResult {
  const { expected, mayReport } = gold.changes;
  const pairs = matchExpectedChanges(expected, changes);
  const matched = new Set(pairs.values());
  const matrix = emptyMatrix();
  const notRuleViolations: PrCaseResult["notRuleViolations"] = [];

  const exp = expected.map((g, i) => {
    const j = pairs.get(i);
    const c = j === undefined ? null : changes[j];
    const scanner: Level = c ? c.significance : "none";
    matrix[g.significance][scanner]++;
    if (c && g.notRules?.includes(c.rule)) notRuleViolations.push({ changeId: g.id, rule: c.rule });
    return { id: g.id, kind: g.kind, subject: g.subject, file: g.file, gold: g.significance, goldRule: g.rule, scanner, scannerRule: c ? c.rule : null };
  });

  const unexpected: PrCaseResult["unexpected"] = [];
  changes.forEach((c, j) => {
    if (matched.has(j)) return;
    if (c.kind === "changed" && c.changes.length === 1 && c.changes[0] === "line" && c.significance === "low") return;
    if (mayReport.some((l) => (l.kind === undefined || l.kind === c.kind) && distance(l, c) !== null)) return;
    matrix.none[c.significance]++;
    unexpected.push({ kind: c.kind, subject: c.subject, file: c.filePath, line: c.lineStart, scanner: c.significance, rule: c.rule });
  });

  // A change already counted against its expected change's notRules is not counted again here.
  const notRuled = new Set([...pairs].filter(([i, j]) => expected[i].notRules?.includes(changes[j].rule)).map(([, j]) => j));
  const mustNotFireViolations = changes
    .filter((c, j) => gold.mustNotFire.includes(c.rule) && !notRuled.has(j))
    .map((c) => ({ rule: c.rule, subject: c.subject, file: c.filePath, line: c.lineStart }));
  const falseHigh = (["medium", "low", "none"] as const).reduce((n, g) => n + matrix[g].high, 0);

  return { id: gold.id, split: gold.split, archetypes: gold.archetypes, expected: exp, unexpected, notRuleViolations, mustNotFireViolations, matrix, changesFound: exp.filter((e) => e.scanner !== "none").length, falseHigh };
}

const ORD: Record<Level, number> = { low: 0, none: 0, medium: 1, high: 2 };

/**
 * Cohen's kappa with linear weights over three ordinal levels (low < medium <
 * high; "none" read as low). Null when there are no pairs or chance agreement
 * is total (kappa undefined).
 */
export function weightedKappa(pairs: [Level, Level][]): number | null {
  const n = pairs.length;
  if (!n) return null;
  const k = 3;
  const w = (i: number, j: number) => 1 - Math.abs(i - j) / (k - 1);
  const rows = [0, 0, 0];
  const cols = [0, 0, 0];
  let po = 0;
  for (const [g, s] of pairs) {
    const i = ORD[g];
    const j = ORD[s];
    rows[i]++;
    cols[j]++;
    po += w(i, j);
  }
  po /= n;
  let pe = 0;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) pe += (w(i, j) * rows[i] * cols[j]) / (n * n);
  return pe >= 1 ? null : (po - pe) / (1 - pe);
}

export type Prf = { tp: number; fp: number; fn: number; precision: number | null; recall: number | null; f1: number | null };
const prf = (tp: number, fp: number, fn: number): Prf => {
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  return { tp, fp, fn, precision, recall, f1: f1(precision, recall) };
};

export type Summary = {
  detection: {
    cases: number;
    overall: Prf;
    mustFind: { found: number; total: number };
    violations: number;
    unlabelled: number;
    acceptable: number;
    /** Recall from gold categories (tp, fn); precision from the scanner's categories (tp, fp). */
    byCategory: Record<string, { goldFound: number; goldMissed: number; reportedCorrect: number; reportedWrong: number; precision: number | null; recall: number | null }>;
    byDetector: Record<string, { reportedCorrect: number; reportedWrong: number; precision: number | null }>;
  };
  significance: {
    cases: number;
    changes: { found: number; expected: number };
    goldHighRecall: number | null;
    falseHigh: number;
    exactAgreement: number | null;
    weightedKappa: number | null;
    ruleViolations: number;
    matrix: Matrix;
    /** Per gold rule: expected changes, and how many the scanner rated at the gold level. */
    byRule: Record<string, { expected: number; levelAgreed: number }>;
    /** Per rule: recall and precision of the rule itself (ruleStats; M4). */
    rules: Record<string, RuleStats>;
  };
};

const same = (g: Level, s: Level) => ORD[g] === ORD[s];

export type RuleStats = { expected: number; recalled: number; fired: number; firedCorrect: number; recall: number | null; precision: number | null };
/** The table's fallbacks, not rules: a low change no rule rates, and the context rule. */
const NOT_A_RULE = new Set(["other", "non-production"]);

/**
 * Per-rule recall and precision (M4). Recall: of the expected changes gold
 * gives a rule, the share the scanner rated by that rule. Precision: of the
 * reported changes the rule rated (matched to an expected change, or
 * unexpected), the share gold gives that rule. A change a may-report label
 * covers, or a low line move, is not counted (as in scorePrCase). The
 * fallbacks "other" and "non-production" are not rules and are left out.
 */
export function ruleStats(prs: { expected: { goldRule: string; scannerRule: string | null }[]; unexpected: { rule: string }[] }[]): Record<string, RuleStats> {
  const m: Record<string, Omit<RuleStats, "recall" | "precision">> = {};
  const at = (r: string) => (m[r] ??= { expected: 0, recalled: 0, fired: 0, firedCorrect: 0 });
  for (const p of prs) {
    for (const e of p.expected) {
      if (!NOT_A_RULE.has(e.goldRule)) {
        at(e.goldRule).expected++;
        if (e.scannerRule === e.goldRule) at(e.goldRule).recalled++;
      }
      if (e.scannerRule && !NOT_A_RULE.has(e.scannerRule)) {
        at(e.scannerRule).fired++;
        if (e.scannerRule === e.goldRule) at(e.scannerRule).firedCorrect++;
      }
    }
    for (const u of p.unexpected) if (!NOT_A_RULE.has(u.rule)) at(u.rule).fired++;
  }
  return Object.fromEntries(
    Object.keys(m)
      .sort()
      .map((r) => [r, { ...m[r], recall: ratio(m[r].recalled, m[r].expected), precision: ratio(m[r].firedCorrect, m[r].fired) }]),
  );
}

export function summarise(repos: RepoCaseResult[], prs: PrCaseResult[]): Summary {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let found = 0;
  let total = 0;
  let violations = 0;
  let unlabelled = 0;
  let acceptable = 0;
  const cats: Record<string, CategoryCounts> = {};
  const dets: Record<string, DetectorCounts> = {};
  for (const r of repos) {
    tp += r.counts.tp;
    fp += r.counts.fp;
    fn += r.counts.fn;
    acceptable += r.counts.acceptable;
    found += r.mustFind.filter((m) => m.found).length;
    total += r.mustFind.length;
    violations += r.violations.length;
    unlabelled += r.unlabelled.length;
    for (const [c, v] of Object.entries(r.byCategory)) {
      const t = (cats[c] ??= zeroCat());
      t.goldFound += v.goldFound;
      t.goldMissed += v.goldMissed;
      t.reportedCorrect += v.reportedCorrect;
      t.reportedWrong += v.reportedWrong;
    }
    for (const [d, v] of Object.entries(r.byDetector)) {
      const t = (dets[d] ??= { reportedCorrect: 0, reportedWrong: 0 });
      t.reportedCorrect += v.reportedCorrect;
      t.reportedWrong += v.reportedWrong;
    }
  }
  const byCategory: Summary["detection"]["byCategory"] = {};
  for (const c of Object.keys(cats).sort()) {
    const v = cats[c];
    byCategory[c] = { ...v, precision: ratio(v.reportedCorrect, v.reportedCorrect + v.reportedWrong), recall: ratio(v.goldFound, v.goldFound + v.goldMissed) };
  }
  const byDetector: Summary["detection"]["byDetector"] = {};
  for (const d of Object.keys(dets).sort()) byDetector[d] = { ...dets[d], precision: ratio(dets[d].reportedCorrect, dets[d].reportedCorrect + dets[d].reportedWrong) };

  const matrix = emptyMatrix();
  const pairs: [Level, Level][] = [];
  const byRule: Record<string, { expected: number; levelAgreed: number }> = {};
  let expected = 0;
  let changesFound = 0;
  let agreed = 0;
  let falseHigh = 0;
  let ruleViolations = 0;
  for (const p of prs) {
    for (const g of LEVELS) for (const s of LEVELS) matrix[g][s] += p.matrix[g][s];
    for (const e of p.expected) {
      expected++;
      if (e.scanner !== "none") changesFound++;
      if (same(e.gold, e.scanner)) agreed++;
      pairs.push([e.gold, e.scanner]);
      const r = (byRule[e.goldRule] ??= { expected: 0, levelAgreed: 0 });
      r.expected++;
      if (same(e.gold, e.scanner)) r.levelAgreed++;
    }
    for (const u of p.unexpected) pairs.push(["none", u.scanner]);
    falseHigh += p.falseHigh;
    ruleViolations += p.notRuleViolations.length + p.mustNotFireViolations.length;
  }
  const highRow = LEVELS.reduce((n, s) => n + matrix.high[s], 0);
  const sortedRules = Object.fromEntries(Object.keys(byRule).sort().map((k) => [k, byRule[k]]));

  return {
    detection: { cases: repos.length, overall: prf(tp, fp, fn), mustFind: { found, total }, violations, unlabelled, acceptable, byCategory, byDetector },
    significance: {
      cases: prs.length,
      changes: { found: changesFound, expected },
      goldHighRecall: ratio(matrix.high.high, highRow),
      falseHigh,
      exactAgreement: ratio(agreed, expected),
      weightedKappa: weightedKappa(pairs),
      ruleViolations,
      matrix,
      byRule: sortedRules,
      rules: ruleStats(prs),
    },
  };
}

export type ArchetypeSummary = {
  repoCases: number;
  precision: number | null;
  recall: number | null;
  mustFind: { found: number; total: number };
  violations: number;
  prCases: number;
  goldHighRecall: number | null;
  exactAgreement: number | null;
  ruleViolations: number;
};

/** The headline numbers per archetype, over the repo and PR cases that carry it (a case with several archetypes counts in each). */
export function summariseByArchetype(repos: RepoCaseResult[], prs: PrCaseResult[]): Record<string, ArchetypeSummary> {
  const names = [...new Set([...repos, ...prs].flatMap((c) => c.archetypes))].sort();
  return Object.fromEntries(
    names.map((a) => {
      const { detection: d, significance: s } = summarise(
        repos.filter((r) => r.archetypes.includes(a)),
        prs.filter((p) => p.archetypes.includes(a)),
      );
      const summary: ArchetypeSummary = {
        repoCases: d.cases,
        precision: d.overall.precision,
        recall: d.overall.recall,
        mustFind: d.mustFind,
        violations: d.violations,
        prCases: s.cases,
        goldHighRecall: s.goldHighRecall,
        exactAgreement: s.exactAgreement,
        ruleViolations: s.ruleViolations,
      };
      return [a, summary];
    }),
  );
}
