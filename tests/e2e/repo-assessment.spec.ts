import { expect, test, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import JSZip from "jszip";
import { DB_DIR, DB_FILE, resetDb, startServer, stopServer } from "./server";

/**
 * The M11.1 repository-assessment journey through the real forms, in a client
 * matter: connect the fictional acme-support-agent fixture, scan it, review
 * findings (one rejection needs a reason), confirm the candidate into the
 * inventory, check the screening opens with only the technical pre-fills and
 * the legal questions outstanding, and export the report as Markdown and Word.
 * Finally, the matter's file holds the scan and the study database does not.
 * All names are fictional.
 */
let server: ChildProcess | undefined;
const SLUG = "repo-assessment";
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const REJECT_REASON = "E2E-REJECT nightly summary job is a separate system";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

const card = (page: Page, subject: string, file?: string) => page.locator(`[data-subject="${subject}"]${file ? `[data-file="${file}"]` : ""}`).first();

async function review(page: Page, subject: string, file: string | undefined, decision: "confirmed" | "rejected" | "needs_clarification", note = "") {
  const c = card(page, subject, file);
  await c.getByLabel("Decision").selectOption(decision);
  await c.getByLabel("Reason / note").fill(note);
  await c.getByRole("button", { name: "Save review" }).click();
  return c;
}

async function download(page: Page, testId: string) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return { file: (await dl.path())!, name: dl.suggestedFilename() };
}

test("matter: connect a local repository, scan, review, confirm into the inventory, screen and export the assessment", async ({ page }) => {
  await page.goto("/matters/new");
  await page.getByLabel("Matter name").fill("Repo assessment");
  await expect(page.getByLabel(/Matter slug/)).toHaveValue(SLUG);
  await page.getByLabel("Prepared by (printed on reports)").fill("E2E Reviewer");
  await page.getByLabel("Organisation name").fill("Acme Support Ltd (fictional test)");
  // The intake needs one system; the repository's system is added separately below.
  await page.getByTestId("intake-system-0").getByLabel("Name", { exact: true }).fill("Helpdesk router (from intake)");
  await page.getByRole("button", { name: "Create matter" }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance\\?ws=${SLUG}`));

  // Connect and scan.
  await page.getByTestId("repositories-link").click();
  await page.getByLabel("Absolute path to the repository").fill(ACME);
  await page.getByLabel("Label").fill("acme-support-agent");
  await page.getByLabel("Organisation (optional)").selectOption({ label: "Acme Support Ltd (fictional test)" });
  await page.getByRole("button", { name: "Connect repository" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Repository connected: acme-support-agent" })).toBeVisible();
  await page.getByRole("button", { name: "Scan now" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+/, { timeout: 60_000 });
  const scanUrl = page.url();

  // At least one finding per category the fixture contains, each with path:line and redacted evidence.
  for (const cat of ["provider", "framework", "agent", "tool", "mcp", "vector_store", "oversight", "data", "decision", "logging", "deployment"]) await expect(page.getByTestId(`category-${cat}`)).toBeVisible();
  const anthropic = card(page, "anthropic", "src/agent.ts");
  await expect(anthropic).toContainText("src/agent.ts:2");
  await expect(anthropic.locator("pre")).toHaveText('import Anthropic from "@anthropic-ai/sdk";');
  await expect(page.getByTestId("scan-summary")).toContainText("no commit (file-system scan)");

  // M11.5: the model assist is off by default; the page only shows the command that would run it, for this matter.
  await expect(page.getByTestId("model-suggestions-empty")).toBeVisible();
  const scanId = scanUrl.match(/scans\/(\d+)/)![1];
  await expect(page.getByTestId("assist-command-group")).toHaveText(`npm run assist -- ${scanId} --task group --matter ${SLUG}`);
  // M11c: call-graph labels are asked for from the command line as well; the page says how many candidates the scan stored.
  await expect(page.getByTestId("assist-command-label")).toHaveText(`npm run assist -- ${scanId} --task label --matter ${SLUG}`);
  await expect(page.getByTestId("label-candidates")).toContainText("Call-graph label candidates in this scan:");

  // M10: the agentic assessment runs from the command line too; its report file is imported here as suggestions.
  await expect(page.getByTestId("assess-command")).toHaveText(`npm run assess -- ${scanId} --matter ${SLUG}`);
  const matterDb = new Database(path.join(DB_DIR, "matters", SLUG, "matter.sqlite"), { readonly: true, fileMustExist: true });
  const firstFinding = (matterDb.prepare("select id from repo_findings where scan_id = ? order by id limit 1").get(Number(scanId)) as { id: number }).id;
  matterDb.close();
  const request = '{"model":"claude-sonnet-5-5","e2e":true}';
  const report = {
    format: "aigl-assessment/1",
    runId: "20261204-e2e00001",
    createdAt: "2026-12-04T10:00:00.000Z",
    scan: { id: Number(scanId), commitSha: null, scannerVersion: "e2e" },
    repository: { headSha: null, worktreeDirty: "unknown", notes: [] },
    model: { requested: "claude-sonnet-5-5", responded: ["claude-sonnet-5-5"] },
    request: { text: request, sha256: createHash("sha256").update(request).digest("hex") },
    budget: { limitUsd: 5, spentUsd: 0.1, maxTurns: 40, turns: 2, toolCalls: 1, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, pricesAsOf: "2026-11-03" },
    status: "submitted",
    statusDetail: "Submitted on turn 2.",
    candidates: [],
    evidenceMap: [],
    openQuestions: [{ candidateId: "K1", question: "E2E-ASSESS who approves refunds above the limit?", why: "The gate's owner is not in the code.", findingIds: [firstFinding] }],
    verification: { checked: 1, kept: 1, dropped: [] },
    toolLog: [],
    notice: "Model-generated draft.",
  };
  await page.getByTestId("assessment-file").setInputFiles({ name: `scan-${scanId}-e2e.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(report)) });
  await page.getByTestId("import-assessment").click();
  await expect(page.getByRole("status").filter({ hasText: "Imported 1 suggestion(s)" })).toBeVisible();
  await expect(page.getByTestId("model-suggestions")).toContainText("E2E-ASSESS who approves refunds above the limit?");
  await expect(page.getByTestId("model-suggestions")).toContainText("assessment run #");
  const imported = page.locator('[data-testid^="suggestion-"]').filter({ hasText: "E2E-ASSESS" });
  await imported.getByRole("button", { name: "Dismiss" }).click();
  await expect(imported).toContainText(/dismissed by/);

  // A rejection needs a reason.
  const openai = await review(page, "openai", "jobs/summarise_tickets.py", "rejected");
  await expect(openai.getByRole("status")).toContainText("Give a reason");
  await page.reload();
  await review(page, "openai", "jobs/summarise_tickets.py", "rejected", REJECT_REASON);
  await expect(card(page, "openai", "jobs/summarise_tickets.py").getByRole("status")).toContainText("rejected");

  for (const [subject, file] of [
    ["anthropic", "src/agent.ts"],
    ["model:claude-sonnet-4-5", "src/agent.ts"],
    ["agent-loop", "src/agent.ts"],
    ["tool:issue_refund", "src/agent.ts"],
    ["tool:send_email", "src/agent.ts"],
    ["approval-gate:approveRefund", undefined],
    ["personal-data:email", undefined],
    ["action:payment", undefined],
  ] as const) {
    const c = await review(page, subject, file, "confirmed");
    await expect(c.getByRole("status")).toContainText("confirmed");
  }

  // The candidate shows where each field came from; legal fields are not proposed.
  await page.goto(scanUrl);
  const panel = page.getByTestId("candidate-panel");
  await expect(panel).toContainText("Anthropic");
  await expect(panel).toContainText("issue_refund");
  await expect(panel).toContainText("from finding");
  await expect(panel).not.toContainText("Jurisdiction");

  // M5: the scan's AI-BOM of confirmed findings, CycloneDX 1.6 JSON, as a download.
  const aibomHref = await page.getByTestId("aibom-confirmed").getAttribute("href");
  expect(aibomHref).toContain(`ws=${SLUG}`);
  const aibom = await page.request.get(aibomHref!);
  expect(aibom.status()).toBe(200);
  expect(aibom.headers()["content-disposition"]).toMatch(new RegExp(`attachment; filename="${SLUG}-aibom-.*-confirmed\\.cdx\\.json"`));
  const bom = await aibom.json();
  expect(bom).toMatchObject({ bomFormat: "CycloneDX", specVersion: "1.6" });
  expect(bom.components.map((c: { "bom-ref": string }) => c["bom-ref"])).toContain("agent");
  await page.getByTestId("confirm-candidate-link").click();

  // Confirm: purpose and jurisdiction start empty and must be entered by the reviewer.
  await expect(page.getByLabel(/Business purpose/)).toHaveValue("");
  await expect(page.getByLabel("Jurisdiction(s)")).toHaveValue("");
  await expect(page.getByLabel(/^Provider/)).toHaveValue(/Anthropic/);
  await page.getByLabel(/Business purpose/).fill("Answers customer support tickets and issues refunds (fictional, as described by the client).");
  await page.getByLabel("Jurisdiction(s)").fill("UK; EU users to be confirmed");
  await page.getByTestId("confirm-submit").click();
  await expect(page).toHaveURL(/\/compliance\/wizard\?system=\d+/);
  const systemId = Number(/system=(\d+)/.exec(page.url())![1]);

  // Screening: only the technical pre-fills; the legal questions are still "Not known".
  await expect(page.getByTestId("answers-origin")).toContainText("Answers loaded from this system's screening");
  await expect(page.locator('input[name="g_built_on_gpai"][value="yes"]')).toBeChecked();
  await expect(page.locator('input[name="nx_placed_in_eu"][value="unknown"]')).toBeChecked();
  await expect(page.locator('input[name="role_provider"][value="unknown"]')).toBeChecked();
  await expect(page.locator('input[name="role_deployer"][value="unknown"]')).toBeChecked();

  // The inventory record names its origin.
  await page.goto(`/compliance/systems/${systemId}?ws=${SLUG}`);
  await expect(page.getByText(/Repo scan #\d+ of "acme-support-agent"/).first()).toBeVisible();

  // Export the assessment as Markdown and Word.
  await page.goto(`/compliance/reports?ws=${SLUG}`);
  const md = await download(page, `working-repo-governance-assessment-${systemId}-md`);
  expect(md.name).toMatch(new RegExp(`^${SLUG}-repo-assessment-.+\\.md$`));
  const text = fs.readFileSync(md.file, "utf8");
  for (const k of ["Draft for review by counsel — not a certification.", "| Field | Value | Origin |", "from finding", "`tool:issue_refund`", REJECT_REASON, "Missing facts", "no commit (file-system scan)"]) expect(text, k).toContain(k);
  const docx = await download(page, `working-repo-governance-assessment-${systemId}-docx`);
  const xml = await (await JSZip.loadAsync(fs.readFileSync(docx.file))).file("word/document.xml")!.async("string");
  expect(xml).toContain("Repository governance assessment");
  expect(xml).toContain("tool:issue_refund");

  // Matter isolation: the scan lives in the matter's file only.
  const count = (file: string, table: string) => {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    try {
      return (db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;
    } finally {
      db.close();
    }
  };
  const matterFile = path.join(DB_DIR, "matters", SLUG, "matter.sqlite");
  expect(count(matterFile, "repo_connections")).toBe(1);
  expect(count(matterFile, "repo_findings")).toBeGreaterThan(10);
  expect(count(DB_FILE, "repo_connections")).toBe(0);
  expect(count(DB_FILE, "repo_findings")).toBe(0);
});
