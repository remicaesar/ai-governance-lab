import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quizA from "../../data/curriculum/quizzes/w8-l1-quiz.json";

/**
 * Week 8 through the real pages: the week lists its three capstone lessons,
 * lesson (a) renders the newly verified Art. 112 rows and a flagged row with
 * their own badges, its quiz is graded against the answer key, and the
 * Quillmere case shows the capstone proposal exercise with its marking guide.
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

test("Week 8 lists its three lessons as full content", async ({ page }) => {
  await page.goto("/academy/weeks/8");
  await expect(page.getByText("Full content").first()).toBeVisible();
  await expect(page.getByTestId("lesson-link-1")).toContainText("Research methods for AI law and policy");
  await expect(page.getByTestId("lesson-link-2")).toContainText("From question to literature map");
  await expect(page.getByTestId("lesson-link-3")).toContainText("From draft to defence");
});

test("lesson (a) badges Art. 112 by its own check and the competition-law row as unverified, and its quiz saves a graded attempt", async ({ page }) => {
  await page.goto("/academy/lessons/w8-l1-research-methods");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Research methods for AI law and policy");
  const provisions = page.locator("#provisions");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 112(4)", exact: true }) })).toContainText("SMEs");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 112(1)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 112(3)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-tr-law-4054-Art. 4")).toContainText("Unverified");
  // One deliberate error: the score is computed from the answer key, not trusted from the page.
  for (const [i, q] of quizA.questions.entries()) {
    const value = i === 0 ? q.options.find((o) => o.id !== q.correct)!.id : q.correct;
    await page.locator(`input[name="q_${q.id}"][value="${value}"]`).check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quizA.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n - 1}/${n}`);
});

test("the Quillmere case shows Exercise 6, the capstone proposal, with its marking guide", async ({ page }) => {
  await page.goto("/compliance/cases/fintech-credit-scoring#capstone-proposal-8");
  const ex = page.getByTestId("exercise-capstone-proposal-8");
  await expect(ex.getByRole("heading", { level: 2 })).toHaveText("Exercise 6 — Capstone gate 1: research question and proposal");
  await expect(ex.getByRole("row").filter({ hasText: "Feasibility and sources plan" })).toContainText("eu-tfeu-competition");
});
