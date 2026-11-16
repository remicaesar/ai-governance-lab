import { defineConfig } from "@playwright/test";
import { BASE } from "./tests/e2e/server";

/**
 * End-to-end tests run against a production build (`npm run build` first).
 * The spec starts, stops and restarts `next start` itself so that it can
 * verify persistence across a real server restart, using a throwaway
 * database under tests/.tmp/. Uses the locally installed Google Chrome
 * (channel "chrome") so no browser download is needed. The port is 3100, or
 * AIGL_E2E_PORT when set (so parallel checkouts do not collide).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    channel: "chrome",
    headless: true,
    baseURL: BASE,
    acceptDownloads: true,
    trace: "off",
  },
});
