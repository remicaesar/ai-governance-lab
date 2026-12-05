import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import type { ChildProcess } from "node:child_process";
import JSZip from "jszip";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Review and issue of a report product in a client matter, through the real
 * forms: prepare v1, refuse "reviewed" without a reviewer, review and issue
 * it, edit an obligation, then prepare, review and issue v2 and download it.
 * The matter is under heightened confidentiality, so the file names carry no
 * organisation or system name and the matter file needs its slug retyped.
 * All names are fictional.
 */
let server: ChildProcess | undefined;
const SLUG = "reports-issue";
const OLD = "E2E-RPT-OBLIGATION keep logs of operation";
const NEW = "E2E-RPT-OBLIGATION keep logs of operation for six months";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

async function download(page: Page, testId: string) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return { file: (await dl.path())!, name: dl.suggestedFilename() };
}

async function prepareReviewIssue(page: Page, version: number) {
  await page.getByRole("button", { name: `Prepare draft v${version}` }).click();
  await expect(page.getByRole("status").filter({ hasText: `Engagement report v${version} prepared as a draft` })).toBeVisible();
  await page.getByLabel("Reviewer").fill("E2E Reviewer");
  await page.getByRole("button", { name: `Mark v${version} reviewed` }).click();
  await expect(page.getByRole("status").filter({ hasText: `v${version} marked reviewed by E2E Reviewer` })).toBeVisible();
  await page.getByRole("button", { name: `Issue v${version}` }).click();
  await expect(page.getByRole("status").filter({ hasText: `v${version} issued on` })).toBeVisible();
  await expect(page.getByTestId(`issue-v${version}`)).toContainText("Issued");
}

test("matter: issue an engagement report, edit an obligation, issue and download v2", async ({ page }) => {
  await page.goto("/matters/new");
  await page.getByLabel("Matter name").fill("Reports issue");
  await expect(page.getByLabel(/Matter slug/)).toHaveValue(SLUG);
  await page.getByLabel("Confidentiality").selectOption("heightened");
  await page.getByLabel("Prepared by (printed on reports)").fill("E2E Preparer");
  await page.getByLabel("Organisation name").fill("Fernhollow Freight BV (fictional test)");
  await page.getByTestId("intake-system-0").getByLabel("Name", { exact: true }).fill("Dispatch planner");
  await page.getByRole("button", { name: "Create matter" }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance\\?ws=${SLUG}`));

  // One obligation to report on.
  await page.getByRole("link", { name: "Dispatch planner" }).click();
  await page.getByRole("link", { name: /Obligations matrix/ }).click();
  await page.getByLabel("Provision").fill("Art. 26(6)");
  await page.getByLabel("Actor").fill("deployer");
  await page.getByLabel("Obligation", { exact: true }).fill(OLD);
  await page.getByRole("button", { name: "Add obligation" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Obligation added" })).toBeVisible();

  // The Reports page lists every product; open the engagement report's versions.
  await page.goto(`/compliance?ws=${SLUG}`);
  await page.getByTestId("reports-link").click();
  await expect(page.getByTestId("product-catalogue")).toContainText("Client questionnaire");
  await page.getByTestId(/^manage-engagement-report-\d+$/).click();
  await expect(page.getByLabel("Prepared by")).toHaveValue("E2E Preparer");

  // v1: "reviewed" without a reviewer is refused, then reviewed and issued.
  await page.getByRole("button", { name: "Prepare draft v1" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Engagement report v1 prepared as a draft" })).toBeVisible();
  await page.getByRole("button", { name: "Mark v1 reviewed" }).click();
  await expect(page.getByRole("status").filter({ hasText: "cannot be marked reviewed without a named reviewer" })).toBeVisible();
  // Reload so React's reset of the refused form cannot clear the field typed next.
  await page.reload();
  await expect(page.getByTestId("issue-v1")).toContainText("Draft");
  await page.getByLabel("Reviewer").fill("E2E Reviewer");
  await page.getByRole("button", { name: "Mark v1 reviewed" }).click();
  await expect(page.getByRole("status").filter({ hasText: "v1 marked reviewed by E2E Reviewer" })).toBeVisible();
  await page.getByRole("button", { name: "Issue v1" }).click();
  await expect(page.getByRole("status").filter({ hasText: "v1 issued on" })).toBeVisible();
  const reportsUrl = page.url();

  // Edit the obligation.
  await page.goto(`/compliance?ws=${SLUG}`);
  await page.getByRole("link", { name: "Dispatch planner" }).click();
  await page.getByRole("link", { name: /Obligations matrix/ }).click();
  const edit = page.getByTestId(/^edit-obligation-\d+$/);
  await edit.locator("summary").first().click();
  await edit.getByLabel("Obligation", { exact: true }).fill(NEW);
  await edit.getByRole("button", { name: "Save obligation" }).click();
  await expect(page.getByTestId("obligations-table")).toContainText(NEW);

  // v2, with the change summarised.
  await page.goto(reportsUrl);
  await prepareReviewIssue(page, 2);
  await expect(page.getByTestId("issue-v1")).toContainText("Superseded");
  await expect(page.getByTestId("issue-v2")).toContainText("recorded change(s) since v1");

  const md = await download(page, "download-v2-md");
  expect(md.name).toMatch(new RegExp(`^${SLUG}-engagement-report-organisation-\\d+-v2\\.md$`));
  const text = fs.readFileSync(md.file, "utf8");
  expect(text).toContain("Confidential - draft for review by counsel");
  expect(text).toContain("**Version:** v2");
  expect(text).toContain("| v1 | Superseded |");
  expect(text).toContain("| v2 | Issued |");
  expect(text).toMatch(/1 recorded change\(s\) since v1: obligation update 1\./);
  expect(text).toContain(NEW);

  const docx = await download(page, "download-v2-docx");
  expect(docx.name).not.toMatch(/fernhollow|dispatch/i);
  const xml = await (await JSZip.loadAsync(fs.readFileSync(docx.file))).file("word/document.xml")!.async("string");
  expect(xml).toContain(NEW);
  expect(xml).toContain("E2E Reviewer");

  // v1 is kept exactly as issued.
  const v1 = fs.readFileSync((await download(page, "download-v1-md")).file, "utf8");
  expect(v1).toContain(OLD);
  expect(v1).not.toContain(NEW);

  // Heightened confidentiality: the matter file needs its slug retyped.
  expect((await page.request.get(`/api/matters/${SLUG}/backup`)).status()).toBe(403);
  await page.goto("/matters");
  const box = page.getByTestId(`heightened-download-${SLUG}`);
  await box.getByLabel(`Retype ${SLUG} to download the matter file`).fill(SLUG);
  const file = await download(page, `download-${SLUG}`);
  expect(file.name).toMatch(new RegExp(`^matter-${SLUG}-\\d{4}-\\d{2}-\\d{2}\\.sqlite$`));
  expect(fs.readFileSync(file.file).subarray(0, 15).toString()).toBe("SQLite format 3");
});
