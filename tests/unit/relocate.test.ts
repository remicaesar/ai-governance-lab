import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db/open";
import { RELOCATED_MARKER } from "@/lib/db/data-dir";
import * as c from "@/lib/services/compliance";
import { MatterStore } from "@/lib/services/matters";
import { relocateData } from "@/lib/services/relocate";
import { startSession } from "@/lib/services/progress";

let tmp: string;
let from: string;
let to: string;

const hash = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

/** Every file under a directory with its hash, so "byte-identical afterwards" covers -wal/-shm and working files too. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const full = path.join(e.parentPath, e.name);
    out[path.relative(dir, full)] = hash(full);
  }
  return out;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-relocate-"));
  from = path.join(tmp, "repo", "data", "local");
  to = path.join(tmp, "app-data");
  // A study database with a record of its own, and two matters, one with a working file.
  const study = openDatabase(path.join(from, "aigl.sqlite"));
  startSession(study, "RELOCATE-TEST-SESSION");
  study.$client.close();
  const store = new MatterStore(path.join(from, "matters"));
  for (const slug of ["alpha-review", "beta-review"]) {
    const { db } = store.create({ slug, name: `Matter ${slug} (fictional)` });
    const org = c.createOrganization(db, { name: `Org ${slug}`, orgType: "fictional", jurisdiction: "EU", sector: "", description: "" });
    c.createSystem(db, { organizationId: org.id, name: `System ${slug}`, businessPurpose: "p", jurisdiction: "EU" });
  }
  fs.mkdirSync(path.join(from, "matters", "alpha-review", "files", "notes"), { recursive: true });
  fs.writeFileSync(path.join(from, "matters", "alpha-review", "files", "notes", "memo.md"), "fictional working note");
  fs.mkdirSync(path.join(from, "matters", "not-a-matter"));
  store.closeAll();
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("relocate data", () => {
  it("copies the study database and every matter, the copies pass integrity_check, and the originals are byte-identical", async () => {
    const before = snapshot(from);
    const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to });

    expect(r.ok).toBe(true);
    expect(r.copied.map((x) => [x.kind, x.slug, x.integrity])).toEqual([
      ["study", null, "ok"],
      ["matter", "alpha-review", "ok"],
      ["matter", "beta-review", "ok"],
    ]);
    expect(r.skipped).toEqual(["not-a-matter"]);
    expect(r.copied.find((x) => x.slug === "alpha-review")!.workingFiles).toBe(1);
    expect(r.marker).toBe(path.join(from, RELOCATED_MARKER));

    // Nothing at the source changed or disappeared; the marker is the only addition.
    const after = snapshot(from);
    delete after[RELOCATED_MARKER];
    expect(after).toEqual(before);

    // The copies hold the records.
    const study = new Database(path.join(to, "aigl.sqlite"), { readonly: true });
    expect(study.prepare("select focus from study_sessions").all()).toEqual([{ focus: "RELOCATE-TEST-SESSION" }]);
    study.close();
    const copied = new MatterStore(path.join(to, "matters"));
    expect(copied.list().map((m) => m.slug)).toEqual(["alpha-review", "beta-review"]);
    expect(c.listSystems(copied.db("beta-review")).map((s) => s.name)).toEqual(["System beta-review"]);
    copied.closeAll();
    expect(fs.readFileSync(path.join(to, "matters", "alpha-review", "files", "notes", "memo.md"), "utf8")).toBe("fictional working note");
  });

  it("copies TIDE's own file (tide/tide.sqlite) and its repo-cache when it exists, leaving the original unchanged", async () => {
    const tide = openDatabase(path.join(from, "tide", "tide.sqlite"), { seed: false });
    tide.$client.prepare("insert into tide_repos (full_name, label) values ('owner/acme', 'owner/acme')").run();
    tide.$client.close();
    fs.mkdirSync(path.join(from, "tide", "repo-cache", "owner__acme"), { recursive: true });
    fs.writeFileSync(path.join(from, "tide", "repo-cache", "owner__acme", "README.md"), "fictional");
    const before = snapshot(from);
    const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to });
    expect(r.ok).toBe(true);
    expect(r.copied.map((x) => [x.kind, x.slug, x.integrity])).toEqual([
      ["study", null, "ok"],
      ["tide", null, "ok"],
      ["matter", "alpha-review", "ok"],
      ["matter", "beta-review", "ok"],
    ]);
    expect(r.copied.find((x) => x.kind === "tide")!.cachedRepos).toBe(1);
    const copy = new Database(path.join(to, "tide", "tide.sqlite"), { readonly: true });
    expect(copy.prepare("select full_name from tide_repos").all()).toEqual([{ full_name: "owner/acme" }]);
    copy.close();
    expect(fs.readFileSync(path.join(to, "tide", "repo-cache", "owner__acme", "README.md"), "utf8")).toBe("fictional");
    const after = snapshot(from);
    delete after[RELOCATED_MARKER];
    expect(after).toEqual(before);
  });

  it("relocates a matter named 'tide' as a matter, beside TIDE's own file", async () => {
    const store = new MatterStore(path.join(from, "matters"));
    store.create({ slug: "tide", name: "Tide client (fictional)" });
    store.closeAll();
    openDatabase(path.join(from, "tide", "tide.sqlite"), { seed: false }).$client.close();
    const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to });
    expect(r.ok).toBe(true);
    expect(r.copied.map((x) => [x.kind, x.slug])).toEqual([["study", null], ["tide", null], ["matter", "alpha-review"], ["matter", "beta-review"], ["matter", "tide"]]);
    const copied = new MatterStore(path.join(to, "matters"));
    expect(copied.list().map((m) => m.slug)).toEqual(["alpha-review", "beta-review", "tide"]);
    copied.closeAll();
    expect(fs.existsSync(path.join(to, "tide", "tide.sqlite"))).toBe(true);
  });

  it("while a server holds the database open with writes still in the WAL, the copy includes them and the database file is untouched", async () => {
    const live = openDatabase(path.join(from, "aigl.sqlite"));
    live.$client.pragma("wal_autocheckpoint = 0");
    live.$client.prepare("update study_sessions set focus = 'RELOCATE-WAL-ONLY'").run();
    expect(fs.statSync(path.join(from, "aigl.sqlite-wal")).size).toBeGreaterThan(0);
    const mainBefore = hash(path.join(from, "aigl.sqlite"));
    try {
      const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to });
      expect(r.ok).toBe(true);
      expect(hash(path.join(from, "aigl.sqlite"))).toBe(mainBefore);
      const copy = new Database(path.join(to, "aigl.sqlite"), { readonly: true });
      expect(copy.prepare("select focus from study_sessions").all()).toEqual([{ focus: "RELOCATE-WAL-ONLY" }]);
      copy.close();
    } finally {
      live.$client.close();
    }
  });

  it("refuses to overwrite anything at the destination and copies nothing in that case", async () => {
    fs.mkdirSync(path.join(to, "matters", "beta-review"), { recursive: true });
    fs.writeFileSync(path.join(to, "matters", "beta-review", "matter.sqlite"), "existing");
    await expect(relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to })).rejects.toThrow(/Refusing to overwrite/);
    expect(fs.existsSync(path.join(to, "aigl.sqlite"))).toBe(false);
    expect(fs.existsSync(path.join(to, "matters", "alpha-review"))).toBe(false);
    expect(fs.readFileSync(path.join(to, "matters", "beta-review", "matter.sqlite"), "utf8")).toBe("existing");
    expect(fs.existsSync(path.join(from, RELOCATED_MARKER))).toBe(false);
  });

  it("refuses when there is no study database, or when the destination is the source", async () => {
    await expect(relocateData({ fromDbPath: path.join(tmp, "missing.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to })).rejects.toThrow(/No study database/);
    await expect(relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: from })).rejects.toThrow(/already is/);
  });
});

describe("npm run data:relocate", () => {
  const root = path.resolve(__dirname, "..", "..");
  function run(env: Record<string, string>) {
    const home = path.join(tmp, "home");
    fs.mkdirSync(home, { recursive: true });
    const childEnv: NodeJS.ProcessEnv = { ...process.env, HOME: home, XDG_DATA_HOME: path.join(home, "xdg") };
    for (const k of Object.keys(childEnv)) if (k.startsWith("AIGL_") || k === "NODE_ENV") delete childEnv[k];
    return spawnSync(path.join(root, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(root, "tsconfig.json"), path.join(root, "scripts", "relocate-data.ts")], {
      cwd: path.join(tmp, "repo"),
      env: { ...childEnv, ...env },
      encoding: "utf8",
    });
  }

  it("refuses, copies nothing and writes no marker when AIGL_DB_PATH picks the repository database", () => {
    const before = snapshot(from);
    const r = run({ AIGL_DB_PATH: "./data/local/aigl.sqlite" });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/AIGL_DB_PATH/);
    expect(snapshot(from)).toEqual(before);
    expect(fs.existsSync(path.join(tmp, "home", "Library"))).toBe(false);
    expect(fs.existsSync(path.join(tmp, "home", "xdg"))).toBe(false);
  });

  it("refuses, copies nothing and writes no marker when .env.local sets AIGL_DB_PATH for the app", () => {
    fs.writeFileSync(path.join(tmp, "repo", ".env.local"), "AIGL_DB_PATH=./data/local/aigl.sqlite\n");
    const before = snapshot(from);
    const r = run({});
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/AIGL_DB_PATH/);
    expect(snapshot(from)).toEqual(before);
    expect(fs.existsSync(path.join(tmp, "home", "Library"))).toBe(false);
    expect(fs.existsSync(path.join(tmp, "home", "xdg"))).toBe(false);
  });

  it("refuses when AIGL_MATTERS_DIR would keep winning after relocation", () => {
    const before = snapshot(from);
    const r = run({ AIGL_MATTERS_DIR: "./data/local/matters" });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/AIGL_MATTERS_DIR/);
    expect(snapshot(from)).toEqual(before);
  });

  it("relocates a repository database chosen by default into the app-data directory and writes the marker", () => {
    const r = run({});
    expect(r.status, r.stderr).toBe(0);
    expect(fs.existsSync(path.join(from, RELOCATED_MARKER))).toBe(true);
    const appData = process.platform === "darwin" ? path.join(tmp, "home", "Library", "Application Support", "ai-governance-lab") : path.join(tmp, "home", "xdg", "ai-governance-lab");
    expect(fs.existsSync(path.join(appData, "aigl.sqlite"))).toBe(true);
    expect(fs.existsSync(path.join(appData, "matters", "beta-review", "matter.sqlite"))).toBe(true);
  });
});
