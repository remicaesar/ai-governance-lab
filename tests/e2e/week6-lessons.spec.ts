import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quizD from "../../data/curriculum/quizzes/w6-l4-quiz.json";

/**
 * Week 6 through the real pages: the week lists its four lessons, lesson (d)
 * renders verified and flagged provisions rows with their own badges, its quiz
 * is graded against the answer key, and the Quillmere case shows the new
 * vendor-addendum exercise with its marking guide.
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

test("Week 6 lists its four lessons as full content", async ({ page }) => {
  await page.goto("/academy/weeks/6");
  await expect(page.getByText("Full content").first()).toBeVisible();
  await expect(page.getByTestId("lesson-link-1")).toContainText("From provision to control");
  await expect(page.getByTestId("lesson-link-2")).toContainText("Data, testing and release");
  await expect(page.getByTestId("lesson-link-3")).toContainText("Buying AI");
  await expect(page.getByTestId("lesson-link-4")).toContainText("Running AI in production");
});

test("lesson (d) badges the serious-incident provisions by their own checks, and its quiz saves a graded attempt", async ({ page }) => {
  await page.goto("/academy/lessons/w6-l4-production-incidents");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Running AI in production");
  const provisions = page.locator("#provisions");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 3(49)", exact: true }) })).toContainText("serious incident");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 3(49)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 73(2)")).toContainText("Verified");
  // The replaced paragraph shows its own check; Art. 78, verified since 2026-12-10, shows Verified.
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 72(3)")).toContainText("Requires update");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 78")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-gdpr-2016-679-Art. 33(1)")).toContainText("Verified");
  // One deliberate error: the score is computed from the answer key, not trusted from the page.
  for (const [i, q] of quizD.questions.entries()) {
    const value = i === 0 ? q.options.find((o) => o.id !== q.correct)!.id : q.correct;
    await page.locator(`input[name="q_${q.id}"][value="${value}"]`).check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quizD.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n - 1}/${n}`);
});

test("the Quillmere case shows Exercise 4b on the vendor addendum with its marking guide, and the scenario carries the addendum", async ({ page }) => {
  await page.goto("/compliance/cases/fintech-credit-scoring#vendor-addendum-4b");
  const ex = page.getByTestId("exercise-vendor-addendum-4b");
  await expect(ex.getByRole("heading", { level: 2 })).toHaveText("Exercise 4b — Vendor AI addendum: issues list and redlines for the transaction categoriser");
  await expect(ex.getByRole("row").filter({ hasText: "AI Act terms (clauses 5 and 14)" })).toContainText("Art. 25(4)");
  await expect(page.getByText("Tallyfold is not a provider of a high-risk AI system").first()).toBeVisible();
});
