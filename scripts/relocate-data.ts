/**
 * npm run data:relocate
 *
 * Copies the study database, TIDE's file and every client-matter file out of the
 * repository folder (data/local/) into the app-data directory. Online backup,
 * then PRAGMA integrity_check on every copy, then a summary and a
 * RELOCATED.txt marker beside the originals so the app switches to the copy.
 * It never deletes or changes the originals and never overwrites anything at
 * the destination. AIGL_* settings are read from the shell and from the
 * checkout's .env files, as the app reads them. Run it yourself, ideally
 * with the server stopped so that no write lands after the copy.
 */
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { relocateData } from "@/lib/services/relocate";

function refuse(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  loadEnvConfig(process.cwd());
  const loc = resolveDataLocation();
  if (loc.source !== "repository") {
    if (loc.usingRepositoryData) {
      refuse(
        `The app uses ${displayPath(loc.dbPath)} because ${loc.source} points at it, so relocating would not switch the app. ` +
          `Remove ${loc.source} from your shell and .env.local, then run this command again. Nothing was copied.`,
      );
    }
    console.log(`Nothing to relocate: the app uses ${displayPath(loc.dbPath)} (chosen by ${loc.source}), not the repository folder.`);
    return;
  }
  if (process.env.AIGL_MATTERS_DIR) {
    refuse(
      `AIGL_MATTERS_DIR is set, so the app would keep using ${displayPath(loc.mattersDir)} after relocation. ` +
        `Remove AIGL_MATTERS_DIR from your shell and .env.local, then run this command again. Nothing was copied.`,
    );
  }
  const to = loc.appDataDir;
  console.log(`Copying ${displayPath(loc.dbPath)} and the matters in ${displayPath(loc.mattersDir)} to ${displayPath(to)} …`);
  const r = await relocateData({ fromDbPath: loc.dbPath, fromMattersDir: loc.mattersDir, toDir: to });

  for (const c of r.copied) {
    const label = c.kind === "study" ? "study database" : c.kind === "tide" ? "TIDE workspace" : `matter ${c.slug}`;
    const extra = `${c.kind === "matter" ? `, ${c.workingFiles} working file(s)` : ""}${c.cachedRepos ? `, ${c.cachedRepos} cached GitHub repositor${c.cachedRepos === 1 ? "y" : "ies"} (repo-cache/)` : ""}`;
    console.log(`  ${c.integrity === "ok" ? "ok  " : "FAIL"} ${label}: ${displayPath(c.to)} (${(c.bytes / 1024).toFixed(0)} KB${extra}; integrity_check: ${c.integrity})`);
  }
  if (r.skipped.length) console.log(`  left alone (not matter folders): ${r.skipped.join(", ")}`);
  console.log("The originals were not changed or deleted. Earlier backups in backups/ were not copied.");
  if (!r.ok || !r.marker) {
    console.error("At least one copy failed its integrity check. The app keeps using the repository folder; investigate before retrying.");
    process.exit(1);
  }
  console.log(`Wrote ${displayPath(r.marker)}: restart the app and it will use ${displayPath(to)}.`);
  console.log(`Once you have checked the copy, you may delete ${displayPath(path.dirname(loc.dbPath))} yourself; this command never does.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
