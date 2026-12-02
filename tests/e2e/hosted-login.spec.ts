import { expect, request, test } from "@playwright/test";
import { execFileSync, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { hashPassword } from "../../lib/hosted/password";
import { BASE, DB_DIR, resetDb, startHostedServer, stopServer } from "./server";

/**
 * Hosted demo mode (docs/DEPLOY_RAILWAY.md), end to end against a production
 * build started by scripts/start-hosted.sh: the login gate on pages, server
 * actions and API routes, login → dashboard, the demo banner, the seeded demo
 * matter, and logout. The password and secret are throwaway test values.
 */
let server: ChildProcess | undefined;
const PASSWORD = "e2e demo password, not a real one";
const SECRET = "e2e-session-secret-0123456789-abcdefghijklmnopqrstuvwxyz";
const DATA = path.join(DB_DIR, "hosted");

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  resetDb();
  fs.mkdirSync(DATA, { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, AIGL_DATA_DIR: DATA };
  delete env.AIGL_DB_PATH;
  delete env.AIGL_MATTERS_DIR;
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "tsx"), ["scripts/demo-seed.ts"], { env, stdio: "ignore" });
  const hash = await hashPassword(PASSWORD, { cost: 1024 });
  server = await startHostedServer({ AIGL_HOSTED: "1", AIGL_DEMO_PASSWORD_HASH: hash, AIGL_SESSION_SECRET: SECRET, AIGL_DATA_DIR: DATA });
});

test.afterAll(async () => {
  await stopServer(server);
});

test("the hosted start command refuses to start without the password hash and session secret", () => {
  const r = spawnSync("sh", [path.join(process.cwd(), "scripts", "start-hosted.sh")], { env: { PATH: process.env.PATH, NODE_ENV: "production", AIGL_HOSTED: "1", AIGL_DATA_DIR: DATA, PORT: "1" }, encoding: "utf8" });
  expect(r.status).not.toBe(0);
  expect(r.stderr).toMatch(/AIGL_DEMO_PASSWORD_HASH/);
  expect(r.stderr).toMatch(/AIGL_SESSION_SECRET/);
});

test("without a session, pages go to the login and server actions and API routes are refused", async ({ page, request }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  await expect(page.getByTestId("demo-banner")).toContainText("Demo — do not enter client data");
  await expect(page.getByLabel("Password")).toBeVisible();
  // No navigation or workspace details before login.
  await expect(page.getByRole("navigation")).toHaveCount(0);

  const action = await request.post("/matters", { headers: { "next-action": "0123456789abcdef0123456789abcdef01234567" }, data: "[]", maxRedirects: 0 });
  expect(action.status()).toBe(401);
  const api = await request.get("/api/export/backup", { maxRedirects: 0 });
  expect(api.status()).toBe(401);
  const health = await request.get("/api/health");
  expect(await health.json()).toEqual({ ok: true });
});

test("login → dashboard with the demo banner and the demo matter, then logout", async ({ page, context }) => {
  await page.goto("/dashboard");
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "password" })).toHaveText("That password is not right.");

  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByTestId("demo-banner")).toContainText("Demo — do not enter client data");

  const session = (await context.cookies()).find((c) => c.name === "aigl_session");
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });

  await page.goto("/matters");
  await expect(page.getByText("Demo — Acme Support Agent (fictional)").first()).toBeVisible();

  // TIDE sits behind the same login, with the demo banner.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "TIDE" }).click();
  await expect(page).toHaveURL(/\/tide$/);
  await expect(page.getByRole("heading", { level: 1, name: "TIDE" })).toBeVisible();
  await expect(page.getByTestId("demo-banner")).toContainText("Demo — do not enter client data");
  await expect(page.getByTestId("tide-connect-help")).toContainText("only folders on the data volume");

  // Hosted, the header button leads to TIDE's own connect form, never to the local-folder form;
  // the local-folder form says that a GitHub repository is tracked through TIDE, with a link.
  const headerAction = page.getByTestId("tide-header-action");
  await expect(headerAction).toHaveText("Connect a repository");
  await expect(headerAction).toHaveAttribute("href", "/tide#connect-repository");
  await expect(page.locator("#connect-repository").getByTestId("tide-connect")).toBeVisible();
  await page.goto("/compliance/repositories");
  const note = page.getByTestId("hosted-github-note");
  await expect(note).toContainText("Tracking a GitHub repository (owner/repo) is done through TIDE → Connect a repository");
  await note.getByRole("link", { name: "connect it in TIDE" }).click();
  await expect(page).toHaveURL(/\/tide#connect-repository$/);
  await expect(page.getByTestId("tide-connect").getByLabel("GitHub repository (owner/repo)")).toBeVisible();

  // Connecting a repository after login; its Action, which has no session, reaches the intake by key alone.
  await page.getByTestId("tide-connect").getByLabel("GitHub repository (owner/repo)").fill("owner/hosted-e2e");
  await page.getByRole("button", { name: "Connect and issue a key" }).click();
  const key = await page.getByTestId("tide-key").inputValue();
  const action = await request.newContext({ baseURL: BASE });
  const summary = {
    schema: "aigl-tide-intake/1",
    repository: "owner/hosted-e2e",
    checkRun: { event: "pull_request", pullRequest: { number: 5, title: "Hosted", author: "owner", url: "https://github.com/owner/hosted-e2e/pull/5", baseRef: "main", headRef: "h", state: "open" }, headSha: "c".repeat(40), baseSha: "d".repeat(40), exitCode: 0, counts: { added: 0, removed: 0, changed: 0, unchanged: 3, high: 0, medium: 0, low: 0 }, ranAt: "2026-12-02T12:00:00.000Z" },
  };
  const anonymous = await action.post("/api/tide/intake", { data: summary, maxRedirects: 0 });
  expect(anonymous.status()).toBe(401);
  expect(await anonymous.json()).toEqual({ ok: false, error: expect.any(String) });
  expect((await action.post("/api/tide/intake", { data: summary, headers: { Authorization: `Bearer ${key}` } })).status()).toBe(200);
  // Everything else still needs the login.
  expect((await action.get("/tide", { maxRedirects: 0 })).status()).toBe(307);
  await action.dispose();
  await page.reload();
  await expect(page.getByTestId("tide-repos").getByRole("row").filter({ hasText: "owner/hosted-e2e" })).toContainText("PR #5");

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).find((c) => c.name === "aigl_session")).toBeUndefined();
  await page.goto("/library");
  await expect(page).toHaveURL(/\/login\?next=%2Flibrary$/);
  await page.goto("/tide");
  await expect(page).toHaveURL(/\/login\?next=%2Ftide$/);
});
