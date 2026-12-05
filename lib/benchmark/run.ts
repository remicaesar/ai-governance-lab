/**
 * Loading, validating and running the detection benchmark (docs/BENCHMARK.md).
 *
 * Layout under tests/benchmarks/:
 *   repos/<id>/gold.yaml   repo case gold
 *   repos/<id>/tree/       the fictional repository the scanner reads
 *   prs/<id>/gold.yaml     PR case gold
 *   prs/<id>/base/         the base tree, unless gold names a repo case as base
 *   prs/<id>/overlay/      files the change adds or replaces
 *   baseline.json          the stored results M1+ compare against
 *
 * The runner scans each repo tree in place (a fixture tree has no .git, so the
 * scanner lists it from the file system), and for each PR case copies the base
 * and the changed tree into a temporary directory, scans both and diffs them
 * with the same diffFindings the product uses. Nothing in a case is executed.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { diffFindings } from "@/lib/repo-scan/diff";
import { DETECTORS } from "@/lib/repo-scan/detectors/registry";
import { DATA_FLOW_DETECTOR, GATE_PATH_DETECTOR, MODEL_CALL_LOG_DETECTOR } from "@/lib/repo-scan/callgraph/subjects";
import { APPROVAL_CALL_DETECTOR } from "@/lib/repo-scan/detectors/oversight";
import { scanRepository } from "@/lib/repo-scan/scan";
import { SCANNER_VERSION, type RawFinding } from "@/lib/repo-scan/types";
import { goldLabels, labelStatus, prGoldSchema, repoGoldSchema, type PrGold, type RepoGold } from "./gold";
import { scorePrCase, scoreRepoCase, summarise, summariseByArchetype, type ArchetypeSummary, type PrCaseResult, type RepoCaseResult, type ScannerChange, type Summary } from "./metrics";

export const BENCHMARK_ROOT = path.join(process.cwd(), "tests", "benchmarks");
export const RESULTS_SCHEMA_ID = "aigl-benchmark-results/1";

/** A tree as root-relative POSIX path → absolute source file. */
export type Tree = Map<string, string>;
export type RepoCase = { gold: RepoGold; tree: string; files: Tree };
export type PrCase = { gold: PrGold; before: Tree; after: Tree };
export type LoadedCases = { repos: RepoCase[]; prs: PrCase[]; errors: string[]; casesDigest: string };

/** Lists the regular files under `dir` (POSIX relative paths, sorted). A symbolic link is an error: fixtures must not contain any. */
export function listTree(dir: string, errors: string[], label: string): Tree {
  const out: Tree = new Map();
  const walk = (abs: string, rel: string) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const a = path.join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) errors.push(`${label}: ${r} is a symbolic link (fixtures must not contain links)`);
      else if (e.isDirectory()) walk(a, r);
      else if (e.isFile()) out.set(r, a);
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out;
}

const lineCount = (file: string) => {
  const text = fs.readFileSync(file, "utf8");
  return (text.match(/\n/g)?.length ?? 0) + (text && !text.endsWith("\n") ? 1 : 0);
};

function readGold<T>(file: string, schema: { safeParse: (x: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, errors: string[], label: string): T | null {
  let raw: unknown;
  try {
    raw = YAML.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    errors.push(`${label}: gold.yaml is not valid YAML (${e instanceof Error ? e.message : String(e)})`);
    return null;
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    for (const i of r.error.issues) errors.push(`${label}: gold.yaml ${i.path.map(String).join(".") || "(root)"}: ${i.message}`);
    return null;
  }
  return r.data;
}

/** Checks a label's file exists in `tree` and its lines are within the file. */
function checkRef(tree: Tree, ref: { id: string; file: string; line?: number; lineTo?: number }, errors: string[], label: string, which: string) {
  const abs = tree.get(ref.file);
  if (!abs) {
    errors.push(`${label}: label ${ref.id} names ${ref.file}, which is not in the ${which} tree`);
    return;
  }
  const n = lineCount(abs);
  for (const l of [ref.line, ref.lineTo]) if (l !== undefined && l > n) errors.push(`${label}: label ${ref.id} names line ${l} of ${ref.file}, which has ${n} lines`);
}

function caseDirs(root: string, kind: "repos" | "prs"): string[] {
  const d = path.join(root, kind);
  if (!fs.existsSync(d)) return [];
  return fs
    .readdirSync(d, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

/** Loads and validates every case. Errors are collected, never thrown; a case with an error is left out. */
export function loadCases(root: string = BENCHMARK_ROOT): LoadedCases {
  const errors: string[] = [];
  const repos: RepoCase[] = [];
  const prs: PrCase[] = [];
  const digest = createHash("sha256");

  const repoTrees = new Map<string, Tree>();
  for (const name of caseDirs(root, "repos")) {
    const label = `repos/${name}`;
    const dir = path.join(root, "repos", name);
    const goldFile = path.join(dir, "gold.yaml");
    if (!fs.existsSync(goldFile)) {
      errors.push(`${label}: no gold.yaml`);
      continue;
    }
    const tree = path.join(dir, "tree");
    const files = listTree(tree, errors, label);
    if (!files.size) errors.push(`${label}: tree/ is missing or empty`);
    repoTrees.set(name, files);
    const gold = readGold(goldFile, repoGoldSchema, errors, label);
    if (!gold) continue;
    const before = errors.length;
    if (gold.id !== name) errors.push(`${label}: gold id ${gold.id} does not match the directory name`);
    for (const l of [...gold.findings.mustFind, ...gold.findings.mayFind, ...gold.findings.mustNotFind]) checkRef(files, l, errors, label, "repo");
    if (errors.length === before) repos.push({ gold, tree, files });
  }

  for (const name of caseDirs(root, "prs")) {
    const label = `prs/${name}`;
    const dir = path.join(root, "prs", name);
    const goldFile = path.join(dir, "gold.yaml");
    if (!fs.existsSync(goldFile)) {
      errors.push(`${label}: no gold.yaml`);
      continue;
    }
    const gold = readGold(goldFile, prGoldSchema, errors, label);
    const overlay = listTree(path.join(dir, "overlay"), errors, label);
    const ownBase = listTree(path.join(dir, "base"), errors, label);
    if (!gold) continue;
    const before = errors.length;
    if (gold.id !== name) errors.push(`${label}: gold id ${gold.id} does not match the directory name`);
    let base: Tree | undefined;
    if ("repo" in gold.base) {
      base = repoTrees.get(gold.base.repo);
      if (!base) errors.push(`${label}: base repo ${gold.base.repo} is not a repo case`);
      if (ownBase.size) errors.push(`${label}: has a base/ directory but names repo ${gold.base.repo} as its base`);
    } else {
      base = ownBase;
      if (!base.size) errors.push(`${label}: base/ is missing or empty`);
    }
    if (!overlay.size && !gold.delete.length) errors.push(`${label}: the change is empty (no overlay/ files and nothing deleted)`);
    if (!base) continue;
    const after: Tree = new Map(base);
    for (const d of gold.delete) {
      if (!base.has(d)) errors.push(`${label}: deletes ${d}, which is not in the base tree`);
      if (overlay.has(d)) errors.push(`${label}: deletes ${d} and also adds it in overlay/`);
      after.delete(d);
    }
    for (const [rel, abs] of overlay) after.set(rel, abs);
    for (const c of gold.changes.expected) checkRef(c.kind === "removed" ? base : after, c, errors, label, c.kind === "removed" ? "base" : "changed");
    for (const m of gold.changes.mayReport) if (!base.has(m.file) && !after.has(m.file)) errors.push(`${label}: label ${m.id} names ${m.file}, which is in neither tree`);
    if (errors.length === before) prs.push({ gold, before: base, after });
  }

  // Digest of every case file (gold and fixtures), so results can say whether the cases changed since the baseline.
  // Links were already reported per case above, so this listing's own errors are dropped.
  const all: Tree = new Map();
  for (const kind of ["repos", "prs"]) for (const [rel, abs] of listTree(path.join(root, kind), [], kind)) all.set(`${kind}/${rel}`, abs);
  for (const rel of [...all.keys()].sort()) digest.update(`${rel}\u0000`).update(fs.readFileSync(all.get(rel)!)).update("\u0000");

  return { repos, prs, errors, casesDigest: digest.digest("hex").slice(0, 32) };
}

function materialise(tree: Tree, dir: string) {
  for (const [rel, abs] of tree) {
    const dest = path.join(dir, ...rel.split("/"));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
  }
}

const toChange = (e: ReturnType<typeof diffFindings<RawFinding>>[number]): ScannerChange | null => {
  if (e.kind === "unchanged" || !e.significance || !e.rule) return null;
  const f = (e.after ?? e.before)!;
  return { kind: e.kind, significance: e.significance, rule: e.rule, changes: e.changes, category: f.category, subject: f.subject, filePath: f.filePath, lineStart: f.lineStart };
};

export async function scanRepoCase(c: RepoCase): Promise<RawFinding[]> {
  return (await scanRepository(c.tree)).findings;
}

/** Scans the base and the changed tree of a PR case in a temporary directory (removed afterwards) and returns the diff. */
export async function diffPrCase(c: PrCase): Promise<ScannerChange[]> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-benchmark-"));
  try {
    const b = path.join(tmp, "before");
    const a = path.join(tmp, "after");
    materialise(c.before, b);
    materialise(c.after, a);
    fs.mkdirSync(b, { recursive: true });
    fs.mkdirSync(a, { recursive: true });
    const [sb, sa] = [await scanRepository(b), await scanRepository(a)];
    return diffFindings(sb.findings, sa.findings, { beforeScan: sb }).map(toChange).filter((x): x is ScannerChange => x !== null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export type CaseFilter = { ids?: string[] };

export type BenchmarkResults = {
  schema: typeof RESULTS_SCHEMA_ID;
  scannerVersion: string;
  detectors: Record<string, string>;
  casesDigest: string;
  labels: { proposed: number; adjudicated: number };
  summary: { all: Summary; dev: Summary; test: Summary };
  archetypes: Record<string, ArchetypeSummary>;
  /** `found` lists the must-finds found (since M4, for the CI gate); a baseline stored before M4 has only `missed`. */
  repos: { id: string; split: string; archetypes: string[]; counts: RepoCaseResult["counts"]; mustFind: { found: number; total: number }; found?: string[]; missed: string[]; violations: RepoCaseResult["violations"]; unlabelled: RepoCaseResult["unlabelled"] }[];
  prs: { id: string; split: string; archetypes: string[]; expected: PrCaseResult["expected"]; unexpected: PrCaseResult["unexpected"]; notRuleViolations: PrCaseResult["notRuleViolations"]; mustNotFireViolations: PrCaseResult["mustNotFireViolations"] }[];
};

/** The results in their stored form: summaries plus what a later run needs to say which labels moved. */
export function toResults(loaded: LoadedCases, repos: RepoCaseResult[], prs: PrCaseResult[]): BenchmarkResults {
  const labels = { proposed: 0, adjudicated: 0 };
  for (const c of [...loaded.repos, ...loaded.prs]) for (const l of goldLabels(c.gold)) labels[labelStatus(c.gold, l)]++;
  const split = (s: string) => summarise(
    repos.filter((r) => r.split === s),
    prs.filter((p) => p.split === s),
  );
  const detectors = Object.fromEntries([...DETECTORS.map((d) => [d.id, d.version]), [APPROVAL_CALL_DETECTOR.id, APPROVAL_CALL_DETECTOR.version], [GATE_PATH_DETECTOR.id, GATE_PATH_DETECTOR.version], [DATA_FLOW_DETECTOR.id, DATA_FLOW_DETECTOR.version], [MODEL_CALL_LOG_DETECTOR.id, MODEL_CALL_LOG_DETECTOR.version]].sort((a, b) => a[0].localeCompare(b[0])));
  return {
    schema: RESULTS_SCHEMA_ID,
    scannerVersion: SCANNER_VERSION,
    detectors,
    casesDigest: loaded.casesDigest,
    labels,
    summary: { all: summarise(repos, prs), dev: split("dev"), test: split("test") },
    archetypes: summariseByArchetype(repos, prs),
    repos: repos.map((r) => ({
      id: r.id,
      split: r.split,
      archetypes: r.archetypes,
      counts: r.counts,
      mustFind: { found: r.mustFind.filter((m) => m.found).length, total: r.mustFind.length },
      found: r.mustFind.filter((m) => m.found).map((m) => m.id),
      missed: r.mustFind.filter((m) => !m.found).map((m) => m.id),
      violations: r.violations,
      unlabelled: r.unlabelled,
    })),
    prs: prs.map((p) => ({ id: p.id, split: p.split, archetypes: p.archetypes, expected: p.expected, unexpected: p.unexpected, notRuleViolations: p.notRuleViolations, mustNotFireViolations: p.mustNotFireViolations })),
  };
}

/** Runs every loaded case (or those `filter.ids` names) and returns the results. */
export async function runBenchmark(loaded: LoadedCases, filter: CaseFilter = {}): Promise<BenchmarkResults> {
  const want = (id: string) => !filter.ids?.length || filter.ids.includes(id);
  const repoCases = loaded.repos.filter((c) => want(c.gold.id));
  const prCases = loaded.prs.filter((c) => want(c.gold.id));
  const repos: RepoCaseResult[] = [];
  for (const c of repoCases) repos.push(scoreRepoCase(c.gold, await scanRepoCase(c)));
  const prs: PrCaseResult[] = [];
  for (const c of prCases) prs.push(scorePrCase(c.gold, await diffPrCase(c)));
  return toResults({ ...loaded, repos: repoCases, prs: prCases }, repos, prs);
}
