/**
 * The checker a tracked repository's GitHub Action runs (TIDE 2,
 * docs/TIDE.md). Not run in the lab: `npm run tide:checker` bundles this file
 * into build/tide/aigl-tide-check.mjs, which TIDE serves to the Action.
 *
 *   node aigl-tide-check.mjs --out <summary.json> --markdown <comment.md> [--repo <path>] [--fail-on high|medium|low]
 *
 * Reads the pull request from the GitHub event (GITHUB_EVENT_PATH), runs
 * repo:check on the checked-out head against the pull request's merge base,
 * writes the pull request comment (repo:check's Markdown) and the intake
 * summary, and exits as repo:check does: 0 nothing at or above --fail-on, 1 at
 * least one such change, 2 the check could not run (the summary then reports
 * the error). It sends nothing and opens no network connection: the workflow
 * posts the comment and the summary.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { errorMarkdown, fitComment, fitToLimit, intakeBodyFromError, intakeBodyFromResult, readPullRequestEvent, type FailOn, type GithubContext, type PullRequestEvent } from "@/lib/tide/action";
import { FAIL_ON, formatMarkdown, runRepoCheck } from "@/lib/repo-scan/check";
import { FULL_NAME_RE, intakeBodySchema } from "@/lib/tide/schema";

export const USAGE = "Usage: node aigl-tide-check.mjs --out <summary.json> --markdown <comment.md> [--repo <path>] [--fail-on high|medium|low]";

type Io = { out: (s: string) => void; err: (s: string) => void };
type Args = { out: string; markdown: string; repo?: string; failOn: FailOn };

export function parseArgs(argv: string[]): Args | string {
  const a: Partial<Args> = { failOn: "high" };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!["--out", "--markdown", "--repo", "--fail-on"].includes(flag)) return `Unknown option ${flag}.`;
    const v = argv[++i];
    if (v === undefined || v.startsWith("--")) return `${flag} needs a value.`;
    if (flag === "--out") a.out = v;
    else if (flag === "--markdown") a.markdown = v;
    else if (flag === "--repo") a.repo = v;
    else if ((FAIL_ON as readonly string[]).includes(v)) a.failOn = v as FailOn;
    else return `--fail-on must be one of ${FAIL_ON.join(", ")}.`;
  }
  if (!a.out || !a.markdown) return "--out and --markdown are required.";
  return a as Args;
}

/** The pull request's merge base with its base branch, so changes made only on the base branch are not reported as the pull request's. */
function mergeBase(repo: string, ev: PullRequestEvent): { sha: string; warning: string | null } {
  try {
    const sha = execFileSync("git", ["-C", repo, "merge-base", ev.baseSha, ev.headSha], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();
    if (/^[0-9a-f]{40}$/.test(sha)) return { sha, warning: null };
  } catch {
    // Shallow history or an unknown commit: compare with the base branch's commit instead.
  }
  return { sha: ev.baseSha, warning: "Compared with the base branch's commit, not the merge base (the history was not available); changes made only on the base branch may show." };
}

export async function main(argv: string[], env: Record<string, string | undefined>, io: Io): Promise<number> {
  const args = parseArgs(argv);
  if (typeof args === "string") {
    io.err(`${args}\n${USAGE}`);
    return 2;
  }
  const ctx: GithubContext = { repository: env.GITHUB_REPOSITORY ?? "", serverUrl: env.GITHUB_SERVER_URL ?? "https://github.com", runId: env.GITHUB_RUN_ID ?? "", runAttempt: env.GITHUB_RUN_ATTEMPT ?? "" };
  if (!FULL_NAME_RE.test(ctx.repository)) {
    io.err("GITHUB_REPOSITORY is not set to owner/repo: run this inside a GitHub Action.");
    return 2;
  }
  let ev: PullRequestEvent;
  try {
    ev = readPullRequestEvent(JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH ?? "", "utf8")));
  } catch (e) {
    io.err(e instanceof SyntaxError || !(e instanceof Error) ? "Could not read the GitHub event (GITHUB_EVENT_PATH)." : e.message);
    return 2;
  }

  const repo = path.resolve(args.repo ?? env.GITHUB_WORKSPACE ?? process.cwd());
  const now = new Date();
  let body;
  let markdown: string;
  let code: 0 | 1 | 2;
  try {
    const base = mergeBase(repo, ev);
    const r = await runRepoCheck({ path: repo, base: base.sha, failOn: args.failOn });
    if (base.warning) r.warnings.unshift(base.warning);
    body = intakeBodyFromResult(ctx, ev, r, now);
    markdown = formatMarkdown(r);
    code = r.exitCode;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    body = intakeBodyFromError(ctx, ev, message, args.failOn, now);
    markdown = errorMarkdown(message);
    code = 2;
    io.err(`The check could not run: ${message}`);
  }
  body = fitToLimit(body);
  const checked = intakeBodySchema.safeParse(body);
  if (!checked.success) {
    const message = `The summary does not match TIDE's intake schema: ${checked.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`;
    io.err(message);
    body = intakeBodyFromError(ctx, ev, message, args.failOn, now);
    markdown = errorMarkdown(message);
    code = 2;
  }
  fs.writeFileSync(args.out, JSON.stringify(body));
  fs.writeFileSync(args.markdown, fitComment(markdown));
  const n = body.checkRun.counts;
  io.out(n ? `TIDE check: ${n.high} high, ${n.medium} medium, ${n.low} low (exit ${code}).` : `TIDE check: could not run (exit ${code}).`);
  return code;
}

if (process.argv[1] && /(?:tide-check\.ts|aigl-tide-check\.mjs)$/.test(process.argv[1])) {
  main(process.argv.slice(2), process.env, { out: (s) => console.log(s), err: (s) => console.error(s) }).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 2;
    },
  );
}
