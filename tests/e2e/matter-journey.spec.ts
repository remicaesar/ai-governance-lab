import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import JSZip from "jszip";
import { DB_DIR, resetDb, startServer, stopServer } from "./server";

/**
 * Client-matter journey against a production server: open a matter through
 * the startup intake, screen the system, accept two obligations the catalogue
 * proposes (one edited first) and reject one, work the system, export the full
 * report (Markdown and Word) and the engagement report, check the matter's
 * progress view, prove the study workspace cannot see the matter, then delete
 * the matter. All names are fictional.
 */
let server: ChildProcess | undefined;
const SLUG = "harbor-analytics-review";
const MARKER = "E2E-OBLIGATION-MARKER inform people that they are interacting with an AI system unless this is obvious from the circumstances";
const REJECT = "E2E-REJECT-REASON AI literacy is already covered by the client's group-wide programme";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

test("matter: intake to full report, isolated from the study workspace, then deleted", async ({ page }) => {
  // Open a matter with the startup intake.
  await page.goto("/matters");
  await page.getByTestId("new-matter").click();
  await page.getByLabel("Matter name").fill("Harbor Analytics review");
  await expect(page.getByLabel(/Matter slug/)).toHaveValue(SLUG);
  await page.getByLabel("Prepared by (printed on reports)").fill("E2E Analyst");
  await page.getByLabel("Organisation name").fill("Harbor Analytics GmbH (fictional test)");
  await page.getByLabel("Users or customers in the EU?").selectOption("yes");
  await page.getByLabel("Users or customers in the US?").selectOption("no");
  const sys = page.getByTestId("intake-system-0");
  await sys.getByLabel("Name", { exact: true }).fill("Claims triage assistant");
  await sys.getByLabel("What it does").fill("Answers policyholder questions and routes claims");
  await sys.getByLabel("Who built it").selectOption("mixed");
  await sys.getByLabel("Foundation model it runs on, if any").fill("Example LLM 3");
  await sys.getByLabel("Offered under the company's own name?").selectOption("yes");
  await sys.getByLabel("Processes personal data?").selectOption("yes");
  await sys.getByLabel("Talks directly with people (chat, voice)?").selectOption("yes");
  await page.getByRole("button", { name: "Add another system" }).click();
  await page.getByTestId("intake-system-1").getByLabel("Name", { exact: true }).fill("Payout scheduler");
  await page.getByRole("button", { name: "Create matter" }).click();

  // Lands in the matter's Compliance Lab, with the matter active.
  await expect(page).toHaveURL(new RegExp(`/compliance\\?ws=${SLUG}`));
  await expect(page.getByTestId("active-matter-banner")).toContainText("Harbor Analytics review");
  await expect(page.getByTestId("workspace-tag")).toContainText("Matter: Harbor Analytics review");
  await expect(page.getByTestId("systems-table")).toContainText("Claims triage assistant");
  await expect(page.getByTestId("systems-table")).toContainText("Payout scheduler");
  await expect(page.getByTestId("systems-table")).not.toContainText("QPD Engine");
  await expect(page.getByTestId("org-list")).toContainText("Real client");
  expect(fs.existsSync(path.join(DB_DIR, "matters", SLUG, "matter.sqlite"))).toBe(true);

  // The first screening was pre-filled from the intake.
  await page.getByRole("link", { name: "Claims triage assistant" }).click();
  await page.getByRole("link", { name: "Classification" }).click();
  await expect(page.getByText(/Pre-filled from the startup intake/)).toBeVisible();
  await expect(page.getByText(/EU nexus \(Art. 2\(1\)\):/)).toBeVisible();

  // Screen the system: confirm one more answer in the wizard and save the screening.
  await page.getByRole("link", { name: "Run wizard" }).click();
  await page.locator('input[name="is_ai_system"][value="yes"]').check();
  await page.getByRole("button", { name: /Review and save/ }).click();
  await page.getByRole("button", { name: "Save screening" }).click();
  await expect(page).toHaveURL(/tab=classification/);
  await expect(page.getByTestId("proposals-notice")).toContainText("proposes 3 obligation(s)");

  // The catalogue proposes Art. 50(1), GDPR Art. 35 and (organisation-level) AI literacy. Accept two — the first
  // edited before accepting (the study-library source is copied into the matter) — and reject the third with a reason.
  await page.getByRole("link", { name: "Review the proposed obligations" }).click();
  const p50 = page.getByTestId("proposal-aia-50-1");
  await expect(p50).toContainText("Proposed because: EU AI Act applicability not ruled out; interacts directly with natural persons; provider role not ruled out.");
  await p50.getByLabel(/^Obligation \(draft wording/).fill(MARKER);
  await p50.getByLabel("Open question").fill("E2E-OPEN-QUESTION is the chat interface obvious to users?");
  await p50.getByRole("button", { name: "Accept proposal" }).click();
  await expect(page.getByTestId("proposal-aia-50-1")).toHaveCount(0);
  await page.getByTestId("proposal-gdpr-35").getByRole("button", { name: "Accept proposal" }).click();
  await expect(page.getByTestId("proposal-gdpr-35")).toHaveCount(0);
  const p4 = page.getByTestId("proposal-aia-4");
  await p4.getByLabel(/Reason for rejecting/).fill(REJECT);
  await p4.getByRole("button", { name: "Reject proposal" }).click();
  await expect(page.getByTestId("proposal-aia-4")).toHaveCount(0);
  await expect(page.getByTestId("decided-proposals")).toContainText(REJECT);
  const matrix = page.getByTestId("obligations-table");
  await expect(matrix).toContainText(MARKER);
  await expect(matrix).toContainText("Art. 35");
  await expect(matrix).toContainText("tied to AI Act (Regulation (EU) 2024/1689) Art. 113, second paragraph");

  // Record a control for the accepted Art. 50(1) obligation.
  await page.getByRole("link", { name: /^Controls/ }).click();
  await page.getByLabel("Description").fill("E2E-CONTROL-MARKER AI disclosure banner in the chat widget");
  await page.locator("form", { has: page.getByRole("button", { name: "Add control" }) }).getByRole("checkbox", { name: "Art. 50(1)" }).check();
  await page.getByRole("button", { name: "Add control" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Control added" })).toBeVisible();

  // Full report: in-app preview, Markdown and Word downloads.
  await page.getByRole("link", { name: "Report", exact: true }).click();
  await expect(page.getByTestId("report-preview")).toContainText("Confidential - draft for review by counsel");
  const [mdDl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-report-md").click()]);
  const md = fs.readFileSync((await mdDl.path())!, "utf8");
  expect(mdDl.suggestedFilename()).toMatch(new RegExp(`^${SLUG}-draft-audit-.*\\.md$`));
  expect(md).toContain("Confidential - draft for review by counsel");
  expect(md).toContain(MARKER); // full obligation text, not cut at 90 characters
  expect(md).toContain("Accepted from obligation catalogue entry aia-50-1");
  expect(md).toContain("Accepted from obligation catalogue entry gdpr-35");
  expect(md).toContain("2026-08-02 — tied to Applies from: AI Act");
  expect(md).toContain("Obligation catalogue: considered, not applied");
  expect(md).toContain(REJECT);
  expect(md).toContain("E2E-CONTROL-MARKER");
  expect(md).toContain("E2E Analyst");
  expect(md).not.toMatch(/used for teaching/);
  const [docxDl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-report-docx").click()]);
  expect(docxDl.suggestedFilename()).toMatch(/\.docx$/);
  const xml = await (await JSZip.loadAsync(fs.readFileSync((await docxDl.path())!))).file("word/document.xml")!.async("string");
  expect(xml).toContain("E2E-CONTROL-MARKER");

  // Engagement report for the organisation.
  await page.goto(`/compliance?ws=${SLUG}`);
  const [engDl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-testid^="engagement-md-"]').first().click()]);
  const eng = fs.readFileSync((await engDl.path())!, "utf8");
  expect(eng).toContain("engagement report — Harbor Analytics GmbH (fictional test)");
  expect(eng).toContain("Annex A1 — Claims triage assistant");
  expect(eng).toContain("Annex A2 — Payout scheduler");
  expect(eng).toContain("E2E-OPEN-QUESTION");

  // The matter's progress view counts the decisions, obligations and controls per system.
  await page.goto("/matters");
  await page.getByTestId(`progress-${SLUG}`).click();
  await expect(page).toHaveURL(new RegExp(`/matters/${SLUG}$`));
  const progress = page.getByTestId("matter-progress");
  const first = progress.locator("tr", { hasText: "Claims triage assistant" });
  await expect(first.getByTestId("progress-proposals")).toContainText("0 open");
  await expect(first.getByTestId("progress-proposals")).toContainText("2 accepted · 1 rejected");
  await expect(first.getByTestId("progress-obligations")).toContainText("2 own");
  await expect(progress.locator("tr", { hasText: "Payout scheduler" }).getByTestId("progress-obligations")).toContainText("0 own");

  // The study workspace cannot see the matter.
  await page.goto("/matters");
  await page.getByTestId("switch-to-study").click();
  await expect(page).toHaveURL(/\/compliance$/);
  await expect(page.getByTestId("active-matter-banner")).toHaveCount(0);
  await expect(page.getByTestId("systems-table")).toContainText("QPD Engine");
  await expect(page.getByTestId("systems-table")).not.toContainText("Claims triage assistant");
  const study = await page.request.get("/api/export/backup");
  expect(await study.text()).not.toContain("Harbor Analytics");

  // Back up the matter file, then delete the matter.
  await page.goto("/matters");
  const [sqliteDl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`download-${SLUG}`).click()]);
  expect(fs.readFileSync((await sqliteDl.path())!).subarray(0, 15).toString()).toBe("SQLite format 3");
  const card = page.getByTestId(`matter-${SLUG}`);
  await card.getByText("Delete this matter permanently").click();
  await card.getByLabel(`Confirm deletion of ${SLUG}`).fill(SLUG);
  await card.getByRole("button", { name: "Delete matter" }).click();
  await expect(page.getByTestId(`matter-${SLUG}`)).toHaveCount(0);
  expect(fs.existsSync(path.join(DB_DIR, "matters", SLUG))).toBe(false);
  const gone = await page.request.get(`/api/matters/${SLUG}/export`);
  expect(gone.status()).toBe(404);
  expect((await page.goto(`/compliance?ws=${SLUG}`))?.status()).toBe(404);
  // The study workspace is intact.
  await page.goto("/compliance/systems/1?ws=study&tab=report");
  await expect(page.getByTestId("report-preview")).toContainText("is fictional and used for teaching");
});
