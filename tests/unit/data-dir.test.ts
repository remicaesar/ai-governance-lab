import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RELOCATED_MARKER, defaultAppDataDir, displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { resolveDbPath, resolveMattersDir } from "@/lib/db/open";

let tmp: string;
let home: string;
let repo: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "aigl-datadir-")));
  home = path.join(tmp, "home");
  repo = path.join(tmp, "repo");
  fs.mkdirSync(home);
  fs.mkdirSync(repo);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function repoDb() {
  const dir = path.join(repo, "data", "local");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "aigl.sqlite"), "");
  return path.join(dir, "aigl.sqlite");
}

describe("data location", () => {
  it("with no environment and no repository database, everything resolves under the temporary HOME's app-data directory (macOS)", () => {
    const loc = resolveDataLocation({ env: {}, cwd: repo, home, platform: "darwin" });
    const appData = path.join(home, "Library", "Application Support", "ai-governance-lab");
    expect(loc).toMatchObject({
      source: "app-data",
      appDataDir: appData,
      dbPath: path.join(appData, "aigl.sqlite"),
      mattersDir: path.join(appData, "matters"),
      backupsDir: path.join(appData, "backups"),
      reportsDir: path.join(appData, "reports"),
      usingRepositoryData: false,
      staleRepositoryCopy: false,
    });
  });

  it("uses $XDG_DATA_HOME, else ~/.local/share, on other platforms", () => {
    expect(defaultAppDataDir({ env: {}, home, platform: "linux" })).toBe(path.join(home, ".local", "share", "ai-governance-lab"));
    expect(defaultAppDataDir({ env: { XDG_DATA_HOME: path.join(tmp, "xdg") }, home, platform: "linux" })).toBe(path.join(tmp, "xdg", "ai-governance-lab"));
    // A relative XDG_DATA_HOME is invalid per the spec and ignored.
    expect(defaultAppDataDir({ env: { XDG_DATA_HOME: "relative/dir" }, home, platform: "linux" })).toBe(path.join(home, ".local", "share", "ai-governance-lab"));
  });

  it("the app's own resolvers follow HOME when no AIGL_* variable is set", () => {
    vi.stubEnv("HOME", home);
    vi.stubEnv("XDG_DATA_HOME", path.join(home, "xdg"));
    vi.stubEnv("AIGL_DB_PATH", "");
    vi.stubEnv("AIGL_MATTERS_DIR", "");
    vi.stubEnv("AIGL_DATA_DIR", "");
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(repo);
    try {
      const appData = defaultAppDataDir();
      expect(appData.startsWith(home + path.sep)).toBe(true);
      expect(resolveDbPath()).toBe(path.join(appData, "aigl.sqlite"));
      expect(resolveMattersDir()).toBe(path.join(appData, "matters"));
    } finally {
      cwd.mockRestore();
    }
  });

  it("keeps using an existing repository database and sets the notice flag", () => {
    const legacy = repoDb();
    const loc = resolveDataLocation({ env: {}, cwd: repo, home, platform: "darwin" });
    expect(loc).toMatchObject({
      source: "repository",
      dbPath: legacy,
      mattersDir: path.join(repo, "data", "local", "matters"),
      backupsDir: path.join(repo, "backups"),
      reportsDir: path.join(repo, "progress", "learning-journal"),
      usingRepositoryData: true,
    });
  });

  it("puts the source-refresh cache and run reports in app-data, never inside the checkout, while the repository database is in use", () => {
    repoDb();
    const appData = defaultAppDataDir({ env: {}, home, platform: "darwin" });
    for (const loc of [resolveDataLocation({ env: {}, cwd: repo, home, platform: "darwin" }), resolveDataLocation({ env: { AIGL_DB_PATH: "data/local/aigl.sqlite" }, cwd: repo, home, platform: "darwin" })]) {
      expect(loc.usingRepositoryData).toBe(true);
      expect(loc.cacheDir).toBe(path.join(appData, "cache"));
      expect(loc.sourceReportsDir).toBe(path.join(appData, "reports", "sources"));
      for (const dir of [loc.cacheDir, loc.sourceReportsDir]) expect(path.relative(repo, dir).startsWith("..")).toBe(true);
    }
  });

  it("keeps the repository database even when an app-data database also exists, until it is relocated", () => {
    const legacy = repoDb();
    const appData = defaultAppDataDir({ env: {}, home, platform: "darwin" });
    fs.mkdirSync(appData, { recursive: true });
    fs.writeFileSync(path.join(appData, "aigl.sqlite"), "");
    expect(resolveDataLocation({ env: {}, cwd: repo, home, platform: "darwin" }).dbPath).toBe(legacy);

    fs.writeFileSync(path.join(path.dirname(legacy), RELOCATED_MARKER), "relocated");
    const after = resolveDataLocation({ env: {}, cwd: repo, home, platform: "darwin" });
    expect(after).toMatchObject({ source: "app-data", dbPath: path.join(appData, "aigl.sqlite"), usingRepositoryData: false, staleRepositoryCopy: true });
  });

  it("AIGL_DB_PATH and AIGL_MATTERS_DIR still win; AIGL_DATA_DIR wins over a repository database", () => {
    repoDb();
    const explicit = resolveDataLocation({ env: { AIGL_DB_PATH: "x/study.sqlite", AIGL_MATTERS_DIR: "/srv/matters" }, cwd: repo, home, platform: "darwin" });
    expect(explicit).toMatchObject({ source: "AIGL_DB_PATH", dbPath: path.join(repo, "x", "study.sqlite"), mattersDir: "/srv/matters", backupsDir: path.join(repo, "x", "backups"), usingRepositoryData: false });

    const dataDir = path.join(tmp, "elsewhere");
    expect(resolveDataLocation({ env: { AIGL_DATA_DIR: dataDir }, cwd: repo, home, platform: "darwin" })).toMatchObject({
      source: "AIGL_DATA_DIR",
      dbPath: path.join(dataDir, "aigl.sqlite"),
      mattersDir: path.join(dataDir, "matters"),
      backupsDir: path.join(dataDir, "backups"),
      reportsDir: path.join(dataDir, "reports"),
      usingRepositoryData: false,
      staleRepositoryCopy: false,
    });
  });

  it("describes a repository database as a leftover copy only once it has been relocated", () => {
    const legacy = repoDb();
    const elsewhere = { AIGL_DATA_DIR: path.join(tmp, "elsewhere") };
    expect(resolveDataLocation({ env: elsewhere, cwd: repo, home, platform: "darwin" }).staleRepositoryCopy).toBe(false);
    expect(resolveDataLocation({ env: { AIGL_DB_PATH: path.join(tmp, "scratch.sqlite") }, cwd: repo, home, platform: "darwin" }).staleRepositoryCopy).toBe(false);

    fs.writeFileSync(path.join(path.dirname(legacy), RELOCATED_MARKER), "relocated");
    expect(resolveDataLocation({ env: elsewhere, cwd: repo, home, platform: "darwin" }).staleRepositoryCopy).toBe(true);
  });

  it("displays paths relative to the checkout, with ~ for the home directory, else absolute", () => {
    expect(displayPath(path.join(repo, "data", "local", "aigl.sqlite"), repo, home)).toBe(path.join("data", "local", "aigl.sqlite"));
    expect(displayPath(path.join(home, "Library", "x"), repo, home)).toBe(`~${path.sep}${path.join("Library", "x")}`);
    expect(displayPath("/var/data/x", repo, home)).toBe("/var/data/x");
  });
});
