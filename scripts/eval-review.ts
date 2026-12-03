/**
 * npm run eval:review -- [--model <id>] [--case <id>]... [--dry-run] [--out <dir>] [--resume <dir>]
 *                        [--markdown <file>] [--update-baseline] [--poll-seconds <n>] [--max-wait-minutes <n>]
 *
 * The reviewer eval (M9; docs/BENCHMARK.md "Reviewer eval"). For every PR
 * case of the benchmark that has reviewer gold (`review:` in its gold.yaml):
 *
 * 1. builds the case's base and changed trees as two commits of a temporary
 *    git repository, runs repo:check on them and prepares the grounded Claude
 *    review exactly as the TIDE checker does in the Action
 *    (lib/tide/model-review.ts prepareReview: the redacted diff, the findings,
 *    the corpus chunks the signal map selects; no system facts unless the
 *    base tree has a .aigl/system.yaml);
 * 2. sends every request in one Message Batches API batch (half price), with
 *    the request body unchanged (a batch request cannot carry the Action's
 *    server-side refusal fallback, so a refusal counts as one);
 * 3. waits for the batch, finishes each reply exactly as the checker does
 *    (finishReview: every quote verified, failing claims dropped) and scores
 *    it against the gold (lib/benchmark/review-eval.ts): citation precision
 *    and recall, the must-not-cite rate, hallucinated citations before the
 *    drop, abstention, dropped claims and cost;
 * 4. writes the run (requests, raw results, scored results and the report)
 *    to <data>/reports/evals/review-<run>/ (or --out), prints the report and,
 *    with --update-baseline, appends the run to tests/benchmarks/review-baseline.json.
 *
 * The key: ANTHROPIC_API_KEY, or else (on macOS, outside CI) the model
 * assist's key from the keychain (npm run assist:key -- set). Without either
 * the command says so and exits 0 having sent nothing. --dry-run prepares and
 * writes the requests and sends nothing; it needs no key.
 *
 * Advisory (decision D1(a)): the result never fails the command. Exit 0: done,
 * dry run, or no key; 1: invalid cases or the run failed; 2: usage error;
 * 3: the batch had not ended within --max-wait-minutes (resume with --resume <dir>).
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { BENCHMARK_ROOT, loadCases, type PrCase, type Tree } from "@/lib/benchmark/run";
import { anthropicBatchClient, type BatchClient } from "@/lib/benchmark/review-batch-client";
import {
  appendBaselineRun,
  batchOutcome,
  batchRequest,
  compareWithBaseline,
  emptyBaseline,
  formatReviewReport,
  promptHash,
  reviewBaselineSchema,
  reviewLabelCounts,
  reviewResults,
  scoreReviewCase,
  zeroUsage,
  type BatchRequest,
  type CaseResult,
  type ReviewBaseline,
  type ReviewResults,
} from "@/lib/benchmark/review-eval";
import { runRepoCheck } from "@/lib/repo-scan/check";
import { redact } from "@/lib/repo-scan/redact";
import { apiKeyStore, redactKey } from "@/lib/model-assist/key";
import type { TokenStore } from "@/lib/repo-fetch/token";
import { changesOf } from "@/lib/tide/action";
import { finishReview, prepareReview, resolveModel, type PreparedReview } from "@/lib/tide/model-review";
import { DEFAULT_TIDE_MODEL, TIDE_MODELS, type ChangeInput, type GroundedReviewInput } from "@/lib/tide/schema";
import { MAX_SYSTEM_FACTS_BYTES, SYSTEM_FACTS_PATH } from "@/lib/tide/system-facts";
import { promptLineChecker, readFileAt, readPullRequestDiff } from "@/scripts/tide-check";

export const USAGE =
  "Usage: npm run eval:review -- [--model <id>] [--case <id>]... [--dry-run] [--out <dir>] [--resume <dir>] [--markdown <file>] [--update-baseline] [--poll-seconds <n>] [--max-wait-minutes <n>]";
export const DEFAULT_REVIEW_BASELINE = path.join(BENCHMARK_ROOT, "review-baseline.json");
export const STATE_SCHEMA_ID = "aigl-review-eval-state/1";
/**
 * prepareReview runs only with a key, and removes the key's value from what
 * it sends. The eval prepares with this stand-in instead of the real key, so
 * a dry run and a real run build byte-identical requests and the real key
 * never enters a request body or a stored file.
 */
const KEY_STAND_IN = "eval-review-key-stand-in";

type Io = { out: (s: string) => void; err: (s: string) => void };
export type Args = {
  model: (typeof TIDE_MODELS)[number];
  cases: string[];
  dryRun: boolean;
  out?: string;
  resume?: string;
  markdown?: string;
  updateBaseline: boolean;
  pollSeconds: number;
  maxWaitMinutes: number;
};
/** Test seams, none reachable from the command line. */
export type Deps = {
  env?: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
  keyStore?: TokenStore;
  batchClient?: (apiKey: string) => BatchClient;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  root?: string;
  baselineFile?: string;
};

export function parseArgs(argv: string[]): Args | string {
  const a: Args = { model: DEFAULT_TIDE_MODEL, cases: [], dryRun: false, updateBaseline: false, pollSeconds: 60, maxWaitMinutes: 330 };
  const valued = ["--model", "--case", "--out", "--resume", "--markdown", "--poll-seconds", "--max-wait-minutes"];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") a.dryRun = true;
    else if (arg === "--update-baseline") a.updateBaseline = true;
    else if (valued.includes(arg)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) return `${arg} needs a value.`;
      if (arg === "--model") {
        const m = resolveModel(v);
        if ("error" in m) return `--model must be one of ${TIDE_MODELS.join(", ")}.`;
        a.model = m.model;
      } else if (arg === "--case") a.cases.push(v);
      else if (arg === "--out") a.out = v;
      else if (arg === "--resume") a.resume = v;
      else if (arg === "--markdown") a.markdown = v;
      else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1) return `${arg} must be a positive whole number.`;
        if (arg === "--poll-seconds") a.pollSeconds = n;
        else a.maxWaitMinutes = n;
      }
    } else if (arg === "--api-key" || arg === "--key") return "The API key is never given on the command line: set ANTHROPIC_API_KEY, or store the assist key with npm run assist:key -- set.";
    else return `Unknown argument ${arg}.`;
  }
  if (a.updateBaseline && a.cases.length) return "--update-baseline needs every case: do not combine it with --case.";
  if (a.updateBaseline && a.dryRun) return "--update-baseline needs a real run: do not combine it with --dry-run.";
  if (a.resume && (a.cases.length || a.dryRun || a.out)) return "--resume continues a stored run: do not combine it with --case, --dry-run or --out.";
  return a;
}

// ---------------------------------------------------------------- preparing the cases

const GIT_BASE = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "commit.gpgsign=false", "-c", "user.name=eval-review", "-c", "user.email=eval-review@example.invalid"];
const git = (cwd: string, args: string[]) =>
  execFileSync("git", [...GIT_BASE, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" } }).trim();

function materialise(tree: Tree, dir: string) {
  for (const [rel, abs] of tree) {
    const dest = path.join(dir, ...rel.split("/"));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
  }
}

export type PreparedCase = {
  c: PrCase;
  nonce: string;
  changes: ChangeInput[];
  /** The review to score at once (nothing to review), or the request to send. */
  immediate: GroundedReviewInput | null;
  prepared: PreparedReview | null;
};

/** Builds the case as a two-commit repository in `dir` and prepares its review as the checker would. The repository must outlive the reply (the prompt-line rule reads it). */
export async function prepareCase(c: PrCase, dir: string, model: string, nonce: string): Promise<PreparedCase> {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, ["init", "-q"]);
  materialise(c.before, dir);
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "--allow-empty", "-m", "base"]);
  const base = git(dir, ["rev-parse", "HEAD"]);
  for (const e of fs.readdirSync(dir)) if (e !== ".git") fs.rmSync(path.join(dir, e), { recursive: true, force: true });
  materialise(c.after, dir);
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "--allow-empty", "-m", "head"]);
  const head = git(dir, ["rev-parse", "HEAD"]);
  const r = await runRepoCheck({ path: dir, base });
  const changes = changesOf(r);
  const p = prepareReview({
    env: { ANTHROPIC_API_KEY: KEY_STAND_IN, TIDE_MODEL: model },
    changes,
    exitCode: r.exitCode,
    readDiff: () => readPullRequestDiff(dir, base, head),
    readSystemFacts: () => readFileAt(dir, base, SYSTEM_FACTS_PATH, MAX_SYSTEM_FACTS_BYTES),
    isPromptLine: promptLineChecker(dir, base, head),
    nonce,
  });
  if (!p) throw new Error("prepareReview returned nothing although a key stand-in was set.");
  return { c, nonce, changes, immediate: "review" in p ? p.review : null, prepared: "prepared" in p ? p.prepared : null };
}

// ---------------------------------------------------------------- the run directory

const stateSchemaKeys = ["schema", "runId", "model", "batchId", "promptHash", "casesDigest", "cases", "createdAt"] as const;
type RunState = { schema: typeof STATE_SCHEMA_ID; runId: string; model: string; batchId: string | null; promptHash: string; casesDigest: string; cases: { id: string; nonce: string }[]; createdAt: string };

function readState(dir: string): RunState {
  const file = path.join(dir, "state.json");
  if (!fs.existsSync(file)) throw new Error(`No state.json in ${dir}: that is not an eval:review run directory.`);
  const s = JSON.parse(fs.readFileSync(file, "utf8")) as RunState;
  if (s.schema !== STATE_SCHEMA_ID || stateSchemaKeys.some((k) => !(k in s)) || !Array.isArray(s.cases)) throw new Error(`${file} is not an eval:review run state.`);
  return s;
}

const writeJson = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
};

function readBaseline(file: string, io: Io): ReviewBaseline {
  if (!fs.existsSync(file)) return emptyBaseline();
  try {
    const r = reviewBaselineSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
    if (r.success) return r.data;
  } catch {
    // reported below
  }
  io.err(`The review baseline ${file} could not be read; comparing with nothing.`);
  return emptyBaseline();
}

const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function resolveKey(env: Record<string, string | undefined>, deps: Deps): Promise<{ key: string; from: string } | null> {
  const k = (env.ANTHROPIC_API_KEY ?? "").trim();
  if (k) return { key: k, from: "ANTHROPIC_API_KEY" };
  if ((deps.platform ?? process.platform) !== "darwin" || env.CI) return null;
  try {
    const stored = await (deps.keyStore ?? apiKeyStore()).get();
    return stored ? { key: stored, from: "the model assist's key in the macOS keychain" } : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- main

export async function main(argv: string[], io: Io, deps: Deps = {}): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  const args = parseArgs(argv);
  if (typeof args === "string") {
    io.err(`${args}\n${USAGE}`);
    return 2;
  }
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => new Date());
  const cwd = env.INIT_CWD ?? process.cwd();
  const resolve = (p: string) => path.resolve(cwd, p);
  const baselineFile = deps.baselineFile ?? DEFAULT_REVIEW_BASELINE;
  let key: string | null = null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-eval-review-"));
  try {
    const state = args.resume ? readState(resolve(args.resume)) : null;
    const model = (state?.model ?? args.model) as Args["model"];
    const loaded = loadCases(deps.root);
    if (loaded.errors.length) {
      io.err(`eval:review: ${loaded.errors.length} problem(s) in tests/benchmarks; fix them before measuring:\n${loaded.errors.map((e) => `  - ${e}`).join("\n")}`);
      return 1;
    }
    const withGold = loaded.prs.filter((c) => c.gold.review);
    const wanted = state ? state.cases.map((x) => x.id) : args.cases;
    const unknown = wanted.filter((id) => !withGold.some((c) => c.gold.id === id));
    if (unknown.length) {
      io.err(`No PR case with reviewer gold: ${unknown.join(", ")}.\n${USAGE}`);
      return 2;
    }
    const cases = wanted.length ? withGold.filter((c) => wanted.includes(c.gold.id)) : withGold;
    const hash = promptHash();
    if (state && (state.promptHash !== hash || state.casesDigest !== loaded.casesDigest))
      throw new Error(`The ${state.promptHash !== hash ? "review prompt" : "benchmark cases"} changed since run ${state.runId} was submitted, so its replies cannot be scored against this checkout. Check out the commit it ran on, or start a new run.`);

    const found = args.dryRun ? null : await resolveKey(env, deps);
    if (!args.dryRun && !found) {
      io.out("eval:review needs an Anthropic API key: set ANTHROPIC_API_KEY, or store the assist key with npm run assist:key -- set (macOS). Nothing was sent. Run with --dry-run to see the requests it would send.");
      return 0;
    }
    key = found?.key ?? null;

    const runId = state?.runId ?? `${now().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}-${model}`;
    const runDir = args.resume ? resolve(args.resume) : args.out ? resolve(args.out) : path.join(resolveDataLocation({ env }).reportsDir, "evals", `review-${runId}`);
    const nonces = new Map(state?.cases.map((x) => [x.id, x.nonce]) ?? []);
    io.out(`eval:review: preparing ${cases.length} case(s) for ${model} (prompt ${hash}, cases ${loaded.casesDigest}).`);
    const prepared: PreparedCase[] = [];
    for (const c of cases) prepared.push(await prepareCase(c, path.join(tmp, c.gold.id), model, nonces.get(c.gold.id) ?? randomBytes(12).toString("hex")));
    const requests: BatchRequest[] = prepared.filter((p) => p.prepared).map((p) => batchRequest(p.c.gold.id, p.prepared!.body));
    const chunks = new Set(prepared.flatMap((p) => p.prepared?.replyContext.selection.chunks.map((x) => x.chunkId) ?? []));
    const requestsText = requests.map((r) => JSON.stringify(r)).join("\n") + (requests.length ? "\n" : "");
    if (state) {
      const storedFile = path.join(runDir, "requests.jsonl");
      if (!fs.existsSync(storedFile) || fs.readFileSync(storedFile, "utf8") !== requestsText)
        throw new Error(`The requests rebuilt for run ${state.runId} differ from its stored requests.jsonl (the signal map, the corpus or the request changed since it was submitted), so its replies cannot be scored against this checkout. Check out the commit it ran on, or start a new run.`);
    }
    const chars = requests.reduce((n, r) => n + JSON.stringify(r.params).length, 0);
    io.out(`${requests.length} request(s) to send (${prepared.length - requests.length} case(s) with nothing to review), ${chunks.size} distinct corpus chunk(s), about ${Math.ceil(chars / 4)} input tokens in all (an estimate: four characters a token).`);

    if (args.dryRun) {
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(path.join(runDir, "requests.jsonl"), requestsText);
      io.out(`Dry run: nothing was sent. The requests are in ${path.join(runDir, "requests.jsonl")}.`);
      return 0;
    }

    const client = (deps.batchClient ?? anthropicBatchClient)(key!);
    let batchId = state?.batchId ?? null;
    if (!batchId) {
      if (!requests.length) throw new Error("No case has anything to review; nothing was sent.");
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(path.join(runDir, "requests.jsonl"), requestsText);
      const created = await client.create(requests);
      batchId = created.id;
      const s: RunState = { schema: STATE_SCHEMA_ID, runId, model, batchId, promptHash: hash, casesDigest: loaded.casesDigest, cases: prepared.map((p) => ({ id: p.c.gold.id, nonce: p.nonce })), createdAt: now().toISOString() };
      writeJson(path.join(runDir, "state.json"), s);
      io.out(`Sent ${requests.length} request(s) as batch ${batchId} (key from ${found!.from}). Run directory: ${runDir}`);
    } else io.out(`Resuming batch ${batchId} of run ${runId}.`);

    const sleep = deps.sleep ?? sleepMs;
    const started = now().getTime();
    let st = await client.retrieve(batchId);
    while (st.processingStatus !== "ended") {
      if (now().getTime() - started >= args.maxWaitMinutes * 60_000) {
        io.out(`Batch ${batchId} is still ${st.processingStatus} (${st.counts.processing} processing) after ${args.maxWaitMinutes} minute(s). Resume later with: npm run eval:review -- --resume ${runDir}`);
        return 3;
      }
      await sleep(args.pollSeconds * 1000);
      st = await client.retrieve(batchId);
    }

    const lines: unknown[] = [];
    for await (const line of client.results(batchId)) lines.push(line);
    fs.writeFileSync(path.join(runDir, "results.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + (lines.length ? "\n" : ""));
    const byId = new Map(lines.map((l) => [(l as { custom_id?: string }).custom_id ?? "", l]));

    const scored: CaseResult[] = prepared.map((p) => {
      const targets = p.prepared?.replyContext.targets.map((t) => ({ id: t.id, index: t.index })) ?? [];
      if (!p.prepared) return scoreReviewCase({ gold: p.c.gold, changes: p.changes, targets, review: p.immediate, rawText: null, replyContext: null, usage: zeroUsage(), model });
      const line = byId.get(p.c.gold.id);
      const outcome = line === undefined ? { ok: false as const, reason: "the batch returned no result for this case" } : batchOutcome(line);
      if (!outcome.ok) return scoreReviewCase({ gold: p.c.gold, changes: p.changes, targets, review: null, rawText: null, replyContext: p.prepared.replyContext, usage: zeroUsage(), model, failure: outcome.reason });
      const review = finishReview(p.prepared, outcome.reply);
      return scoreReviewCase({ gold: p.c.gold, changes: p.changes, targets, review, rawText: outcome.reply.text, replyContext: p.prepared.replyContext, usage: outcome.usage, model });
    });
    const results: ReviewResults = reviewResults(
      { runId, model, effort: requests[0]?.params.output_config.effort ?? "medium", promptHash: hash, casesDigest: loaded.casesDigest, batchId, generatedAt: now().toISOString() },
      scored,
      reviewLabelCounts(cases.map((c) => c.gold)),
    );
    const full = cases.length === withGold.length;
    const baseline = readBaseline(baselineFile, io);
    const cmp = full ? compareWithBaseline(results, baseline) : null;
    writeJson(path.join(runDir, "results.json"), results);
    const md = formatReviewReport(results, cmp, { markdown: true });
    fs.writeFileSync(path.join(runDir, "report.md"), md);
    if (args.markdown) fs.writeFileSync(resolve(args.markdown), md);
    io.out(formatReviewReport(results, cmp));
    if (args.updateBaseline) {
      if (!full) throw new Error("--update-baseline needs a run of every case.");
      writeJson(baselineFile, appendBaselineRun(baseline, results));
      io.out(`Baseline run appended to ${path.relative(cwd, baselineFile) || baselineFile} (${baseline.runs.length + 1} stored).`);
    }
    io.out(`Run stored in ${runDir}.`);
    return 0;
  } catch (e) {
    io.err(`eval:review failed: ${redact(redactKey(e instanceof Error ? e.message : String(e), key))}`);
    return 1;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && /eval-review\.ts$/.test(process.argv[1])) {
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
