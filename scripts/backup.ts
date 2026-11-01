/** Online backup of the SQLite database to backups/aigl-<timestamp>.sqlite (git-ignored). */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { resolveDbPath } from "@/lib/db/open";

const src = resolveDbPath();
if (!fs.existsSync(src)) {
  console.error(`No database at ${src}. Start the app or run npm run db:setup first.`);
  process.exit(1);
}
const dir = path.join(process.cwd(), "backups");
fs.mkdirSync(dir, { recursive: true });
const dest = path.join(dir, `aigl-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
const db = new Database(src, { readonly: true });
db.backup(dest)
  .then(() => {
    console.log(`backup written: ${path.relative(process.cwd(), dest)}`);
    db.close();
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
