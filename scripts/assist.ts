/**
 * npm run assist -- <scan-id> --task group|describe|questions|label [--matter <slug>] [--model <id>] [--dry-run] [--yes-send]
 *
 * The opt-in model assist (M11.5; docs/ARCHITECTURE.md, "Model assist"). Off
 * by default: nothing calls a model unless this command is run, an API key is
 * stored (npm run assist:key -- set), and the user confirms the send.
 *
 * 1. Builds the request body for the task from the scan's findings
 *    (lib/services/model-assist.ts: finding metadata and redacted snippets,
 *    capped; no whole files, review notes or repository names). The label
 *    task (M11c) sends the scan's call-graph label candidates instead: each
 *    one's name, path, line, tools and a few redacted lines of code, in
 *    nonce-tagged data blocks; its yes answers are stored as label
 *    suggestions, which the next scan uses only once a person accepts them.
 * 2. Prints that body exactly as it will be sent.
 * 3. Sends it only with --yes-send, or when the user types "send" at a
 *    terminal. --dry-run prints and stops.
 * 4. Calls Claude (lib/model-assist/client.ts), validates the reply against
 *    the task's schema, and stores each item as a pending model suggestion in
 *    the scan's workspace, with the request text and its SHA-256. Review the
 *    suggestions on the scan's page: each is labelled model-generated and
 *    changes nothing until a person accepts it.
 *
 * The app server never calls a model; this command is the only part of the
 * project that contacts the Anthropic API. The key is read from the macOS
 * keychain, never from argv or the environment, and never printed or stored.
 *
 * Exit 0: done (or dry run); 1: refused or failed, nothing stored; 2: usage error.
 */
import readline from "node:readline/promises";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { openDatabase, type DB } from "@/lib/db/open";
import { anthropicClient, type ModelClient } from "@/lib/model-assist/client";
import { apiKeyStore, redactKey } from "@/lib/model-assist/key";
import type { TokenStore } from "@/lib/repo-fetch/token";
import { redact } from "@/lib/repo-scan/redact";
import { getMatterInfo, MatterStore } from "@/lib/services/matters";
import { ASSIST_TASKS, buildAssistRequest, DEFAULT_ASSIST_MODEL, parseAssistOutput, recordAssistRun, type AssistTask } from "@/lib/services/model-assist";

export type { ModelClient };

export const USAGE = "Usage: npm run assist -- <scan-id> --task group|describe|questions|label [--matter <slug>] [--model <id>] [--dry-run] [--yes-send]";

type Io = { out: (s: string) => void; err: (s: string) => void };
export type Args = { scanId: number; task: AssistTask; matter: string | null; model: string | null; dryRun: boolean; yesSend: boolean };
/** Test seams, none reachable from the command line. */
type Deps = { env?: Record<string, string | undefined>; client?: ModelClient; keyStore?: TokenStore; isTTY?: boolean; confirm?: (question: string) => Promise<string> };

export function parseArgs(argv: string[]): Args | string {
  let scan: string | undefined;
  const a: Omit<Args, "scanId" | "task"> & { task?: string } = { matter: null, model: null, dryRun: false, yesSend: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--task" || arg === "--matter" || arg === "--model") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) return `${arg} needs a value.`;
      if (arg === "--task") a.task = v;
      else if (arg === "--matter") a.matter = v;
      else a.model = v;
    } else if (arg === "--dry-run") a.dryRun = true;
    else if (arg === "--yes-send") a.yesSend = true;
    else if (arg.startsWith("-")) return arg === "--api-key" || arg === "--key" ? "The API key is never given on the command line; store it with npm run assist:key -- set." : `Unknown option ${arg}.`;
    else if (scan === undefined) scan = arg;
    else return "Only one scan id may be given.";
  }
  if (!scan) return "A scan id is required (it is the number in the scan's page address).";
  const scanId = Number(scan);
  if (!Number.isInteger(scanId) || scanId <= 0) return "The scan id must be a positive whole number.";
  if (!a.task) return `--task is required (${ASSIST_TASKS.join(", ")}).`;
  if (!ASSIST_TASKS.includes(a.task as AssistTask)) return `Unknown task "${a.task}". Use one of: ${ASSIST_TASKS.join(", ")}.`;
  return { scanId, ...a, task: a.task as AssistTask };
}

async function askAtTerminal(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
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
  const loc = resolveDataLocation({ env });
  let db: DB;
  let close: () => void;
  let where: string;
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
  } else {
    db = openDatabase(loc.dbPath);
    close = () => db.$client.close();
    where = "the study database";
  }
  let key: string | null = null;
  try {
    const req = buildAssistRequest(db, args.scanId, args.task, { model: args.model ?? DEFAULT_ASSIST_MODEL });
    io.out(`Model assist — ${args.task} on scan #${args.scanId} in ${where}. This is the exact request body that will be sent to the Anthropic API (${req.text.length} characters, SHA-256 ${req.sha256}):`);
    io.out(req.text);
    if (args.task === "label")
      io.out(
        `${req.candidates.length} candidate(s) included${req.omitted ? `, ${req.omitted} left out (already labelled or decided for this repository, or over the caps: see docs/REPO_ASSESSMENT.md)` : ""}. Only each candidate's name, path, line, tools and a few redacted lines of code are sent, the code in nonce-tagged data blocks; no findings, review notes or repository names.`,
      );
    else
      io.out(`${req.findingIds.length} finding(s) included${req.omitted ? `, ${req.omitted} left out (${args.task === "describe" ? "only confirmed findings are sent; " : "rejected findings are not sent; "}caps: see docs/ARCHITECTURE.md)` : ""}. No whole files, review notes or repository names are sent; every snippet is redacted.`);
    if (args.dryRun) {
      io.out("Dry run: nothing was sent.");
      return 0;
    }
    if (!args.yesSend) {
      const tty = deps.isTTY ?? Boolean(process.stdin.isTTY);
      if (!tty) throw new Error("Nothing was sent. Re-run with --yes-send to send the request shown above, or run at a terminal to confirm it.");
      const answer = (await (deps.confirm ?? askAtTerminal)('Type "send" to send this request to the Anthropic API, anything else to stop: ')).trim().toLowerCase();
      if (answer !== "send") throw new Error("Nothing was sent.");
    }
    key = await (deps.keyStore ?? apiKeyStore()).get();
    if (!key) throw new Error("No Anthropic API key is stored, so nothing was sent. Store one with npm run assist:key -- set");
    const reply = await (deps.client ?? anthropicClient)(req.body, key);
    if (reply.stopReason === "refusal") throw new Error("The model declined the request; nothing was stored.");
    if (reply.stopReason === "max_tokens") throw new Error("The model's reply was cut off (max_tokens); nothing was stored.");
    const items = parseAssistOutput(req, reply.text);
    const run = recordAssistRun(db, req, { responseModel: reply.model, items });
    io.out(
      `Stored ${items.length} model suggestion(s) as run #${run.id} (model ${reply.model}${reply.requestId ? `, request ${reply.requestId}` : ""}) in ${where}. They are labelled model-generated and change nothing until you accept one on the scan's page.${args.task === "label" ? " An accepted label is used from the next scan of the repository; answers of no or unsure are not stored." : ""}`,
    );
    return 0;
  } catch (e) {
    io.err(`assist failed: ${redact(redactKey(e instanceof Error ? e.message : String(e), key))}`);
    return 1;
  } finally {
    close();
  }
}

if (process.argv[1] && /scripts[\\/]assist\.ts$/.test(process.argv[1])) {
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
