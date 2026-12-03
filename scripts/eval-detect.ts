/**
 * npm run eval:detect -- [--case <id>]... [--markdown <file>] [--results <file>] [--baseline <file>] [--update-baseline] [--gate]
 *
 * Runs the detection benchmark (docs/BENCHMARK.md): scans every fictional
 * repository under tests/benchmarks/repos, diffs every PR case under
 * tests/benchmarks/prs, scores both against their gold.yaml and prints the
 * metrics, with deltas against the stored baseline (tests/benchmarks/baseline.json
 * unless --baseline names another). --update-baseline rewrites the baseline
 * from this run (all cases only); --results writes this run's results JSON
 * (the baseline's format) to another file and leaves the baseline alone, so
 * the CI gate can keep it as an artifact. Relative paths resolve against the directory
 * npm was run from (INIT_CWD).
 *
 * --gate (the CI job, decision D1(a), M4) compares the run with the baseline
 * label by label (lib/benchmark/gate.ts) and exits 3 on any blocking
 * regression: a must-find lost, an expected or gold-high change lost, or a new
 * must-not-find or rule violation. Without --gate the run only reports.
 *
 * Exit 0 when the benchmark ran (and, with --gate, nothing blocking
 * regressed); 1 when a gold file or fixture is invalid, the run failed, or
 * --gate has no baseline; 2 on a usage error; 3 when the gate fails. Writes no
 * database and opens no network connection.
 */
import fs from "node:fs";
import path from "node:path";
import { BENCHMARK_ROOT, loadCases, runBenchmark, type BenchmarkResults } from "@/lib/benchmark/run";
import { gateResults } from "@/lib/benchmark/gate";
import { formatMarkdown, formatText, storedResultsSchema } from "@/lib/benchmark/report";

export const USAGE = "Usage: npm run eval:detect -- [--case <id>]... [--markdown <file>] [--results <file>] [--baseline <file>] [--update-baseline] [--gate]";
export const DEFAULT_BASELINE = path.join(BENCHMARK_ROOT, "baseline.json");

type Io = { out: (s: string) => void; err: (s: string) => void };
type Args = { cases: string[]; markdown?: string; results?: string; baseline?: string; updateBaseline: boolean; gate: boolean };

export function parseArgs(argv: string[]): Args | string {
  const a: Args = { cases: [], updateBaseline: false, gate: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--update-baseline") a.updateBaseline = true;
    else if (arg === "--gate") a.gate = true;
    else if (arg === "--case" || arg === "--markdown" || arg === "--results" || arg === "--baseline") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) return `${arg} needs a value.`;
      if (arg === "--case") a.cases.push(v);
      else if (arg === "--markdown") a.markdown = v;
      else if (arg === "--results") a.results = v;
      else a.baseline = v;
    } else return `Unknown argument ${arg}.`;
  }
  if (a.updateBaseline && a.cases.length) return "--update-baseline needs every case: do not combine it with --case.";
  if (a.gate && a.cases.length) return "--gate compares every case with the baseline: do not combine it with --case.";
  if (a.gate && a.updateBaseline) return "--gate compares with the stored baseline: do not combine it with --update-baseline (re-baseline in a separate run).";
  return a;
}

function readBaseline(file: string, io: Io): BenchmarkResults | null {
  if (!fs.existsSync(file)) return null;
  try {
    const r = storedResultsSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
    if (r.success) return r.data as unknown as BenchmarkResults;
    io.err(`The baseline ${file} is not a results file of this harness; comparing with nothing.`);
  } catch {
    io.err(`The baseline ${file} could not be read as JSON; comparing with nothing.`);
  }
  return null;
}

export async function main(argv: string[], io: Io, root: string = BENCHMARK_ROOT): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  const args = parseArgs(argv);
  if (typeof args === "string") {
    io.err(`${args}\n${USAGE}`);
    return 2;
  }
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const resolve = (p: string) => path.resolve(cwd, p);
  try {
    const loaded = loadCases(root);
    if (loaded.errors.length) {
      io.err(`eval:detect: ${loaded.errors.length} problem(s) in tests/benchmarks; fix them before measuring:\n${loaded.errors.map((e) => `  - ${e}`).join("\n")}`);
      return 1;
    }
    const known = new Set([...loaded.repos, ...loaded.prs].map((c) => c.gold.id));
    const unknown = args.cases.filter((c) => !known.has(c));
    if (unknown.length) {
      io.err(`No such case: ${unknown.join(", ")}.\n${USAGE}`);
      return 2;
    }
    const results = await runBenchmark(loaded, { ids: args.cases });
    const baselineFile = args.baseline ? resolve(args.baseline) : path.join(root, "baseline.json");
    const baseline = args.cases.length ? null : readBaseline(baselineFile, io);
    if (args.gate && !baseline) {
      io.err(`eval:detect --gate: no baseline to gate against at ${path.relative(cwd, baselineFile) || baselineFile} (store one with --update-baseline; docs/BENCHMARK.md, "CI gate").`);
      return 1;
    }
    const gate = args.gate && baseline ? gateResults(results, baseline) : null;
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    if (args.markdown) write(resolve(args.markdown), formatMarkdown(results, baseline, gate));
    const json = `${JSON.stringify(results, null, 2)}\n`;
    if (args.results) write(resolve(args.results), json);
    io.out(formatText(results, baseline, gate));
    if (args.updateBaseline) {
      write(baselineFile, json);
      io.out(`Baseline written to ${path.relative(cwd, baselineFile) || baselineFile}.`);
    }
    return gate && !gate.pass ? 3 : 0;
  } catch (e) {
    io.err(`eval:detect failed: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

if (process.argv[1] && /eval-detect\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2), { out: (s) => console.log(s), err: (s) => console.error(s) }).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    },
  );
}
