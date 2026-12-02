/**
 * Online backup of the study database to <backups>/aigl-<timestamp>.sqlite, or
 * of one client matter with --matter <slug> to
 * <backups>/matters/<slug>-<timestamp>.sqlite. <backups> is the data
 * directory's backups/ folder (see lib/db/data-dir.ts; backups/ in the
 * repository while the data still lives there, git-ignored). A matter backup
 * reads only that matter's file. --tide backs up TIDE's own file
 * (<data>/tide/tide.sqlite) to <backups>/tide-<timestamp>.sqlite.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { MatterStore } from "@/lib/services/matters";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const i = process.argv.indexOf("--matter");

async function onlineBackup(src: string, dest: string) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const db = new Database(src, { readonly: true });
  await db.backup(dest);
  db.close();
}

async function main() {
  const loc = resolveDataLocation();
  if (process.argv.includes("--tide")) {
    if (!fs.existsSync(loc.tideDbPath)) throw new Error(`No TIDE workspace at ${loc.tideDbPath} yet; nothing to back up.`);
    const dest = path.join(loc.backupsDir, `tide-${stamp}.sqlite`);
    await onlineBackup(loc.tideDbPath, dest);
    console.log(`TIDE backup written: ${displayPath(dest)}`);
    return;
  }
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
  const dest = path.join(loc.backupsDir, `aigl-${stamp}.sqlite`);
  await onlineBackup(src, dest);
  console.log(`backup written: ${displayPath(dest)} (study database; client matters and TIDE are separate files — use --matter <slug> or --tide)`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
