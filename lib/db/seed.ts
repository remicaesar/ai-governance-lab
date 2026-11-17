/**
 * Reference-data seed for the study database. Inserts missing records and
 * applies newer revisions of reference records nobody edited locally; a
 * locally edited record is never overwritten (the newer version is offered
 * for review instead). See lib/services/reference-data.ts. Then seeds the
 * fictional case packs (lib/services/case-packs.ts). Seeds no learning
 * progress, no quiz attempts and no written work: progress is only ever
 * created by the user's own actions.
 */
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import type { DB } from "./open";
import sourceChecksFile from "@/data/seed/source-checks.json";
import { applyReferenceSeed, loadReferenceSeed, type ReferenceSeed } from "@/lib/services/reference-data";
import { importSourceChecks } from "@/lib/services/source-checks";
import { seedCasePacks } from "@/lib/services/case-packs";

type Db = BetterSQLite3Database<typeof schema>;

/**
 * `checks` is data/seed/source-checks.json: the newest check of each reference
 * source from the agent runs, imported when newer than this database's own
 * checks (never over them).
 */
export function seedReferenceData(db: Db, seed: ReferenceSeed = loadReferenceSeed(), checks: unknown = sourceChecksFile): void {
  db.transaction((tx) => {
    applyReferenceSeed(tx as unknown as DB, seed);
    seedCasePacks(tx as unknown as DB);
    importSourceChecks(tx as unknown as DB, checks);
  });
}
