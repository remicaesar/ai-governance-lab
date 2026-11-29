/**
 * npm run repo:check -- <path> [--base <rev>] [--fail-on high|medium|low] [--markdown <file>] [--json]
 *
 * Scans the repository at <path> with the deterministic scanner and, with
 * --base, compares it with that commit (its files read from git's object
 * store into a temporary directory that is deleted afterwards). Relative
 * paths resolve against the directory npm was run from (INIT_CWD). Prints
 * the governance-significant changes. Exit 0: nothing at or above --fail-on (default high); 1: at least
 * one such change; 2: usage or scan error. --markdown writes a summary a CI
 * job could post; this command posts nothing, writes no database and opens no
 * network connection. See docs/REPO_ASSESSMENT.md.
 */
import fs from "node:fs";
import path from "node:path";
import { FAIL_ON, RepoCheckError, formatMarkdown, formatText, runRepoCheck, toJson, type FailOn } from "@/lib/repo-scan/check";

export const USAGE = "Usage: npm run repo:check -- <path> [--base <rev>] [--fail-on high|medium|low] [--markdown <file>] [--json]";

type Io = { out: (s: string) => void; err: (s: string) => void };
type Args = { path: string; base?: string; failOn: FailOn; markdown?: string; json: boolean };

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
    else if (arg === "--base" || arg === "--markdown" || arg === "--fail-on") {
      const v = value(++i, arg);
      if (v instanceof Error) return v.message;
      if (arg === "--base") a.base = v;
      else if (arg === "--markdown") a.markdown = v;
      else if ((FAIL_ON as readonly string[]).includes(v)) a.failOn = v as FailOn;
      else return `--fail-on must be one of ${FAIL_ON.join(", ")}.`;
    } else if (arg.startsWith("-")) return `Unknown option ${arg}.`;
    else if (p === undefined) p = arg;
    else return "Only one repository path may be given.";
  }
  if (!p) return "A repository path is required.";
  return { ...(a as Args), path: p };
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
  try {
    const cwd = process.env.INIT_CWD ?? process.cwd();
    const r = await runRepoCheck({ path: path.resolve(cwd, args.path), base: args.base, failOn: args.failOn });
    if (args.markdown) {
      const md = path.resolve(cwd, args.markdown);
      fs.mkdirSync(path.dirname(md), { recursive: true });
      fs.writeFileSync(md, formatMarkdown(r));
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
