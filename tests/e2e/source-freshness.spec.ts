import { expect, test } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Source freshness through the real pages and forms: shipped checks reach a
 * new database, the "needs attention" filter, a manual check clearing a
 * manual source's reminder, a manual "changed" finding raising a review
 * item, and resolving it from the review queue. The status never changes.
 * Every name entered here is fictional test text.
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

test("checks shipped in data/seed/source-checks.json show as 'last checked' in a new database", async ({ page }) => {
  await page.goto("/library");
  await expect(page.getByTestId("last-checked-eu-ai-act-2024-1689")).toContainText(/checked \d{4}-\d{2}-\d{2}/);
  await page.goto("/library/eu-ai-act-2024-1689");
  await expect(page.getByTestId("last-checked")).toContainText("carried in from reference data");
  await expect(page.getByTestId("source-checks")).toContainText("reference data");
  await page.goto("/dashboard");
  await expect(page.getByTestId("source-freshness-card")).toContainText("library records need attention");
});

test("the watch list (M13) shows as pending developments, never as events that happened", async ({ page }) => {
  await page.goto("/policy");
  const row = page.getByTestId("developments-table").getByRole("row", { name: /post-market monitoring plan/ });
  await expect(row).toContainText("Watch list: expected");
  await expect(row).toContainText("Pending: Art. 72(3)");
  await expect(row).toContainText("Unverified");
  await page.goto("/policy/timeline");
  const item = page.getByTestId("timeline").locator('li[data-pending="true"]', { hasText: "post-market monitoring plan" });
  await expect(item).toContainText("watch list: expected or next re-check, not an event");
  await expect(item).not.toContainText("(scheduled)");
});

test("the needs-attention filter lists a manual source that has never been checked", async ({ page }) => {
  await page.goto("/library");
  await page.getByLabel("Attention").selectOption("1");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/attention=1/);
  const row = page.getByTestId("library-table").getByRole("row", { name: /National Artificial Intelligence Strategy of Türkiye/ });
  await expect(row).toContainText("Manual check due");
});

test("a manual check clears the reminder and leaves the status alone", async ({ page }) => {
  await page.goto("/library/tr-national-ai-strategy");
  await expect(page.getByTestId("source-warnings")).toContainText("Manual check due");
  await page.getByLabel("What you found").selectOption("unchanged");
  await page.getByLabel("What you looked at").fill("E2E fictional: opened the strategy page, no new version listed.");
  await page.getByLabel("Checked by").fill("E2E Reviewer");
  await page.getByRole("button", { name: "Record manual check" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Manual check recorded" })).toHaveText("Manual check recorded (unchanged). Verification status unchanged.");
  await page.reload();
  await expect(page.getByTestId("source-checks")).toContainText("E2E Reviewer (manual)");
  await expect(page.getByText("Manual check due")).toHaveCount(0);
  await expect(page.locator('[title="Verification status: Unverified"]').first()).toBeVisible();
});

test("a manual 'changed' finding raises a review item that is resolved with a reason from the queue", async ({ page }) => {
  await page.goto("/library/uk-ico-ai-data-protection");
  await page.getByLabel("What you found").selectOption("changed");
  await page.getByLabel("What you looked at").fill("E2E fictional: the guidance shows a new version banner.");
  await page.getByLabel("Checked by").fill("E2E Reviewer");
  await page.getByRole("button", { name: "Record manual check" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Manual check recorded" })).toContainText("A review item was opened.");

  await page.goto("/library/review");
  const item = page.getByTestId("review-items").first().locator("li").filter({ hasText: "new version banner" });
  await expect(item).toContainText("Content changed");
  await item.getByLabel("Reason for resolving").fill("E2E fictional: read the new version; nothing relied on changed.");
  await item.getByLabel("Resolved by").fill("E2E Reviewer");
  await item.getByRole("button", { name: "Resolve" }).click();
  // The resolved item leaves the open list (and its form) and appears under "Recently resolved".
  await expect(page.getByRole("heading", { name: /Open \(0\)/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Open \(0\)/ })).toBeVisible();
  await expect(page.getByText("Resolution: E2E fictional: read the new version; nothing relied on changed.")).toBeVisible();
});
