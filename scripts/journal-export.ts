/**
 * Writes journal.generated.md (into the data directory's reports/ folder, or
 * progress/learning-journal/ while the data still lives in the repository) so
 * that Claude Code can read what was studied, where the learner struggled and
 * what comes next. The file is regenerated on each run; the command prints
 * where it was written.
 */
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "@/lib/db/open";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { journalMarkdown } from "@/lib/services/reports";

const loc = resolveDataLocation();
const db = openDatabase(loc.dbPath);
const out = path.join(loc.reportsDir, "journal.generated.md");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, journalMarkdown(db));
console.log(`wrote ${out}`);
