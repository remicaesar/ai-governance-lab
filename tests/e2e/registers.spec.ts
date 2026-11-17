import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import JSZip from "jszip";
import { DB_DIR, resetDb, startServer, stopServer } from "./server";

/**
 * Impact-assessment risk register, evidence register and remediation plan in
 * a client matter, through the real forms: a scored risk linked to a control
 * (shown in the visx matrix), a template's draft rows, a file uploaded into the
 * matter's files folder and recorded as evidence (which clears the "no
 * evidence" finding), and a remediation action created from that finding. All
 * three reach the Word export. All names are fictional.
 */
let server: ChildProcess | undefined;
const SLUG = "registers-review";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

test("matter: a risk, an evidence item and a remediation action appear in the Word export", async ({ page }) => {
  await page.goto("/matters");
  await page.getByTestId("new-matter").click();
  await page.getByLabel("Matter name").fill("Registers review");
  await expect(page.getByLabel(/Matter slug/)).toHaveValue(SLUG);
  await page.getByLabel("Organisation name").fill("Lumen Lending BV (fictional test)");
  await page.getByLabel("Users or customers in the EU?").selectOption("yes");
  await page.getByLabel("Users or customers in the US?").selectOption("no");
  const sys = page.getByTestId("intake-system-0");
  await sys.getByLabel("Name", { exact: true }).fill("Loan pre-screening");
  await sys.getByLabel("What it does").fill("Ranks consumer loan applications for manual review");
  await page.getByRole("button", { name: "Create matter" }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance\\?ws=${SLUG}`));
  await page.getByRole("link", { name: "Loan pre-screening" }).click();

  // An obligation and an operating control with no evidence yet.
  await page.getByRole("link", { name: /Obligations matrix/ }).click();
  await page.getByLabel("Provision").fill("Art. 26(5)");
  await page.getByLabel("Actor").fill("deployer");
  await page.getByLabel("Obligation", { exact: true }).fill("E2E-REG-OBLIGATION monitor the operation of the system");
  await page.getByRole("button", { name: "Add obligation" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Obligation added" })).toBeVisible();
  await page.getByRole("link", { name: /^Controls/ }).click();
  const controlForm = page.locator("form", { has: page.getByRole("button", { name: "Add control" }) });
  await controlForm.getByLabel("Description").fill("E2E-REG-CONTROL monthly drift monitoring");
  await controlForm.getByRole("checkbox", { name: "Art. 26(5)" }).check();
  await controlForm.getByLabel("Testing method").fill("Monthly review of drift metrics");
  await controlForm.getByLabel("Status").selectOption("implemented");
  await controlForm.getByRole("button", { name: "Add control" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Control added" })).toBeVisible();

  // Gap analysis: create a remediation action from the "no evidence" finding.
  await page.getByRole("link", { name: /^Gap analysis/ }).click();
  const finding = page.getByRole("listitem").filter({ hasText: "Controls are in operation but no evidence is recorded" });
  await finding.getByRole("button", { name: "Create remediation action" }).click();
  // Once created, the finding links to its action instead of offering the button.
  await expect(finding.getByRole("link", { name: "Remediation A1: Open" })).toBeVisible();
  await expect(finding.getByRole("button", { name: "Create remediation action" })).toHaveCount(0);

  // Impact assessment: a scored risk linked to the control, and a template's drafts.
  await page.getByRole("link", { name: "Impact assessment" }).click();
  const riskForm = page.locator("form", { has: page.getByRole("button", { name: "Add risk" }) });
  await riskForm.getByLabel("Risk category").selectOption("security");
  await riskForm.getByLabel("Risk description").fill("E2E-REG-RISK prompt injection through uploaded payslips");
  await riskForm.getByLabel("Likelihood", { exact: true }).selectOption("3");
  await riskForm.getByLabel("Severity", { exact: true }).selectOption("4");
  await riskForm.getByLabel("Risk owner").fill("E2E Risk Owner");
  await riskForm.getByRole("checkbox", { name: /E2E-REG-CONTROL/ }).check();
  await riskForm.getByRole("button", { name: "Add risk" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Risk added to the register, linked to 1 control(s)." })).toBeVisible();
  await expect(page.getByTestId("risk-table")).toContainText("E2E-REG-RISK");
  await expect(page.getByTestId("risk-matrix-inherent").getByTestId("matrix-cell-3-4")).toContainText("R1");
  await page.getByLabel("System type").selectOption("generative-assistant");
  await page.getByRole("button", { name: "Add draft rows from template" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Added 6 draft risk row\(s\) from the "Generative assistant" template, unscored/ })).toBeVisible();
  await expect(page.getByTestId("risk-table")).toContainText("draft");

  // Evidence: upload into the matter's files folder, then record it against the control.
  await page.getByRole("link", { name: /^Evidence/ }).click();
  await page.getByLabel(/Upload a file into files\/uploads/).setInputFiles({ name: "Drift Report (Q3).pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e drift report") });
  await page.getByRole("button", { name: "Upload file" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Uploaded as files/uploads/drift-report-q3.pdf" })).toBeVisible();
  expect(fs.existsSync(path.join(DB_DIR, "matters", SLUG, "files", "uploads", "drift-report-q3.pdf"))).toBe(true);
  await expect(page.getByTestId("matter-files")).toContainText("files/uploads/drift-report-q3.pdf");
  const evidenceForm = page.locator("form", { has: page.getByRole("button", { name: "Add evidence item" }) });
  await evidenceForm.getByLabel("Evidence kind").selectOption("test_result");
  await evidenceForm.getByLabel("Evidence title").fill("E2E-REG-EVIDENCE drift report Q3");
  await evidenceForm.getByLabel(/File in this matter/).selectOption("uploads/drift-report-q3.pdf");
  await evidenceForm.getByRole("checkbox", { name: /E2E-REG-CONTROL/ }).check();
  await evidenceForm.getByRole("button", { name: "Add evidence item" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Evidence item added, supporting 1 control(s)." })).toBeVisible();
  await expect(page.getByTestId("evidence-table")).toContainText("files/uploads/drift-report-q3.pdf");

  // The linked evidence clears the finding; the action keeps it.
  await page.getByRole("link", { name: /^Gap analysis/ }).click();
  await expect(page.getByText("Controls are in operation but no evidence is recorded")).toHaveCount(0);
  await page.getByRole("link", { name: /^Remediation plan/ }).click();
  await expect(page.getByTestId("remediation-table")).toContainText("no evidence");

  // Word export carries all three registers.
  await page.getByRole("link", { name: "Report", exact: true }).click();
  await expect(page.getByTestId("report-preview")).toContainText("Remediation plan");
  const [docxDl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-report-docx").click()]);
  const xml = await (await JSZip.loadAsync(fs.readFileSync((await docxDl.path())!))).file("word/document.xml")!.async("string");
  for (const marker of [
    "E2E-REG-RISK prompt injection through uploaded payslips",
    "12 (high; L3 × S4)",
    "Likelihood × severity matrix (inherent)",
    "E2E-REG-EVIDENCE drift report Q3",
    "files/uploads/drift-report-q3.pdf",
    "Remediation plan",
    "Controls are in operation but no evidence is recorded for: Art. 26(5)",
  ])
    expect(xml, marker).toContain(marker);
});
