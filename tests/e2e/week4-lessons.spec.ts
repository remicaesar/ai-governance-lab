import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quiz from "../../data/curriculum/quizzes/w4-l4-quiz.json";

/**
 * Week 4 through the real pages: the week lists its four lessons, lesson (d)
 * renders its provisions table with the verified TFEU and AI Act rows and the
 * flagged Art. 53 row badged unverified, its quiz is graded against the answer
 * key, and the Velderhaven policy brief shows its steelman criterion.
 */
let server: ChildProcess | undefined;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

test("Week 4 lists its four lessons, and lesson (d) badges verified and unverified provisions", async ({ page }) => {
  await page.goto("/academy/weeks/4");
  await expect(page.getByText("Full content").first()).toBeVisible();
  await expect(page.getByTestId("lesson-link-1")).toContainText("Law already in force");
  await expect(page.getByTestId("lesson-link-2")).toContainText("Risk-based regulation");
  await expect(page.getByTestId("lesson-link-3")).toContainText("Who enforces?");
  await expect(page.getByTestId("lesson-link-4")).toContainText("Markets, openness and power");

  await page.getByTestId("lesson-link-4").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Markets, openness and power");
  const provisions = page.locator("#provisions");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 51(2)", exact: true }) })).toContainText("10^25");
  await expect(page.getByTestId("provision-status-eu-tfeu-competition-Art. 102")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-consolidated-Art. 25(4)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 53(1)-(2)")).toContainText("Unverified");
  await expect(page.getByTestId("provision-status-tr-law-4054-Art. 4")).toContainText("Unverified");
});

test("the Week 4 lesson (d) quiz saves a graded attempt", async ({ page }) => {
  await page.goto("/academy/lessons/w4-l4-markets-openness-power");
  // One deliberate error: the score is computed from the answer key, not trusted from the page.
  for (const [i, q] of quiz.questions.entries()) {
    const value = i === 0 ? q.options.find((o) => o.id !== q.correct)!.id : q.correct;
    await page.locator(`input[name="q_${q.id}"][value="${value}"]`).check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quiz.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n - 1}/${n}`);
  await expect(page.getByText(/Not correct — key:/)).toHaveCount(1);
});

test("the Velderhaven case shows the Week 4 policy brief with its steelman criterion", async ({ page }) => {
  await page.goto("/compliance/cases/public-benefits-eligibility#policy-brief");
  const ex = page.getByTestId("exercise-policy-brief");
  await expect(ex.getByRole("heading", { level: 2 })).toHaveText("Exercise 2 — Policy brief on risk scoring in social security");
  await expect(ex.getByRole("row").filter({ hasText: "States the opposing view as its proponents would" })).toContainText("straw man");
  await expect(ex.getByTestId("exercise-links").getByRole("link", { name: /Overpayment Risk Score record/ })).toBeVisible();
});
