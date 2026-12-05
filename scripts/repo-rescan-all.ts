/**
 * npm run repo:rescan-all -- [--matter <slug>] [--fetch [--max-mb <n>]] [--markdown <file>] [--json]
 *
 * Scheduled scans (M11.6): rescans every repository connection of one
 * workspace (the study database, or one matter's file with --matter), records
 * each as a new scan compared with that connection's previous completed scan
 * (M11.2: reviews carried to unchanged findings only, the same significance
 * table as the app and repo:check), and prints a summary of the
 * governance-significant changes and of any reassessment proposal they open.
 * Nothing is reviewed, confirmed or re-screened: those stay a person's steps
 * in the app.
 *
 * Local connections are always rescanned. A GitHub connection's cached copy
 * is rescanned only with --fetch, which first refreshes it with repo:fetch's
 * own code (the same public check, keychain token and hardening as running
 * `npm run repo:fetch` by hand, and its size cap: 200 MB unless --max-mb,
 * which is forwarded to every refresh); a copy whose fetch fails is skipped. Without
 * --fetch this command makes no network request. The app server has no timer
 * and never runs this: schedule it with launchd or cron
 * (docs/REPO_ASSESSMENT.md, "Scheduled rescans").
 *
 * --markdown writes the summary as Markdown (relative paths resolve against
 * the directory npm was run from, INIT_CWD); --json prints machine output
 * instead of text. Exit 0: every connection was scanned or skipped as asked;
 * 1: at least one fetch or scan failed; 2: usage error, or an unknown or
 * closed matter.
 */
import fs from "node:fs";
import path from "node:path";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { openDatabase, type DB } from "@/lib/db/open";
import { redact } from "@/lib/repo-scan/redact";
import { getMatterInfo, MatterStore } from "@/lib/services/matters";
import { listConnections, type ConnectionRow } from "@/lib/services/repo-assessment";
import { formatRescanMarkdown, formatRescanText, rescanAll, rescanJson } from "@/lib/services/repo-rescan";
import { main as fetchMain, parseMaxMb } from "@/scripts/repo-fetch";

export const USAGE = "Usage: npm run repo:rescan-all -- [--matter <slug>] [--fetch [--max-mb <n>]] [--markdown <file>] [--json]";

type Io = { out: (s: string) => void; err: (s: string) => void };
export type Args = { matter: string | null; fetch: boolean; maxMb: number | null; markdown: string | null; json: boolean };
/** Test seams, passed through to repo:fetch; none is reachable from the command line. */
type Deps = NonNullable<Parameters<typeof fetchMain>[2]>;

export function parseArgs(argv: string[]): Args | string {
  const a: Args = { matter: null, fetch: false, maxMb: null, markdown: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--matter" || arg === "--markdown" || arg === "--max-mb") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) return `${arg} needs a value.`;
      if (arg === "--matter") a.matter = v;
      else if (arg === "--markdown") a.markdown = v;
      else {
        const n = parseMaxMb(v);
        if (typeof n === "string") return n;
        a.maxMb = n;
      }
    } else if (arg === "--fetch") a.fetch = true;
    else if (arg === "--json") a.json = true;
    else if (arg.startsWith("-")) return `Unknown option ${arg}.`;
    else return `repo:rescan-all takes no positional argument (got ${JSON.stringify(arg)}); it rescans every connection of the workspace.`;
  }
  if (a.maxMb !== null && !a.fetch) return "--max-mb applies only to GitHub refreshes; add --fetch.";
  return a;
}

type Workspace = { db: DB; label: string; key: string; close: () => void };

/** Opens the study database or one open matter's file; a string is the refusal. */
function openWorkspace(matter: string | null, env: Record<string, string | undefined>): Workspace | string {
  const loc = resolveDataLocation({ env });
  if (!matter) {
    const db = openDatabase(loc.dbPath);
    return { db, label: "the study database", key: "study", close: () => db.$client.close() };
  }
  const store = new MatterStore(loc.mattersDir);
  if (!store.exists(matter)) return `No matter "${matter}" in ${loc.mattersDir}.`;
  const db = store.db(matter);
  if (getMatterInfo(db)?.status === "closed") {
    store.closeAll();
    return `Matter "${matter}" is closed. Reopen it on the Matters page first.`;
  }
  return { db, label: `matter ${matter}`, key: matter, close: () => store.closeAll() };
}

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

  // 1. With --fetch, refresh each GitHub copy through repo:fetch (which opens and closes the workspace itself).
  const fetched = new Map<number, true | string>();
  if (args.fetch) {
    const ws = openWorkspace(args.matter, env);
    if (typeof ws === "string") {
      io.err(ws);
      return 2;
    }
    let github: ConnectionRow[];
    try {
      github = listConnections(ws.db).filter((c) => c.kind === "github");
    } finally {
      ws.close();
    }
    for (const conn of github) {
      const lines: string[] = [];
      const code = await fetchMain([conn.sourceUrl, ...(args.matter ? ["--matter", args.matter] : []), ...(args.maxMb !== null ? ["--max-mb", String(args.maxMb)] : [])], { out: (s) => lines.push(s), err: (s) => lines.push(s) }, deps);
      const last = lines.at(-1) ?? "";
      fetched.set(conn.id, code === 0 ? true : `fetch failed (exit ${code}): ${redact(last)}`);
      if (!args.json) io.out(code === 0 ? `Fetched ${conn.sourceUrl}.` : `Could not fetch ${conn.sourceUrl}; its cached copy is not rescanned.`);
    }
  }

  // 2. Rescan.
  const ws = openWorkspace(args.matter, env);
  if (typeof ws === "string") {
    io.err(ws);
    return 2;
  }
  try {
    const summary = await rescanAll(ws.db, { github: args.fetch ? (c) => fetched.get(c.id) ?? "not fetched: connection added while this run was fetching" : undefined });
    if (args.markdown) {
      const file = path.resolve(env.INIT_CWD ?? process.cwd(), args.markdown);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, formatRescanMarkdown(summary, ws.label), "utf8");
    }
    io.out(args.json ? JSON.stringify(rescanJson(summary, ws.key), null, 2) : formatRescanText(summary, ws.label));
    const fetchFailed = [...fetched.values()].some((v) => v !== true);
    return summary.totals.failed || fetchFailed ? 1 : 0;
  } catch (e) {
    io.err(`repo:rescan-all failed: ${redact(e instanceof Error ? e.message : String(e))}`);
    return 1;
  } finally {
    ws.close();
  }
}

if (process.argv[1] && /repo-rescan-all\.ts$/.test(process.argv[1])) {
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
