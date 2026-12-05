/**
 * The detection benchmark's harness (docs/BENCHMARK.md): the gold.yaml schema,
 * the case loader's validation, an end-to-end run on a scratch benchmark, the
 * eval:detect command, and integrity checks on the committed cases. None of
 * these tests looks at the scanner's metrics: the benchmark reports them and
 * never fails the build on them.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOLD_SCHEMA_ID, KNOWN_RULES, PROPOSED_NOTE, goldLabels, labelStatus, prGoldSchema, repoGoldSchema } from "@/lib/benchmark/gold";
import { BENCHMARK_ROOT, RESULTS_SCHEMA_ID, loadCases, runBenchmark } from "@/lib/benchmark/run";
import { storedResultsSchema } from "@/lib/benchmark/report";
import { main } from "@/scripts/eval-detect";

const provenance = { author: "test", created: "2026-12-03", labels: { status: "proposed", note: PROPOSED_NOTE, by: null, on: null } };
const repoGold = (over: Record<string, unknown> = {}) => ({
  schema: GOLD_SCHEMA_ID,
  kind: "repo",
  id: "r-x",
  title: "t",
  split: "dev",
  archetypes: ["a"],
  description: "d",
  provenance,
  findings: { mustFind: [{ id: "m1", category: "provider", subject: "openai", file: "src/a.ts", line: 1 }] },
  ...over,
});

describe("gold schema", () => {
  it("accepts a minimal repo gold and fills the optional lists", () => {
    const r = repoGoldSchema.safeParse(repoGold());
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.findings).toMatchObject({ mayFind: [], mustNotFind: [] });
  });

  it("accepts proposed categories and rules that the scanner does not have yet", () => {
    expect(repoGoldSchema.safeParse(repoGold({ findings: { mustFind: [{ id: "b", category: "biometric", subject: "biometric:deepface", file: "a.py", line: 1 }] } })).success).toBe(true);
    const pr = { ...repoGold(), kind: "pr", base: { repo: "r-x" }, changes: { expected: [{ id: "c", kind: "removed", category: "disclosure", subject: "ai-disclosure", file: "a.tsx", significance: "high", rule: "disclosure-removed" }] } };
    delete (pr as Record<string, unknown>).findings;
    expect(prGoldSchema.safeParse(pr).success).toBe(true);
  });

  it.each([
    ["an unknown category", { findings: { mustFind: [{ id: "m", category: "magic", subject: "x", file: "a", line: 1 }] } }],
    ["a path escaping the tree", { findings: { mustFind: [{ id: "m", category: "provider", subject: "x", file: "../a", line: 1 }] } }],
    ["an absolute path", { findings: { mustFind: [{ id: "m", category: "provider", subject: "x", file: "/etc/passwd", line: 1 }] } }],
    ["a line of 0", { findings: { mustFind: [{ id: "m", category: "provider", subject: "x", file: "a", line: 0 }] } }],
    ["a label id used twice", { findings: { mustFind: [{ id: "m", category: "provider", subject: "x", file: "a", line: 1 }], mustNotFind: [{ id: "m", file: "a", reason: "r" }] } }],
    ["a range ending before it starts", { findings: { mustFind: [], mayFind: [{ id: "m", file: "a", line: 5, lineTo: 4, note: "n" }] } }],
    ["an unknown field", { findings: { mustFind: [], surprise: [] } }],
    ["another schema id", { schema: "aigl-benchmark-gold/2" }],
    ["an adjudicated label without an adjudicator", { provenance: { ...provenance, labels: { status: "adjudicated", by: null, on: null } } }],
    ["a proposed label with an adjudicator", { provenance: { ...provenance, labels: { status: "proposed", by: "owner", on: "2026-12-04" } } }],
  ])("rejects %s", (_name, over) => {
    expect(repoGoldSchema.safeParse(repoGold(over)).success).toBe(false);
  });

  it("rejects an unknown significance rule in a PR gold", () => {
    const pr = { ...repoGold(), kind: "pr", base: { repo: "r-x" }, changes: { expected: [{ id: "c", kind: "added", category: "provider", subject: "x", file: "a", significance: "high", rule: "made-up-rule" }] } };
    delete (pr as Record<string, unknown>).findings;
    expect(prGoldSchema.safeParse(pr).success).toBe(false);
  });

  it("gives each label its own adjudication, else the file's", () => {
    const g = repoGoldSchema.parse(
      repoGold({
        findings: {
          mustFind: [
            { id: "a", category: "provider", subject: "x", file: "f", line: 1 },
            { id: "b", category: "provider", subject: "y", file: "f", line: 2, adjudication: { status: "adjudicated", by: "owner", on: "2026-12-05" } },
          ],
        },
      }),
    );
    expect(goldLabels(g).map((l) => labelStatus(g, l))).toEqual(["proposed", "adjudicated"]);
  });
});

/** Writes a scratch benchmark: one repo case and one PR case on top of it. */
function scratch(root: string, opts: { repoGold?: string; prGold?: string } = {}) {
  const w = (rel: string, text: string) => {
    const p = path.join(root, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  w("repos/r-a/tree/src/a.ts", 'import OpenAI from "openai";\nconst breaker = new CircuitBreaker(call);\nconst x = 1;\n');
  w(
    "repos/r-a/gold.yaml",
    opts.repoGold ??
      `schema: ${GOLD_SCHEMA_ID}
kind: repo
id: r-a
title: t
split: dev
archetypes: [a]
description: d
provenance: { author: test, created: "2026-12-03", labels: { status: proposed, by: null, on: null } }
findings:
  mustFind:
    - { id: openai, category: provider, subject: openai, file: src/a.ts, line: 1 }
    - { id: ml, category: model, subject: "ml:torch", file: src/a.ts, line: 3 }
  mustNotFind:
    - { id: todo, subject: kill-switch, file: src/a.ts, line: 2, reason: "a circuit breaker around a call, not a kill switch" }
`,
  );
  w("prs/p-a/overlay/src/b.ts", 'import Anthropic from "@anthropic-ai/sdk";\n');
  w(
    "prs/p-a/gold.yaml",
    opts.prGold ??
      `schema: ${GOLD_SCHEMA_ID}
kind: pr
id: p-a
title: t
split: test
archetypes: [a]
description: d
provenance: { author: test, created: "2026-12-03", labels: { status: proposed, by: null, on: null } }
base: { repo: r-a }
changes:
  expected:
    - { id: new, kind: added, category: provider, subject: anthropic, file: src/b.ts, line: 1, significance: high, rule: provider-new }
`,
  );
}

describe("loadCases and runBenchmark", () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-bench-test-"));
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("runs a repo case in place and a PR case in a temporary copy, and scores both", async () => {
    scratch(tmp);
    const loaded = loadCases(tmp);
    expect(loaded.errors).toEqual([]);
    const before = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("aigl-benchmark-")).length;
    const r = await runBenchmark(loaded);
    expect(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("aigl-benchmark-")).length).toBe(before);
    expect(r.schema).toBe(RESULTS_SCHEMA_ID);
    // The import is found, ml:torch is not (no such detector today), and the circuit breaker trips the kill-switch trap.
    expect(r.repos[0]).toMatchObject({ id: "r-a", counts: { tp: 1, fp: 1, fn: 1 }, missed: ["ml"] });
    expect(r.repos[0].violations.map((v) => v.labelId)).toEqual(["todo"]);
    expect(r.prs[0].expected).toEqual([expect.objectContaining({ id: "new", gold: "high", scanner: "high", scannerRule: "provider-new" })]);
    expect(r.summary.dev.detection.cases).toBe(1);
    expect(r.summary.test.significance.cases).toBe(1);
    expect(r.labels).toEqual({ proposed: 4, adjudicated: 0 });
    // Both cases carry archetype "a", so its summary covers one repo case and one PR case.
    expect(Object.keys(r.archetypes)).toEqual(["a"]);
    expect(r.archetypes.a).toMatchObject({ repoCases: 1, mustFind: { found: 1, total: 2 }, violations: 1, prCases: 1 });
    expect(r.repos[0].archetypes).toEqual(["a"]);
    // The fixture tree itself is untouched by the PR run.
    expect(fs.existsSync(path.join(tmp, "repos/r-a/tree/src/b.ts"))).toBe(false);
  });

  it("reports a missing file, a line past the end, a wrong id and a bad delete, and leaves those cases out", () => {
    scratch(tmp, {
      repoGold: `schema: ${GOLD_SCHEMA_ID}
kind: repo
id: r-wrong
title: t
split: dev
archetypes: [a]
description: d
provenance: { author: test, created: "2026-12-03", labels: { status: proposed, by: null, on: null } }
findings:
  mustFind:
    - { id: gone, category: provider, subject: openai, file: src/missing.ts, line: 1 }
    - { id: far, category: provider, subject: openai, file: src/a.ts, line: 99 }
`,
      prGold: `schema: ${GOLD_SCHEMA_ID}
kind: pr
id: p-a
title: t
split: dev
archetypes: [a]
description: d
provenance: { author: test, created: "2026-12-03", labels: { status: proposed, by: null, on: null } }
base: { repo: r-nope }
delete: [src/none.ts]
changes: { expected: [] }
`,
    });
    const loaded = loadCases(tmp);
    expect(loaded.repos).toEqual([]);
    expect(loaded.prs).toEqual([]);
    const text = loaded.errors.join("\n");
    expect(text).toContain("gold id r-wrong does not match the directory name");
    expect(text).toContain("src/missing.ts, which is not in the repo tree");
    expect(text).toContain("line 99 of src/a.ts, which has 3 lines");
    expect(text).toContain("base repo r-nope is not a repo case");
  });

  it("reports invalid YAML and schema errors with the field's path", () => {
    scratch(tmp, { prGold: "kind: pr\nid: [" });
    fs.writeFileSync(path.join(tmp, "repos/r-a/gold.yaml"), `schema: ${GOLD_SCHEMA_ID}\nkind: repo\nid: r-a\n`);
    const text = loadCases(tmp).errors.join("\n");
    expect(text).toContain("prs/p-a: gold.yaml is not valid YAML");
    expect(text).toMatch(/repos\/r-a: gold.yaml title: /);
  });

  it("refuses a symbolic link inside a fixture tree", () => {
    scratch(tmp);
    fs.symlinkSync(path.join(tmp, "repos/r-a/tree/src/a.ts"), path.join(tmp, "repos/r-a/tree/link.ts"));
    expect(loadCases(tmp).errors.join("\n")).toContain("link.ts is a symbolic link");
  });

  it("changes the cases digest when a fixture changes", () => {
    scratch(tmp);
    const a = loadCases(tmp).casesDigest;
    fs.appendFileSync(path.join(tmp, "repos/r-a/tree/src/a.ts"), "// edit\n");
    expect(loadCases(tmp).casesDigest).not.toBe(a);
  });
});

describe("eval:detect", () => {
  let tmp: string;
  let out: string;
  let err: string;
  const io = { out: (s: string) => (out += `${s}\n`), err: (s: string) => (err += `${s}\n`) };
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-bench-cli-"));
    out = "";
    err = "";
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("exits 0 with the report whatever the metrics, writes Markdown, and stores and then compares a baseline", async () => {
    scratch(tmp);
    const md = path.join(tmp, "out", "r.md");
    expect(await main(["--markdown", md, "--update-baseline"], io, tmp)).toBe(0);
    expect(out).toContain("Must-finds found: 1/2");
    expect(out).toContain("ARCHETYPES");
    expect(out).toContain("No baseline to compare with.");
    expect(storedResultsSchema.safeParse(JSON.parse(fs.readFileSync(path.join(tmp, "baseline.json"), "utf8"))).success).toBe(true);
    expect(fs.readFileSync(md, "utf8")).toContain("## Detection benchmark");
    expect(fs.readFileSync(md, "utf8")).toContain("<summary>Per archetype</summary>");
    out = "";
    expect(await main([], io, tmp)).toBe(0);
    expect(out).toContain("the cases are unchanged");
    expect(out).toContain("No label moved.");
  });

  it("exits 1 on invalid gold, naming the problem", async () => {
    scratch(tmp, { prGold: "kind: pr\n" });
    expect(await main([], io, tmp)).toBe(1);
    expect(err).toContain("problem(s) in tests/benchmarks");
  });

  it("exits 2 on a usage error or an unknown case, and refuses a baseline from part of the cases", async () => {
    scratch(tmp);
    expect(await main(["--bogus"], io, tmp)).toBe(2);
    expect(await main(["--json", "r.json"], io, tmp)).toBe(2);
    expect(await main(["--case", "nope"], io, tmp)).toBe(2);
    expect(await main(["--case", "r-a", "--update-baseline"], io, tmp)).toBe(2);
    expect(err).toContain("No such case: nope");
  });
});

describe("the committed benchmark", () => {
  const loaded = loadCases(BENCHMARK_ROOT);
  const golds = [...loaded.repos, ...loaded.prs].map((c) => c.gold);

  it("loads without a problem: 16 repo cases and 43 PR cases", () => {
    expect(loaded.errors).toEqual([]);
    expect(loaded.repos).toHaveLength(16);
    expect(loaded.prs).toHaveLength(43);
  });

  it("holds about 30% of the cases out as the test split", () => {
    for (const cases of [loaded.repos, loaded.prs]) {
      const share = cases.filter((c) => c.gold.split === "test").length / cases.length;
      expect(share).toBeGreaterThanOrEqual(0.25);
      expect(share).toBeLessThanOrEqual(0.35);
    }
  });

  it("marks every label as proposed by the agent until the owner adjudicates it", () => {
    for (const g of golds) {
      expect(g.provenance.labels).toMatchObject({ status: "proposed", note: PROPOSED_NOTE, by: null, on: null });
      for (const l of goldLabels(g)) expect(labelStatus(g, l)).toBe("proposed");
    }
  });

  it("covers every significance rule, current and proposed, both firing and deliberately not firing", () => {
    const fires = new Set(loaded.prs.flatMap((c) => c.gold.changes.expected.map((e) => e.rule)));
    const notFiring = new Set(loaded.prs.flatMap((c) => [...c.gold.mustNotFire, ...c.gold.changes.expected.flatMap((e) => e.notRules ?? [])]));
    for (const rule of KNOWN_RULES.filter((r) => r !== "other")) {
      expect(fires, `no case where ${rule} fires`).toContain(rule);
      expect(notFiring, `no case where ${rule} deliberately does not fire`).toContain(rule);
    }
  });

  it("keeps fixtures fictional: no contact outside the reserved example ranges", () => {
    const email = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
    const reserved = /^(?:example\.(?:com|org|net)|[A-Za-z0-9-]+\.(?:test|invalid|example))$/;
    // An address in a URL or a connection string (version numbers such as opencv-python 4.12.0.88 are not addresses).
    const ipv4 = /(?:\/\/|@)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;
    const reservedIp = (a: string, b: string, c: string) => (a === "192" && b === "0" && c === "2") || (a === "198" && b === "51" && c === "100") || (a === "203" && b === "0" && c === "113");
    const trees = [...loaded.repos.map((c) => c.files), ...loaded.prs.flatMap((c) => [c.before, c.after])];
    for (const tree of trees)
      for (const [rel, abs] of tree) {
        const text = fs.readFileSync(abs, "utf8");
        for (const m of text.matchAll(email)) expect(m[1], `${rel}: ${m[0]}`).toMatch(reserved);
        for (const m of text.matchAll(ipv4)) expect(reservedIp(m[1], m[2], m[3]), `${rel}: ${m[0]}`).toBe(true);
      }
  });

  it("stores a baseline for exactly these cases", () => {
    const baseline = storedResultsSchema.parse(JSON.parse(fs.readFileSync(path.join(BENCHMARK_ROOT, "baseline.json"), "utf8")));
    expect(baseline.casesDigest, "the cases changed: run npm run eval:detect -- --update-baseline (docs/BENCHMARK.md)").toBe(loaded.casesDigest);
  });
});
