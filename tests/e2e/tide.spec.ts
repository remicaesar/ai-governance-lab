import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { execFileSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DB_DIR, DB_FILE, resetDb, startServer, stopServer } from "./server";

/**
 * TIDE 1 (EMI-100) through the real pages: the TIDE item in the navigation,
 * the empty state explaining how connecting will work, a git copy of the
 * fictional acme-support-agent fixture connected and scanned in TIDE's own
 * workspace, a second commit (a new model provider, the approval gate
 * removed) rescanned, and the dashboard showing the repository, its latest
 * scan, its open high changes and the recent changes by significance, linking
 * through to the existing comparison view. TIDE's records stay in its own
 * file (tests/.tmp/tide/tide.sqlite): the study workspace has no connection.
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
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-e2e-tide-"));
  root = path.join(base, "acme-tide");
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

test("TIDE: navigation, empty state, connect and scan in TIDE's workspace, dashboard with open high changes and the changes feed", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "TIDE" }).click();
  await expect(page).toHaveURL(/\/tide$/);
  await expect(page.getByRole("heading", { level: 1, name: "TIDE" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No repository connected yet" })).toBeVisible();
  const help = page.getByTestId("tide-connect-help");
  await expect(help).toContainText("GitHub Action");
  await expect(help).toContainText("only the summary");
  await expect(help).toContainText("TIDE never pulls code, and this server makes no outbound requests.");

  // Connect a folder in TIDE's own workspace (the existing repository page, ws=_tide).
  await help.getByRole("link", { name: "connect a folder in TIDE's own workspace" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\?ws=_tide$/);
  await expect(page.getByTestId("workspace-tag")).toContainText("TIDE workspace (your own repositories)");
  await expect(page.getByTestId("github-fetch-help")).toContainText("TIDE never pulls code");
  await page.getByLabel("Absolute path to the repository").fill(root);
  await page.getByLabel("Label").fill("acme-tide");
  await page.getByRole("button", { name: "Connect repository" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Repository connected: acme-tide" })).toBeVisible();
  await page.getByRole("button", { name: "Scan now" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+\?ws=_tide$/, { timeout: 60_000 });

  // One scan: listed, nothing to compare yet.
  await page.goto("/tide");
  const row = page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "acme-tide" });
  await expect(row).toContainText("Completed");
  await expect(row.getByTestId("tide-open-high")).toHaveText("0");
  await expect(page.getByText("No changes yet")).toBeVisible();

  // A second commit, rescanned: a new provider and the approval gate removed are high-significance changes.
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  git("add", "-A");
  git("commit", "-q", "-m", "v2");
  await page.goto("/compliance/repositories?ws=_tide");
  await page.getByRole("button", { name: "Rescan" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+\?ws=_tide$/, { timeout: 60_000 });
  const scan2 = Number(/scans\/(\d+)/.exec(page.url())![1]);

  await page.goto("/tide");
  await expect(row).toContainText(`scan #${scan2}`);
  const openHigh = Number((await row.getByTestId("tide-open-high").locator(".num").innerText()).trim());
  expect(openHigh).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId("tide-totals")).toContainText(`${openHigh} open high`);
  await expect(page.getByTestId("tide-change-bars")).toBeVisible();
  const high = page.getByTestId("tide-feed-high");
  await expect(high.locator('[data-subject="approval-gate:approveRefund"]')).toContainText("Removed");
  await expect(high.locator('[data-subject="mistral"]')).toContainText("Added");

  // Through to the existing comparison view, in TIDE's workspace.
  await high.locator('[data-subject="mistral"]').getByRole("link", { name: /scan #\d+ → #\d+/ }).click();
  await expect(page).toHaveURL(new RegExp(`/compliance/repositories/scans/${scan2}/diff\\?base=\\d+&ws=_tide$`));
  await expect(page.getByTestId("scan-diff")).toContainText("mistral");

  // Other areas are unchanged: the study workspace has no repository, and the Compliance Lab still opens.
  await page.goto("/compliance/repositories");
  await expect(page.getByTestId("workspace-tag")).toContainText("Study workspace");
  await expect(page.getByText("No repository connected in this workspace yet.")).toBeVisible();
  await page.goto("/compliance");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // TIDE's records are in its own file.
  const tide = new Database(path.join(DB_DIR, "tide", "tide.sqlite"), { readonly: true });
  expect(tide.prepare("select label from repo_connections").all()).toEqual([{ label: "acme-tide" }]);
  tide.close();
  const study = new Database(DB_FILE, { readonly: true });
  expect(study.prepare("select count(*) as n from repo_connections").get()).toEqual({ n: 0 });
  study.close();
});
