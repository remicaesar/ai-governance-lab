import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ dir: "" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tide/checker-path", () => ({
  CHECKER_FILE_NAME: "aigl-tide-check.mjs",
  checkerPath: () => path.join(state.dir, "startup-checker.mjs"),
}));

import { register } from "@/instrumentation";
import { getTideDb } from "@/lib/db";
import { storedCheckerBuild } from "@/lib/tide/checker";

beforeEach(() => {
  state.dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-tide-startup-"));
  vi.stubEnv("AIGL_DATA_DIR", state.dir);
  vi.stubEnv("AIGL_DB_PATH", path.join(state.dir, "aigl.sqlite"));
  vi.stubEnv("AIGL_MATTERS_DIR", path.join(state.dir, "matters"));
});

afterEach(() => {
  const g = globalThis as unknown as { __aiglDb?: { $client: { close(): void } }; __aiglTide?: { $client: { close(): void } } };
  g.__aiglDb?.$client.close();
  g.__aiglTide?.$client.close();
  delete g.__aiglDb;
  delete g.__aiglTide;
  vi.unstubAllEnvs();
  fs.rmSync(state.dir, { recursive: true, force: true });
});

it("archives each deployment at Node.js startup before any checker download", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
  const file = path.join(state.dir, "startup-checker.mjs");
  const oldBytes = Buffer.from("// first deployment\n");
  const newBytes = Buffer.from("// second deployment with new bytes\n");
  const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  fs.writeFileSync(file, oldBytes);
  await register();
  expect(storedCheckerBuild(getTideDb(), hash(oldBytes))?.bytes).toEqual(oldBytes);
  fs.writeFileSync(file, newBytes);
  await register();
  expect(storedCheckerBuild(getTideDb(), hash(newBytes))?.bytes).toEqual(newBytes);
  expect(storedCheckerBuild(getTideDb(), hash(oldBytes))?.bytes).toEqual(oldBytes);
});

it("skips opening the TIDE database during next build", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  fs.writeFileSync(path.join(state.dir, "startup-checker.mjs"), Buffer.from("// build phase bundle\n"));
  await register();
  expect(fs.existsSync(path.join(state.dir, "tide", "tide.sqlite"))).toBe(false);
});

it("skips opening the TIDE database when no checker bundle exists", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-development-server");
  await register();
  expect(fs.existsSync(path.join(state.dir, "tide", "tide.sqlite"))).toBe(false);
});
