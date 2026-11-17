import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "@/lib/db/open";
import type { SourceRow } from "@/lib/services/library";
import type { SourceMetadataInput } from "@/lib/validation/sources";

export function memoryDb() {
  return openDatabase(":memory:");
}

/** A stored source row as metadata-edit input (the row's enum columns are plain strings in the database type). */
export function metadataOf(row: SourceRow, over: Partial<SourceMetadataInput> = {}): SourceMetadataInput {
  return { ...(row as unknown as SourceMetadataInput), ...over };
}

/** A file-backed database in a fresh temp directory (to test persistence across reopen). */
export function tempDbFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-test-"));
  return { file: path.join(dir, "test.sqlite"), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
