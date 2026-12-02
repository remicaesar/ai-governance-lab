import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import { resolveDataLocation } from "./data-dir";
import * as schema from "./schema";
import { seedReferenceData } from "./seed";
import { syncTiedDeadlines } from "@/lib/services/deadlines";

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

/** TIDE's own workspace file (<data>/tide/tide.sqlite; docs/TIDE.md). */
export function resolveTideDbPath(): string {
  return resolveDataLocation().tideDbPath;
}

export function migrationsFolder(): string {
  return path.join(process.cwd(), "drizzle");
}

/**
 * Opens (creating if necessary) a SQLite database, applies pending
 * migrations and inserts any missing reference data. Reference data is
 * insert-if-absent: records the user has edited are never overwritten.
 * Obligation deadlines tied to a key date are then moved to the key date's
 * current date (lib/services/deadlines.ts). Pass ":memory:" for tests.
 */
export function openDatabase(file: string, opts: { seed?: boolean } = {}): DB {
  if (file !== ":memory:") fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  const db = drizzle(sqlite, { schema });
  migrateDatabase(db);
  if (opts.seed !== false) seedReferenceData(db);
  syncTiedDeadlines(db);
  return db;
}

/**
 * Applies pending migrations with foreign-key enforcement off, then checks
 * every foreign key and turns enforcement on. The migrator runs all pending
 * migrations in one transaction, where `PRAGMA foreign_keys` is a no-op, so a
 * migration that rebuilds a table (DROP + RENAME) would otherwise fire the
 * ON DELETE actions of every table referencing it and lose those rows.
 */
export function migrateDatabase(db: DB, folder = migrationsFolder()): void {
  const sqlite = db.$client;
  sqlite.pragma("foreign_keys = OFF");
  try {
    migrate(db, { migrationsFolder: folder });
    const broken = sqlite.pragma("foreign_key_check") as unknown[];
    if (broken.length) throw new Error(`Migration left ${broken.length} broken foreign-key reference(s): ${JSON.stringify(broken.slice(0, 5))}`);
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
}
