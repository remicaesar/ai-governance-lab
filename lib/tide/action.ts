/**
 * Building the intake summary in the GitHub Action (TIDE 2, docs/TIDE.md).
 * Used by scripts/tide-check.ts, the checker the Action downloads from TIDE;
 * pure functions over a repo:check result and the GitHub event, so every
 * mapping is unit-tested.
 *
 * What is sent is only the summary: the repository's name, the pull request's
 * number, title, author, link, branches and state, the run's commits, counts,
 * threshold, outcome, warnings and link, and each governance-relevant change
 * with its significance, rule, subject, path, lines, context (production, test,
 * fixture or docs) and the scanner's redacted snippet of at most 200
 * characters. Never a file's contents.
 */
import type { RepoCheckResult } from "@/lib/repo-scan/check";
import { clean } from "@/lib/repo-scan/check";
import { snippet } from "@/lib/repo-scan/redact";
import { SCANNER_VERSION } from "@/lib/repo-scan/types";
import { INTAKE_SCHEMA_ID, MAX_INTAKE_BYTES, MAX_INTAKE_CHANGES, PR_URL_RE, RUN_URL_RE, type ChangeInput, type CheckRunInput, type IntakeBodyV2 as IntakeBody, type PullRequestInput } from "./schema";

/** Low-significance changes listed in the summary; the count always covers them all. */
export const MAX_LOW_LISTED = 200;

export type GithubContext = { repository: string; serverUrl: string; runId: string; runAttempt: string };
export type PullRequestEvent = { pullRequest: PullRequestInput; baseSha: string; headSha: string };
export type FailOn = "high" | "medium" | "low";

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const str = (x: unknown, max = 1000): string => (typeof x === "string" ? x.slice(0, max) : "");

/** The pull request in a `pull_request` event payload; throws for any other event. */
export function readPullRequestEvent(event: unknown): PullRequestEvent {
  const pr = obj(obj(event).pull_request);
  const number = pr.number;
  const baseSha = str(obj(pr.base).sha);
  const headSha = str(obj(pr.head).sha);
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || !baseSha || !headSha)
    throw new Error("This is not a pull request event: the TIDE check runs on pull_request events only.");
  const url = str(pr.html_url, 500);
  return {
    pullRequest: {
      number,
      title: str(pr.title, 300),
      author: str(obj(pr.user).login, 100),
      // Only a github.com link is stored; a GitHub Enterprise link is left out.
      url: PR_URL_RE.test(url) ? url : "",
      baseRef: str(obj(pr.base).ref, 255),
      headRef: str(obj(pr.head).ref, 255),
      state: pr.merged === true ? "merged" : pr.state === "closed" ? "closed" : "open",
    },
    baseSha,
    headSha,
  };
}

export function runUrlFor(ctx: GithubContext): string {
  const url = `${ctx.serverUrl.replace(/\/+$/, "")}/${ctx.repository}/actions/runs/${ctx.runId}${ctx.runAttempt ? `/attempts/${ctx.runAttempt}` : ""}`;
  return RUN_URL_RE.test(url) ? url : "";
}

const cut = (s: string, max: number) => clean(s).trim().slice(0, max);

/** The check run's changes as the intake summary lists them (and as the Claude review refers to them, by position). */
export function changesOf(r: RepoCheckResult): ChangeInput[] {
  return (r.entries ?? [])
    .filter((e) => e.kind !== "unchanged" && e.significance)
    .map((e) => {
      const f = (e.after ?? e.before)!;
      return {
        kind: e.kind as ChangeInput["kind"],
        significance: e.significance!,
        rule: e.significance === "low" ? null : (e.rule ?? null),
        reason: cut(e.reason ?? "", 300),
        category: f.category,
        subject: cut(f.subject, 300),
        filePath: cut(f.filePath, 1000),
        lineStart: f.lineStart,
        lineEnd: f.lineEnd,
        evidence: snippet(f.evidence),
        detectorId: f.detectorId.slice(0, 80),
        changes: e.changes,
        context: f.context,
      };
    });
}

/** The summary of a completed check (exit code 0 or 1). */
export function intakeBodyFromResult(ctx: GithubContext, ev: PullRequestEvent, r: RepoCheckResult, ranAt: Date): IntakeBody {
  if (!r.counts || !r.base) throw new Error("A pull request check compares the head with its base; this result has no base.");
  const run: CheckRunInput = {
    event: "pull_request",
    pullRequest: ev.pullRequest,
    headSha: r.head.commitSha ?? ev.headSha,
    baseSha: r.base.commitSha,
    failOn: r.failOn,
    exitCode: r.exitCode,
    scannerVersion: SCANNER_VERSION,
    counts: { ...r.counts },
    limitsHit: [...r.head.limitsHit, ...r.base.limitsHit].map((x) => cut(x, 200)).slice(0, 20),
    warnings: r.warnings.map((x) => cut(x, 500)).slice(0, 50),
    error: "",
    changes: changesOf(r),
    ranAt: ranAt.toISOString(),
    runUrl: runUrlFor(ctx),
  };
  return { schema: INTAKE_SCHEMA_ID, repository: ctx.repository, checkRun: run };
}

/** The summary of a check that could not run (exit code 2): no counts, no changes, the reason. */
export function intakeBodyFromError(ctx: GithubContext, ev: PullRequestEvent, message: string, failOn: FailOn, ranAt: Date): IntakeBody {
  return {
    schema: INTAKE_SCHEMA_ID,
    repository: ctx.repository,
    checkRun: {
      event: "pull_request",
      pullRequest: ev.pullRequest,
      headSha: ev.headSha,
      baseSha: /^[0-9a-f]{40}$/.test(ev.baseSha) ? ev.baseSha : null,
      failOn,
      exitCode: 2,
      scannerVersion: SCANNER_VERSION,
      counts: null,
      limitsHit: [],
      warnings: [],
      error: cut(message, 1000) || "The check could not run.",
      changes: [],
      ranAt: ranAt.toISOString(),
      runUrl: runUrlFor(ctx),
    },
  };
}

const size = (b: IntakeBody) => Buffer.byteLength(JSON.stringify(b), "utf8");

/**
 * Keeps the summary within what the intake accepts: at most MAX_LOW_LISTED
 * low changes listed (all high and medium changes always are, as the intake
 * requires); if it is still too large or lists too many changes, no low
 * changes; if even that is too large or lists more than MAX_INTAKE_CHANGES,
 * an error run saying so, rather than a summary TIDE would refuse.
 */
export function fitToLimit(body: IntakeBody, max: number = MAX_INTAKE_BYTES): IntakeBody {
  const run = body.checkRun;
  const changes = run.changes ?? [];
  const lows = changes.filter((c) => c.significance === "low");
  const withLows = (n: number): IntakeBody => {
    if (n >= lows.length) return body;
    const kept = new Set(lows.slice(0, n));
    const note = `${lows.length - n} low-significance change(s) not listed (the summary lists at most ${n}); the counts include them.`;
    return { ...body, checkRun: { ...run, changes: changes.filter((c) => c.significance !== "low" || kept.has(c)), warnings: [...(run.warnings ?? []).slice(0, 49), note] } };
  };
  for (const n of [MAX_LOW_LISTED, 0]) {
    const b = withLows(n);
    if (size(b) <= max && (b.checkRun.changes ?? []).length <= MAX_INTAKE_CHANGES) return b;
  }
  return {
    ...body,
    checkRun: { ...run, exitCode: 2, counts: null, changes: [], limitsHit: [], warnings: [], error: `The check found ${changes.length} change(s), too large to send to TIDE (over ${max} bytes or ${MAX_INTAKE_CHANGES} listed changes); see the pull request comment and the run log.` },
  };
}

/** The pull request comment when the check could not run, with repo:check's marker so the Action updates its own comment. */
export function errorMarkdown(message: string): string {
  const t = clean(message).replace(/`/g, "'");
  return ["<!-- aigl-repo-check -->", "## AI governance check", "", `The check could not run: \`${t}\``, ""].join("\n");
}

/** GitHub's comment limit is 65,536 characters; repo:check's Markdown is cut well below it. */
export const MAX_COMMENT_CHARS = 60_000;
export function fitComment(md: string): string {
  return md.length <= MAX_COMMENT_CHARS ? md : `${md.slice(0, MAX_COMMENT_CHARS)}\n\n…(cut to ${MAX_COMMENT_CHARS} characters; the full list is in the run log.)\n`;
}
