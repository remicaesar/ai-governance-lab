/**
 * Online backup of the study database to <backups>/aigl-<timestamp>.sqlite, or
 * of one client matter with --matter <slug> to
 * <backups>/matters/<slug>-<timestamp>.sqlite. <backups> is the data
 * directory's backups/ folder (see lib/db/data-dir.ts; backups/ in the
 * repository while the data still lives there, git-ignored). A matter backup
 * reads only that matter's file.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { MatterStore } from "@/lib/services/matters";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const i = process.argv.indexOf("--matter");

async function main() {
  const loc = resolveDataLocation();
  if (i !== -1) {
    const slug = process.argv[i + 1] ?? "";
    const store = new MatterStore(loc.mattersDir);
    if (!store.exists(slug)) throw new Error(`No matter "${slug}" in ${loc.mattersDir}.`);
    const dest = path.join(loc.backupsDir, "matters", `${slug}-${stamp}.sqlite`);
    await store.backup(slug, dest);
    store.closeAll();
    console.log(`matter backup written: ${displayPath(dest)}`);
    return;
  }
  const src = loc.dbPath;
  if (!fs.existsSync(src)) throw new Error(`No database at ${src}. Start the app or run npm run db:setup first.`);
  fs.mkdirSync(loc.backupsDir, { recursive: true });
  const dest = path.join(loc.backupsDir, `aigl-${stamp}.sqlite`);
  const db = new Database(src, { readonly: true });
  await db.backup(dest);
  db.close();
  console.log(`backup written: ${displayPath(dest)} (study database; client matters are separate files — use --matter <slug>)`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
