/**
 * Online backup of the study database to backups/aigl-<timestamp>.sqlite, or of
 * one client matter with --matter <slug> to backups/matters/<slug>-<timestamp>.sqlite
 * (both git-ignored). A matter backup reads only that matter's file.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { resolveDbPath, resolveMattersDir } from "@/lib/db/open";
import { MatterStore } from "@/lib/services/matters";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const i = process.argv.indexOf("--matter");

async function main() {
  if (i !== -1) {
    const slug = process.argv[i + 1] ?? "";
    const store = new MatterStore(resolveMattersDir());
    if (!store.exists(slug)) throw new Error(`No matter "${slug}" in ${resolveMattersDir()}.`);
    const dest = path.join(process.cwd(), "backups", "matters", `${slug}-${stamp}.sqlite`);
    await store.backup(slug, dest);
    store.closeAll();
    console.log(`matter backup written: ${path.relative(process.cwd(), dest)}`);
    return;
  }
  const src = resolveDbPath();
  if (!fs.existsSync(src)) throw new Error(`No database at ${src}. Start the app or run npm run db:setup first.`);
  const dir = path.join(process.cwd(), "backups");
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `aigl-${stamp}.sqlite`);
  const db = new Database(src, { readonly: true });
  await db.backup(dest);
  db.close();
  console.log(`backup written: ${path.relative(process.cwd(), dest)} (study database; client matters are separate files — use --matter <slug>)`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
