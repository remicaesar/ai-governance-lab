import { expect, test, type Page } from "@playwright/test";
import { execFileSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resetDb, startServer, stopServer } from "./server";

/**
 * M11.2 rescan and diff through the real forms (study workspace): scan a git
 * copy of the fictional acme-support-agent fixture, review findings, confirm
 * the candidate into the inventory, then commit a change (a new model
 * provider, the approval gate removed, a line moved), rescan from the
 * connection page and check the carried reviews, the diff grouped by
 * significance, the stale finding in the old scan and the reassessment
 * proposal on the scan and system pages. All names are fictional.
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
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-e2e-rescan-"));
  root = path.join(base, "acme-rescan");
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

test("rescan a changed repository: carried reviews, diff by significance, stale findings and a reassessment proposal", async ({ page }) => {
  // First scan, review and confirm into the inventory.
  await page.goto("/compliance/repositories");
  await page.getByLabel("Absolute path to the repository").fill(root);
  await page.getByLabel("Label").fill("acme-rescan");
  await page.getByLabel("Organisation (optional)").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Connect repository" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Repository connected: acme-rescan" })).toBeVisible();
  await page.getByRole("button", { name: "Scan now" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+/, { timeout: 60_000 });
  const scan1Url = page.url();
  await expect(page.getByTestId("scan-summary")).toContainText(/Commit: [0-9a-f]{40}/);

  for (const [subject, file] of [
    ["anthropic", "src/agent.ts"],
    ["approval-gate:approveRefund", undefined],
    ["action:payment", undefined],
  ] as const) {
    const c = card(page, subject, file);
    await c.getByLabel("Decision").selectOption("confirmed");
    await c.getByRole("button", { name: "Save review" }).click();
    await expect(c.getByRole("status")).toContainText("confirmed");
  }
  await page.goto(scan1Url);
  await page.getByTestId("confirm-candidate-link").click();
  await page.getByLabel(/Business purpose/).fill("Answers customer support tickets (fictional).");
  await page.getByLabel("Jurisdiction(s)").fill("UK");
  await page.getByTestId("confirm-submit").click();
  await expect(page).toHaveURL(/\/compliance\/wizard\?system=\d+/);
  const systemId = Number(/system=(\d+)/.exec(page.url())![1]);

  // Second commit: a new provider, the approval gate removed, a line moved.
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  const refunds = path.join(root, "src", "tools", "refunds.ts");
  fs.writeFileSync(refunds, `// Refunds go straight to the payment provider.\n${fs.readFileSync(refunds, "utf8")}`);
  git("add", "-A");
  git("commit", "-q", "-m", "v2");

  // Rescan from the connection page.
  await page.goto("/compliance/repositories");
  await page.locator('[data-testid^="connection-"]', { hasText: "acme-rescan" }).click();
  await expect(page.getByTestId("scan-history")).toBeVisible();
  await page.getByTestId("rescan").click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+(\?|$)/, { timeout: 60_000 });
  expect(page.url()).not.toBe(scan1Url);
  const scan1 = Number(/scans\/(\d+)/.exec(scan1Url)![1]);

  // The unchanged anthropic finding carries its review; the moved payment line does not.
  const anthropic = card(page, "anthropic", "src/agent.ts");
  await expect(anthropic).toContainText("Confirmed");
  await expect(anthropic).toContainText(`carried from scan #${scan1}`);
  await expect(card(page, "action:payment")).toContainText("Observed (unreviewed)");
  await expect(card(page, "action:payment")).not.toContainText("carried from");

  // Reassessment proposed on the scan page.
  const panel = page.getByTestId("reassessment-panel");
  await expect(panel).toContainText("Reassessment proposed");
  await expect(panel).toContainText("approval-gate:approveRefund");
  await expect(panel).toContainText("mistral");

  // The diff, grouped by significance.
  await page.getByTestId("compare-previous").click();
  await expect(page).toHaveURL(/\/diff(\?|$)/);
  const high = page.getByTestId("diff-high");
  await expect(high.locator('[data-subject="approval-gate:approveRefund"][data-kind="removed"]')).toBeVisible();
  await expect(high.locator('[data-subject="mistral"][data-kind="added"]')).toContainText("New model provider");
  await expect(page.getByTestId("diff-low").locator('[data-subject="action:payment"][data-kind="changed"]')).toContainText("line moved");

  // The removed gate is stale in the old scan's view; its review is kept.
  await page.goto(scan1Url);
  const gate = card(page, "approval-gate:approveRefund");
  await expect(gate).toContainText("Stale — not seen in scan #");
  await expect(gate).toContainText("Confirmed");
  await expect(card(page, "action:payment")).toContainText("Stale — changed in scan #");

  // The system page proposes the reassessment and the screening is flagged; the record itself is untouched.
  await page.goto(`/compliance/systems/${systemId}?tab=classification`);
  await expect(page.getByTestId("reassessment-panel")).toHaveAttribute("data-open", "yes");
  await expect(page.getByTestId("rescreen-flag")).toContainText("governance-significant change");
  await page.goto(`/compliance/systems/${systemId}`);
  await expect(page.getByText(new RegExp(`Repo scan #${scan1} of "acme-rescan"`)).first()).toBeVisible();
});
