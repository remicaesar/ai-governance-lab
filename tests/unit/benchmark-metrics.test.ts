/**
 * The detection benchmark's metric arithmetic (lib/benchmark/metrics.ts),
 * on hand-built gold and hand-built scanner output, with every expected
 * number worked out by hand in the comments.
 */
import { describe, expect, it } from "vitest";
import { GOLD_SCHEMA_ID, type PrGold, type RepoGold } from "@/lib/benchmark/gold";
import { LINE_TOLERANCE, ratio, ruleStats, f1, scorePrCase, scoreRepoCase, summarise, summariseByArchetype, weightedKappa, type ScannerChange, type ScannerFinding } from "@/lib/benchmark/metrics";

const provenance = { author: "test", created: "2026-12-03", labels: { status: "proposed" as const, by: null, on: null } };

function repoGold(findings: Partial<RepoGold["findings"]>, archetypes = ["test"]): RepoGold {
  return {
    schema: GOLD_SCHEMA_ID,
    id: "r-test",
    kind: "repo",
    title: "t",
    split: "dev",
    archetypes,
    description: "d",
    provenance,
    findings: { mustFind: [], mayFind: [], mustNotFind: [], ...findings },
  };
}

const f = (subject: string, filePath: string, lineStart: number, category = "provider", detectorId = "imports.js"): ScannerFinding => ({ detectorId, category, subject, filePath, lineStart });

describe("ratio and f1", () => {
  it("returns null for an empty denominator and the harmonic mean otherwise", () => {
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(1, 4)).toBe(0.25);
    expect(f1(null, 0.5)).toBeNull();
    expect(f1(0, 0)).toBe(0);
    // 2 * 0.5 * 1 / 1.5 = 2/3
    expect(f1(0.5, 1)).toBeCloseTo(2 / 3, 10);
  });
});

describe("scoreRepoCase", () => {
  it("matches a must-find on subject, file and a line within the tolerance, never by subject alone", () => {
    expect(LINE_TOLERANCE).toBe(3);
    const gold = repoGold({
      mustFind: [
        { id: "near", category: "provider", subject: "anthropic", file: "src/a.ts", line: 10 },
        { id: "far", category: "provider", subject: "openai", file: "src/a.ts", line: 10 },
        { id: "wrong-file", category: "provider", subject: "google", file: "src/a.ts", line: 1 },
      ],
    });
    const r = scoreRepoCase(gold, [f("anthropic", "src/a.ts", 13), f("openai", "src/a.ts", 14), f("google", "src/b.ts", 1)]);
    expect(r.mustFind.map((m) => [m.id, m.found])).toEqual([
      ["near", true],
      ["far", false],
      ["wrong-file", false],
    ]);
    // 1 true positive; the openai and google findings match no label, so they are unlabelled false positives.
    expect(r.counts).toEqual({ tp: 1, fp: 2, fn: 2, acceptable: 0 });
    expect(r.unlabelled.map((u) => u.subject)).toEqual(["openai", "google"]);
  });

  it("pairs each finding with at most one must-find, closest line first", () => {
    const gold = repoGold({
      mustFind: [
        { id: "a", category: "provider", subject: "model:x", file: "c.yaml", line: 5 },
        { id: "b", category: "provider", subject: "model:x", file: "c.yaml", line: 7 },
      ],
    });
    // One finding at line 7: it is b's exact line (distance 0), so b is found and a is missed.
    const r = scoreRepoCase(gold, [f("model:x", "c.yaml", 7)]);
    expect(r.mustFind.find((m) => m.id === "a")?.found).toBe(false);
    expect(r.mustFind.find((m) => m.id === "b")).toMatchObject({ found: true, matchedLine: 7 });
    expect(r.counts).toEqual({ tp: 1, fp: 0, fn: 1, acceptable: 0 });
  });

  it("counts a finding on a trap as a violation and a false positive, and a may-find as neither", () => {
    const gold = repoGold({
      mustNotFind: [{ id: "trap", subject: "kill-switch", file: "db/schema.ts", line: 4, reason: "field declaration" }],
      mayFind: [{ id: "ok", subject: "retention", file: "jobs/purge.py", note: "retention marker" }],
    });
    const r = scoreRepoCase(gold, [f("kill-switch", "db/schema.ts", 4, "oversight", "oversight.kill-switch"), f("retention", "jobs/purge.py", 2, "data", "data.retention"), f("retention", "jobs/purge.py", 9, "data", "data.retention")]);
    expect(r.violations).toEqual([{ labelId: "trap", subject: "kill-switch", file: "db/schema.ts", line: 4, detectorId: "oversight.kill-switch" }]);
    expect(r.counts).toEqual({ tp: 0, fp: 1, fn: 0, acceptable: 2 });
    expect(r.unlabelled).toEqual([]);
  });

  it("matches a single-line trap within the line tolerance, as a must-find is matched", () => {
    const gold = repoGold({ mustNotFind: [{ id: "trap", subject: "kill-switch", file: "db/schema.ts", line: 4, reason: "field declaration" }] });
    // Lines 1 and 7 are 3 away from 4 (inside the tolerance); line 8 is 4 away.
    const r = scoreRepoCase(gold, [f("kill-switch", "db/schema.ts", 1), f("kill-switch", "db/schema.ts", 7), f("kill-switch", "db/schema.ts", 8)]);
    expect(r.violations.map((v) => v.line)).toEqual([1, 7]);
    expect(r.unlabelled.map((u) => u.line)).toEqual([8]);
  });

  it("lets the closer of a trap and a may-find decide when both are within the tolerance", () => {
    // The r04 shape: a doc comment (trap, line 1) right above the flag's definition (may-find, line 2).
    const gold = repoGold({
      mustNotFind: [{ id: "doc", subject: "kill-switch", file: "src/flags.ts", line: 1, reason: "doc comment" }],
      mayFind: [{ id: "def", subject: "kill-switch", file: "src/flags.ts", line: 2, note: "definition" }],
    });
    const r = scoreRepoCase(gold, [f("kill-switch", "src/flags.ts", 1), f("kill-switch", "src/flags.ts", 2)]);
    expect(r.violations.map((v) => v.line)).toEqual([1]);
    expect(r.counts).toEqual({ tp: 0, fp: 1, fn: 0, acceptable: 1 });
  });

  it("applies a trap's line range inclusively and its category filter", () => {
    const gold = repoGold({ mustNotFind: [{ id: "doc", category: "logging", file: "src/x.py", line: 3, lineTo: 5, reason: "docstring" }] });
    const r = scoreRepoCase(gold, [f("audit-log", "src/x.py", 5, "logging"), f("audit-log", "src/x.py", 6, "logging"), f("anthropic", "src/x.py", 4, "provider")]);
    expect(r.violations.map((v) => v.line)).toEqual([5]);
    expect(r.unlabelled.map((u) => `${u.subject}@${u.line}`)).toEqual(["audit-log@6", "anthropic@4"]);
  });

  it("splits recall by the gold category and precision by the scanner's category", () => {
    const gold = repoGold({
      mustFind: [
        // An ideal scanner files a Hugging Face model id under "model"; today's scanner reports model ids as "provider".
        { id: "hf", category: "model", subject: "model:acme/encoder", file: "a.py", line: 2 },
        { id: "lib", category: "model", subject: "ml:xgboost", file: "a.py", line: 1 },
      ],
    });
    const r = scoreRepoCase(gold, [f("model:acme/encoder", "a.py", 2, "provider", "deploy.model-id")]);
    expect(r.byCategory.model).toEqual({ goldFound: 1, goldMissed: 1, reportedCorrect: 0, reportedWrong: 0 });
    expect(r.byCategory.provider).toEqual({ goldFound: 0, goldMissed: 0, reportedCorrect: 1, reportedWrong: 0 });
    expect(r.byDetector["deploy.model-id"]).toEqual({ reportedCorrect: 1, reportedWrong: 0 });
  });
});

function prGold(over: Partial<PrGold>): PrGold {
  return {
    schema: GOLD_SCHEMA_ID,
    id: "p-test",
    kind: "pr",
    title: "t",
    split: "dev",
    archetypes: ["test"],
    description: "d",
    provenance,
    base: { dir: "base" },
    delete: [],
    changes: { expected: [], mayReport: [] },
    mustNotFire: [],
    ...over,
  };
}

const ch = (kind: ScannerChange["kind"], subject: string, file: string, line: number, significance: ScannerChange["significance"], rule: string, changes: ScannerChange["changes"] = []): ScannerChange => ({
  kind,
  significance,
  rule,
  changes,
  category: "provider",
  subject,
  filePath: file,
  lineStart: line,
});

describe("scorePrCase", () => {
  it("compares significance per expected change and treats a missed change as not reported", () => {
    const gold = prGold({
      changes: {
        expected: [
          { id: "c1", kind: "added", category: "provider", subject: "openai", file: "src/a.ts", line: 2, significance: "high", rule: "provider-new" },
          { id: "c2", kind: "changed", category: "prompt", subject: "system-prompt", file: "src/p.ts", significance: "medium", rule: "prompt-changed" },
        ],
        mayReport: [],
      },
    });
    const r = scorePrCase(gold, [ch("added", "openai", "src/a.ts", 3, "high", "provider-new")]);
    expect(r.expected.map((e) => [e.id, e.scanner, e.scannerRule])).toEqual([
      ["c1", "high", "provider-new"],
      ["c2", "none", null],
    ]);
    expect(r.matrix.high.high).toBe(1);
    expect(r.matrix.medium.none).toBe(1);
    expect(r.changesFound).toBe(1);
  });

  it("ignores a pure line move rated low unless a gold change names it, and honours may-report", () => {
    const gold = prGold({ changes: { expected: [], mayReport: [{ id: "m", file: "src/b.ts", note: "refactor noise" }] } });
    const r = scorePrCase(gold, [ch("changed", "anthropic", "src/a.ts", 9, "low", "other", ["line"]), ch("added", "pino", "src/b.ts", 1, "medium", "deploy-logging-changed")]);
    expect(r.unexpected).toEqual([]);
    expect(r.matrix.none.medium).toBe(0);
  });

  it("counts a pure line move the table rates above low as an unexpected change", () => {
    // A dependency that only shifts down a line in package.json is still rated medium by deploy-logging-changed today.
    const r = scorePrCase(prGold({}), [ch("changed", "logging:pino", "package.json", 8, "medium", "deploy-logging-changed", ["line"])]);
    expect(r.unexpected.map((u) => [u.subject, u.scanner])).toEqual([["logging:pino", "medium"]]);
    expect(r.matrix.none.medium).toBe(1);
  });

  it("records an unexpected change in the none row and counts a false high", () => {
    const gold = prGold({ changes: { expected: [{ id: "low", kind: "added", category: "provider", subject: "openai", file: "tests/a.test.ts", significance: "low", rule: "other", notRules: ["provider-new"] }], mayReport: [] } });
    const r = scorePrCase(gold, [ch("added", "openai", "tests/a.test.ts", 1, "high", "provider-new"), ch("added", "kill-switch", "src/c.ts", 4, "low", "other")]);
    expect(r.notRuleViolations).toEqual([{ changeId: "low", rule: "provider-new" }]);
    expect(r.unexpected.map((u) => u.subject)).toEqual(["kill-switch"]);
    expect(r.matrix.low.high).toBe(1);
    expect(r.matrix.none.low).toBe(1);
    expect(r.falseHigh).toBe(1);
  });

  it("counts a change that breaks both its own notRules and the case's mustNotFire once", () => {
    const gold = prGold({
      mustNotFire: ["provider-new"],
      changes: { expected: [{ id: "t", kind: "added", category: "provider", subject: "openai", file: "tests/a.test.ts", significance: "low", rule: "other", notRules: ["provider-new"] }], mayReport: [] },
    });
    const r = scorePrCase(gold, [ch("added", "openai", "tests/a.test.ts", 1, "high", "provider-new"), ch("added", "openai", "package.json", 12, "high", "provider-new")]);
    expect(r.notRuleViolations).toHaveLength(1);
    // Only the change no expected change already accounts for is a mustNotFire violation.
    expect(r.mustNotFireViolations.map((v) => v.file)).toEqual(["package.json"]);
    expect(summarise([], [r]).significance.ruleViolations).toBe(2);
  });

  it("flags any change rated by a rule the case says must not fire", () => {
    const gold = prGold({ mustNotFire: ["oversight-removed"] });
    const r = scorePrCase(gold, [ch("removed", "kill-switch", "src/c.ts", 4, "high", "oversight-removed")]);
    expect(r.mustNotFireViolations).toEqual([{ rule: "oversight-removed", subject: "kill-switch", file: "src/c.ts", line: 4 }]);
  });
});

describe("weightedKappa", () => {
  it("matches a hand computation with linear weights", () => {
    // Pairs (gold, scanner): (H,H) (H,L) (M,M) (L,L) (L,H).
    // Observed weighted agreement: (1 + 0 + 1 + 1 + 0) / 5 = 0.6.
    // Marginals gold L2 M1 H2, scanner L2 M1 H2; expected weighted agreement 13/25 = 0.52.
    // kappa = (0.6 - 0.52) / (1 - 0.52) = 1/6.
    const k = weightedKappa([
      ["high", "high"],
      ["high", "low"],
      ["medium", "medium"],
      ["low", "low"],
      ["low", "high"],
    ]);
    expect(k).toBeCloseTo(1 / 6, 10);
  });

  it("is 1 for perfect agreement and null when chance agreement is total", () => {
    expect(
      weightedKappa([
        ["high", "high"],
        ["low", "low"],
      ]),
    ).toBe(1);
    expect(weightedKappa([["low", "low"]])).toBeNull();
    expect(weightedKappa([])).toBeNull();
  });
});

describe("summariseByArchetype", () => {
  it("summarises each archetype over exactly the repo and PR cases that carry it", () => {
    // Repo case A (archetypes x, y): 1 tp. Repo case B (archetype y): 1 fn.
    const a = scoreRepoCase(repoGold({ mustFind: [{ id: "a", category: "provider", subject: "anthropic", file: "a.ts", line: 1 }] }, ["x", "y"]), [f("anthropic", "a.ts", 1)]);
    const b = scoreRepoCase(repoGold({ mustFind: [{ id: "b", category: "provider", subject: "openai", file: "b.ts", line: 1 }] }, ["y"]), []);
    // PR case (archetype z): one gold-high change, missed.
    const p = scorePrCase(prGold({ archetypes: ["z"], changes: { expected: [{ id: "h", kind: "added", category: "provider", subject: "openai", file: "x.ts", significance: "high", rule: "provider-new" }], mayReport: [] } }), []);
    const s = summariseByArchetype([a, b], [p]);
    expect(Object.keys(s)).toEqual(["x", "y", "z"]);
    // x: case A only, recall 1/1. y: cases A and B, recall 1/2. z: no repo case, the PR case's high missed.
    expect(s.x).toMatchObject({ repoCases: 1, mustFind: { found: 1, total: 1 }, recall: 1, prCases: 0 });
    expect(s.y).toMatchObject({ repoCases: 2, mustFind: { found: 1, total: 2 }, recall: 0.5, prCases: 0 });
    expect(s.z).toMatchObject({ repoCases: 0, recall: null, prCases: 1, goldHighRecall: 0, exactAgreement: 0 });
  });
});

describe("summarise", () => {
  it("adds counts across cases and derives precision, recall, F1 and the significance headline", () => {
    const g1 = repoGold({ mustFind: [{ id: "a", category: "provider", subject: "anthropic", file: "a.ts", line: 1 }] });
    const g2 = repoGold({ mustFind: [{ id: "b", category: "provider", subject: "openai", file: "b.ts", line: 1 }] });
    const r1 = scoreRepoCase(g1, [f("anthropic", "a.ts", 1), f("ollama", "a.ts", 5)]);
    const r2 = scoreRepoCase(g2, []);
    const pr = scorePrCase(
      prGold({
        changes: {
          expected: [
            { id: "h1", kind: "added", category: "provider", subject: "openai", file: "x.ts", significance: "high", rule: "provider-new" },
            { id: "h2", kind: "removed", category: "disclosure", subject: "ai-disclosure", file: "y.tsx", significance: "high", rule: "disclosure-removed" },
          ],
          mayReport: [],
        },
      }),
      [ch("added", "openai", "x.ts", 1, "high", "provider-new")],
    );
    const s = summarise([r1, r2], [pr]);
    // tp 1, fp 1 (ollama), fn 1 (openai in b.ts): precision 1/2, recall 1/2.
    expect(s.detection.overall).toMatchObject({ tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 });
    expect(s.detection.mustFind).toEqual({ found: 1, total: 2 });
    expect(s.detection.byCategory.provider).toMatchObject({ precision: 0.5, recall: 0.5 });
    // Two gold-high changes, one rated high: recall of gold-high 1/2.
    expect(s.significance.goldHighRecall).toBe(0.5);
    expect(s.significance.changes).toEqual({ found: 1, expected: 2 });
    // Agreement over expected changes: h1 agrees, h2 (none, read as low) does not.
    expect(s.significance.exactAgreement).toBe(0.5);
  });
});

describe("ruleStats (per-rule precision and recall, M4)", () => {
  const e = (goldRule: string, scannerRule: string | null) => ({ goldRule, scannerRule });
  it("recall: the share of a gold rule's changes the scanner rated by that rule; precision: the share of the rule's firings on changes gold gives that rule", () => {
    const stats = ruleStats([
      // biometric-new: 2 expected, 1 rated by it (the other missed); it also fired once on an unexpected change and once on an expected change gold gives to "other".
      { expected: [e("biometric-new", "biometric-new"), e("biometric-new", null), e("other", "biometric-new")], unexpected: [{ rule: "biometric-new" }] },
      // eval-removed fired once, correctly.
      { expected: [e("eval-removed", "eval-removed")], unexpected: [] },
    ]);
    // recall 1/2; precision 1 correct of 3 firings.
    expect(stats["biometric-new"]).toEqual({ expected: 2, recalled: 1, fired: 3, firedCorrect: 1, recall: 0.5, precision: 1 / 3 });
    expect(stats["eval-removed"]).toEqual({ expected: 1, recalled: 1, fired: 1, firedCorrect: 1, recall: 1, precision: 1 });
    // A gold rule nothing fired has a recall and no precision; "other" and "non-production" are the table's fallbacks, not rules, and are left out.
    expect(stats.other).toBeUndefined();
    expect(Object.keys(stats).sort()).toEqual(["biometric-new", "eval-removed"]);
  });

  it("is part of the significance summary", () => {
    expect(summarise([], []).significance.rules).toEqual({});
  });
});
