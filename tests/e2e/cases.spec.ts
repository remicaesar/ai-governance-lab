import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { listCases } from "@/lib/content/cases";
import { resetDb, startServer, stopServer } from "./server";

/**
 * The case packs: every case page renders with its exercises and its records
 * in the study workspace, the old single-case route redirects, and an answer
 * saved in one case's exercise editor is stored against that case and
 * exercise only. All names are fictional.
 */
let server: ChildProcess | undefined;
const cases = listCases();
const ANSWER = "E2E-CASE-ANSWER board memo on the fictional screening tools";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

test("the case list shows every pack, and each case page renders its exercises and records", async ({ page }) => {
  await page.goto("/compliance/cases");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cases");
  await expect(page.getByTestId("case-list").locator(":scope > li")).toHaveCount(cases.length);
  for (const c of cases) {
    await page.goto(`/compliance/cases/${c.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
    await expect(page.getByText("Fictional scenario.").first()).toBeVisible();
    for (const ex of c.exercises) {
      const section = page.getByTestId(`exercise-${ex.id}`);
      await expect(section.getByRole("heading", { level: 2 })).toHaveText(ex.title);
      await expect(section.getByLabel(ex.answerLabel)).toBeVisible();
      await expect(section.getByTestId("case-sources").locator("li")).toHaveCount(ex.sourceIds.length);
      await expect(section.getByTestId("case-sources")).not.toContainText("Missing:");
    }
    // The organisation and every system of the pack are linked from the page.
    await expect(page.getByTestId("case-records").locator("li")).toHaveCount(1 + c.pack.systems.length);
    await expect(page.getByText("record not found in the study workspace")).toHaveCount(0);
  }
});

test("an exercise link opens the right record in the Compliance Lab", async ({ page }) => {
  await page.goto("/compliance/cases/employment-screening");
  await page.getByTestId("exercise-screening-memo").getByRole("link", { name: /Screen Interview Insight in the wizard/ }).click();
  await expect(page).toHaveURL(/\/compliance\/wizard\?system=\d+/);
  await expect(page.locator("#systemPicker option:checked")).toHaveText("Corvane Interview Insight (fictional)");
  await page.goto("/compliance/cases/public-benefits-eligibility");
  await page.getByTestId("exercise-fria").getByRole("link", { name: /Impact assessment and risk register/ }).click();
  await expect(page).toHaveURL(/tab=impact/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Velderhaven Eligibility Assistant (fictional)");
});

test("an answer saved in one case's exercise is stored against that case and exercise", async ({ page }) => {
  await page.goto("/compliance/cases/employment-screening");
  const section = page.getByTestId("exercise-screening-memo");
  await section.getByLabel("Your memo to the board").fill(ANSWER);
  await section.getByRole("button", { name: "Save answer" }).click();
  await expect(section.getByRole("status").filter({ hasText: /Saved \(record #\d+/ })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("exercise-screening-memo").getByLabel("Your memo to the board")).toHaveValue(ANSWER);
  await expect(page.getByTestId("exercise-us-comparative").getByLabel("Your comparative note")).toHaveValue("");
  // No other case shows it.
  await page.goto("/compliance/cases/fintech-credit-scoring");
  for (const label of ["Your issue-spotting memo", "Your role and classification memo"]) await expect(page.getByLabel(label)).toHaveValue("");
  // The portfolio entry names the case and links back to its exercise.
  await page.goto("/compliance/cases/employment-screening");
  await page.getByTestId("exercise-screening-memo").getByRole("link", { name: /Self-assess against the rubric/ }).click();
  await expect(page.getByText(/Case study: Corvane Talent \(fictional\)/)).toBeVisible();
  await expect(page.locator('a[href="/compliance/cases/employment-screening#screening-memo"]').first()).toBeVisible();
});

test("the old case-study route and the week assignments lead to the case exercises", async ({ page }) => {
  await page.goto("/compliance/case-study");
  await expect(page).toHaveURL(/\/compliance\/cases\/fintech-credit-scoring$/);
  for (const [week, exerciseId] of [
    [2, "role-classification-2"],
    [5, "framework-crosswalk-5"],
    [6, "gap-remediation-6"],
    [7, "audit-report-7"],
  ] as const) {
    await page.goto(`/academy/weeks/${week}`);
    await page.getByRole("link", { name: "Open the case exercise →" }).click();
    await expect(page).toHaveURL(new RegExp(`/compliance/cases/fintech-credit-scoring#${exerciseId}$`));
    await expect(page.getByTestId(`exercise-${exerciseId}`)).toBeVisible();
  }
});
