import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quizA from "../../data/curriculum/quizzes/w7-l1-quiz.json";

/**
 * Week 7 through the real pages: the week lists its four lessons, lesson (a)
 * renders verified, replaced and held-back provisions rows with their own
 * badges, its quiz is graded against the answer key, and the Quillmere case
 * shows the simulation exercise with its marking guide and the injects.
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

test("Week 7 lists its four lessons as full content", async ({ page }) => {
  await page.goto("/academy/weeks/7");
  await expect(page.getByText("Full content").first()).toBeVisible();
  await expect(page.getByTestId("lesson-link-1")).toContainText("FRIA and DPIA as one process");
  await expect(page.getByTestId("lesson-link-2")).toContainText("Auditing AI");
  await expect(page.getByTestId("lesson-link-3")).toContainText("A week of governance at Quillmere");
  await expect(page.getByTestId("lesson-link-4")).toContainText("Checkpoint");
});

test("lesson (a) badges the FRIA and DPIA provisions by their own checks, and its quiz saves a graded attempt", async ({ page }) => {
  await page.goto("/academy/lessons/w7-l1-fria-dpia");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("FRIA and DPIA as one process");
  const provisions = page.locator("#provisions");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 27(3)", exact: true }) })).toContainText("notifies the results");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 27(1)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-omnibus-2026-1744-Art. 1(13)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-gdpr-2016-679-Art. 36(1)")).toContainText("Verified");
  // The replaced paragraph shows its own check, and the paragraph held back shows Unverified.
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 27(4)")).toContainText("Requires update");
  await expect(page.getByTestId("provision-status-eu-gdpr-2016-679-Art. 35(4)")).toContainText("Unverified");
  // One deliberate error: the score is computed from the answer key, not trusted from the page.
  for (const [i, q] of quizA.questions.entries()) {
    const value = i === 0 ? q.options.find((o) => o.id !== q.correct)!.id : q.correct;
    await page.locator(`input[name="q_${q.id}"][value="${value}"]`).check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quizA.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n - 1}/${n}`);
});

test("the Quillmere case shows Exercise 6 with its marking guide, and the scenario carries the five injects", async ({ page }) => {
  await page.goto("/compliance/cases/fintech-credit-scoring#simulation-log-7");
  const ex = page.getByTestId("exercise-simulation-log-7");
  await expect(ex.getByRole("heading", { level: 2 })).toHaveText("Exercise 6 — A week of governance: the simulation decision log");
  await expect(ex.getByRole("row").filter({ hasText: "Timeliness and clocks" })).toContainText("Art. 73(2)");
  await expect(page.getByText("Inject 5: Friday 19 May, 10:00, a letter from the authority").first()).toBeVisible();
});
