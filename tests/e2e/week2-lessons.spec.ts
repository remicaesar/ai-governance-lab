import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quiz from "../../data/curriculum/quizzes/w2-l1-quiz.json";
import quizC from "../../data/curriculum/quizzes/w2-l3-quiz.json";

/**
 * Week 2 lessons through the real pages: they are listed on the Week 2 page,
 * a lesson renders its provisions table, the lesson (a) and (c) quizzes are
 * graded against their answer keys, and the Quillmere classification exercise
 * that lesson (c) points to is on the case page with its wizard links.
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
  // Legislation is badged provision by provision. The replaced Art. 25(2) is cited on the consolidated text, never on the AI Act record's original.
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 25(1)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-consolidated-Art. 25(2)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 25(2)")).toHaveCount(0);
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 3(23)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 3(23)")).toHaveAttribute("data-scope", "provision");
});

test("Week 1 lessons badge legislation by provision and keep the record badge for judgments", async ({ page }) => {
  await page.goto("/academy/lessons/w1-l2-failure-modes");
  await expect(page.getByTestId("provision-status-eu-gdpr-2016-679-Art. 22")).toContainText("Unverified");
  const judgment = page.getByTestId("provision-status-cjeu-c-203-22-Operative part 1");
  await expect(judgment).toContainText("Verified");
  await expect(judgment).toHaveAttribute("data-scope", "record");
  await page.goto("/academy/lessons/w1-l1-ai-system-anatomy");
  // Its reading names Art. 3(11), a VERIFIED check since 2026-12-10.
  await expect(page.getByTestId("reading-status-eu-ai-act-2024-1689")).toContainText("Verified");
  await expect(page.getByTestId("reading-status-eu-ai-act-2024-1689")).toHaveAttribute("data-scope", "provision");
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

test("Week 2 lists lesson (c), which renders its Art. 6(3) row, and its quiz saves a graded attempt", async ({ page }) => {
  await page.goto("/academy/weeks/2");
  await expect(page.getByText("Full content").first()).toBeVisible();
  await expect(page.getByTestId("lesson-link-3")).toContainText("Risk classification");
  await page.getByTestId("lesson-link-3").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Risk classification");
  const provisions = page.locator("#provisions");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 6(3)", exact: true }) })).toContainText("never where it profiles");
  await expect(provisions.getByRole("row").filter({ has: page.getByRole("link", { name: "Art. 1(42)", exact: true }) })).toContainText("Annex VIII");
  for (const q of quizC.questions) await page.locator(`input[name="q_${q.id}"][value="${q.correct}"]`).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quizC.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n}/${n}`);
});

test("the Quillmere case shows Exercise 2a with a wizard link for each system and its rubric", async ({ page }) => {
  await page.goto("/compliance/cases/fintech-credit-scoring#wizard-classification-2a");
  const ex = page.getByTestId("exercise-wizard-classification-2a");
  await expect(ex.getByRole("heading", { level: 2 })).toHaveText("Exercise 2a — Classify the three systems with the wizard");
  for (const name of ["Screen QPD Engine in the wizard", "Screen QFS Fraud Screen in the wizard", "Screen Quillmere Help Assistant in the wizard"]) {
    await expect(ex.getByTestId("exercise-links").getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  await expect(ex.getByRole("row").filter({ hasText: "QFS Fraud Screen: outcome and basis" })).toContainText("detecting financial fraud");
  await ex.getByTestId("exercise-links").getByRole("link", { name: /Screen QPD Engine/ }).click();
  await expect(page).toHaveURL(/\/compliance\/wizard\?system=\d+&ws=study$/);
});
