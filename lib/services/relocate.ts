/**
 * Copies the study database, TIDE's file (tide/tide.sqlite, when it exists) and
 * every client-matter file to a new data directory (normally the app-data
 * directory, see lib/db/data-dir.ts),
 * together with each matter's files/ folder and the repo-cache/ folder of
 * cached GitHub repositories beside the study database and each matter file
 * (github connections store their path relative to that folder, so they
 * resolve to the copy).
 *
 * Non-destructive by construction:
 *   - a database that was closed cleanly (no -wal file beside it) is copied
 *     byte for byte without opening it; one that is open or was not closed
 *     cleanly (a -wal file exists) is opened read-only and copied with
 *     SQLite's online backup, so committed writes still in the WAL are
 *     included and a running server is not disturbed. Either way the original
 *     files are not modified (a read-only open touches only the existing
 *     -wal/-shm sidecars, never the database file);
 *   - nothing is ever deleted, and nothing at the destination is overwritten:
 *     if any target file already exists the run stops before copying anything;
 *   - every copy is checked with PRAGMA integrity_check.
 *
 * The only file written beside the originals is a RELOCATED.txt marker,
 * written once every copy has passed its check; it tells the app to stop
 * using the repository copy.
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { DB_FILE_NAME, RELOCATED_MARKER, TIDE_DB_FILE_NAME, TIDE_DIR_NAME } from "@/lib/db/data-dir";
import { MATTER_SLUG_RE, RESERVED_SLUGS } from "@/lib/services/matters";

export type RelocatedFile = {
  kind: "study" | "tide" | "matter";
  slug: string | null;
  from: string;
  to: string;
  bytes: number;
  integrity: string;
  /** Files copied from the matter's files/ folder (0 for the study database). */
  workingFiles: number;
  /** Cached GitHub repositories copied from the repo-cache/ folder beside the database. */
  cachedRepos: number;
};

export type RelocateResult = {
  toDir: string;
  copied: RelocatedFile[];
  /** Directories under the matters folder that are not matters and were left alone. */
  skipped: string[];
  /** The marker written beside the originals, or null when a copy failed its check. */
  marker: string | null;
  ok: boolean;
};

export type RelocateInput = {
  fromDbPath: string;
  fromMattersDir: string;
  toDir: string;
  now?: Date;
};

/** Opens the copy read-write so that closing it removes the -wal/-shm files the check creates. */
function integrity(file: string): string {
  const db = new Database(file, { fileMustExist: true });
  try {
    const rows = db.pragma("integrity_check") as { integrity_check: string }[];
    return rows.map((r) => r.integrity_check).join("; ");
  } finally {
    db.close();
  }
}

async function copyDatabase(from: string, to: string): Promise<void> {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (!fs.existsSync(`${from}-wal`)) {
    // Closed cleanly: the file alone is the whole database. Copying it
    // without opening it leaves no -wal/-shm files beside the original.
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
    return;
  }
  const src = new Database(from, { readonly: true, fileMustExist: true });
  try {
    await src.backup(to);
  } finally {
    src.close();
  }
}

function countFiles(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;
}

function listMatters(mattersDir: string): { slugs: string[]; skipped: string[] } {
  if (!fs.existsSync(mattersDir)) return { slugs: [], skipped: [] };
  const slugs: string[] = [];
  const skipped: string[] = [];
  for (const e of fs.readdirSync(mattersDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const ok = MATTER_SLUG_RE.test(e.name) && !RESERVED_SLUGS.has(e.name) && fs.existsSync(path.join(mattersDir, e.name, "matter.sqlite"));
    (ok ? slugs : skipped).push(e.name);
  }
  return { slugs: slugs.sort(), skipped: skipped.sort() };
}

export async function relocateData(input: RelocateInput): Promise<RelocateResult> {
  const fromDb = path.resolve(input.fromDbPath);
  const fromMatters = path.resolve(input.fromMattersDir);
  const toDir = path.resolve(input.toDir);
  if (!fs.existsSync(fromDb)) throw new Error(`No study database at ${fromDb}; nothing to relocate.`);
  if (path.dirname(fromDb) === toDir) throw new Error(`The destination ${toDir} is where the data already is.`);

  const { slugs, skipped } = listMatters(fromMatters);
  const entry = (kind: RelocatedFile["kind"], slug: string | null, from: string, to: string) => ({
    kind,
    slug,
    from,
    to,
    dirs: (kind === "matter" ? ["files", "repo-cache"] : ["repo-cache"]).map((name) => ({ from: path.join(path.dirname(from), name), to: path.join(path.dirname(to), name) })),
  });
  const fromTide = path.join(path.dirname(fromDb), TIDE_DIR_NAME, TIDE_DB_FILE_NAME);
  const plan = [
    entry("study", null, fromDb, path.join(toDir, DB_FILE_NAME)),
    ...(fs.existsSync(fromTide) ? [entry("tide", null, fromTide, path.join(toDir, TIDE_DIR_NAME, TIDE_DB_FILE_NAME))] : []),
    ...slugs.map((slug) => entry("matter", slug, path.join(fromMatters, slug, "matter.sqlite"), path.join(toDir, "matters", slug, "matter.sqlite"))),
  ];

  // Refuse before copying anything if any target already exists.
  const clashes = plan.flatMap((p) => [p.to, ...p.dirs.map((d) => d.to)]).filter((f) => fs.existsSync(f));
  if (clashes.length) throw new Error(`Refusing to overwrite existing data at the destination: ${clashes.join(", ")}. Nothing was copied.`);

  const copied: RelocatedFile[] = [];
  for (const p of plan) {
    await copyDatabase(p.from, p.to);
    for (const d of p.dirs) if (fs.existsSync(d.from)) fs.cpSync(d.from, d.to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true, verbatimSymlinks: true });
    const workingFiles = p.kind === "matter" ? countFiles(path.join(path.dirname(p.to), "files")) : 0;
    const cache = path.join(path.dirname(p.to), "repo-cache");
    const cachedRepos = fs.existsSync(cache) ? fs.readdirSync(cache, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).length : 0;
    copied.push({ kind: p.kind, slug: p.slug, from: p.from, to: p.to, bytes: fs.statSync(p.to).size, integrity: integrity(p.to), workingFiles, cachedRepos });
  }

  const ok = copied.every((c) => c.integrity === "ok");
  let marker: string | null = null;
  if (ok) {
    marker = path.join(path.dirname(fromDb), RELOCATED_MARKER);
    const when = (input.now ?? new Date()).toISOString();
    fs.writeFileSync(
      marker,
      `Relocated to ${toDir} on ${when} by npm run data:relocate.\n` +
        `The app now uses that directory. The files in this folder were not changed and are no longer used;\n` +
        `delete them yourself once you have checked the copy. Delete this file to make the app use this folder again.\n`,
    );
  }
  return { toDir, copied, skipped, marker, ok };
}
