import { expect, test, type Page } from "@playwright/test";
import { execFileSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resetDb, startServer, stopServer } from "./server";

/**
 * M11.3 through the real forms (study workspace): scan a git copy of the
 * fictional acme-support-agent fixture, confirm findings and the candidate,
 * record the confirmed approval gate as evidence for a new control, see it
 * labelled technical presence only in the evidence register and the gap
 * analysis, then reject the finding and see the item flagged for re-check
 * (and kept). All names are fictional.
 */
let server: ChildProcess | undefined;
let base: string;
let root: string;
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd: root,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-e2e-evidence-"));
  root = path.join(base, "acme-evidence");
  fs.cpSync(ACME, root, { recursive: true });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "v1");
  resetDb();
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
  fs.rmSync(base, { recursive: true, force: true });
});

const card = (page: Page, subject: string, file?: string) => page.locator(`[data-subject="${subject}"]${file ? `[data-file="${file}"]` : ""}`).first();

test("record a confirmed approval gate as technical evidence for a control, then reject it and see the item flagged for re-check", async ({ page }) => {
  await page.goto("/compliance/repositories");
  await page.getByLabel("Absolute path to the repository").fill(root);
  await page.getByLabel("Label").fill("acme-evidence");
  await page.getByLabel("Organisation (optional)").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Connect repository" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Repository connected: acme-evidence" })).toBeVisible();
  await page.getByRole("button", { name: "Scan now" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+/, { timeout: 60_000 });
  const scanUrl = page.url();

  // An unconfirmed oversight finding cannot be recorded yet.
  const gate = card(page, "approval-gate:approveRefund");
  await expect(gate).toContainText("Confirm this finding to record it as technical evidence");

  for (const [subject, file] of [
    ["anthropic", "src/agent.ts"],
    ["approval-gate:approveRefund", undefined],
  ] as const) {
    const c = card(page, subject, file);
    await c.getByLabel("Decision").selectOption("confirmed");
    await c.getByRole("button", { name: "Save review" }).click();
    await expect(c.getByRole("status")).toContainText("confirmed");
  }
  await page.goto(scanUrl);
  await expect(card(page, "approval-gate:approveRefund")).toContainText("Confirm the candidate into the inventory");
  await page.getByTestId("confirm-candidate-link").click();
  await page.getByLabel(/Business purpose/).fill("Answers customer support tickets (fictional).");
  await page.getByLabel("Jurisdiction(s)").fill("UK");
  await page.getByTestId("confirm-submit").click();
  await expect(page).toHaveURL(/\/compliance\/wizard\?system=\d+/);
  const systemId = Number(/system=(\d+)/.exec(page.url())![1]);

  // Record the confirmed gate as evidence for a new, implemented control.
  await page.goto(scanUrl);
  await card(page, "approval-gate:approveRefund").getByRole("link", { name: /Record as evidence for a control/ }).click();
  await expect(page).toHaveURL(/\/evidence\?finding=\d+/);
  await expect(page.getByTestId("evidence-location")).toHaveText(/^repo:\d+@[0-9a-f]{40}:src\/oversight\/approval\.ts#L\d+-L\d+$/);
  await expect(page.getByTestId("evidence-source")).toHaveText(/^acme-evidence @ [0-9a-f]{12}$/);
  await page.getByTestId("record-evidence-submit").click();
  await expect(page.getByRole("status")).toContainText("Pick a control or describe a new one");
  await page.getByLabel("New control description").fill("A person approves every refund before it is issued");
  await page.getByLabel("New control status").selectOption("implemented");
  await page.getByTestId("record-evidence-submit").click();

  // The evidence register: technical presence only, with its provenance and the caveat.
  await expect(page).toHaveURL(new RegExp(`/compliance/systems/${systemId}\\?tab=evidence`));
  const table = page.getByTestId("evidence-table");
  await expect(table).toContainText("Technical observation: approval-gate:approveRefund");
  await expect(table).toContainText("Technical presence only");
  await expect(table).toContainText("operational effectiveness and legal sufficiency not established");
  await expect(table).toContainText("A person approves every refund before it is issued");
  await expect(table.locator('[data-testid^="evidence-recheck-"]')).toHaveCount(0);
  await expect(table.locator('[data-testid^="evidence-source-"]')).toHaveText(/^acme-evidence @ [0-9a-f]{12}$/);

  // The gap analysis labels it technical-only.
  await page.goto(`/compliance/systems/${systemId}?tab=gaps`);
  await expect(page.getByTestId("substantive-findings")).toContainText("technical presence only (repository scan)");

  // The scan page links the finding to the evidence it was recorded as.
  await page.goto(scanUrl);
  await expect(card(page, "approval-gate:approveRefund")).toContainText("Recorded as evidence on");

  // Reject the finding: the item is flagged for re-check, not deleted.
  const g = card(page, "approval-gate:approveRefund");
  await g.getByLabel("Decision").selectOption("rejected");
  await g.getByLabel("Reason / note").fill("Dead code: never called (fictional review).");
  await g.getByRole("button", { name: "Save review" }).click();
  await expect(g.getByRole("status")).toContainText("rejected");

  await page.goto(`/compliance/systems/${systemId}?tab=evidence`);
  await expect(page.getByTestId("evidence-table")).toContainText("Technical observation: approval-gate:approveRefund");
  await expect(page.getByTestId("evidence-table").locator('[data-testid^="evidence-recheck-"]')).toContainText(/Re-check: backing finding F\d+ now rejected/);
  await page.goto(`/compliance/systems/${systemId}?tab=gaps`);
  await expect(page.getByTestId("substantive-findings")).toContainText(/Re-check evidence for control "A person approves every refund before it is issued" — E1 ".*": backing finding F\d+ now rejected/);
});
