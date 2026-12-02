import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import YAML from "yaml";
import { openDatabase, type DB } from "@/lib/db/open";
import * as tide from "@/lib/services/tide";
import { MAX_LOW_LISTED, fitToLimit } from "@/lib/tide/action";
import { buildChecker } from "@/scripts/build-tide-checker";
import { main } from "@/scripts/tide-check";
import { intakeBodySchema, INTAKE_SCHEMA_ID, MAX_INTAKE_BYTES, type IntakeBody } from "@/lib/tide/schema";
import { renderWorkflow, WORKFLOW_PATH } from "@/lib/tide/workflow";

/**
 * The Action's side of TIDE 2: the checker (scripts/tide-check.ts, bundled into
 * one file by scripts/build-tide-checker.ts) runs repo:check on the pull
 * request against its merge base and writes the PR comment and the intake
 * summary; the generated workflow downloads the checker from TIDE, pins its
 * SHA-256, comments and sends only the summary. The repository is the fictional
 * acme-support-agent fixture in a temporary git repository: main, and a
 * branch adding a model provider and removing the approval gate.
 */
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  })
    .toString()
    .trim();

let base: string;
let root: string;
let mainSha: string;
let headSha: string;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-tide-action-"));
  root = path.join(base, "acme");
  fs.cpSync(ACME, root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v1");
  const forkPoint = git(root, "rev-parse", "HEAD");
  git(root, "checkout", "-q", "-b", "fallback");
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v2");
  headSha = git(root, "rev-parse", "HEAD");
  // main moves on after the branch: a change the pull request does not make.
  git(root, "checkout", "-q", "main");
  fs.writeFileSync(path.join(root, "src", "cohere.ts"), 'import { CohereClient } from "cohere-ai";\nexport const c = new CohereClient();\n');
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "main moves");
  mainSha = git(root, "rev-parse", "HEAD");
  git(root, "checkout", "-q", headSha);
  expect(forkPoint).not.toBe(mainSha);
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

const event = (over: Record<string, unknown> = {}) => ({
  action: "synchronize",
  pull_request: {
    number: 12,
    title: "Add a fallback model $(touch /tmp/pwned) `x`",
    user: { login: "owner" },
    html_url: "https://github.com/owner/acme/pull/12",
    state: "open",
    merged: false,
    base: { ref: "main", sha: mainSha },
    head: { ref: "fallback", sha: headSha },
    ...over,
  },
});

function githubEnv(ev: unknown): Record<string, string> {
  const file = path.join(base, "event.json");
  fs.writeFileSync(file, JSON.stringify(ev));
  return { GITHUB_EVENT_NAME: "pull_request", GITHUB_EVENT_PATH: file, GITHUB_REPOSITORY: "owner/acme", GITHUB_SERVER_URL: "https://github.com", GITHUB_RUN_ID: "4242", GITHUB_RUN_ATTEMPT: "1", GITHUB_WORKSPACE: root };
}

async function runChecker(ev: unknown, extra: string[] = []) {
  const out = path.join(base, "summary.json");
  const md = path.join(base, "comment.md");
  const lines: string[] = [];
  const code = await main(["--out", out, "--markdown", md, ...extra], githubEnv(ev), { out: (x) => lines.push(x), err: (x) => lines.push(x) });
  return { code, out, md, lines, body: fs.existsSync(out) ? (JSON.parse(fs.readFileSync(out, "utf8")) as IntakeBody) : null, markdown: fs.existsSync(md) ? fs.readFileSync(md, "utf8") : null };
}

describe("the checker the Action runs (scripts/tide-check.ts)", () => {
  it("checks the pull request against its merge base and writes the comment and a valid intake summary", async () => {
    const r = await runChecker(event());
    expect(r.code).toBe(1);
    expect(r.body).not.toBeNull();
    expect(intakeBodySchema.safeParse(r.body).success).toBe(true);
    const run = r.body!.checkRun;
    expect(r.body).toMatchObject({ schema: INTAKE_SCHEMA_ID, repository: "owner/acme" });
    expect(run).toMatchObject({
      event: "pull_request",
      headSha,
      exitCode: 1,
      failOn: "high",
      runUrl: "https://github.com/owner/acme/actions/runs/4242/attempts/1",
      pullRequest: { number: 12, author: "owner", url: "https://github.com/owner/acme/pull/12", baseRef: "main", headRef: "fallback", state: "open" },
    });
    // The merge base, not main's tip: main's own later change (cohere) is not the pull request's.
    expect(run.baseSha).not.toBe(mainSha);
    const subjects = run.changes!.map((c) => c.subject);
    expect(subjects).toEqual(expect.arrayContaining(["mistral", "approval-gate:approveRefund"]));
    expect(subjects.some((x) => /cohere/i.test(x ?? ""))).toBe(false);
    expect(run.counts!.high).toBe(run.changes!.filter((c) => c.significance === "high").length);
    // Only the summary: no file contents beyond the scanner's snippets of at most 200 characters.
    expect(Object.keys(r.body!)).toEqual(["schema", "repository", "checkRun"]);
    for (const c of run.changes!) expect((c.evidence ?? "").length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(r.body)).not.toContain("export const fallback = new Mistral();\nexport");
    // The comment is the existing repo:check Markdown, with its marker for updating the Action's own comment.
    expect(r.markdown).toMatch(/^<!-- aigl-repo-check -->/);
    expect(r.markdown).toContain("approveRefund");
  });

  it("is accepted by TIDE's service as it is written", async () => {
    const r = await runChecker(event());
    const db: DB = openDatabase(path.join(base, "tide", "tide.sqlite"), { seed: false });
    try {
      const { repo } = tide.connectRepository(db, { fullName: "owner/acme" });
      const { run, duplicate } = tide.receiveCheckRun(db, repo.id, r.body!.checkRun);
      expect(duplicate).toBe(false);
      expect(run).toMatchObject({ outcome: "failed", headSha, high: r.body!.checkRun.counts!.high });
      expect(tide.tideDashboard(db).repos[0].latestCheck?.pullRequest?.title).toBe("Add a fallback model $(touch /tmp/pwned) `x`");
    } finally {
      db.$client.close();
    }
  });

  it("reports a merged pull request's state", async () => {
    const r = await runChecker(event({ state: "closed", merged: true }));
    expect(r.body!.checkRun.pullRequest!.state).toBe("merged");
  });

  it("reports an error run (exit code 2) when the check cannot run, still with the pull request", async () => {
    const r = await runChecker(event({ base: { ref: "main", sha: "f".repeat(40) } }));
    expect(r.code).toBe(2);
    expect(intakeBodySchema.safeParse(r.body).success).toBe(true);
    expect(r.body!.checkRun).toMatchObject({ exitCode: 2, counts: null, changes: [], headSha, pullRequest: { number: 12 } });
    expect(r.body!.checkRun.error).not.toBe("");
    expect(r.markdown).toMatch(/^<!-- aigl-repo-check -->/);
    expect(r.markdown).toContain("could not run");
  });

  it("writes nothing to send outside a pull request event", async () => {
    const r = await runChecker({ ref: "refs/heads/main" });
    expect(r.code).toBe(2);
    expect(r.body).toBeNull();
    expect(r.lines.join("\n")).toMatch(/pull request/);
  });

  it("refuses unknown options", async () => {
    const r = await runChecker(event(), ["--unknown"]);
    expect(r.code).toBe(2);
    expect(r.body).toBeNull();
  });
});

describe("fitting the summary to the intake's limit", () => {
  const body = (lows: number, evidence = "x"): IntakeBody => ({
    schema: INTAKE_SCHEMA_ID,
    repository: "owner/acme",
    checkRun: {
      event: "pull_request",
      pullRequest: null,
      headSha: "b".repeat(40),
      baseSha: "a".repeat(40),
      failOn: "high",
      exitCode: 0,
      counts: { added: lows, removed: 0, changed: 0, unchanged: 0, high: 0, medium: 0, low: lows },
      changes: Array.from({ length: lows }, (_, i) => ({ kind: "added" as const, significance: "low" as const, rule: null, reason: "", category: "provider", subject: `s${i}`, filePath: "a.ts", lineStart: 1, lineEnd: 1, evidence, detectorId: "d", changes: [] })),
      ranAt: "2026-12-02T10:00:00.000Z",
      runUrl: "",
    },
  });

  it("lists at most MAX_LOW_LISTED low changes, with a warning, and stays valid", () => {
    const fitted = fitToLimit(body(MAX_LOW_LISTED + 30));
    expect(fitted.checkRun.changes).toHaveLength(MAX_LOW_LISTED);
    expect(fitted.checkRun.counts!.low).toBe(MAX_LOW_LISTED + 30);
    expect(fitted.checkRun.warnings!.join(" ")).toMatch(/30 low-significance change/);
    expect(intakeBodySchema.safeParse(fitted).success).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(fitted))).toBeLessThanOrEqual(MAX_INTAKE_BYTES);
  });

  it("drops low changes, then reports an error run, rather than send more than the intake accepts", () => {
    const huge = body(10, "y".repeat(8000));
    huge.checkRun.changes = Array.from({ length: 400 }, (_, i) => ({ ...huge.checkRun.changes![0], significance: "high" as const, rule: "provider-new", subject: `h${i}`, evidence: "z".repeat(8000) }));
    huge.checkRun.counts = { added: 400, removed: 0, changed: 0, unchanged: 0, high: 400, medium: 0, low: 0 };
    huge.checkRun.exitCode = 1;
    const fitted = fitToLimit(huge);
    expect(Buffer.byteLength(JSON.stringify(fitted))).toBeLessThanOrEqual(MAX_INTAKE_BYTES);
    expect(fitted.checkRun).toMatchObject({ exitCode: 2, counts: null, changes: [] });
    expect(fitted.checkRun.error).toMatch(/too large/);
  });
});

describe("the GitHub Action workflow (renderWorkflow)", () => {
  const SHA = "0123456789abcdef".repeat(4);
  const wf = renderWorkflow({ checkerSha256: SHA });
  const doc = YAML.parse(wf) as {
    on: { pull_request: { types: string[] } };
    permissions: Record<string, string>;
    jobs: { check: { steps: { name?: string; uses?: string; run?: string; env?: Record<string, string>; if?: string; with?: Record<string, unknown> }[] } };
  };
  const steps = doc.jobs.check.steps;
  const runs = steps.map((s) => s.run ?? "").join("\n");

  it("is valid YAML for .github/workflows, on pull requests, with the narrowest permissions", () => {
    expect(WORKFLOW_PATH).toBe(".github/workflows/tide.yml");
    expect(doc.on.pull_request.types).toEqual(expect.arrayContaining(["opened", "synchronize", "reopened", "closed"]));
    expect(doc.permissions).toEqual({ contents: "read", "pull-requests": "write" });
  });

  it("checks out the pull request's head with full history and without keeping the token", () => {
    const checkout = steps.find((s) => s.uses?.startsWith("actions/checkout@"))!;
    expect(checkout.with).toMatchObject({ "fetch-depth": 0, "persist-credentials": false, ref: "${{ github.event.pull_request.head.sha }}" });
  });

  it("downloads the checker from TIDE and runs it only if it matches the pinned SHA-256", () => {
    expect(wf).toContain(SHA);
    expect(runs).toMatch(/\/api\/tide\/checker/);
    expect(runs).toMatch(/sha256sum/);
    expect(() => renderWorkflow({ checkerSha256: "nope" })).toThrow();
  });

  it("comments on the pull request, updating its own earlier comment, and sends only the summary to the intake with the key", () => {
    expect(runs).toContain("<!-- aigl-repo-check -->");
    expect(runs).toMatch(/--method PATCH/);
    expect(runs).toMatch(/\/api\/tide\/intake/);
    expect(runs).toMatch(/Authorization: Bearer \$TIDE_KEY/);
    expect(runs).toMatch(/--data-binary "@\$RUNNER_TEMP\/tide-summary\.json"/);
    // Sending does not depend on the comment step succeeding.
    expect(steps.find((s) => s.name === "Send the summary to TIDE")!.if).toMatch(/!cancelled\(\) && steps\.check\.outcome == 'success'/);
  });

  it("passes secrets and pull-request fields only through env, never into a script", () => {
    // Expressions inside run: scripts are an injection risk; the only ones allowed are none at all.
    for (const s of steps) expect(s.run ?? "", s.name).not.toMatch(/\$\{\{/);
    expect(wf).not.toMatch(/github\.event\.pull_request\.(title|body|head\.ref)/);
    const envs = steps.flatMap((s) => Object.values(s.env ?? {}));
    expect(envs).toEqual(expect.arrayContaining(["${{ secrets.TIDE_URL }}", "${{ secrets.TIDE_KEY }}"]));
  });
});

describe("the checker bundle (scripts/build-tide-checker.ts)", () => {
  it("is one self-contained file that runs with plain node and writes the same summary", async () => {
    const outDir = path.join(base, "bundle");
    const { file, sha256 } = await buildChecker({ outDir });
    expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    // Copied away from the repository, so nothing can be resolved from node_modules.
    const lone = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aigl-lone-")), "aigl-tide-check.mjs");
    fs.copyFileSync(file, lone);
    const env = githubEnv(event());
    const out = path.join(base, "bundle-summary.json");
    const res = spawnSync(process.execPath, [lone, "--out", out, "--markdown", path.join(base, "bundle.md")], { env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", ...env }, cwd: path.dirname(lone), encoding: "utf8" });
    expect(res.status, res.stderr).toBe(1);
    const body = JSON.parse(fs.readFileSync(out, "utf8"));
    expect(intakeBodySchema.safeParse(body).success).toBe(true);
    expect(body.checkRun.headSha).toBe(headSha);
    fs.rmSync(path.dirname(lone), { recursive: true, force: true });
  }, 60_000);
});
