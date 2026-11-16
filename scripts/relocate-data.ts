/**
 * npm run data:relocate [-- --to <dir>]
 *
 * Copies the study database and every client-matter file out of the
 * repository folder (data/local/) into the app-data directory, or into
 * <dir>. Online backup, then PRAGMA integrity_check on every copy, then a
 * summary. It never deletes or changes the originals and never overwrites
 * anything at the destination. Run it yourself, ideally with the server
 * stopped so that no write lands after the copy.
 */
import path from "node:path";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { relocateData } from "@/lib/services/relocate";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const loc = resolveDataLocation();
  if (!loc.usingRepositoryData) {
    console.log(`Nothing to relocate: the app uses ${displayPath(loc.dbPath)} (chosen by ${loc.source}), not the repository folder.`);
    return;
  }
  const to = path.resolve(arg("--to") ?? loc.appDataDir);
  const toIsDefault = to === path.resolve(loc.appDataDir);
  console.log(`Copying ${displayPath(loc.dbPath)} and the matters in ${displayPath(loc.mattersDir)} to ${displayPath(to)} …`);
  const r = await relocateData({ fromDbPath: loc.dbPath, fromMattersDir: loc.mattersDir, toDir: to, writeMarker: toIsDefault });

  for (const c of r.copied) {
    const label = c.kind === "study" ? "study database" : `matter ${c.slug}`;
    const extra = c.kind === "matter" ? `, ${c.workingFiles} working file(s)` : "";
    console.log(`  ${c.integrity === "ok" ? "ok  " : "FAIL"} ${label}: ${displayPath(c.to)} (${(c.bytes / 1024).toFixed(0)} KB${extra}; integrity_check: ${c.integrity})`);
  }
  if (r.skipped.length) console.log(`  left alone (not matter folders): ${r.skipped.join(", ")}`);
  console.log("The originals were not changed or deleted. Earlier backups in backups/ were not copied.");
  if (!r.ok) {
    console.error("At least one copy failed its integrity check. The app keeps using the repository folder; investigate before retrying.");
    process.exit(1);
  }
  if (r.marker) {
    console.log(`Wrote ${displayPath(r.marker)}: restart the app and it will use ${displayPath(to)}.`);
  } else {
    console.log(`To use the copy, set AIGL_DATA_DIR=${to} in your shell (the npm scripts read it from there) and in .env.local (the app reads it from there), then restart the app.`);
  }
  console.log(`Once you have checked the copy, you may delete ${displayPath(path.dirname(loc.dbPath))} yourself; this command never does.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
