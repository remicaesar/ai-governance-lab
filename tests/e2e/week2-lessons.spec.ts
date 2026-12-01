import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quiz from "../../data/curriculum/quizzes/w2-l1-quiz.json";

/**
 * Week 2 lessons (a) and (b) through the real pages: they are listed on the
 * Week 2 page, a lesson renders its provisions table, and the lesson (a) quiz
 * is graded against its answer key.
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

test("Week 2 lists both lessons, and lesson (b) renders its provisions table", async ({ page }) => {
  await page.goto("/academy/weeks/2");
  await expect(page.getByTestId("lesson-link-1")).toContainText("architecture, scope and territorial reach");
  await expect(page.getByTestId("lesson-link-2")).toContainText("Roles and value chains");

  await page.getByTestId("lesson-link-2").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Roles and value chains");
  const provisions = page.locator("#provisions");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 25(1)", exact: true }) })).toContainText("three circumstances");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 1(12)", exact: true }) })).toContainText("Replaces Art. 25(2)");
});

test("the Week 2 lesson (a) quiz saves a graded attempt", async ({ page }) => {
  await page.goto("/academy/lessons/w2-l1-ai-act-architecture-scope");
  await expect(page.getByText("Interpretation, counsel to re-check")).toBeVisible();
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
