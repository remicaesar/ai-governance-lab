import { expect, test, type Page } from "@playwright/test";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Trustworthy source records, through the real forms: provision-level checks
 * with history, an obligation's basis following the provision it cites, a
 * source downgrade lowering that basis, metadata edits with history, and the
 * sub-jurisdiction filter. Every name entered here is fictional test text.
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

async function recordVerification(page: Page, f: { scope: "source" | "provisions"; status: string; provisions?: string; note: string; by: string }) {
  await page.getByLabel("Applies to").selectOption(f.scope);
  await page.getByLabel("Status", { exact: true }).selectOption(f.status);
  await page.getByLabel("Provisions checked").fill(f.provisions ?? "");
  await page.getByLabel("What was checked").fill(f.note);
  await page.getByLabel("Verified by").fill(f.by);
  await page.getByRole("button", { name: "Record verification" }).click();
}

async function addObligation(page: Page, provision: string, text: string) {
  await page.goto("/compliance/systems/1?tab=obligations");
  // The page also holds an edit form per obligation with the same labels.
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add obligation" }) });
  await form.getByLabel("Legal source").selectOption("eu-gdpr-2016-679");
  await form.getByLabel("Provision").fill(provision);
  await form.getByLabel("Actor").fill("controller");
  await form.getByLabel("Obligation", { exact: true }).fill(text);
  await form.getByLabel("Basis verification").selectOption("VERIFIED");
  await form.getByRole("button", { name: "Add obligation" }).click();
}

test("library filters by sub-jurisdiction", async ({ page }) => {
  await page.goto("/library");
  await page.getByLabel("Sub-jurisdiction").selectOption("US-CO");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/sub=US-CO/);
  const rows = page.getByTestId("library-table").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Colorado SB24-205" })).toContainText("Colorado (US-CO)");
  await expect(rows.filter({ hasText: "Colorado SB26-189" })).toContainText("Colorado (US-CO)");
});

test("a provision check is recorded with history and lets an obligation on that provision keep a verified basis", async ({ page }) => {
  await page.goto("/library/eu-gdpr-2016-679");
  const checks = page.getByTestId("provision-checks");
  await expect(checks.getByRole("row", { name: /Art\. 22\(1\)/ })).toContainText("Verified");
  await expect(checks.getByRole("row", { name: /Art\. 35\(1\)/ })).toContainText("Verified");
  // Art. 6 has no provision check on the record yet.
  await expect(checks.getByRole("row", { name: /Art\. 6 / })).toHaveCount(0);

  await addObligation(page, "Art. 6(1)", "E2E-ART6 identify a lawful basis (before the check)");
  await expect(page.getByRole("status").filter({ hasText: "Obligation added" })).toContainText("basis recorded as UNVERIFIED, not VERIFIED: Art. 6(1) is not recorded as verified on this source.");

  await page.goto("/library/eu-gdpr-2016-679");
  await recordVerification(page, { scope: "provisions", status: "VERIFIED", provisions: "Art. 6", note: "E2E fictional check: read Art. 6 in the OJ text.", by: "E2E Reviewer" });
  await expect(page.getByRole("status").filter({ hasText: "Provision check" })).toContainText("Provisions recorded as verified: Art. 6.");
  await page.reload();
  await expect(page.getByTestId("provision-checks").getByRole("row", { name: /Art\. 6 / })).toContainText("E2E Reviewer");
  await expect(page.getByTestId("verification-history").locator("li").first()).toContainText("provisions only");

  await addObligation(page, "Art. 6(1)", "E2E-ART6 identify a lawful basis (after the check)");
  await expect(page.getByRole("status").filter({ hasText: "Obligation added" })).toHaveText("Obligation added (basis recorded as VERIFIED).");
});

test("downgrading the source lowers the basis shown for its obligations", async ({ page }) => {
  await page.goto("/library/eu-gdpr-2016-679");
  await recordVerification(page, { scope: "source", status: "REQUIRES_UPDATE", note: "E2E fictional: amendment reported, re-read needed.", by: "E2E Reviewer" });
  await expect(page.getByRole("status").filter({ hasText: "Record status" })).toContainText("Record status set to Requires update");
  await page.goto("/compliance/systems/1?tab=obligations");
  const row = page.getByRole("row", { name: /E2E-ART6 identify a lawful basis \(after the check\)/ });
  await expect(row).toContainText("Requires update");
  await expect(row).toContainText("recorded as VERIFIED");
  await page.goto("/compliance/systems/1?tab=gaps");
  await expect(page.getByText(/legal basis is marked as requiring update/).first()).toBeVisible();
});

test("metadata edits are recorded in the record history and leave the status alone", async ({ page }) => {
  await page.goto("/library/us-colorado-sb24-205");
  await page.getByText("Edit metadata").click();
  await page.getByLabel("Legal status").fill("E2E fictional edit: status under review");
  await page.getByRole("button", { name: "Save metadata" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toContainText("Saved 1 change(s): legalStatus. Verification status unchanged.");
  await page.reload();
  await expect(page.getByTestId("record-history")).toContainText("Metadata edited");
  await expect(page.getByTestId("record-history")).toContainText("E2E fictional edit: status under review");
  await page.goto("/library/updates");
  await expect(page.getByTestId("no-reference-updates")).toBeVisible();
});
