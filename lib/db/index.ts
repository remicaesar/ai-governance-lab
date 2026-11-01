import "server-only";
import { openDatabase, resolveDbPath, type DB } from "./open";

export type { DB } from "./open";

const globalForDb = globalThis as unknown as { __aiglDb?: DB };

/**
 * The application's database handle. Opened lazily on first use; migrations
 * and the reference-data seed run once per process. Cached on globalThis so
 * that development hot reloads do not open a new connection each time.
 */
export function getDb(): DB {
  if (!globalForDb.__aiglDb) {
    globalForDb.__aiglDb = openDatabase(resolveDbPath());
  }
  return globalForDb.__aiglDb;
}
