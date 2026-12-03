/**
 * npm run repo:check -- <path> [--base <rev>] [--fail-on high|medium|low] [--markdown <file>] [--aibom <file>] [--json]
 *
 * Scans the repository at <path> with the deterministic scanner and, with
 * --base, compares it with that commit (its files read from git's object
 * store into a temporary directory that is deleted afterwards). Relative
 * paths resolve against the directory npm was run from (INIT_CWD). Prints
 * the governance-significant changes. Exit 0: nothing at or above --fail-on (default high); 1: at least
 * one such change; 2: usage or scan error. --markdown writes a summary a CI
 * job could post; --aibom writes the head scan's AI-BOM, CycloneDX 1.6 JSON
 * built from every finding, labelled unreviewed (docs/AIBOM.md; its
 * metadata.timestamp is SOURCE_DATE_EPOCH when that is set, else now). This
 * command posts nothing, writes no database and opens no network connection.
 * See docs/REPO_ASSESSMENT.md.
 */
import fs from "node:fs";
import path from "node:path";
import { aibomJson, buildAibom } from "@/lib/repo-scan/aibom";
import { FAIL_ON, RepoCheckError, formatMarkdown, formatText, runRepoCheck, toJson, type FailOn, type RepoCheckResult } from "@/lib/repo-scan/check";
import { SCANNER_VERSION } from "@/lib/repo-scan/types";

export const USAGE = "Usage: npm run repo:check -- <path> [--base <rev>] [--fail-on high|medium|low] [--markdown <file>] [--aibom <file>] [--json]";

type Io = { out: (s: string) => void; err: (s: string) => void };
type Args = { path: string; base?: string; failOn: FailOn; markdown?: string; aibom?: string; json: boolean };

export function parseArgs(argv: string[]): Args | string {
  let p: string | undefined;
  const a: Partial<Args> = { failOn: "high", json: false };
  const value = (i: number, flag: string): string | Error => {
    const v = argv[i];
    return v === undefined || v.startsWith("-") ? new Error(`${flag} needs a value.`) : v;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") a.json = true;
    else if (arg === "--base" || arg === "--markdown" || arg === "--aibom" || arg === "--fail-on") {
      const v = value(++i, arg);
      if (v instanceof Error) return v.message;
      if (arg === "--base") a.base = v;
      else if (arg === "--markdown") a.markdown = v;
      else if (arg === "--aibom") a.aibom = v;
      else if ((FAIL_ON as readonly string[]).includes(v)) a.failOn = v as FailOn;
      else return `--fail-on must be one of ${FAIL_ON.join(", ")}.`;
    } else if (arg.startsWith("-")) return `Unknown option ${arg}.`;
    else if (p === undefined) p = arg;
    else return "Only one repository path may be given.";
  }
  if (!p) return "A repository path is required.";
  return { ...(a as Args), path: p };
}

/** The AI-BOM's timestamp: SOURCE_DATE_EPOCH (seconds since 1970, the reproducible-builds convention) when set, else now. */
export function aibomTimestamp(env: Record<string, string | undefined>, now = new Date()): Date | string {
  const epoch = env.SOURCE_DATE_EPOCH;
  if (epoch === undefined || epoch === "") return now;
  if (!/^\d{1,12}$/.test(epoch)) return "SOURCE_DATE_EPOCH must be a whole number of seconds since 1970-01-01.";
  return new Date(Number(epoch) * 1000);
}

/** The head scan's AI-BOM text: every finding, unreviewed (the command line has no review state). */
export function repoCheckAibom(r: RepoCheckResult, root: string, timestamp: Date): string {
  const h = r.head;
  return aibomJson(
    buildAibom({
      findings: h.findings,
      repository: { name: path.basename(root), commitSha: h.commitSha, branch: h.branch && h.branch !== "(detached)" ? h.branch : undefined, uncommittedChanges: h.worktreeDirty },
      scannerVersion: SCANNER_VERSION,
      selection: "every finding of the head scan, unreviewed (npm run repo:check; the command line has no review state)",
      reviewScope: "unreviewed: every finding of the head scan; the whole repository as scanned",
      limitsHit: h.limitsHit,
      timestamp,
    }),
  );
}

export async function main(argv: string[], io: Io): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  const args = parseArgs(argv);
  if (typeof args === "string") {
    io.err(`${args}\n${USAGE}`);
    return 2;
  }
  const timestamp = args.aibom ? aibomTimestamp(process.env) : null;
  if (typeof timestamp === "string") {
    io.err(`${timestamp}\n${USAGE}`);
    return 2;
  }
  try {
    const cwd = process.env.INIT_CWD ?? process.cwd();
    const r = await runRepoCheck({ path: path.resolve(cwd, args.path), base: args.base, failOn: args.failOn });
    if (args.markdown) {
      const md = path.resolve(cwd, args.markdown);
      fs.mkdirSync(path.dirname(md), { recursive: true });
      fs.writeFileSync(md, formatMarkdown(r));
    }
    if (args.aibom && timestamp) {
      const out = path.resolve(cwd, args.aibom);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, repoCheckAibom(r, path.resolve(cwd, args.path), timestamp));
    }
    io.out(args.json ? JSON.stringify(toJson(r), null, 2) : formatText(r));
    return r.exitCode;
  } catch (e) {
    io.err(`repo:check failed: ${e instanceof RepoCheckError || e instanceof Error ? e.message : String(e)}`);
    return 2;
  }
}

if (process.argv[1] && /repo-check\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2), { out: (s) => console.log(s), err: (s) => console.error(s) }).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 2;
    },
  );
}
