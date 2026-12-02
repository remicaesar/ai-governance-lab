import "server-only";
import { openDatabase, resolveDbPath, resolveTideDbPath, type DB } from "./open";

export type { DB } from "./open";

const globalForDb = globalThis as unknown as { __aiglDb?: DB; __aiglTide?: DB };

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

/**
 * TIDE's workspace file (<data>/tide/tide.sqlite): the owner's own
 * repositories, apart from the study database and every client matter.
 * Created and migrated on first use; never seeded.
 */
export function getTideDb(): DB {
  if (!globalForDb.__aiglTide) {
    globalForDb.__aiglTide = openDatabase(resolveTideDbPath(), { seed: false });
  }
  return globalForDb.__aiglTide;
}
