import { expect, test } from "@playwright/test";
import { execFileSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { main } from "@/scripts/repo-fetch";
import { DB_DIR, DB_FILE, resetDb, startServer, stopServer } from "./server";

/**
 * M11.4a: `npm run repo:fetch` records a public GitHub repository as a
 * github connection; the app shows its URL, branch, commit and fetch date and
 * scans the cached copy exactly as a local repository. CI cannot reach
 * github.com, so the CLI's entry point is called with its test seam: the
 * clone comes from a local bare repository of the fictional acme fixture
 * (the production command only ever clones the https URL). All names are
 * fictional.
 */
let server: ChildProcess | undefined;
let base: string;
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-e2e-github-"));
  const work = path.join(base, "work");
  fs.cpSync(ACME, work, { recursive: true });
  git(work, "init", "-q", "-b", "main");
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "v1");
  git(base, "clone", "-q", "--bare", work, path.join(base, "remote.git"));
  resetDb();
  // Start once so the database is created and migrated, then fetch with the server running.
  server = await startServer();
});
test.afterAll(async () => {
  await stopServer(server);
  fs.rmSync(base, { recursive: true, force: true });
});

test("fetch a public GitHub repository from the command line, then see it and scan it in the app", async ({ page }) => {
  const lines: string[] = [];
  const code = await main(["https://github.com/acme-fictional/support-agent"], { out: (s) => lines.push(s), err: (s) => lines.push(s) }, {
    env: { AIGL_DATA_DIR: DB_DIR, AIGL_DB_PATH: DB_FILE, AIGL_MATTERS_DIR: path.join(DB_DIR, "matters") },
    transport: { url: `file://${path.join(base, "remote.git")}`, allowProtocols: ["file"] },
    // A stub of the GitHub API: the repository is public, so it is cloned anonymously.
    github: async () => new Response(JSON.stringify({ private: false }), { status: 200 }),
  });
  expect(code, lines.join("\n")).toBe(0);
  const sha = /commit ([0-9a-f]{40})/.exec(lines.join("\n"))![1];

  await page.goto("/compliance/repositories");
  await expect(page.getByTestId("github-fetch-help")).toContainText("npm run repo:fetch -- https://github.com/<owner>/<repo>");
  const card = page.locator('[data-testid^="repo-"]', { hasText: "acme-fictional/support-agent" });
  const source = card.locator('[data-testid^="github-source-"]');
  await expect(source).toContainText("https://github.com/acme-fictional/support-agent");
  await expect(source).toContainText("Branch main");
  await expect(source).toContainText(sha.slice(0, 12));
  await expect(source).toContainText(/fetched \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
  await expect(source).toContainText("npm run repo:fetch -- https://github.com/acme-fictional/support-agent");
  await expect(card.locator(".font-mono").first()).toContainText(path.join("repo-cache", "acme-fictional__support-agent"));

  await card.getByRole("button", { name: "Scan now" }).click();
  await expect(page).toHaveURL(/\/compliance\/repositories\/scans\/\d+/, { timeout: 60_000 });
  await expect(page.getByTestId("scan-summary")).toContainText(`Commit: ${sha}`);
  await expect(page.locator('[data-subject="anthropic"]').first()).toBeVisible();

  // The connection page shows the same source and the refresh command.
  await page.goto("/compliance/repositories");
  await card.locator('[data-testid^="connection-"]').click();
  await expect(page.locator('[data-testid^="github-source-"]')).toContainText("https://github.com/acme-fictional/support-agent");
  await expect(page.getByTestId("scan-history")).toBeVisible();

  // M11.4b: removing a GitHub connection deletes its cached copy in the same step; the scans stay.
  const copy = path.join(DB_DIR, "repo-cache", "acme-fictional__support-agent");
  expect(fs.existsSync(copy)).toBe(true);
  await page.goto("/compliance/repositories");
  await card.getByRole("button", { name: "Remove and delete cached copy" }).click();
  // The action's message renders inside the card, which disappears once the connection is removed; a refusal would keep the card and show it.
  await expect(page.locator('[data-testid^="repo-"]', { hasText: "acme-fictional/support-agent" })).toHaveCount(0);
  expect(fs.existsSync(copy)).toBe(false);
});
