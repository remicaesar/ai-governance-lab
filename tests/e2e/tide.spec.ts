import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { execFileSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DB_DIR, DB_FILE, resetDb, startServer, stopServer } from "./server";

/**
 * TIDE 1 (EMI-100) through the real pages: the TIDE item in the navigation,
 * the empty state explaining how connecting will work, a git copy of the
 * fictional acme-support-agent fixture connected and scanned in TIDE's own
 * workspace, a second commit (a new model provider, the approval gate
 * removed) rescanned, and the dashboard showing the repository, its latest
 * scan, its open high changes and the recent changes by significance, linking
 * through to the existing comparison view. TIDE's records stay in its own
 * file (tests/.tmp/tide/tide.sqlite): the study workspace has no connection.
 */
let server: ChildProcess | undefined;
let base: string;
let root: string;
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd: root,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-e2e-tide-"));
  root = path.join(base, "acme-tide");
  fs.cpSync(ACME, root, { recursive: true });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "v1");
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
  fs.rmSync(base, { recursive: true, force: true });
});

test("TIDE: navigation, empty state, connect and scan in TIDE's workspace, dashboard with open high changes and the changes feed", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "TIDE" }).click();
  await expect(page).toHaveURL(/\/tide$/);
  await expect(page.getByRole("heading", { level: 1, name: "TIDE" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No repository connected yet" })).toBeVisible();
  const help = page.getByTestId("tide-connect-help");
  await expect(help).toContainText("GitHub Action");
  await expect(help).toContainText("only the summary");
  await expect(help).toContainText("TIDE never pulls code, and this server makes no outbound requests.");

  // Connect a folder in TIDE's own workspace (the existing repository page, ws=_tide).
  await help.getByRole("link", { name: "connect a folder in TIDE's own workspace" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\?ws=_tide$/);
  await expect(page.getByTestId("workspace-tag")).toContainText("TIDE workspace (your own repositories)");
  await expect(page.getByTestId("github-fetch-help")).toContainText("TIDE never pulls code");
  await page.getByLabel("Absolute path to the repository").fill(root);
  await page.getByLabel("Label").fill("acme-tide");
  await page.getByRole("button", { name: "Connect repository" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Repository connected: acme-tide" })).toBeVisible();
  await page.getByRole("button", { name: "Scan now" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+\?ws=_tide$/, { timeout: 60_000 });

  // One scan: listed, nothing to compare yet.
  await page.goto("/tide");
  const row = page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "acme-tide" });
  await expect(row).toContainText("Completed");
  await expect(row.getByTestId("tide-open-high")).toHaveText("0");
  await expect(page.getByText("No changes yet")).toBeVisible();

  // A second commit, rescanned: a new provider and the approval gate removed are high-significance changes.
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  git("add", "-A");
  git("commit", "-q", "-m", "v2");
  await page.goto("/compliance/repositories?ws=_tide");
  await page.getByRole("button", { name: "Rescan" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+\?ws=_tide$/, { timeout: 60_000 });
  const scan2 = Number(/scans\/(\d+)/.exec(page.url())![1]);

  await page.goto("/tide");
  await expect(row).toContainText(`scan #${scan2}`);
  const openHigh = Number((await row.getByTestId("tide-open-high").locator(".num").innerText()).trim());
  expect(openHigh).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId("tide-totals")).toContainText(`${openHigh} open high`);
  await expect(page.getByTestId("tide-change-bars")).toBeVisible();
  const high = page.getByTestId("tide-feed-high");
  await expect(high.locator('[data-subject="approval-gate:approveRefund"]')).toContainText("Removed");
  await expect(high.locator('[data-subject="mistral"]')).toContainText("Added");

  // Through to the existing comparison view, in TIDE's workspace.
  await high.locator('[data-subject="mistral"]').getByRole("link", { name: /scan #\d+ → #\d+/ }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance/repositories/scans/${scan2}/diff\\?base=\\d+&ws=_tide$`));
  await expect(page.getByTestId("scan-diff")).toContainText("mistral");

  // Other areas are unchanged: the study workspace has no repository, and the Compliance Lab still opens.
  await page.goto("/compliance/repositories");
  await expect(page.getByTestId("workspace-tag")).toContainText("Study workspace");
  await expect(page.getByText("No repository connected in this workspace yet.")).toBeVisible();
  await page.goto("/compliance");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // TIDE's records are in its own file.
  const tide = new Database(path.join(DB_DIR, "tide", "tide.sqlite"), { readonly: true });
  expect(tide.prepare("select label from repo_connections").all()).toEqual([{ label: "acme-tide" }]);
  tide.close();
  const study = new Database(DB_FILE, { readonly: true });
  expect(study.prepare("select count(*) as n from repo_connections").get()).toEqual({ n: 0 });
  study.close();
});

/** A check-run summary as the GitHub Action sends it (lib/tide/schema.ts): one high change in pull request 21. */
const summary = (repository: string) => ({
  schema: "aigl-tide-intake/1",
  repository,
  checkRun: {
    event: "pull_request",
    pullRequest: { number: 21, title: "Add a fallback model", author: "owner", url: `https://github.com/${repository}/pull/21`, baseRef: "main", headRef: "fallback", state: "open" },
    headSha: "b".repeat(40),
    baseSha: "a".repeat(40),
    failOn: "high",
    exitCode: 1,
    scannerVersion: "e2e",
    counts: { added: 1, removed: 0, changed: 0, unchanged: 9, high: 1, medium: 0, low: 0 },
    changes: [{ kind: "added", significance: "high", rule: "provider-new", reason: "a new model provider", category: "provider", subject: "mistral-e2e", filePath: "src/fallback.ts", lineStart: 1, lineEnd: 1, evidence: 'import { Mistral } from "@mistralai/mistralai";', detectorId: "providers", changes: [] }],
    ranAt: "2026-12-02T12:00:00.000Z",
    runUrl: `https://github.com/${repository}/actions/runs/77`,
  },
});

test("TIDE 2: connect a GitHub repository, its key shown once, the Action's summary received by key and shown on the dashboard", async ({ page }) => {
  await page.goto("/tide");
  const connect = page.getByTestId("tide-connect");
  await connect.getByLabel("GitHub repository (owner/repo)").fill("owner/e2e-tracked");
  await connect.getByRole("button", { name: "Connect and issue a key" }).click();
  const reveal = page.getByTestId("tide-key-reveal");
  await expect(reveal).toContainText("Tracking owner/e2e-tracked");
  const key = await reveal.getByTestId("tide-key").inputValue();
  expect(key).toMatch(/^tide_\d+_[A-Za-z0-9_-]{43}$/);
  await expect(reveal.getByTestId("tide-url")).toHaveText(/^http:\/\/127\.0\.0\.1:\d+$/);
  await expect(reveal).toContainText("GitHub cannot reach it");
  // The workflow pins the checker this server serves; `npm run build` built it.
  const workflow = reveal.getByTestId("tide-workflow");
  await expect(workflow).toContainText("CHECKER_SHA256:");
  await expect(workflow).toContainText("/api/tide/intake");
  await expect(workflow).not.toContainText(key);

  // Reloaded, the key is gone; the repository waits for its first check.
  await page.reload();
  await expect(page.getByTestId("tide-key")).toHaveCount(0);
  const row = page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "owner/e2e-tracked" });
  await expect(row.getByTestId("tide-awaiting")).toBeVisible();

  // The checker download and the intake answer only the key.
  const checker = await page.request.get("/api/tide/checker", { headers: { Authorization: `Bearer ${key}` } });
  expect(checker.status()).toBe(200);
  expect(checker.headers()["x-checker-sha256"]).toMatch(/^[0-9a-f]{64}$/);
  expect((await page.request.get("/api/tide/checker")).status()).toBe(401);

  const body = summary("owner/e2e-tracked");
  const post = (data: string, headers: Record<string, string>) => page.request.post("/api/tide/intake", { data, headers: { "Content-Type": "application/json", ...headers } });
  const noKey = await post(JSON.stringify(body), {});
  expect(noKey.status()).toBe(401);
  expect(await noKey.json()).toEqual({ ok: false, error: expect.any(String) });
  expect((await post(JSON.stringify(body), { Authorization: `Bearer ${key.slice(0, -3)}abc` })).status()).toBe(401);
  expect((await post(JSON.stringify({ ...body, padding: "x".repeat(2 * 1024 * 1024) }), { Authorization: `Bearer ${key}` })).status()).toBe(413);
  expect((await post("{not json", { Authorization: `Bearer ${key}` })).status()).toBe(400);

  const ok = await post(JSON.stringify(body), { Authorization: `Bearer ${key}` });
  expect(ok.status()).toBe(200);
  const stored = await ok.json();
  expect(stored).toEqual({ ok: true, checkRunId: expect.any(Number), duplicate: false });
  expect(await (await post(JSON.stringify(body), { Authorization: `Bearer ${key}` })).json()).toEqual({ ...stored, duplicate: true });

  await page.reload();
  await expect(row).toContainText("Failed");
  await expect(row.getByRole("link", { name: "PR #21" })).toHaveAttribute("href", "https://github.com/owner/e2e-tracked/pull/21");
  await expect(row.getByTestId("tide-open-high")).toContainText("1");
  await expect(page.getByTestId("tide-feed-high").locator('[data-subject="mistral-e2e"]')).toContainText("PR #21");

  // Rotating shows a new key once; the old one stops working. Untracking revokes the key.
  const tracked = page.getByTestId("tide-tracked").locator("li").filter({ hasText: "owner/e2e-tracked" });
  await tracked.getByRole("button", { name: "Rotate key" }).click();
  const rotated = await tracked.getByTestId("tide-key").inputValue();
  expect(rotated).not.toBe(key);
  expect((await post(JSON.stringify(body), { Authorization: `Bearer ${key}` })).status()).toBe(401);
  expect((await post(JSON.stringify(body), { Authorization: `Bearer ${rotated}` })).status()).toBe(200);
  await tracked.getByRole("checkbox").check();
  await tracked.getByRole("button", { name: "Stop tracking" }).click();
  await expect(page).toHaveURL(/\/tide\?untracked=owner%2Fe2e-tracked$/);
  await expect(page.getByTestId("tide-untracked")).toContainText("Stopped tracking owner/e2e-tracked and revoked its key");
  expect((await post(JSON.stringify(body), { Authorization: `Bearer ${rotated}` })).status()).toBe(401);

  // Only TIDE's file holds it, and only the key's hash.
  const tide = new Database(path.join(DB_DIR, "tide", "tide.sqlite"), { readonly: true });
  const repos = tide.prepare("select full_name, key_hash from tide_repos").all() as { full_name: string; key_hash: string }[];
  expect(repos).toEqual([{ full_name: "owner/e2e-tracked", key_hash: "" }]);
  expect(JSON.stringify(tide.prepare("select * from audit_log").all())).not.toContain(key);
  tide.close();
});

test("TIDE 3: a pull request's check through the intake, its page, accepting the risk with a reason, and the dashboard count updating", async ({ page }) => {
  await page.goto("/tide");
  const connect = page.getByTestId("tide-connect");
  await connect.getByLabel("GitHub repository (owner/repo)").fill("owner/e2e-pr");
  await connect.getByRole("button", { name: "Connect and issue a key" }).click();
  const key = await page.getByTestId("tide-key-reveal").getByTestId("tide-key").inputValue();
  const intake = await page.request.post("/api/tide/intake", { data: JSON.stringify(summary("owner/e2e-pr")), headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` } });
  expect(intake.status()).toBe(200);

  // The dashboard: one open high change needing a decision, linked to the pull request.
  await page.goto("/tide");
  await expect(page.getByTestId("tide-totals")).toContainText("1 need a decision");
  const row = page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "owner/e2e-pr" });
  await expect(row.getByTestId("tide-open-high").locator(".num")).toHaveText("1");
  const awaiting = page.getByTestId("tide-awaiting-decision").locator('[data-subject="mistral-e2e"]');
  await expect(awaiting).toContainText("src/fallback.ts:1");
  await expect(awaiting).toContainText("Needs a decision");

  // The repository's pull requests.
  await row.getByRole("link", { name: "Pull requests" }).click();
  await expect(page).toHaveURL(/\/tide\/repos\/\d+$/);
  const pr = page.getByTestId("tide-pr-21");
  await expect(pr.getByTestId("tide-pr-status")).toHaveText("Fail");
  await expect(pr.getByTestId("tide-pr-open-high")).toHaveText("1");
  await expect(pr.getByTestId("tide-pr-needs-decision")).toHaveText("1");

  // The pull request's page: the change under High, with its file and line.
  await pr.getByRole("link", { name: "#21 Add a fallback model" }).click();
  await expect(page).toHaveURL(/\/tide\/repos\/\d+\/pulls\/21$/);
  await expect(page.getByTestId("tide-pr-summary")).toContainText("Fail");
  await expect(page.getByTestId("tide-pr-summary")).toContainText("1 open high");
  const change = page.getByTestId("tide-pr-high").locator('[data-subject="mistral-e2e"]');
  await expect(change.getByTestId("tide-change-location")).toHaveText("src/fallback.ts:1");
  await expect(change).toHaveAttribute("data-state", "undecided");

  // M5: the unreviewed AI-BOM of what the check adds or changes.
  const aibomLink = page.getByTestId("tide-pr-aibom").getByRole("link");
  await expect(aibomLink).toHaveText("Download the unreviewed AI-BOM of this check");
  const aibom = await page.request.get((await aibomLink.getAttribute("href"))!);
  expect(aibom.status()).toBe(200);
  const prBom = await aibom.json();
  expect(prBom.services.map((x: { "bom-ref": string }) => x["bom-ref"])).toContain("service:mistral-e2e");
  expect(prBom.metadata.properties).toContainEqual(expect.objectContaining({ name: "aigl:review-scope", value: expect.stringMatching(/^unreviewed: TIDE check changes only/) }));
  await expect(page.getByTestId("tide-pr-history").getByTestId("tide-pr-run")).toHaveCount(1);

  // Accepting the risk needs a reason.
  await change.getByText("Decide", { exact: true }).click();
  await change.getByRole("radio", { name: "Accept the risk" }).check();
  await change.getByRole("button", { name: "Record decision" }).click();
  await expect(change.getByRole("status")).toHaveText("Give a reason to accept the risk.");
  await change.getByLabel(/^Reason/).fill("Fallback provider only, covered by the vendor review");
  await change.getByLabel(/Link a control or evidence item/).selectOption({ index: 1 });
  const linked = await change.getByLabel(/Link a control or evidence item/).locator("option:checked").innerText();
  expect(linked).toMatch(/^(Control|Evidence) #\d+: /);
  await change.getByRole("button", { name: "Record decision" }).click();
  await expect(change.getByRole("status")).toContainText("Risk accepted");
  await expect(change.getByRole("status")).toContainText("Recorded in TIDE's audit trail.");

  await page.reload();
  await expect(change).toHaveAttribute("data-state", "accepted");
  await expect(change.getByTestId("tide-decision")).toContainText("Fallback provider only, covered by the vendor review");
  const link = change.getByTestId("tide-decision-link").getByRole("link");
  await expect(link).toContainText(linked);
  await expect(link).toHaveAttribute("href", /^\/compliance\/(systems|orgs)\/\d+/);
  await expect(page.getByTestId("tide-pr-summary")).toContainText("Pass");
  await expect(page.getByTestId("tide-pr-summary")).toContainText("0 open high");

  // The dashboard count follows.
  await page.goto("/tide");
  await expect(page.getByTestId("tide-totals")).toContainText("0 need a decision");
  await expect(row.getByTestId("tide-open-high").locator(".num")).toHaveText("0");
  await expect(page.getByTestId("tide-awaiting-none")).toBeVisible();

  // The decision is in TIDE's audit trail, in TIDE's file only.
  const tide = new Database(path.join(DB_DIR, "tide", "tide.sqlite"), { readonly: true });
  const audit = tide.prepare("select action, json_extract(after, '$.reason') as reason from audit_log where entity = 'tide_decision'").all();
  expect(audit).toEqual([{ action: "create", reason: "Fallback provider only, covered by the vendor review" }]);
  tide.close();
  const study = new Database(DB_FILE, { readonly: true });
  expect(study.prepare("select count(*) as n from tide_decisions").get()).toEqual({ n: 0 });
  study.close();
});

test("TIDE 5: a summary carrying Claude's review, shown beside its change as model-generated, deciding nothing", async ({ page }) => {
  await page.goto("/tide");
  await expect(page.getByTestId("tide-connect")).toBeVisible();
  const connect = page.getByTestId("tide-connect");
  await connect.getByLabel("GitHub repository (owner/repo)").fill("owner/e2e-review");
  await connect.getByRole("button", { name: "Connect and issue a key" }).click();
  await expect(page.getByTestId("tide-key-reveal").getByTestId("tide-claude-review-note")).toContainText("ANTHROPIC_API_KEY");
  const key = await page.getByTestId("tide-key-reveal").getByTestId("tide-key").inputValue();
  const body = {
    ...summary("owner/e2e-review"),
    modelReview: {
      generatedBy: "model",
      model: "claude-sonnet-5-5",
      requestedModel: "claude-sonnet-5-5",
      generatedAt: "2026-12-02T12:05:00.000Z",
      status: "ok",
      summary: "The pull request adds a fallback model provider.",
      usage: { inputTokens: 1500, outputTokens: 700 },
      // The status sent is ignored: TIDE shows the Library's current status for the provision.
      items: [{ change: 0, explanation: "A second provider is added <b>without</b> review.", obligations: [{ provision: "Art. 113", status: "VERIFIED", why: "When the obligations apply." }], controls: [{ control: "Provider allow-list", suggestion: "Review new providers." }], remediation: "Route it through the approval gate.", acceptRationale: "If it is only a fallback.", confidence: "medium" }],
    },
  };
  const intake = await page.request.post("/api/tide/intake", { data: JSON.stringify(body), headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` } });
  expect(intake.status()).toBe(200);

  await page.goto("/tide");
  await page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "owner/e2e-review" }).getByRole("link", { name: "Pull requests" }).click();
  await page.getByTestId("tide-pr-21").getByRole("link", { name: "#21 Add a fallback model" }).click();
  await expect(page.getByTestId("tide-model-review")).toContainText("Model-generated");
  await expect(page.getByTestId("tide-model-review")).toContainText("claude-sonnet-5-5");
  await expect(page.getByTestId("tide-model-review")).toContainText("The pull request adds a fallback model provider.");
  const change = page.getByTestId("tide-pr-high").locator('[data-subject="mistral-e2e"]');
  const review = change.getByTestId("tide-change-review");
  await expect(review).toContainText("Model-generated");
  await expect(review).toContainText("A second provider is added <b>without</b> review.");
  await expect(review.getByTestId("tide-change-review-provision")).toContainText("AI Act Art. 113");
  await expect(review.getByTestId("tide-change-review-provision")).toContainText("Library: Requires update");
  // The review decides nothing: the pull request still fails and the change still needs a decision.
  await expect(page.getByTestId("tide-pr-summary")).toContainText("Fail");
  await expect(change).toHaveAttribute("data-state", "undecided");
});

test("M8: a grounded review (aigl-tide-intake/2): verified quotes, the provision's live Library status, an abstention and the removed-claims count, deciding nothing", async ({ page }) => {
  await page.goto("/tide");
  const connect = page.getByTestId("tide-connect");
  await connect.getByLabel("GitHub repository (owner/repo)").fill("owner/e2e-grounded");
  await connect.getByRole("button", { name: "Connect and issue a key" }).click();
  const key = await page.getByTestId("tide-key-reveal").getByTestId("tide-key").inputValue();
  const v1 = summary("owner/e2e-grounded");
  const chunk = "eu-ai-act-2024-1689#Annex IV point 2(a)";
  const body = {
    ...v1,
    schema: "aigl-tide-intake/2",
    checkRun: {
      ...v1.checkRun,
      counts: { ...v1.checkRun.counts, added: 2, low: 1 },
      changes: [...v1.checkRun.changes, { kind: "added", significance: "low", rule: "other", reason: "", category: "prompt", subject: "system-prompt", filePath: "prompts/system.txt", lineStart: 1, lineEnd: 1, evidence: "prompt sha256:0123456789abcdef (80 chars)", detectorId: "prompts", changes: [] }],
    },
    modelReview: {
      format: "aigl-grounded-review/1",
      generatedBy: "model",
      model: "claude-sonnet-5-5",
      requestedModel: "claude-sonnet-5-5",
      generatedAt: "2026-12-02T12:05:00.000Z",
      status: "ok",
      summary: "A fallback provider is added.",
      usage: { inputTokens: 4000, outputTokens: 900 },
      systemFacts: "none",
      chunksSent: [chunk],
      dropped: [{ reason: "provision_quote_not_found", count: 2 }],
      items: [
        {
          change: 0,
          evidence: [{ file: "src/fallback.ts", line: 1, side: "new", quote: 'import { Mistral } from "@mistralai/mistralai";' }],
          // The status sent is ignored: TIDE shows the Library's current status for the chunk.
          obligations: [{ chunkId: chunk, appliesIf: "high_risk", quote: "recourse to pre-trained systems or tools provided by third parties", status: "VERIFIED", why: "A third-party model is integrated." }],
          abstain: null,
          explanation: "A second provider is integrated as a fallback.",
          confidence: "medium",
        },
        { change: 1, evidence: [{ file: "prompts/system.txt", line: 1, side: "new", quote: "", withheld: true }], obligations: [], abstain: { code: "no_recorded_provision", note: "Art. 50 is not in the corpus yet." }, explanation: "A system prompt is added.", confidence: "low" },
      ],
    },
  };
  const intake = await page.request.post("/api/tide/intake", { data: JSON.stringify(body), headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` } });
  expect(intake.status(), await intake.text()).toBe(200);

  await page.goto("/tide");
  await page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "owner/e2e-grounded" }).getByRole("link", { name: "Pull requests" }).click();
  await page.getByTestId("tide-pr-21").getByRole("link", { name: "#21 Add a fallback model" }).click();
  const run = page.getByTestId("tide-model-review");
  await expect(run).toContainText("Model-generated");
  await expect(page.getByTestId("tide-model-review-dropped")).toContainText("2 claim(s) removed");
  await expect(page.getByTestId("tide-model-review-facts")).toContainText("none declared");
  const high = page.getByTestId("tide-pr-high").locator('[data-subject="mistral-e2e"]').getByTestId("tide-change-review");
  await expect(high).toContainText("Model-generated");
  await expect(high.getByTestId("tide-change-review-evidence")).toContainText("src/fallback.ts:1");
  await expect(high.getByTestId("tide-change-review-evidence")).toContainText('import { Mistral } from "@mistralai/mistralai";');
  const provision = high.getByTestId("tide-change-review-provision");
  await expect(provision).toContainText("AI Act Annex IV point 2(a)");
  await expect(provision).toContainText(/Library: (Unverified|Requires update|Verified)/);
  await expect(provision).toContainText("if the system is high-risk");
  await expect(provision.getByTestId("tide-change-review-provision-quote")).toHaveText("recourse to pre-trained systems or tools provided by third parties");
  const low = page.getByTestId("tide-pr-low").locator('[data-subject="system-prompt"]').getByTestId("tide-change-review");
  await expect(low.getByTestId("tide-change-review-abstain")).toContainText("no provision for it in the lab's corpus");
  await expect(low.getByTestId("tide-change-review-evidence")).toContainText("quote withheld");
  // The review decides nothing: the pull request still fails and the change still needs a decision.
  await expect(page.getByTestId("tide-pr-summary")).toContainText("Fail");
  await expect(page.getByTestId("tide-pr-high").locator('[data-subject="mistral-e2e"]')).toHaveAttribute("data-state", "undecided");
});
