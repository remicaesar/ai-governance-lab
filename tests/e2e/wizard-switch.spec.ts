import { expect, test, type Page } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Switching systems in the screening wizard must never carry one system's
 * answers over to another: the picker reloads the chosen system's own latest
 * screening (or blank answers), and saving records only those. All names are
 * fictional.
 */
let server: ChildProcess | undefined;
const Q = "nx_placed_in_eu";
const NOTES_A = "E2E-NOTES-A reasoning recorded for the first system only";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

async function saveScreening(page: Page, notes = "") {
  await page.getByRole("button", { name: /Review and save/ }).click();
  if (notes) await page.getByLabel(/Analyst notes for this screening/).fill(notes);
  await page.getByRole("button", { name: "Save screening" }).click();
  await expect(page).toHaveURL(/tab=classification/);
}

test("switching systems in the wizard loads the chosen system's answers, not the previous one's", async ({ page }) => {
  // System B: a second fictional system in the study workspace (system A is the seeded case system, id 1).
  await page.goto("/compliance/systems/new?ws=study");
  await page.locator("#name").fill("E2E Second System (fictional)");
  await page.locator("#jurisdiction").fill("EU");
  await page.locator("#businessPurpose").fill("Fictional second system for the wizard switch test");
  await page.getByRole("button", { name: "Register system" }).click();
  await expect(page).toHaveURL(/\/compliance\/systems\/\d+/);
  const idB = Number(/\/compliance\/systems\/(\d+)/.exec(page.url())![1]);
  expect(idB).not.toBe(1);

  // Screen A with a distinctive answer and notes.
  await page.goto("/compliance/wizard?system=1&ws=study");
  await page.locator(`input[name="${Q}"][value="yes"]`).check();
  await saveScreening(page, NOTES_A);

  // Reopen the wizard for A: A's answer and A's notes (read-only) are loaded.
  await page.goto("/compliance/wizard?system=1&ws=study");
  await expect(page.locator(`input[name="${Q}"][value="yes"]`)).toBeChecked();
  await page.getByRole("button", { name: /Review and save/ }).click();
  await expect(page.getByTestId("previous-notes")).toContainText(NOTES_A);
  await page.getByRole("button", { name: /^1\./ }).click();

  // Switch to B: the URL, the answers and the notes all change to B's (blank).
  await page.getByLabel("System being screened").selectOption(String(idB));
  await expect(page).toHaveURL(new RegExp(`system=${idB}`));
  await expect(page.getByTestId("answers-origin")).toContainText("No earlier screening of this system");
  await expect(page.locator(`input[name="${Q}"][value="unknown"]`)).toBeChecked();
  await expect(page.locator(`input[name="${Q}"][value="yes"]`)).not.toBeChecked();
  await page.getByRole("button", { name: /Review and save/ }).click();
  await expect(page.getByTestId("previous-notes")).toHaveCount(0);
  await page.getByRole("button", { name: "Save screening" }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance/systems/${idB}\\?tab=classification`));

  // What was saved for B is B's own (blank) answers, not A's.
  await page.goto(`/compliance/wizard?system=${idB}&ws=study`);
  await expect(page.locator(`input[name="${Q}"][value="unknown"]`)).toBeChecked();
  await expect(page.locator(`input[name="${Q}"][value="yes"]`)).not.toBeChecked();
  // And A still has its own answer.
  await page.goto("/compliance/wizard?system=1&ws=study");
  await expect(page.locator(`input[name="${Q}"][value="yes"]`)).toBeChecked();
});
