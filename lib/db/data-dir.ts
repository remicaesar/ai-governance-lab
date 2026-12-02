/**
 * Where the application keeps the user's data: the study database, client
 * matter files, backups and generated reports.
 *
 * Resolution order for the study database (first match wins):
 *
 *   1. AIGL_DB_PATH                      an explicit database file
 *   2. AIGL_DATA_DIR/aigl.sqlite         an explicit data directory
 *   3. <repo>/data/local/aigl.sqlite, if it exists and has not been
 *      relocated (an installation created before the app-data directory
 *      existed; it stays in use, with a notice, until the user runs
 *      `npm run data:relocate`, which leaves a RELOCATED.txt marker beside it)
 *   4. <app-data>/aigl.sqlite            every other installation
 *
 * The repository database wins over an existing app-data database until the
 * user relocates it, so a database created in app-data by some other run never
 * silently replaces the one the user has been working in.
 *
 * Source-refresh run reports go to <data>/reports/sources/, discovery run
 * reports to <data>/reports/discovery/ and the cache of fetched text to
 * <data>/cache/; while the repository folder is in use they go
 * to the app-data directory instead, so fetched text is never written inside
 * the checkout.
 *
 * <app-data> is ~/Library/Application Support/ai-governance-lab on macOS and
 * $XDG_DATA_HOME/ai-governance-lab (default ~/.local/share) elsewhere, so the
 * user's records never live inside the code checkout, which may sit in a
 * synced folder. Matters default to a "matters" folder next to the study
 * database (AIGL_MATTERS_DIR wins); TIDE's workspace file is <data>/tide/tide.sqlite,
 * also beside the study database. Nothing here creates, moves or deletes a
 * file; it only computes paths.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const APP_DIR_NAME = "ai-governance-lab";
export const DB_FILE_NAME = "aigl.sqlite";
/** TIDE's workspace file lives at <data>/tide/tide.sqlite. */
export const TIDE_DIR_NAME = "tide";
export const TIDE_DB_FILE_NAME = "tide.sqlite";
/** Written beside the repository database by `npm run data:relocate`. */
export const RELOCATED_MARKER = "RELOCATED.txt";

export type DataLocationSource = "AIGL_DB_PATH" | "AIGL_DATA_DIR" | "app-data" | "repository";

export type DataLocation = {
  /** The study database file. */
  dbPath: string;
  /** Directory of client-matter files (one <slug>/matter.sqlite each). */
  mattersDir: string;
  /** TIDE's own workspace file: the owner's own repositories (docs/TIDE.md), beside the study database, never a matter. */
  tideDbPath: string;
  /** Where `npm run backup` and the matter backup button write. */
  backupsDir: string;
  /** Where generated reports (the learning-journal export) are written. */
  reportsDir: string;
  /** Where `npm run sources:refresh` writes its Markdown and JSON run reports. */
  sourceReportsDir: string;
  /** Where `npm run sources:discover` writes its Markdown and JSON run reports. */
  discoveryReportsDir: string;
  /** Local cache of fetched open-licence source text, provision excerpts and diffs (sources:refresh). */
  cacheDir: string;
  /** Which rule chose the database. */
  source: DataLocationSource;
  /** The app-data directory for this machine, whether or not it is in use. */
  appDataDir: string;
  /** The pre-app-data location inside the repository checkout. */
  legacyDbPath: string;
  /** True when the database in use is the one inside the repository folder (show the relocate notice). */
  usingRepositoryData: boolean;
  /** True when the repository database was relocated (RELOCATED.txt beside it), still exists and is not the one in use. */
  staleRepositoryCopy: boolean;
};

type Env = Record<string, string | undefined>;

export type DataLocationInput = {
  env?: Env;
  cwd?: string;
  home?: string;
  platform?: NodeJS.Platform;
  /** Overridable for tests; defaults to fs.existsSync. */
  exists?: (file: string) => boolean;
};

/** The per-user app-data directory for this platform (not created here). */
export function defaultAppDataDir(input: Pick<DataLocationInput, "env" | "home" | "platform"> = {}): string {
  const env = input.env ?? process.env;
  const home = input.home ?? os.homedir();
  const platform = input.platform ?? process.platform;
  if (platform === "darwin") return path.join(home, "Library", "Application Support", APP_DIR_NAME);
  const xdg = env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(home, ".local", "share");
  return path.join(xdg, APP_DIR_NAME);
}

/** The location used before the app-data directory: <repo>/data/local/aigl.sqlite. */
export function repositoryDbPath(cwd: string = process.cwd()): string {
  return path.join(cwd, "data", "local", DB_FILE_NAME);
}

export function resolveDataLocation(input: DataLocationInput = {}): DataLocation {
  const env = input.env ?? process.env;
  const cwd = input.cwd ?? process.cwd();
  const exists = input.exists ?? ((f: string) => fs.existsSync(/* turbopackIgnore: true */ f));
  const appDataDir = defaultAppDataDir({ env, home: input.home, platform: input.platform });
  const legacyDbPath = repositoryDbPath(cwd);
  const explicitDataDir = env.AIGL_DATA_DIR ? path.resolve(cwd, env.AIGL_DATA_DIR) : null;
  const relocated = exists(path.join(path.dirname(legacyDbPath), RELOCATED_MARKER));

  let source: DataLocationSource;
  let dbPath: string;
  if (env.AIGL_DB_PATH) {
    source = "AIGL_DB_PATH";
    dbPath = path.resolve(cwd, env.AIGL_DB_PATH);
  } else if (explicitDataDir) {
    source = "AIGL_DATA_DIR";
    dbPath = path.join(explicitDataDir, DB_FILE_NAME);
  } else if (exists(legacyDbPath) && !relocated) {
    source = "repository";
    dbPath = legacyDbPath;
  } else {
    source = "app-data";
    dbPath = path.join(appDataDir, DB_FILE_NAME);
  }

  const usingRepositoryData = path.resolve(dbPath) === path.resolve(legacyDbPath);
  // The base for backups and reports: an explicit data directory, else the
  // repository layout while the repository database is in use (nothing moves
  // until the user relocates), else the directory holding the database.
  const base = explicitDataDir ?? (usingRepositoryData ? null : source === "app-data" ? appDataDir : path.dirname(dbPath));
  return {
    dbPath,
    mattersDir: env.AIGL_MATTERS_DIR ? path.resolve(cwd, env.AIGL_MATTERS_DIR) : path.join(path.dirname(dbPath), "matters"),
    tideDbPath: path.join(path.dirname(dbPath), TIDE_DIR_NAME, TIDE_DB_FILE_NAME),
    backupsDir: base ? path.join(base, "backups") : path.join(cwd, "backups"),
    reportsDir: base ? path.join(base, "reports") : path.join(cwd, "progress", "learning-journal"),
    sourceReportsDir: path.join(base ?? appDataDir, "reports", "sources"),
    discoveryReportsDir: path.join(base ?? appDataDir, "reports", "discovery"),
    cacheDir: path.join(base ?? appDataDir, "cache"),
    source,
    appDataDir,
    legacyDbPath,
    usingRepositoryData,
    staleRepositoryCopy: !usingRepositoryData && relocated && exists(legacyDbPath),
  };
}

/** A path for display: relative to the working directory when inside it, else absolute with ~ for the home directory. */
export function displayPath(file: string, cwd: string = process.cwd(), home: string = os.homedir()): string {
  const rel = path.relative(cwd, file);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) return rel;
  if (file === home || file.startsWith(home + path.sep)) return "~" + file.slice(home.length);
  return file;
}
