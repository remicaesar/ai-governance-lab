/**
 * Writes progress/learning-journal/journal.generated.md from the database so
 * that Claude Code can read what was studied, where the learner struggled and
 * what comes next. The file is regenerated on each run and git-ignored.
 */
import fs from "node:fs";
import path from "node:path";
import { openDatabase, resolveDbPath } from "@/lib/db/open";
import { journalMarkdown } from "@/lib/services/reports";

const db = openDatabase(resolveDbPath());
const out = path.join(process.cwd(), "progress", "learning-journal", "journal.generated.md");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, journalMarkdown(db));
console.log(`wrote ${path.relative(process.cwd(), out)}`);
