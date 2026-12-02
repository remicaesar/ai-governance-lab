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
 * the error). It sends nothing to TIDE and posts nothing to GitHub: the
 * workflow posts the comment and the summary.
 *
 * TIDE 5: when the repository gives the Action an ANTHROPIC_API_KEY secret,
 * it also asks Claude (TIDE_MODEL, default claude-sonnet-5-5) to review the
 * changes from the pull request's redacted diff and the findings
 * (lib/tide/model-review.ts), its only network connection. The review is added
 * to the comment and the summary, labelled model-generated; it is made after
 * the exit code is fixed and never changes it. Without the secret nothing
 * changes.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { errorMarkdown, fitComment, fitToLimit, MAX_COMMENT_CHARS, intakeBodyFromError, intakeBodyFromResult, readPullRequestEvent, type FailOn, type GithubContext, type PullRequestEvent } from "@/lib/tide/action";
import { FAIL_ON, formatMarkdown, runRepoCheck } from "@/lib/repo-scan/check";
import { anthropicReviewClient } from "@/lib/tide/claude-review-client";
import { DIFF_EXCLUDES, reviewMarkdown, reviewPullRequest, type ReviewClient } from "@/lib/tide/model-review";
import { FULL_NAME_RE, intakeBodySchema, MAX_INTAKE_BYTES, type IntakeBody, type ModelReviewInput } from "@/lib/tide/schema";

export const USAGE = "Usage: node aigl-tide-check.mjs --out <summary.json> --markdown <comment.md> [--repo <path>] [--fail-on high|medium|low]";

type Io = { out: (s: string) => void; err: (s: string) => void };
/** Test seams for the Claude review: the network call, the clock and the data-block tag. */
export type CheckerDeps = { reviewClient?: ReviewClient; now?: () => Date; nonce?: string };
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

/** The pull request's diff against the base the check compared with (lockfiles left out). */
export function readPullRequestDiff(repo: string, base: string, head: string): string {
  return execFileSync("git", ["-C", repo, "diff", "--no-color", "--no-ext-diff", "-M", base, head, "--", ".", ...DIFF_EXCLUDES.map((f) => `:(exclude,glob)**/${f}`)], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
}

export async function main(argv: string[], env: Record<string, string | undefined>, io: Io, deps: CheckerDeps = {}): Promise<number> {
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
  let body: IntakeBody;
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

  markdown = fitComment(markdown);
  // TIDE 5: Claude's review, only with the repository's key and only while the pull request is open. The exit code is already fixed.
  if (ev.pullRequest.state === "open") {
    const run = body.checkRun;
    let review: ModelReviewInput | null = await reviewPullRequest({
      env,
      changes: run.changes ?? [],
      exitCode: run.exitCode,
      readDiff: () => readPullRequestDiff(repo, run.baseSha ?? ev.baseSha, run.headSha),
      client: deps.reviewClient ?? anthropicReviewClient,
      now: deps.now,
      nonce: deps.nonce,
    });
    if (review) {
      const withReview = { ...body, modelReview: review };
      if (!intakeBodySchema.safeParse(withReview).success || Buffer.byteLength(JSON.stringify(withReview), "utf8") > MAX_INTAKE_BYTES) {
        review = { generatedBy: "model", model: review.model, requestedModel: review.requestedModel, generatedAt: review.generatedAt, status: "unavailable", reason: "the review did not fit TIDE's intake schema or size limit, so none of it was used." };
      }
      body = { ...body, modelReview: review };
      markdown = `${markdown.replace(/\n+$/, "")}\n${reviewMarkdown(review, run.changes ?? [], MAX_COMMENT_CHARS - markdown.length)}`;
      io.out(review.status === "ok" ? `Claude review: ${review.items?.length ?? 0} change(s) reviewed by ${review.model} (model-generated; the exit code is unchanged).` : `Claude review ${review.status}: ${review.reason}`);
    }
  }

  fs.writeFileSync(args.out, JSON.stringify(body));
  fs.writeFileSync(args.markdown, markdown);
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
