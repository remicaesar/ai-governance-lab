import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import type { ChildProcess } from "node:child_process";
import JSZip from "jszip";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Edit, soft delete, restore and the audit trail in a client matter, against
 * a production server: edit an obligation's text and see it in the Word
 * export; delete a control and see it gone from the report; restore it from
 * the Deleted records panel; export the Change log annex. All names are
 * fictional.
 */
let server: ChildProcess | undefined;
const SLUG = "lakeside-mobility-review";
const OLD = "E2E-OLD-WORDING inform people that they are interacting with an AI system";
const NEW = "E2E-NEW-WORDING inform natural persons that they are interacting with an AI system, at the latest at the first interaction";
const CONTROL = "E2E-DELETED-CONTROL chat widget disclosure banner";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

async function download(page: Page, testId: string): Promise<string> {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return (await dl.path())!;
}

test("matter: edit an obligation, delete and restore a control and a system, export the change log", async ({ page }) => {
  // Open a small matter through the startup intake.
  await page.goto("/matters/new");
  await page.getByLabel("Matter name").fill("Lakeside Mobility review");
  await expect(page.getByLabel(/Matter slug/)).toHaveValue(SLUG);
  await page.getByLabel("Prepared by (printed on reports)").fill("E2E Editor");
  await page.getByLabel("Organisation name").fill("Lakeside Mobility GmbH (fictional test)");
  await page.getByTestId("intake-system-0").getByLabel("Name", { exact: true }).fill("Route planner");
  await page.getByRole("button", { name: "Create matter" }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance\\?ws=${SLUG}`));

  // Record an obligation and a control linked to it.
  await page.getByRole("link", { name: "Route planner" }).click();
  await page.getByRole("link", { name: /Obligations matrix/ }).click();
  await page.getByLabel("Provision").fill("Art. 50(1)");
  await page.getByLabel("Actor").fill("provider");
  await page.getByLabel("Obligation", { exact: true }).fill(OLD);
  await page.getByRole("button", { name: "Add obligation" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Obligation added" })).toBeVisible();
  await page.getByRole("link", { name: /^Controls/ }).click();
  await page.getByLabel("Description").fill(CONTROL);
  await page.locator("form", { has: page.getByRole("button", { name: "Add control" }) }).getByRole("checkbox", { name: "Art. 50(1)" }).check();
  await page.getByRole("button", { name: "Add control" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Control added" })).toBeVisible();

  // Edit the obligation's text with the edit form.
  await page.getByRole("link", { name: /Obligations matrix/ }).click();
  const edit = page.getByTestId(/^edit-obligation-\d+$/);
  await edit.locator("summary").first().click();
  await edit.getByLabel("Obligation", { exact: true }).fill(NEW);
  await edit.getByRole("button", { name: "Save obligation" }).click();
  await expect(edit.getByRole("status")).toHaveText("Obligation saved (basis recorded as UNVERIFIED).");
  await expect(page.getByTestId("obligations-table")).toContainText(NEW);

  // The Word export carries the edited text, not the old one.
  await page.getByRole("link", { name: "Report", exact: true }).click();
  const xml = await (await JSZip.loadAsync(fs.readFileSync(await download(page, "export-report-docx")))).file("word/document.xml")!.async("string");
  expect(xml).toContain("E2E-NEW-WORDING");
  expect(xml).not.toContain("E2E-OLD-WORDING");
  expect(xml).toContain(CONTROL);

  // Delete the control, with a reason: it is gone from the report.
  await page.getByRole("link", { name: /^Controls/ }).click();
  const del = page.getByTestId(/^delete-control-\d+$/);
  await del.locator("summary").click();
  await del.getByLabel(/Reason for deleting/).fill("E2E duplicate of the onboarding notice");
  await del.getByRole("button", { name: "Delete control" }).click();
  await expect(page.getByTestId(/^control-\d+$/)).toHaveCount(0);
  await page.getByRole("link", { name: "Report", exact: true }).click();
  await expect(page.getByTestId("report-preview")).toContainText("E2E-NEW-WORDING");
  await expect(page.getByTestId("report-preview")).not.toContainText(CONTROL);
  const md = fs.readFileSync(await download(page, "export-report-md"), "utf8");
  expect(md).not.toContain(CONTROL);

  // The Deleted records panel lists it; restore puts it back in the report.
  await page.goto(`/compliance?ws=${SLUG}`);
  const row = page.getByTestId(/^deleted-control-\d+$/);
  await expect(row).toContainText(CONTROL);
  await expect(row).toContainText("E2E duplicate of the onboarding notice");
  await row.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByTestId("deleted-records")).toHaveCount(0);
  await page.goto(`/compliance?ws=${SLUG}`);
  await page.getByRole("link", { name: "Route planner" }).click();
  await page.getByRole("link", { name: "Report", exact: true }).click();
  await expect(page.getByTestId("report-preview")).toContainText(CONTROL);

  // The optional Change log annex records each change with the matter's preparer.
  const log = fs.readFileSync(await download(page, "export-report-changelog-md"), "utf8");
  expect(log).toContain("Annex — Change log");
  expect(log).toContain("E2E Editor");
  expect(log).toContain(`obligation: ${OLD} → ${NEW}`);
  expect(log).toContain("Deleted — reason: E2E duplicate of the onboarding notice.");
  expect(log).toContain("Restored.");

  // Delete the system from its page: back on the Compliance Lab, it is listed under Deleted records only.
  await page.getByRole("link", { name: "Inventory", exact: true }).click();
  const delSys = page.getByTestId(/^delete-system-\d+$/);
  await delSys.locator("summary").click();
  await delSys.getByRole("button", { name: "Delete this system" }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance\\?ws=${SLUG}$`));
  await expect(page.getByTestId("systems-table")).not.toContainText("Route planner");
  await expect(page.getByTestId(/^deleted-system-\d+$/)).toContainText("Route planner");
  await page.getByTestId(/^deleted-system-\d+$/).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByTestId("systems-table")).toContainText("Route planner");
});
