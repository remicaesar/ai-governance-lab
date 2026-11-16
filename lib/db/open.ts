import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import { resolveDataLocation } from "./data-dir";
import * as schema from "./schema";
import { seedReferenceData } from "./seed";

export type DB = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

export { resolveDataLocation, displayPath, type DataLocation } from "./data-dir";

/** The study database file (see lib/db/data-dir.ts for the resolution order). */
export function resolveDbPath(): string {
  return resolveDataLocation().dbPath;
}

/**
 * Directory holding one sub-directory per client matter (each with its own
 * matter.sqlite). Defaults to a "matters" folder next to the study database,
 * so a test or alternative study database never touches the real matters.
 */
export function resolveMattersDir(): string {
  return resolveDataLocation().mattersDir;
}

export function migrationsFolder(): string {
  return path.join(process.cwd(), "drizzle");
}

/**
 * Opens (creating if necessary) a SQLite database, applies pending
 * migrations and inserts any missing reference data. Reference data is
 * insert-if-absent: records the user has edited are never overwritten.
 * Pass ":memory:" for tests.
 */
export function openDatabase(file: string, opts: { seed?: boolean } = {}): DB {
  if (file !== ":memory:") fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: migrationsFolder() });
  if (opts.seed !== false) seedReferenceData(db);
  return db;
}
