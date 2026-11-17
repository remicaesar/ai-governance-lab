import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as s from "@/lib/db/schema";
import { openDatabase } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { addAnnotation, getSource, listAnnotations, listReferenceChanges, refreshSnapshot, setVerification, snapshotDrift } from "@/lib/services/library";
import { listProvisionChecks } from "@/lib/services/provisions";
import { MatterStore, assertSlug, isMatterDb, slugify } from "@/lib/services/matters";
import { fullBackup } from "@/lib/services/backup";

let dir: string;
let store: MatterStore;

const hash = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
/** Checkpoints the WAL so the main file holds every committed write before hashing. */
const settle = (st: MatterStore, slug: string) => st.db(slug).$client.pragma("wal_checkpoint(TRUNCATE)");

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-matters-"));
  store = new MatterStore(path.join(dir, "matters"));
});
afterEach(() => {
  store.closeAll();
  fs.rmSync(dir, { recursive: true, force: true });
});

function seedMatter(slug: string, marker: string) {
  const { db } = store.create({ slug, name: `Matter ${slug}`, clientName: `Client ${slug}` });
  const org = c.createOrganization(db, { name: `${marker} Org`, orgType: "real_client", jurisdiction: "US", sector: "", description: "" });
  const sys = c.createSystem(db, { organizationId: org.id, name: `${marker} System`, businessPurpose: "p", jurisdiction: "US" });
  return { db, org, sys };
}

describe("client matters: one SQLite file per matter", () => {
  it("creates a self-describing matter file with the full schema and no seed data", () => {
    const { db, info } = store.create({ slug: "acme-2026", name: "Acme AI review" });
    expect(info).toMatchObject({ slug: "acme-2026", status: "open", pluginMatterSlug: "acme-2026" });
    expect(isMatterDb(db)).toBe(true);
    expect(fs.existsSync(path.join(dir, "matters", "acme-2026", "matter.sqlite"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "matters", "acme-2026", "files"))).toBe(true);
    for (const t of [s.sources, s.organizations, s.aiSystems, s.regulatoryDevelopments, s.comparisonEntries, s.lessonProgress, s.meta]) expect(db.select().from(t).all()).toHaveLength(0);
    // Every migration in drizzle/ is applied to the matter file.
    const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: unknown[] };
    expect(db.$client.prepare("select count(*) as n from __drizzle_migrations").get()).toEqual({ n: journal.entries.length });
  });

  it("a record written in one matter is invisible in another and in the study database", () => {
    seedMatter("alpha", "ALPHA-MARKER");
    const beta = store.create({ slug: "beta", name: "Beta" }).db;
    const study = openDatabase(":memory:");
    expect(c.listOrganizations(beta)).toHaveLength(0);
    expect(c.listSystems(beta)).toHaveLength(0);
    expect(JSON.stringify(fullBackup(beta))).not.toContain("ALPHA-MARKER");
    expect(JSON.stringify(fullBackup(study))).not.toContain("ALPHA-MARKER");
    expect(isMatterDb(study)).toBe(false);
    // Reopening from disk with a fresh store sees the same separation.
    store.closeAll();
    const again = new MatterStore(path.join(dir, "matters"));
    expect(c.listSystems(again.db("alpha")).map((x) => x.name)).toEqual(["ALPHA-MARKER System"]);
    expect(c.listSystems(again.db("beta"))).toHaveLength(0);
    again.closeAll();
  });

  it("lists, closes and reopens matters", () => {
    seedMatter("alpha", "A");
    store.create({ slug: "beta", name: "Beta" });
    expect(store.list().map((m) => m.slug)).toEqual(["alpha", "beta"]);
    store.setStatus("beta", "closed");
    expect(store.list().find((m) => m.slug === "beta")).toMatchObject({ status: "closed", closedAt: expect.any(String) });
    store.setStatus("beta", "open");
    expect(store.list().find((m) => m.slug === "beta")?.closedAt).toBeNull();
  });

  it("backup, export and delete of one matter touch nothing else", async () => {
    seedMatter("alpha", "ALPHA-MARKER");
    seedMatter("beta", "BETA-MARKER");
    settle(store, "beta");
    const betaFile = path.join(dir, "matters", "beta", "matter.sqlite");
    const before = hash(betaFile);

    const dest = path.join(dir, "backups", "alpha.sqlite");
    await store.backup("alpha", dest);
    const copy = new Database(dest, { readonly: true });
    expect(copy.prepare("select name from ai_systems").all()).toEqual([{ name: "ALPHA-MARKER System" }]);
    copy.close();

    const exported = JSON.stringify(store.exportJson("alpha"));
    expect(exported).toContain("ALPHA-MARKER");
    expect(exported).not.toContain("BETA-MARKER");
    expect(JSON.parse(exported).format).toBe("ai-governance-lab/matter-export@1");
    expect((await store.backupBytes("alpha")).subarray(0, 15).toString()).toBe("SQLite format 3");

    expect(() => store.delete("alpha", "wrong")).toThrow(/Type the matter slug/);
    store.delete("alpha", "alpha");
    expect(fs.existsSync(path.join(dir, "matters", "alpha"))).toBe(false);
    expect(store.list().map((m) => m.slug)).toEqual(["beta"]);
    settle(store, "beta");
    expect(hash(betaFile)).toBe(before);
    expect(c.listSystems(store.db("beta")).map((x) => x.name)).toEqual(["BETA-MARKER System"]);
    expect(fs.existsSync(dest)).toBe(true); // the backup outlives the matter
  });

  it("rejects unsafe or reserved slugs and duplicate matters", () => {
    for (const bad of ["../x", "a/b", "A", "-a", "a-", "study", "", "a".repeat(65), "a.b"]) expect(() => assertSlug(bad), bad).toThrow();
    store.create({ slug: "x1", name: "X" });
    expect(() => store.create({ slug: "x1", name: "X" })).toThrow(/already exists/);
    expect(() => store.db("nope")).toThrow(/No matter/);
    expect(slugify("Ağaç Ltd. — AI review 2026")).toBe("agac-ltd-ai-review-2026");
  });

  it("allows real-client organisations only inside a matter; the study database stays fictional", () => {
    const study = openDatabase(":memory:");
    expect(c.createOrganization(study, { name: "Study Org", orgType: "real_client" }).orgType).toBe("fictional");
    const { db } = store.create({ slug: "m", name: "M" });
    expect(c.createOrganization(db, { name: "Real", orgType: "real_client" }).orgType).toBe("real_client");
    expect(c.createOrganization(db, { name: "Own", orgType: "own_company" }).orgType).toBe("own_company");
  });

  it("copies a cited library source into the matter, and keeps matter annotations out of the study library", () => {
    const study = openDatabase(":memory:");
    const { db, sys } = seedMatter("alpha", "A");
    const ob = c.addObligation(db, sys.id, { sourceId: "eu-ai-act-2024-1689", provision: "Art. 50(1)", obligation: "Inform people", actor: "provider" }, { library: study });
    expect(ob.sourceId).toBe("eu-ai-act-2024-1689");
    const copied = db.select().from(s.sources).all();
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatchObject({ origin: "library-snapshot", provenance: expect.stringMatching(/Copied from the study library/) });
    addAnnotation(db, "eu-ai-act-2024-1689", "Art. 50", "CLIENT-SPECIFIC NOTE");
    expect(listAnnotations(study, "eu-ai-act-2024-1689")).toHaveLength(0);
    expect(listAnnotations(db, "eu-ai-act-2024-1689").map((a) => a.body)).toEqual(["CLIENT-SPECIFIC NOTE"]);
    expect(() => c.addObligation(db, sys.id, { sourceId: "no-such-source", provision: "x", obligation: "x", actor: "x" }, { library: study })).toThrow(/Unknown source/);
  });

  it("copies provision checks with the source, warns when the study library moves on, and refreshes the copy with history in the matter", () => {
    const study = openDatabase(":memory:");
    const { db, sys } = seedMatter("beta", "B");
    const ob = c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 22(1)", obligation: "SNAPSHOT-TEST", actor: "controller", verificationStatus: "VERIFIED" }, { library: study });
    expect(ob.verificationStatus).toBe("VERIFIED");
    expect(listProvisionChecks(db, "eu-gdpr-2016-679").length).toBe(listProvisionChecks(study, "eu-gdpr-2016-679").length);
    expect(snapshotDrift(db, study)).toEqual([]);

    setVerification(study, "eu-gdpr-2016-679", { verificationStatus: "REQUIRES_UPDATE", verificationNotes: "Fictional test: superseding text reported.", verifiedBy: "Reviewer" });
    const drift = snapshotDrift(db, study);
    expect(drift.map((d) => d.sourceId)).toEqual(["eu-gdpr-2016-679"]);
    expect(drift[0].changes.map((x) => x.field)).toEqual(expect.arrayContaining(["verificationStatus", "verificationNotes", "verifiedBy"]));
    // Until refreshed, the matter's obligations rest on the matter's own copy.
    expect(c.withEffectiveBasis(db, c.listObligations(db, sys.id))[0].verificationStatus).toBe("VERIFIED");

    const changes = refreshSnapshot(db, study, "eu-gdpr-2016-679", "Analyst");
    expect(changes.length).toBe(drift[0].changes.length);
    expect(getSource(db, "eu-gdpr-2016-679")).toMatchObject({ verificationStatus: "REQUIRES_UPDATE", origin: "library-snapshot" });
    expect(c.withEffectiveBasis(db, c.listObligations(db, sys.id))[0].verificationStatus).toBe("REQUIRES_UPDATE");
    expect(listReferenceChanges(db, "source", "eu-gdpr-2016-679")).toMatchObject([{ action: "snapshot_refresh", actor: "Analyst" }]);
    expect(listReferenceChanges(study, "source", "eu-gdpr-2016-679")).toEqual([]);
    expect(snapshotDrift(db, study)).toEqual([]);
    expect(refreshSnapshot(db, study, "eu-gdpr-2016-679")).toEqual([]);
  });

  it("full backups carry provision checks, verification history and record history", () => {
    const db = openDatabase(":memory:");
    const data = fullBackup(db).data;
    expect(data.sourceProvisions.length).toBeGreaterThan(0);
    expect(data.sourceVerifications.length).toBeGreaterThan(0);
    expect(data).toHaveProperty("referenceChanges");
  });
});
