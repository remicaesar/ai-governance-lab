/**
 * npm run assess -- <scan-id> [--matter <slug>] [--model sonnet|opus] [--budget-usd <n>] [--max-turns <n>] [--dry-run] [--yes-send]
 *
 * The agentic repository assessment (M10, detection research plan §6.3;
 * docs/AGENTIC_ASSESSMENT.md). Decision D5(a): a local command on the
 * Messages API, Claude Sonnet 5.5 by default, Claude Opus 5.5 with
 * --model opus, and a hard per-run budget ($5 unless --budget-usd says
 * otherwise).
 *
 * 1. Reads the completed scan, its findings and the repository it scanned
 *    (refusing when a git repository's HEAD is no longer the scanned commit),
 *    and builds the seed plan: candidate systems by deployment unit.
 * 2. Prints the first request exactly as it will be sent (system prompt,
 *    tools, seed plan and findings) and what later turns send (redacted file
 *    lines the model asks for, at most 200 lines a read, never secret files).
 * 3. Sends it only with --yes-send, or when the owner types "send" at a
 *    terminal. --dry-run prints and stops; it needs no key.
 * 4. Loops plan, inspect, cite with read-only tools until the model submits
 *    or the budget or turn limit stops it; nothing in the repository is run.
 * 5. Verifies every quote and citation by code, drops what fails, and writes
 *    the report (aigl-assessment/1) to the workspace's assessments folder,
 *    never anywhere else: <data>/reports/assessments/ for the study
 *    workspace, <data>/matters/<slug>/assessments/ for a matter. Import it on
 *    the scan's page to review the suggestions; the command itself writes
 *    nothing to the database.
 *
 * The key: ANTHROPIC_API_KEY, or else (on macOS, outside CI) the model
 * assist's key from the keychain (npm run assist:key -- set), the order the
 * reviewer eval uses. Never from argv; never printed or stored.
 *
 * Exit 0: submitted (or dry run); 1: refused or the run ended without a
 * submission (a report is still written once anything was sent); 2: usage error.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { resolveDataLocation, type DataLocation } from "@/lib/db/data-dir";
import { openDatabase, type DB } from "@/lib/db/open";
import { anthropicAssessClient } from "@/lib/agentic-assessment/client";
import { prepareAssessment, runAssessment, type AssessClient } from "@/lib/agentic-assessment/loop";
import { seedPlan } from "@/lib/agentic-assessment/plan";
import { buildReport, newRunId, reportJson, summarise } from "@/lib/agentic-assessment/report";
import { ASSESS_MODELS, DEFAULT_ASSESS_MODEL, DEFAULT_BUDGET_USD, DEFAULT_MAX_TURNS, MAX_BUDGET_USD, MAX_TURNS_LIMIT, MODEL_ALIASES, type AssessModel } from "@/lib/agentic-assessment/schema";
import { TOOL_LIMITS, Toolbox, type ToolFinding } from "@/lib/agentic-assessment/tools";
import { verifySubmission } from "@/lib/agentic-assessment/verify";
import { apiKeyStore, redactKey } from "@/lib/model-assist/key";
import type { TokenStore } from "@/lib/repo-fetch/token";
import { readGitInfo } from "@/lib/repo-scan/git";
import { redact } from "@/lib/repo-scan/redact";
import { resolveRoot } from "@/lib/repo-scan/walk";
import { getMatterInfo, MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";

export const USAGE = "Usage: npm run assess -- <scan-id> [--matter <slug>] [--model sonnet|opus] [--budget-usd <n>] [--max-turns <n>] [--dry-run] [--yes-send]";

type Io = { out: (s: string) => void; err: (s: string) => void };
export type Args = { scanId: number; matter: string | null; model: AssessModel; budgetUsd: number; maxTurns: number; dryRun: boolean; yesSend: boolean };
/** Test seams, none reachable from the command line. */
export type Deps = { env?: Record<string, string | undefined>; platform?: NodeJS.Platform; client?: AssessClient; keyStore?: TokenStore; isTTY?: boolean; confirm?: (question: string) => Promise<string>; now?: () => Date; nonce?: string };

export function parseArgs(argv: string[]): Args | string {
  let scan: string | undefined;
  const a: Omit<Args, "scanId"> = { matter: null, model: DEFAULT_ASSESS_MODEL, budgetUsd: DEFAULT_BUDGET_USD, maxTurns: DEFAULT_MAX_TURNS, dryRun: false, yesSend: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (["--matter", "--model", "--budget-usd", "--max-turns"].includes(arg)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) return `${arg} needs a value.`;
      if (arg === "--matter") a.matter = v;
      else if (arg === "--model") {
        const m = MODEL_ALIASES[v] ?? (ASSESS_MODELS as readonly string[]).find((x) => x === v);
        if (!m) return `--model must be sonnet, opus, ${ASSESS_MODELS.join(" or ")}.`;
        a.model = m as AssessModel;
      } else if (arg === "--budget-usd") {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0 || n > MAX_BUDGET_USD) return `--budget-usd must be more than 0 and at most ${MAX_BUDGET_USD}.`;
        a.budgetUsd = n;
      } else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > MAX_TURNS_LIMIT) return `--max-turns must be a whole number from 1 to ${MAX_TURNS_LIMIT}.`;
        a.maxTurns = n;
      }
    } else if (arg === "--dry-run") a.dryRun = true;
    else if (arg === "--yes-send") a.yesSend = true;
    else if (arg.startsWith("-")) return arg === "--api-key" || arg === "--key" ? "The API key is never given on the command line: set ANTHROPIC_API_KEY, or store the assist key with npm run assist:key -- set." : `Unknown option ${arg}.`;
    else if (scan === undefined) scan = arg;
    else return "Only one scan id may be given.";
  }
  if (!scan) return "A scan id is required (it is the number in the scan's page address).";
  const scanId = Number(scan);
  if (!Number.isInteger(scanId) || scanId <= 0) return "The scan id must be a positive whole number.";
  return { scanId, ...a };
}

/** The study workspace's assessments folder: <data>/reports/assessments/, beside the database (data/local/ while the data is still in the repository, which git ignores). */
export const studyAssessmentsDir = (loc: Pick<DataLocation, "dbPath">) => path.join(path.dirname(loc.dbPath), "reports", "assessments");

async function askAtTerminal(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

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

const toolFinding = (f: ra.FindingRow): ToolFinding => ({ id: f.id, detectorId: f.detectorId, category: f.category, subject: f.subject, filePath: f.filePath, lineStart: f.lineStart, lineEnd: f.lineEnd, evidence: f.evidence, basis: f.basis, confidence: f.confidence, status: f.status });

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
  const loc = resolveDataLocation({ env });
  let db: DB;
  let close: () => void;
  let where: string;
  let reportsDir: string;
  if (args.matter) {
    const store = new MatterStore(loc.mattersDir);
    if (!store.exists(args.matter)) {
      io.err(`No matter "${args.matter}" in ${loc.mattersDir}.`);
      return 2;
    }
    db = store.db(args.matter);
    close = () => store.closeAll();
    if (getMatterInfo(db)?.status === "closed") {
      close();
      io.err(`Matter "${args.matter}" is closed. Reopen it on the Matters page first.`);
      return 2;
    }
    where = `matter ${args.matter}`;
    // A matter's output stays in the matter's own folder.
    reportsDir = path.join(path.dirname(path.resolve(db.$client.name)), "assessments");
  } else {
    db = openDatabase(loc.dbPath);
    close = () => db.$client.close();
    where = "the study database";
    reportsDir = studyAssessmentsDir(loc);
  }
  let key: string | null = null;
  try {
    const scan = ra.getScan(db, args.scanId);
    if (!scan) throw new Error(`No scan #${args.scanId} in ${where}.`);
    if (scan.status !== "completed") throw new Error(`Scan #${scan.id} is ${scan.status}; only a completed scan can be assessed.`);
    const conn = ra.getConnection(db, scan.connectionId, { includeRemoved: true });
    if (!conn) throw new Error(`Scan #${scan.id}'s repository connection is gone.`);
    const root = await resolveRoot(ra.connectionPath(db, conn));
    const notes: string[] = [];
    let headSha: string | null = null;
    let dirty: "yes" | "no" | "unknown" = "unknown";
    if (scan.mode === "git") {
      const info = await readGitInfo(root);
      headSha = info?.commitSha ?? null;
      dirty = info?.worktreeDirty ?? "unknown";
      if (!headSha || headSha !== scan.commitSha) throw new Error(`The repository is now at ${headSha ?? "an unreadable commit"}, but scan #${scan.id} read ${scan.commitSha}. Line numbers would not match the findings: scan it again and assess the new scan.`);
      if (dirty !== "no") notes.push(`The working tree was ${dirty === "yes" ? "dirty" : "of unknown state"} when assessed: files may differ from the scanned commit.`);
      notes.push(...(info?.notes ?? []));
    } else notes.push("Not a git repository: the files read may have changed since the scan.");

    const findings = ra.listFindings(db, scan.id).map(toolFinding);
    const nonce = deps.nonce ?? randomBytes(16).toString("hex");
    const toolbox = new Toolbox({ root, nonce, findings });
    const seed = seedPlan(findings, await toolbox.listFiles());
    const prepared = prepareAssessment({ model: args.model, toolbox, seed, budgetUsd: args.budgetUsd, maxTurns: args.maxTurns, scan: { id: scan.id, commitSha: scan.commitSha } });

    io.out(`Agentic assessment of scan #${scan.id} in ${where}, with ${args.model}, a hard budget of $${args.budgetUsd.toFixed(2)} and at most ${args.maxTurns} turns.`);
    io.out(`This is the exact first request that will be sent to the Anthropic API (${prepared.text.length} characters, SHA-256 ${prepared.sha256}):`);
    io.out(prepared.text);
    io.out(
      [
        `Seed plan: ${seed.candidates.length} candidate system(s), ${seed.unassignedFindingIds.length} unassigned finding(s).`,
        `Later turns send what the model asks the read-only tools for: the scan's findings, lists of file paths, redacted lines of files (at most ${TOOL_LIMITS.spanLines} a read), literal-text search matches, and the lab's corpus and signal map. Secret, credential, dependency, build, binary and symlinked files are never read, every line is redacted, nothing in the repository is run, and nothing is written to the database.`,
      ].join("\n"),
    );
    if (prepared.cannotStart) throw new Error(`Nothing was sent: ${prepared.cannotStart}. Raise --budget-usd.`);
    if (args.dryRun) {
      io.out("Dry run: nothing was sent.");
      return 0;
    }
    if (!args.yesSend) {
      const tty = deps.isTTY ?? Boolean(process.stdin.isTTY);
      if (!tty) throw new Error("Nothing was sent. Re-run with --yes-send to send the request shown above, or run at a terminal to confirm it.");
      const answer = (await (deps.confirm ?? askAtTerminal)('Type "send" to start the run (it sends the request above, then the tool results the model asks for, within the budget), anything else to stop: ')).trim().toLowerCase();
      if (answer !== "send") throw new Error("Nothing was sent.");
    }
    const resolved = await resolveKey(env, deps);
    if (!resolved) throw new Error("No Anthropic API key: set ANTHROPIC_API_KEY, or store one with npm run assist:key -- set. Nothing was sent.");
    key = resolved.key;
    toolbox.addSecret(key);
    io.out(`Using the key from ${resolved.from}. Running…`);

    const run = await runAssessment(prepared, toolbox, deps.client ?? anthropicAssessClient, key, { onTurn: (t, spent) => io.out(`  turn ${t}: $${spent.toFixed(4)} spent`) });
    const verified = await verifySubmission(run.submission, { findings, seed, map: toolbox.map, retrievedChunks: toolbox.retrievedChunks, readView: (p) => toolbox.readView(p) });
    const at = now();
    const report = buildReport({ runId: newRunId(at), now: at, scan: { id: scan.id, commitSha: scan.commitSha, scannerVersion: scan.scannerVersion }, repository: { headSha, worktreeDirty: dirty, notes }, prepared, run, verified });
    const file = path.join(reportsDir, `scan-${scan.id}-${report.runId}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, redactKey(reportJson(report), key));
    io.out(summarise(report));
    io.out(`Report written to ${file}. Import it on the scan's page (/compliance/repositories/scans/${scan.id}${args.matter ? `?ws=${args.matter}` : ""}) to review its suggestions; nothing changes until you accept one.`);
    return report.status === "submitted" ? 0 : 1;
  } catch (e) {
    io.err(`assess failed: ${redact(redactKey(e instanceof Error ? e.message : String(e), key))}`);
    return 1;
  } finally {
    close();
  }
}

if (process.argv[1] && /scripts[\\/]assess\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2), { out: (s) => console.log(s), err: (s) => console.error(s) }).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(redact(e instanceof Error ? e.message : String(e)));
      process.exitCode = 2;
    },
  );
}
