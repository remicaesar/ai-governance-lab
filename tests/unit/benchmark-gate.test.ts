/**
 * The benchmark's CI gate (decision D1(a), research plan §7.4, milestone M4):
 * the deterministic benchmark blocks a pull request on any loss of must-find
 * recall or any new must-not-find violation, judged label by label against the
 * stored baseline. Everything else (precision, agreement, new unlabelled
 * findings) is reported as advisory and never blocks.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gateResults } from "@/lib/benchmark/gate";
import type { BenchmarkResults } from "@/lib/benchmark/run";
import { GOLD_SCHEMA_ID } from "@/lib/benchmark/gold";
import { main } from "@/scripts/eval-detect";

type Repo = BenchmarkResults["repos"][number];
type Pr = BenchmarkResults["prs"][number];

const repo = (over: Partial<Repo> = {}): Repo => ({
  id: "r-a",
  split: "dev",
  archetypes: ["a"],
  counts: { tp: 2, fp: 0, fn: 1, acceptable: 0 },
  mustFind: { found: 2, total: 3 },
  found: ["m1", "m2"],
  missed: ["m3"],
  violations: [],
  unlabelled: [],
  ...over,
});
const pr = (over: Partial<Pr> = {}): Pr => ({
  id: "p-a",
  split: "dev",
  archetypes: ["a"],
  expected: [
    { id: "hi", kind: "added", subject: "biometric:deepface", file: "requirements.txt", gold: "high", goldRule: "biometric-new", scanner: "high", scannerRule: "biometric-new" },
    { id: "med", kind: "changed", subject: "system-prompt", file: "src/p.ts", gold: "medium", goldRule: "prompt-changed", scanner: "medium", scannerRule: "prompt-changed" },
  ],
  unexpected: [],
  notRuleViolations: [],
  mustNotFireViolations: [],
  ...over,
});
const results = (repos: Repo[], prs: Pr[], detectorPrecision: Record<string, number | null> = {}): BenchmarkResults =>
  ({
    schema: "aigl-benchmark-results/1",
    scannerVersion: "x",
    detectors: {},
    casesDigest: "d",
    labels: { proposed: 0, adjudicated: 0 },
    summary: { all: { detection: { byDetector: Object.fromEntries(Object.entries(detectorPrecision).map(([k, p]) => [k, { reportedCorrect: 0, reportedWrong: 0, precision: p }])) }, significance: {} }, dev: {}, test: {} },
    archetypes: {},
    repos,
    prs,
  }) as unknown as BenchmarkResults;

describe("gateResults", () => {
  const base = results([repo()], [pr()]);

  it("passes an identical run and an improvement", () => {
    expect(gateResults(base, base)).toMatchObject({ pass: true, blocking: [] });
    const better = results([repo({ found: ["m1", "m2", "m3"], missed: [] })], [pr()]);
    expect(gateResults(better, base).pass).toBe(true);
  });

  it("blocks a must-find the baseline found and this run misses", () => {
    const g = gateResults(results([repo({ found: ["m1"], missed: ["m2", "m3"] })], [pr()]), base);
    expect(g.pass).toBe(false);
    expect(g.blocking).toEqual([expect.stringContaining("r-a/m2")]);
  });

  it("does not block a must-find the baseline never had (a new gold label); it is reported as advisory", () => {
    const g = gateResults(results([repo({ found: ["m1", "m2"], missed: ["m3", "m4"] })], [pr()]), base);
    expect(g.pass).toBe(true);
    expect(g.advisory.join("\n")).toContain("r-a/m4");
  });

  it("blocks a new must-not-find violation, and not one the baseline already had", () => {
    const v = { labelId: "trap", subject: "kill-switch", file: "src/a.ts", line: 4, detectorId: "oversight.kill-switch" };
    const g = gateResults(results([repo({ violations: [v] })], [pr()]), base);
    expect(g.pass).toBe(false);
    expect(g.blocking.join("\n")).toContain("r-a/trap");
    const already = results([repo({ violations: [v] })], [pr()]);
    expect(gateResults(already, already).pass).toBe(true);
  });

  it("blocks a new significance rule violation (must-not-fire or not-rule)", () => {
    const g = gateResults(results([repo()], [pr({ mustNotFireViolations: [{ rule: "ml-model-new", subject: "ml:sklearn", file: "train.py", line: 1 }], notRuleViolations: [{ changeId: "med", rule: "disclosure-removed" }] })]), base);
    expect(g.pass).toBe(false);
    expect(g.blocking).toHaveLength(2);
  });

  it("blocks an expected change the baseline reported and this run misses, and a gold-high change no longer rated high", () => {
    const lost = pr({ expected: [{ ...pr().expected[0], scanner: "medium", scannerRule: "x" }, { ...pr().expected[1], scanner: "none", scannerRule: null }] });
    const g = gateResults(results([repo()], [lost]), base);
    expect(g.pass).toBe(false);
    expect(g.blocking.join("\n")).toContain("p-a/hi");
    expect(g.blocking.join("\n")).toContain("p-a/med");
  });

  it("a medium change rated low is advisory only (an agreement move, not a recall loss)", () => {
    const g = gateResults(results([repo()], [pr({ expected: [pr().expected[0], { ...pr().expected[1], scanner: "low", scannerRule: "other" }] })]), base);
    expect(g.pass).toBe(true);
    expect(g.advisory.join("\n")).toContain("p-a/med");
  });

  it("reports a detector precision drop of more than a point as advisory", () => {
    const g = gateResults(results([repo()], [pr()], { "data.retention": 0.8 }), results([repo()], [pr()], { "data.retention": 1 }));
    expect(g.pass).toBe(true);
    expect(g.advisory.join("\n")).toContain("data.retention");
  });

  it("blocks a found must-find whose label or case is gone from this run; a gone case and a gone missed label are advisory", () => {
    const labelGone = gateResults(results([repo({ found: ["m1"], missed: ["m3"] })], [pr()]), base);
    expect(labelGone.pass).toBe(false);
    expect(labelGone.blocking).toEqual([expect.stringContaining("r-a/m2")]);

    const missedGone = gateResults(results([repo({ missed: [] })], [pr()]), base);
    expect(missedGone.pass).toBe(true);
    expect(missedGone.advisory.join("\n")).toContain("r-a/m3");

    const caseGone = gateResults(results([], [pr()]), base);
    expect(caseGone.pass).toBe(false);
    expect(caseGone.blocking).toHaveLength(2);
    expect(caseGone.blocking.join("\n")).toContain("r-a/m1");
    expect(caseGone.advisory.join("\n")).toContain("r-a");

    const emptyCaseGone = results([repo({ found: [], missed: ["m3"], mustFind: { found: 0, total: 1 } })], [pr()]);
    const g = gateResults(results([], [pr()]), emptyCaseGone);
    expect(g.pass).toBe(true);
    expect(g.advisory.join("\n")).toContain("r-a");
  });

  it("blocks an expected change the baseline reported whose label or PR case is gone from this run", () => {
    const changeGone = gateResults(results([repo()], [pr({ expected: [pr().expected[0]] })]), base);
    expect(changeGone.pass).toBe(false);
    expect(changeGone.blocking).toEqual([expect.stringContaining("p-a/med")]);

    const caseGone = gateResults(results([repo()], []), base);
    expect(caseGone.pass).toBe(false);
    expect(caseGone.blocking).toHaveLength(2);
    expect(caseGone.advisory.join("\n")).toContain("p-a");

    const unreported = results([repo()], [pr({ expected: [pr().expected[0], { ...pr().expected[1], scanner: "none", scannerRule: null }] })]);
    const g = gateResults(results([repo()], [pr({ expected: [pr().expected[0]] })]), unreported);
    expect(g.pass).toBe(true);
    expect(g.advisory.join("\n")).toContain("p-a/med");
  });

  it("falls back to the baseline's missed list when an older baseline has no found list", () => {
    const old = results([{ ...repo(), found: undefined } as unknown as Repo], [pr()]);
    expect(gateResults(results([repo({ found: ["m1"], missed: ["m2", "m3"] })], [pr()]), old).pass).toBe(false);
  });
});

describe("eval:detect --gate", () => {
  let tmp: string;
  let out: string;
  let err: string;
  const io = { out: (s: string) => (out += `${s}\n`), err: (s: string) => (err += `${s}\n`) };
  const w = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), text);
  };
  const gold = (mustFind: string) => `schema: ${GOLD_SCHEMA_ID}
kind: repo
id: r-a
title: t
split: dev
archetypes: [a]
description: d
provenance: { author: test, created: "2026-12-03", labels: { status: proposed, by: null, on: null } }
findings:
  mustFind:
${mustFind}
`;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-bench-gate-"));
    out = "";
    err = "";
    w("repos/r-a/tree/src/a.ts", 'import OpenAI from "openai";\nimport Anthropic from "@anthropic-ai/sdk";\n');
    w("repos/r-a/gold.yaml", gold("    - { id: openai, category: provider, subject: openai, file: src/a.ts, line: 1 }\n    - { id: anthropic, category: provider, subject: anthropic, file: src/a.ts, line: 2 }"));
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("exits 0 and says the gate passed when nothing regressed", async () => {
    expect(await main(["--update-baseline"], io, tmp)).toBe(0);
    out = "";
    expect(await main(["--gate"], io, tmp)).toBe(0);
    expect(out).toContain("GATE: PASS");
  });

  it("exits 3 when a must-find the baseline found is now missed, and names it", async () => {
    expect(await main(["--update-baseline"], io, tmp)).toBe(0);
    w("repos/r-a/tree/src/a.ts", 'import OpenAI from "openai";\n// anthropic removed\n');
    out = "";
    expect(await main(["--gate"], io, tmp)).toBe(3);
    expect(out).toContain("GATE: FAIL");
    expect(out).toContain("r-a/anthropic");
  });

  it("exits 1 when there is no baseline to gate against, and 2 for --gate with --case or --update-baseline", async () => {
    expect(await main(["--gate"], io, tmp)).toBe(1);
    expect(err).toContain("no baseline");
    expect(await main(["--gate", "--case", "r-a"], io, tmp)).toBe(2);
    expect(await main(["--gate", "--update-baseline"], io, tmp)).toBe(2);
  });

  it("--results writes this run's results JSON next to a --gate run and leaves the baseline untouched", async () => {
    expect(await main(["--update-baseline"], io, tmp)).toBe(0);
    const baselineText = fs.readFileSync(path.join(tmp, "baseline.json"), "utf8");
    w("repos/r-a/tree/src/a.ts", 'import OpenAI from "openai";\n// anthropic removed\n');
    const file = path.join(tmp, "ci", "results.json");
    expect(await main(["--gate", "--results", file], io, tmp)).toBe(3);
    expect(fs.readFileSync(path.join(tmp, "baseline.json"), "utf8")).toBe(baselineText);
    const written = JSON.parse(fs.readFileSync(file, "utf8")) as BenchmarkResults;
    expect(written.repos.find((r) => r.id === "r-a")).toMatchObject({ found: ["openai"], missed: ["anthropic"] });
    expect(await main(["--results"], io, tmp)).toBe(2);
  });

  it("writes the gate's verdict into the Markdown summary", async () => {
    expect(await main(["--update-baseline"], io, tmp)).toBe(0);
    const md = path.join(tmp, "out.md");
    expect(await main(["--gate", "--markdown", md], io, tmp)).toBe(0);
    expect(fs.readFileSync(md, "utf8")).toContain("Gate: pass");
  });
});
