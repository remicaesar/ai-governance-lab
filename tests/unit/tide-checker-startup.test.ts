import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { withTempData } from "./actions/harness";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tide/checker-path", () => ({
  CHECKER_FILE_NAME: "aigl-tide-check.mjs",
  checkerPath: () => path.join(temp.dir(), "startup-checker.mjs"),
}));

import { register } from "@/instrumentation";
import { getTideDb } from "@/lib/db";
import { storedCheckerBuild } from "@/lib/tide/checker";

const temp = withTempData();
afterEach(() => vi.unstubAllEnvs());

it("archives each deployment at Node.js startup before any checker download", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  const file = path.join(temp.dir(), "startup-checker.mjs");
  const oldBytes = Buffer.from("// first deployment\n");
  const newBytes = Buffer.from("// later deployment\n");
  const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  fs.writeFileSync(file, oldBytes);
  await register();
  expect(storedCheckerBuild(getTideDb(), hash(oldBytes))?.bytes).toEqual(oldBytes);
  fs.writeFileSync(file, newBytes);
  await register();
  expect(storedCheckerBuild(getTideDb(), hash(newBytes))?.bytes).toEqual(newBytes);
  expect(storedCheckerBuild(getTideDb(), hash(oldBytes))?.bytes).toEqual(oldBytes);
});
