import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import YAML from "yaml";
import { openDatabase, type DB } from "@/lib/db/open";
import * as tide from "@/lib/services/tide";
import { MAX_LOW_LISTED, fitToLimit } from "@/lib/tide/action";
import { inflateRawSync } from "node:zlib";
import { WASM_FILES, wasmBytes } from "@/lib/repo-scan/callgraph/wasm";
import { buildChecker, compressWasm } from "@/scripts/build-tide-checker";
import { main } from "@/scripts/tide-check";
import { intakeBodySchema, INTAKE_SCHEMA_ID, MAX_INTAKE_BYTES, type IntakeBodyV2 as IntakeBody } from "@/lib/tide/schema";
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
    // M1: each change says whether it is in production, test, fixture or docs code.
    expect(run.changes!.every((c) => c.context === "production")).toBe(true);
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

  it("reports an error run rather than list more changes than the intake accepts (2,000)", () => {
    const many = body(0);
    const high = { kind: "added" as const, significance: "high" as const, rule: "provider-new", reason: "", category: "provider", filePath: "a.ts", lineStart: 1, lineEnd: 1, evidence: "x", detectorId: "d", changes: [] };
    many.checkRun.changes = Array.from({ length: 2001 }, (_, i) => ({ ...high, subject: `h${i}` }));
    many.checkRun.counts = { added: 2001, removed: 0, changed: 0, unchanged: 0, high: 2001, medium: 0, low: 0 };
    many.checkRun.exitCode = 1;
    expect(Buffer.byteLength(JSON.stringify(many))).toBeLessThanOrEqual(MAX_INTAKE_BYTES);
    const fitted = fitToLimit(many);
    expect(fitted.checkRun).toMatchObject({ exitCode: 2, counts: null, changes: [] });
    expect(intakeBodySchema.safeParse(fitted).success).toBe(true);

    many.checkRun.changes = many.checkRun.changes.slice(0, 2000);
    many.checkRun.counts = { ...many.checkRun.counts, added: 2000, high: 2000 };
    expect(fitToLimit(many).checkRun.changes).toHaveLength(2000);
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

  it("is valid YAML for .github/workflows, on pull requests, with the narrowest permissions", () => {
    expect(WORKFLOW_PATH).toBe(".github/workflows/tide.yml");
    expect(doc.on.pull_request.types).toEqual(expect.arrayContaining(["opened", "synchronize", "reopened", "closed"]));
    expect(doc.permissions).toEqual({ contents: "read", "pull-requests": "write" });
  });

  it("checks out the pull request's head with full history and without keeping the token", () => {
    const checkout = steps.find((s) => s.uses?.startsWith("actions/checkout@"))!;
    expect(checkout.with).toMatchObject({ "fetch-depth": 0, "persist-credentials": false, ref: "${{ github.event.pull_request.head.sha }}" });
  });

  /** Runs a step's script under bash, as the runner does, with stub `curl` and `gh` on PATH that record their arguments. */
  const runStep = (name: string, wfDoc: typeof doc, env: Record<string, string>) => {
    const step = wfDoc.jobs.check.steps.find((s) => s.name === name)!;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-step-"));
    const bin = path.join(dir, "bin");
    const temp = path.join(dir, "runner-temp");
    fs.mkdirSync(bin);
    fs.mkdirSync(temp);
    const stub = [
      "#!/usr/bin/env bash",
      'printf \'%s\\n\' "$@" >> "$STUB_LOG"; echo "--" >> "$STUB_LOG"',
      'prev=""; for a in "$@"; do',
      '  if [ "$prev" = "-o" ] && [ -n "${FIXTURE:-}" ]; then cp "$FIXTURE" "$a"; fi',
      '  if [ "$prev" = "--data-binary" ]; then cp "${a#@}" "$POSTED"; fi',
      '  if [ "$a" = "--paginate" ] && [ -n "${COMMENT_IDS:-}" ]; then printf \'%s\\n\' $COMMENT_IDS; fi',
      '  prev="$a"; done',
      'exit "${STUB_EXIT:-0}"',
    ].join("\n");
    for (const cmd of ["curl", "gh"]) fs.writeFileSync(path.join(bin, cmd), stub, { mode: 0o755 });
    const log = path.join(dir, "calls.log");
    const posted = path.join(dir, "posted.json");
    const r = spawnSync("bash", ["-c", step.run!], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: dir, ...step.env, RUNNER_TEMP: temp, GITHUB_REPOSITORY: "owner/acme", STUB_LOG: log, POSTED: posted, ...env },
    });
    const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("--\n").filter(Boolean).map((c) => c.trimEnd().split("\n")) : [];
    return { code: r.status, output: `${r.stdout}${r.stderr}`, calls, temp, posted };
  };

  describe("running the step scripts", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-fixture-"));
    const fixture = path.join(dir, "checker.mjs");
    fs.writeFileSync(fixture, "console.log('the checker');\n");
    // The oracle: the fixture's SHA-256, computed by Node, not by the script under test.
    const fixtureSha = createHash("sha256").update(fs.readFileSync(fixture)).digest("hex");
    const secrets = { TIDE_URL: "https://tide.example/", TIDE_KEY: "tide_1_key", FIXTURE: fixture };
    const download = (pin: string) => runStep("Download the checker from TIDE", YAML.parse(renderWorkflow({ checkerSha256: pin })) as typeof doc, secrets);

    it("downloads the checker with the key and keeps it when it matches the pinned SHA-256", () => {
      const r = download(fixtureSha);
      expect(r.code, r.output).toBe(0);
      expect(r.calls).toHaveLength(1);
      expect(r.calls[0]).toEqual(expect.arrayContaining(["Authorization: Bearer tide_1_key", `https://tide.example/api/tide/checker?sha=${fixtureSha}`]));
      expect(fs.readFileSync(path.join(r.temp, "aigl-tide-check.mjs"), "utf8")).toBe("console.log('the checker');\n");
    });

    it("fails, naming the dashboard page to copy the workflow from, when the served checker differs from the pin", () => {
      const r = download("f".repeat(64));
      expect(r.code).toBe(1);
      expect(r.output).toContain("::error::TIDE serves a different checker than this workflow pins");
      expect(r.output).toContain("https://tide.example/tide");
    });

    it("fails before downloading when the secrets are missing", () => {
      const r = runStep("Download the checker from TIDE", YAML.parse(renderWorkflow({ checkerSha256: fixtureSha })) as typeof doc, { ...secrets, TIDE_KEY: "" });
      expect(r.code).toBe(1);
      expect(r.calls).toHaveLength(0);
    });

    it("surfaces a bounded error snippet and the dashboard URL when downloading the checker fails", () => {
      const errorFile = path.join(dir, "404.json");
      fs.writeFileSync(errorFile, JSON.stringify({ ok: false, error: "This checker hash is not available on this server. Copy the current workflow from the TIDE dashboard (/tide)." }));
      const notFound = runStep("Download the checker from TIDE", YAML.parse(renderWorkflow({ checkerSha256: fixtureSha })) as typeof doc, { ...secrets, FIXTURE: errorFile, STUB_EXIT: "22" });
      expect(notFound.code).toBe(1);
      expect(notFound.output).toContain("::error::");
      expect(notFound.output).toContain("This checker hash is not available on this server");
      expect(notFound.output).toContain("https://tide.example/tide");
      expect(fs.existsSync(path.join(notFound.temp, "aigl-tide-check.mjs"))).toBe(false);

      const bigError = path.join(dir, "big-error.txt");
      fs.writeFileSync(bigError, `first line\n${"x".repeat(600)}TAIL_MARKER\n`);
      const bounded = runStep("Download the checker from TIDE", YAML.parse(renderWorkflow({ checkerSha256: fixtureSha })) as typeof doc, { ...secrets, FIXTURE: bigError, STUB_EXIT: "22" });
      expect(bounded.code).toBe(1);
      const errorLines = bounded.output.split("\n").filter((l) => l.startsWith("::error::"));
      expect(errorLines).toHaveLength(1);
      expect(errorLines[0]).toContain("first line");
      expect(errorLines[0]).not.toContain("TAIL_MARKER");
      expect(errorLines[0]).toContain("https://tide.example/tide");

      const network = runStep("Download the checker from TIDE", YAML.parse(renderWorkflow({ checkerSha256: fixtureSha })) as typeof doc, { ...secrets, FIXTURE: "", STUB_EXIT: "7" });
      expect(network.code).toBe(1);
      expect(network.output).toContain("::error::");
      expect(network.output).toContain("https://tide.example/tide");
    });

    it("POSTs only the summary file to the intake with the key", () => {
      const summary = JSON.stringify({ schema: INTAKE_SCHEMA_ID, repository: "owner/acme" });
      const step = "Send the summary to TIDE";
      const probe = runStep(step, doc, { ...secrets, TIDE_KEY: "tide_1_key" });
      // No summary written: the step fails rather than send nothing.
      expect(probe.code).toBe(1);
      expect(probe.calls).toHaveLength(0);

      const dirWithSummary = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-summary-"));
      fs.writeFileSync(path.join(dirWithSummary, "tide-summary.json"), summary);
      const r = runStep(step, doc, { ...secrets, RUNNER_TEMP: dirWithSummary });
      expect(r.code, r.output).toBe(0);
      expect(r.calls).toHaveLength(1);
      const args = r.calls[0];
      expect(args[args.indexOf("-X") + 1]).toBe("POST");
      expect(args).toEqual(expect.arrayContaining(["Authorization: Bearer tide_1_key", "Content-Type: application/json", "https://tide.example/api/tide/intake"]));
      expect(fs.readFileSync(r.posted, "utf8")).toBe(summary);
    });

    it("updates its own earlier comment on the pull request, or posts a new one", () => {
      const withComment = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-comment-"));
      const md = path.join(withComment, "tide-comment.md");
      fs.writeFileSync(md, "<!-- aigl-repo-check -->\n## AI governance check\n");
      const step = "Comment on the pull request";
      const update = runStep(step, doc, { RUNNER_TEMP: withComment, PR_NUMBER: "7", GH_TOKEN: "t", COMMENT_IDS: "123 456" });
      expect(update.code, update.output).toBe(0);
      expect(update.calls[1]).toEqual(["api", "--method", "PATCH", "repos/owner/acme/issues/comments/123", "-F", `body=@${md}`]);
      const fresh = runStep(step, doc, { RUNNER_TEMP: withComment, PR_NUMBER: "7", GH_TOKEN: "t" });
      expect(fresh.code, fresh.output).toBe(0);
      expect(fresh.calls[1]).toEqual(["api", "--method", "POST", "repos/owner/acme/issues/7/comments", "-F", `body=@${md}`]);
    });
  });

  it("refuses a pin that is not a SHA-256, and sends the summary even if commenting failed", () => {
    expect(() => renderWorkflow({ checkerSha256: "nope" })).toThrow();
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
    // M11a: the call graph ran inside the bundle (its tree-sitter WebAssembly is carried inline): the refund tool's path verdict is in the summary.
    expect(JSON.stringify(body)).toContain("ungated-path:issue_refund");
    fs.rmSync(path.dirname(lone), { recursive: true, force: true });
  }, 60_000);
});

describe("the checker bundle is the same on every platform", () => {
  // The inline WebAssembly's compressed bytes, by SHA-256, for @vscode/tree-sitter-wasm 0.3.1 (pinned exactly).
  // Node's own zlib gives different compressed bytes on macOS and on Linux, so a bundle compressed with it hashes
  // differently on the machine that built it: a pin copied from a Mac build would not match the checker TIDE
  // (built on Linux) serves. These are the bytes of a pure-JavaScript deflate, the same everywhere; this test
  // fails on whichever platform disagrees if the build goes back to platform compression.
  const EXPECTED: Record<(typeof WASM_FILES)[number], string> = {
    "tree-sitter.wasm": "845444eaf6d1b60c980f2ac4ac11b28a22cdafbfc7b21bce28f58bc8b1d89378",
    "tree-sitter-javascript.wasm": "01357bd40564d02f7b9c8ab8548d3858b568c8115ac45ac0eb66023c4118b1a2",
    "tree-sitter-typescript.wasm": "8386c249952143f2a964d3016e3a6341f71f6d892f301c69c26f5a4d41a0be20",
    "tree-sitter-tsx.wasm": "d448f0fbb1113b52fa4696726af7747cda4f54a0c59e30aa43c908824003d829",
    "tree-sitter-python.wasm": "14a7afb61e4779b6dc679ee524b0add57c9fe5b0e0fff3c170a9e94f59dab0c1",
    "tree-sitter-go.wasm": "e33fe2c4eff1015dab28df130011393480c2a8b76ffd66aeb5cbee8e862cfd22",
  };

  it("compresses each WebAssembly file to fixed bytes that inflate back to the original", () => {
    expect(Object.keys(EXPECTED)).toEqual([...WASM_FILES]);
    for (const f of WASM_FILES) {
      const raw = wasmBytes(f);
      const packed = compressWasm(raw);
      expect(createHash("sha256").update(packed).digest("hex"), f).toBe(EXPECTED[f]);
      // The bundle inflates with node:zlib, which reads any valid raw-deflate stream.
      expect(Buffer.from(inflateRawSync(packed)).equals(Buffer.from(raw)), f).toBe(true);
    }
  });

  it("builds the same bytes twice", async () => {
    const a = await buildChecker({ outDir: path.join(base, "bundle-a") });
    const b = await buildChecker({ outDir: path.join(base, "bundle-b") });
    expect(a.sha256).toBe(b.sha256);
    expect(fs.readFileSync(a.file).equals(fs.readFileSync(b.file))).toBe(true);
  }, 60_000);
});
