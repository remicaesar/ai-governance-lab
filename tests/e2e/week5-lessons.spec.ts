import { expect, test, type Page } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";
import quizA from "../../data/curriculum/quizzes/w5-l1-quiz.json";
import quizB from "../../data/curriculum/quizzes/w5-l2-quiz.json";
import quizC from "../../data/curriculum/quizzes/w5-l3-quiz.json";

/**
 * Week 5 through the real pages: the week is full content with three lessons
 * and its crosswalk assignment, lessons badge provisions by their own recorded
 * check (Art. 9(1) and Art. 53(1), both verified provision by provision), each lesson's
 * quiz is graded against its answer key, and the Quillmere case carries
 * Exercise 3b. Screenshots go to AIGL_E2E_SHOTS when set.
 */
let server: ChildProcess | undefined;
const SHOTS = process.env.AIGL_E2E_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

test("Week 5 is full content, lists its three lessons and links the crosswalk assignment", async ({ page }) => {
  await page.goto("/academy/weeks/5");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Frameworks and Standards");
  await expect(page.getByText("Full content", { exact: true })).toBeVisible();
  await expect(page.getByTestId("lesson-link-1")).toContainText("NIST AI RMF");
  await expect(page.getByTestId("lesson-link-2")).toBeVisible();
  await expect(page.getByTestId("lesson-link-3")).toBeVisible();
  await expect(page.getByTestId("lesson-link-4")).toHaveCount(0);
  await expect(page.getByText("Framework-to-law crosswalk for the credit scoring case")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the case exercise →" })).toHaveAttribute("href", "/compliance/cases/fintech-credit-scoring#framework-crosswalk-5");
  await shot(page, "week5-page");
});

test("Lesson 5.1 badges Art. 9(1) and Art. 53(1) verified", async ({ page }) => {
  await page.goto("/academy/weeks/5");
  await page.getByTestId("lesson-link-1").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("NIST AI RMF");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 9(1)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 9(1)")).toHaveAttribute("data-scope", "provision");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 53(1)")).toContainText("Verified");
  await expect(page.getByTestId("provision-status-eu-ai-act-2024-1689-Art. 53(1)")).toHaveAttribute("data-scope", "provision");
  await expect(page.getByTestId("provision-row-eu-ai-act-2024-1689-Art. 53(1)")).not.toContainText("Not yet verified");
  await page.locator("#provisions").screenshot(SHOTS ? { path: `${SHOTS}/w5-l1-provisions.png` } : {});
});

for (const [slug, quiz, wrong] of [
  ["w5-l1-nist-ai-rmf", quizA, 0],
  ["w5-l2-standards-conformity", quizB, 2],
  ["w5-l3-ai-risk-assessment", quizC, 9],
] as const) {
  test(`the ${slug} quiz saves an attempt graded from its key (one deliberate error)`, async ({ page }) => {
    await page.goto(`/academy/lessons/${slug}`);
    for (const [i, q] of quiz.questions.entries()) {
      const value = i === wrong ? q.options.find((o) => o.id !== q.correct)!.id : q.correct;
      await page.locator(`input[name="q_${q.id}"][value="${value}"]`).check();
    }
    await page.getByRole("button", { name: "Submit answers" }).click();
    const n = quiz.questions.length;
    await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n - 1}/${n}`);
    await expect(page.getByText(/Not correct — key:/)).toHaveCount(1);
    await shot(page, `${slug}-quiz-result`);
  });
}

test("adversarial: an all-wrong Lesson 5.2 quiz scores 0 and shows the corrected entry-into-force date as a distractor", async ({ page }) => {
  await page.goto("/academy/lessons/w5-l2-standards-conformity");
  await expect(page.getByText("From 1 August 2024, when the AI Act entered into force.")).toBeVisible();
  await expect(page.getByText(/2 August 2024, when the AI Act entered into force/)).toHaveCount(0);
  for (const q of quizB.questions) await page.locator(`input[name="q_${q.id}"][value="${q.options.find((o) => o.id !== q.correct)!.id}"]`).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quizB.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`0/${n}`);
  await expect(page.getByText(/Not correct — key:/)).toHaveCount(n);
});

test("the Quillmere case shows Exercise 3b (stakeholder map and risk assessment) and the crosswalk", async ({ page }) => {
  await page.goto("/compliance/cases/fintech-credit-scoring#risk-assessment-5");
  const ex = page.getByTestId("exercise-risk-assessment-5");
  await expect(ex.getByRole("heading", { level: 2 })).toContainText("Exercise 3b");
  await expect(page.getByTestId("exercise-framework-crosswalk-5").getByRole("heading", { level: 2 })).toContainText("Framework-to-law crosswalk");
  await ex.screenshot(SHOTS ? { path: `${SHOTS}/case-exercise-3b.png` } : {});
});
