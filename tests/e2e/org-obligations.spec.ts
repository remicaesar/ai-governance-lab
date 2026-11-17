import { expect, test } from "@playwright/test";
import fs from "node:fs";
import type { ChildProcess } from "node:child_process";
import { resetDb, startServer, stopServer } from "./server";

/**
 * Organisation-level obligations and many-to-many controls, in the study
 * workspace's fictional Quillmere case, against a production server: record a
 * duty once on the organisation page, address it and a system obligation with
 * one organisation-level control, see both read-only on the system, in its
 * grouped gap analysis and in its report, and once in the engagement report.
 */
let server: ChildProcess | undefined;
const OBLIGATION = "E2E-ORG-OBLIGATION follow the organisation's AI acceptable-use policy";
const RATIONALE = "E2E-ORG-RATIONALE applies to every system the organisation operates";
const CONTROL = "E2E-ORG-CONTROL annual policy attestation by every team";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
});

test("record a duty once for the organisation and address it with one control across obligations", async ({ page }) => {
  await page.goto("/compliance");
  await page.getByRole("link", { name: "Quillmere Credit B.V. (fictional)" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quillmere Credit B.V. (fictional)");
  // The seeded case records AI literacy (Art. 4) once for the organisation.
  await expect(page.getByTestId("org-obligations-table")).toContainText("AI Act Art. 4");

  // Add an organisation-level obligation, marked voluntary.
  // The seeded obligation's edit form is on the page too, so address the add form itself.
  const addOb = page.locator("form", { has: page.getByRole("button", { name: "Add obligation" }) });
  await addOb.getByLabel("Provision").fill("Policy s. 1");
  await addOb.getByLabel("Actor").fill("deployer");
  await addOb.getByLabel("Obligation", { exact: true }).fill(OBLIGATION);
  await addOb.getByLabel("Rationale").fill(RATIONALE);
  await addOb.getByLabel(/Voluntary commitment/).check();
  await addOb.getByRole("button", { name: "Add obligation" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Obligation added" })).toBeVisible();
  await expect(page.getByTestId("org-obligations-table")).toContainText(OBLIGATION);
  await expect(page.getByTestId("org-obligations-table")).toContainText("voluntary");

  // One organisation-level control addressing the new duty and one of the system's own obligations.
  const add = page.locator("form", { has: page.getByRole("button", { name: "Add control" }) });
  await add.getByLabel("Description").fill(CONTROL);
  await add.getByRole("checkbox", { name: "Policy s. 1 (organisation-level)" }).check();
  await add.getByRole("checkbox", { name: "Art. 86(1) (QPD Engine (fictional))" }).check();
  await add.getByLabel("Status").selectOption("implemented");
  await add.getByLabel("Testing method").fill("Sample of attestations");
  await add.getByLabel("Evidence").fill("Attestation register 2026");
  await add.getByRole("button", { name: "Add control" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Control added, addressing 2 obligation(s)." })).toBeVisible();
  await expect(page.getByTestId("org-coverage")).toContainText("Policy s. 1");

  // The system lists the duty and the control read-only, and its gap analysis counts the control.
  await page.getByTestId("org-systems").getByRole("link", { name: "QPD Engine (fictional)" }).click();
  await page.getByRole("link", { name: /Obligations matrix/ }).click();
  const inherited = page.getByTestId("inherited-obligations-table");
  await expect(inherited).toContainText(OBLIGATION);
  await expect(inherited.getByRole("button", { name: "Update" })).toHaveCount(0);
  await expect(page.getByTestId("obligations-table")).not.toContainText(OBLIGATION);

  await page.getByRole("link", { name: /^Controls/ }).click();
  await expect(page.getByText(CONTROL)).toBeVisible();
  await expect(page.getByText(/Obligations addressed: Art\. 86\(1\); Policy s\. 1 \(organisation-level\)/)).toBeVisible();

  await page.getByRole("link", { name: /^Gap analysis/ }).click();
  const substantive = page.getByTestId("substantive-findings");
  await expect(substantive).toBeVisible();
  await expect(page.getByTestId("hygiene-findings")).toBeVisible();
  // Art. 86(1) is now covered by an operating control with evidence: no "no control" finding for it.
  await expect(substantive.locator("div.card", { hasText: "Art. 86(1)" })).not.toContainText("no control");

  await page.getByRole("link", { name: "Report", exact: true }).click();
  const preview = page.getByTestId("report-preview");
  await expect(preview).toContainText("Policy s. 1 (deployer) — organisation-level");
  await expect(preview).toContainText(RATIONALE);
  await expect(preview).toContainText("Annex — Record hygiene");

  // The engagement report prints the duty's record once, under cross-cutting obligations.
  await page.goto("/compliance");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("engagement-md-1").click()]);
  const md = fs.readFileSync((await dl.path())!, "utf8");
  expect(md.split(RATIONALE).length - 1).toBe(1);
  const section3 = md.slice(md.indexOf("3. Cross-cutting obligations"), md.indexOf("4. Consolidated open questions"));
  expect(section3).toContain(OBLIGATION);
  expect(section3).toContain(CONTROL);
});
