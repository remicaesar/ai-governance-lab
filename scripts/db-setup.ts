/** Applies migrations to the study database, to TIDE's file (when it exists) and to every client-matter file, and inserts missing reference data into the study database only. Safe to run repeatedly. */
import fs from "node:fs";
import { openDatabase, resolveDbPath, resolveMattersDir, resolveTideDbPath } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { MatterStore } from "@/lib/services/matters";

const file = resolveDbPath();
const db = openDatabase(file);
const n = (t: Parameters<typeof db.select>[0] | any) => db.select().from(t).all().length; // eslint-disable-line @typescript-eslint/no-explicit-any
console.log(`database: ${file}`);
console.log(`sources=${n(s.sources)} developments=${n(s.regulatoryDevelopments)} comparison=${n(s.comparisonEntries)} systems=${n(s.aiSystems)} obligations=${n(s.obligations)}`);
const store = new MatterStore(resolveMattersDir());
const migrated = store.migrateAll();
store.closeAll();
console.log(`matters migrated (${resolveMattersDir()}): ${migrated.length ? migrated.join(", ") : "none"}`);
const tideFile = resolveTideDbPath();
if (fs.existsSync(tideFile)) {
  openDatabase(tideFile, { seed: false }).$client.close();
  console.log(`TIDE workspace migrated: ${tideFile}`);
} else {
  console.log(`TIDE workspace: none yet (created at ${tideFile} on first use)`);
}
