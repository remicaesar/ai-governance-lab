/**
 * Copies the study database and every client-matter file to a new data
 * directory (normally the app-data directory, see lib/db/data-dir.ts).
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
 * The only file written beside the originals is a RELOCATED.txt marker, and
 * only when the destination is the app-data directory the app looks in by
 * default; it tells the app to stop using the repository copy.
 */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { DB_FILE_NAME, RELOCATED_MARKER } from "@/lib/db/data-dir";
import { MATTER_SLUG_RE, RESERVED_SLUGS } from "@/lib/services/matters";

export type RelocatedFile = {
  kind: "study" | "matter";
  slug: string | null;
  from: string;
  to: string;
  bytes: number;
  integrity: string;
  /** Files copied from the matter's files/ folder (0 for the study database). */
  workingFiles: number;
};

export type RelocateResult = {
  toDir: string;
  copied: RelocatedFile[];
  /** Directories under the matters folder that are not matters and were left alone. */
  skipped: string[];
  /** The marker written beside the originals, or null when none was written. */
  marker: string | null;
  ok: boolean;
};

export type RelocateInput = {
  fromDbPath: string;
  fromMattersDir: string;
  toDir: string;
  /** Write the RELOCATED.txt marker beside the original database (only when toDir is the default app-data directory). */
  writeMarker: boolean;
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
  const plan: { kind: "study" | "matter"; slug: string | null; from: string; to: string; filesFrom: string | null; filesTo: string | null }[] = [
    { kind: "study", slug: null, from: fromDb, to: path.join(toDir, DB_FILE_NAME), filesFrom: null, filesTo: null },
    ...slugs.map((slug) => ({
      kind: "matter" as const,
      slug,
      from: path.join(fromMatters, slug, "matter.sqlite"),
      to: path.join(toDir, "matters", slug, "matter.sqlite"),
      filesFrom: path.join(fromMatters, slug, "files"),
      filesTo: path.join(toDir, "matters", slug, "files"),
    })),
  ];

  // Refuse before copying anything if any target already exists.
  const clashes = plan.flatMap((p) => [p.to, p.filesTo]).filter((f): f is string => f !== null && fs.existsSync(f));
  if (clashes.length) throw new Error(`Refusing to overwrite existing data at the destination: ${clashes.join(", ")}. Nothing was copied.`);

  const copied: RelocatedFile[] = [];
  for (const p of plan) {
    await copyDatabase(p.from, p.to);
    let workingFiles = 0;
    if (p.filesFrom && p.filesTo && fs.existsSync(p.filesFrom)) {
      fs.cpSync(p.filesFrom, p.filesTo, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
      workingFiles = countFiles(p.filesTo);
    }
    copied.push({ kind: p.kind, slug: p.slug, from: p.from, to: p.to, bytes: fs.statSync(p.to).size, integrity: integrity(p.to), workingFiles });
  }

  const ok = copied.every((c) => c.integrity === "ok");
  let marker: string | null = null;
  if (ok && input.writeMarker) {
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
