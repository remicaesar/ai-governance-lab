/**
 * Writes data/seed/source-checks.json: the newest check of each reference
 * (seed) source in the study database, so that the "last checked" dates of
 * an agent's refresh run reach every installation on its next start (they
 * are imported only when newer than the local checks).
 *   npm run sources:export-checks
 * Run it in the database the refresh ran in (AIGL_DATA_DIR); commit the file.
 */
import fs from "node:fs";
import path from "node:path";
import { openDatabase, resolveDataLocation } from "@/lib/db/open";
import { exportSourceChecks } from "@/lib/services/source-checks";

const loc = resolveDataLocation();
const db = openDatabase(loc.dbPath);
const data = exportSourceChecks(db);
const out = path.join(process.cwd(), "data", "seed", "source-checks.json");
fs.writeFileSync(out, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log(`database: ${loc.dbPath}`);
console.log(`wrote ${data.checks.length} check(s) to ${path.relative(process.cwd(), out)}`);
db.$client.close();
