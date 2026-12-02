import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import type { ChildProcess } from "node:child_process";
import quiz from "../../data/curriculum/quizzes/w1-l1-quiz.json";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Section 15 "first user journey", end to end, against a production server,
 * then a server restart to prove persistence.
 */
let server: ChildProcess | undefined;
const MEMO = "Statement 1 is incorrect: gradient boosting infers from input how to generate outputs (AI Act Art. 3(1)). E2E-MEMO-MARKER.";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});

test.afterAll(async () => {
  await stopServer(server);
});

async function answerQuiz(page: Page, wrongFirst: boolean) {
  for (const [i, q] of quiz.questions.entries()) {
    const value = i === 0 && wrongFirst ? q.options.find((o) => o.id !== q.correct)!.id : q.correct;
    await page.locator(`input[name="q_${q.id}"][value="${value}"]`).check();
  }
}

test("first user journey (steps 1–15)", async ({ page }) => {
  // 1–2. Dashboard with the eight-week roadmap.
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  for (let w = 1; w <= 8; w++) await expect(page.getByTestId(`week-card-${w}`)).toBeVisible();
  await expect(page.getByTestId("week-progress-1")).toHaveText("0/3 lessons completed");

  // 3. Select Week 1.
  await page.getByTestId("week-card-1").click();
  await expect(page.getByRole("heading", { name: /Week 1:/ })).toBeVisible();

  // 4. Open a lesson.
  await page.getByTestId("lesson-link-1").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Anatomy of an AI system");

  // 5. Read the content and its sources.
  await expect(page.getByText("Model versus system")).toBeVisible();
  await expect(page.locator("#provisions")).toContainText("Art. 3(1)");
  const firstReading = page.getByRole("checkbox", { name: /Mark reading as done/ }).first();
  await firstReading.check();
  await expect(page.getByText("Saving…")).toHaveCount(0);

  // 6–7. Complete the quiz and save the result (one deliberate error).
  await answerQuiz(page, true);
  await page.getByRole("button", { name: "Submit answers" }).click();
  const n = quiz.questions.length;
  await expect(page.getByRole("status").filter({ hasText: "Saved attempt" })).toContainText(`${n - 1}/${n}`);
  await expect(page.getByText(/Not correct — key:/)).toHaveCount(1);
  await page.getByTestId("lesson-complete-button").click();
  await expect(page.getByText(/^Completed \d{4}-/)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("attempt-history")).toContainText(`${n - 1}/${n}`);

  // 8. Open the fictional fintech case study.
  await page.getByRole("link", { name: "Compliance Lab" }).first().click();
  await page.getByRole("link", { name: "Case studies" }).click();
  await expect(page).toHaveURL(/\/compliance\/cases$/);
  await page.getByTestId("case-fintech-credit-scoring").getByRole("link", { name: /Quillmere Credit/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quillmere Credit");
  await expect(page.getByText("Fictional example").first()).toBeVisible();

  // 9–10. Issue-spotting exercise: write and save a written answer.
  const exercise1 = page.getByTestId("exercise-issue-spotting-1");
  await exercise1.getByLabel("Your issue-spotting memo").fill(MEMO);
  await exercise1.getByRole("button", { name: "Save answer" }).click();
  await expect(exercise1.getByRole("status").filter({ hasText: /Saved \(record #\d+/ })).toBeVisible();

  // 11. Review the relevant source references.
  const sources = exercise1.getByTestId("case-sources").locator("li");
  await expect(sources).toHaveCount(7);
  await expect(exercise1.getByTestId("case-sources")).toContainText("Verified");
  await exercise1.getByTestId("case-sources").getByRole("link", { name: /Case C-634\/21/ }).click();
  await expect(page.getByRole("heading", { name: "Verification record" })).toBeVisible();
  // The note appears in the verification record and again in its history entry.
  await expect(page.getByText(/Operative part, case number/).first()).toBeVisible();
  await expect(page.getByTestId("verification-history")).toContainText("Operative part, case number");
  await page.goBack();

  // 12. Mark the session complete.
  await page.getByTestId("start-session").click();
  await page.getByLabel("What I studied (saved to the journal)").fill("Lesson 1 and the fintech issue-spotting memo");
  await page.getByLabel("Where I struggled").fill("Whether middle-band review is meaningful human involvement");
  await page.getByTestId("complete-session").click();
  await expect(page.getByTestId("last-completed-session")).toContainText("Case study: Quillmere Credit");

  // 13–14. Return to the dashboard and see updated progress.
  await page.getByRole("link", { name: "Dashboard" }).first().click();
  await expect(page.getByTestId("week-progress-1")).toHaveText("1/3 lessons completed");
  await expect(page.getByTestId("recent-attempts")).toContainText(`${n - 1}/${n}`);
  await expect(page.getByText("Exercise 1 — Initial regulatory issue-spotting")).toBeVisible();
  await expect(page.getByTestId("competency-table")).toContainText("%");

  // 15. Export the written work to Markdown.
  await page.getByText("Exercise 1 — Initial regulatory issue-spotting").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-md").click()]);
  const file = await download.path();
  const md = fs.readFileSync(file!, "utf8");
  expect(md).toContain("# Exercise 1 — Initial regulatory issue-spotting");
  expect(md).toContain("E2E-MEMO-MARKER");
  expect(md).toContain("## Source references");
  expect(download.suggestedFilename()).toMatch(/\.md$/);
});

test("the journey persists after an application restart", async ({ page }) => {
  await stopServer(server);
  server = await startServer();
  await page.goto("/dashboard");
  const n = quiz.questions.length;
  await expect(page.getByTestId("week-progress-1")).toHaveText("1/3 lessons completed");
  await expect(page.getByTestId("recent-attempts")).toContainText(`${n - 1}/${n}`);
  await page.goto("/compliance/case-study");
  await expect(page.getByLabel("Your issue-spotting memo")).toHaveValue(MEMO);
  await page.goto("/academy/journal");
  await expect(page.getByText("Lesson 1 and the fintech issue-spotting memo")).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByTestId("history")).toContainText("Lesson completed");
});

test("core routes respond without errors", async ({ page }) => {
  const routes = ["/", "/dashboard", "/academy", "/academy/weeks/1", "/academy/weeks/8", "/academy/journal", "/library", "/library?sub=US-CO", "/library/eu-ai-act-2024-1689", "/library/new", "/library/updates", "/compliance", "/compliance/case-study", "/compliance/cases", "/compliance/cases/fintech-credit-scoring", "/compliance/cases/employment-screening", "/compliance/cases/agentic-payments-assistant", "/compliance/cases/public-benefits-eligibility", "/compliance/wizard", "/compliance/systems/1", "/compliance/systems/1?tab=classification", "/compliance/systems/1?tab=impact", "/compliance/systems/1?tab=obligations", "/compliance/systems/1?tab=controls", "/compliance/systems/1?tab=gaps", "/compliance/systems/1?tab=report", "/compliance/systems/new", "/compliance/orgs/1", "/compliance/reports", "/compliance/reports?product=impact-assessment&subject=1", "/compliance/reports?product=engagement-report&subject=1", "/matters", "/matters/new", "/policy", "/policy/matrix", "/policy/timeline", "/policy/discovery", "/research", "/progress", "/artifacts", "/tools/ai-act-explorer", "/tools/ai-act-explorer?art=27", "/portfolio", "/settings", "/tide"];
  for (const r of routes) {
    const res = await page.goto(r);
    expect(res?.status(), r).toBe(200);
    await expect(page.locator("h1").first(), r).toBeVisible();
  }
  const missing = await page.goto("/library/does-not-exist");
  expect((await page.goto("/compliance/cases/no-such-case"))?.status()).toBe(404);
  expect(missing?.status()).toBe(404);
  expect((await page.goto("/compliance/orgs/999"))?.status()).toBe(404);
});

test("wizard screening saves and shows an indication, not a classification", async ({ page }) => {
  await page.goto("/compliance/wizard?system=1");
  await page.getByRole("button", { name: /Review and save/ }).click();
  await page.getByRole("button", { name: "Save screening" }).click();
  await expect(page).toHaveURL(/tab=classification/);
  await expect(page.getByText(/Screening indication only/)).toBeVisible();
  await expect(page.getByText(/Outstanding factual questions \(\d+\)/)).toBeVisible();
});

test("pages fit a 390px phone viewport without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of ["/dashboard", "/academy/lessons/w1-l2-failure-modes", "/compliance/case-study", "/compliance/cases", "/compliance/cases/agentic-payments-assistant", "/library/eu-ai-act-2024-1689", "/library/updates", "/research", "/settings", "/matters", "/matters/new", "/compliance", "/compliance/systems/1?tab=inventory", "/compliance/orgs/1", "/tide"]) {
    await page.goto(r);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, r).toBeLessThanOrEqual(0);
  }
});
