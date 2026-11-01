/** Applies migrations and inserts missing reference data. Safe to run repeatedly. */
import { openDatabase, resolveDbPath } from "@/lib/db/open";
import * as s from "@/lib/db/schema";

const file = resolveDbPath();
const db = openDatabase(file);
const n = (t: Parameters<typeof db.select>[0] | any) => db.select().from(t).all().length; // eslint-disable-line @typescript-eslint/no-explicit-any
console.log(`database: ${file}`);
console.log(`sources=${n(s.sources)} developments=${n(s.regulatoryDevelopments)} comparison=${n(s.comparisonEntries)} systems=${n(s.aiSystems)} obligations=${n(s.obligations)}`);
