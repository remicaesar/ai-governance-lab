import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "@/lib/db/open";

export function memoryDb() {
  return openDatabase(":memory:");
}

/** A file-backed database in a fresh temp directory (to test persistence across reopen). */
export function tempDbFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-test-"));
  return { file: path.join(dir, "test.sqlite"), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
