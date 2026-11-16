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
    const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to, writeMarker: false });

    expect(r.ok).toBe(true);
    expect(r.copied.map((x) => [x.kind, x.slug, x.integrity])).toEqual([
      ["study", null, "ok"],
      ["matter", "alpha-review", "ok"],
      ["matter", "beta-review", "ok"],
    ]);
    expect(r.skipped).toEqual(["not-a-matter"]);
    expect(r.copied.find((x) => x.slug === "alpha-review")!.workingFiles).toBe(1);
    expect(r.marker).toBeNull();

    // Nothing at the source changed or disappeared.
    expect(snapshot(from)).toEqual(before);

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

  it("while a server holds the database open with writes still in the WAL, the copy includes them and the database file is untouched", async () => {
    const live = openDatabase(path.join(from, "aigl.sqlite"));
    live.$client.pragma("wal_autocheckpoint = 0");
    live.$client.prepare("update study_sessions set focus = 'RELOCATE-WAL-ONLY'").run();
    expect(fs.statSync(path.join(from, "aigl.sqlite-wal")).size).toBeGreaterThan(0);
    const mainBefore = hash(path.join(from, "aigl.sqlite"));
    try {
      const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to, writeMarker: false });
      expect(r.ok).toBe(true);
      expect(hash(path.join(from, "aigl.sqlite"))).toBe(mainBefore);
      const copy = new Database(path.join(to, "aigl.sqlite"), { readonly: true });
      expect(copy.prepare("select focus from study_sessions").all()).toEqual([{ focus: "RELOCATE-WAL-ONLY" }]);
      copy.close();
    } finally {
      live.$client.close();
    }
  });

  it("writes the marker beside the originals only when asked, without touching them", async () => {
    const before = snapshot(from);
    const r = await relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to, writeMarker: true });
    expect(r.marker).toBe(path.join(from, RELOCATED_MARKER));
    const after = snapshot(from);
    delete after[RELOCATED_MARKER];
    expect(after).toEqual(before);
  });

  it("refuses to overwrite anything at the destination and copies nothing in that case", async () => {
    fs.mkdirSync(path.join(to, "matters", "beta-review"), { recursive: true });
    fs.writeFileSync(path.join(to, "matters", "beta-review", "matter.sqlite"), "existing");
    await expect(relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to, writeMarker: true })).rejects.toThrow(/Refusing to overwrite/);
    expect(fs.existsSync(path.join(to, "aigl.sqlite"))).toBe(false);
    expect(fs.existsSync(path.join(to, "matters", "alpha-review"))).toBe(false);
    expect(fs.readFileSync(path.join(to, "matters", "beta-review", "matter.sqlite"), "utf8")).toBe("existing");
    expect(fs.existsSync(path.join(from, RELOCATED_MARKER))).toBe(false);
  });

  it("refuses when there is no study database, or when the destination is the source", async () => {
    await expect(relocateData({ fromDbPath: path.join(tmp, "missing.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: to, writeMarker: false })).rejects.toThrow(/No study database/);
    await expect(relocateData({ fromDbPath: path.join(from, "aigl.sqlite"), fromMattersDir: path.join(from, "matters"), toDir: from, writeMarker: false })).rejects.toThrow(/already is/);
  });
});
