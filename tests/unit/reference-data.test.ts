import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import sourcesFile from "@/data/seed/sources.json";
import developmentsFile from "@/data/seed/developments.json";
import comparisonFile from "@/data/jurisdictions/comparison.json";
import * as s from "@/lib/db/schema";
import { seedReferenceData } from "@/lib/db/seed";
import * as lib from "@/lib/services/library";
import { listProvisionChecks } from "@/lib/services/provisions";
import {
  LOCAL_EDIT_MARK,
  buildReferenceSeed,
  decideReferenceUpdate,
  loadReferenceSeed,
  pendingReferenceUpdates,
  referenceDataStatus,
  sourceSeedMeta,
} from "@/lib/services/reference-data";
import { memoryDb, metadataOf } from "./helpers";

type Json = Record<string, unknown>;

/** A copy of the shipped seed with edits applied to the raw JSON, as a later commit to data/seed would make. */
function seedWith(edit: (raw: { sources: Json & { sources: Json[] }; developments: Json & { developments: Json[] }; comparison: Json & { entries: Json[] } }) => void) {
  const raw = { sources: structuredClone(sourcesFile) as never, developments: structuredClone(developmentsFile) as never, comparison: structuredClone(comparisonFile) as never };
  edit(raw);
  return buildReferenceSeed(raw);
}

const GDPR = "eu-gdpr-2016-679";
const changes = (db: ReturnType<typeof memoryDb>, key: string, entity = "source") => lib.listReferenceChanges(db, entity, key);

describe("versioned reference data", () => {
  it("seeds a fresh database at the current revision, with provision checks and a first verification entry, and no history noise", () => {
    const db = memoryDb();
    expect(sourceSeedMeta(db, GDPR)).toMatchObject({ seedRev: 1 });
    expect(listProvisionChecks(db, GDPR).map((c) => `${c.provision}:${c.status}`)).toEqual([
      "Art. 15(1)(h):UNVERIFIED",
      "Art. 22(1):VERIFIED",
      "Art. 22(2):VERIFIED",
      "Art. 22(3):VERIFIED",
      "Art. 22(4):VERIFIED",
      "Art. 35:UNVERIFIED",
      "Art. 99(2):VERIFIED",
    ]);
    const history = lib.listVerificationHistory(db, GDPR);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ status: "VERIFIED", method: "build-session", verifiedDate: "2026-11-01" });
    expect(db.select().from(s.referenceChanges).all()).toEqual([]);
    expect(referenceDataStatus(db)).toMatchObject({ upToDate: true, pending: 0 });
    expect(lib.getSource(db, "us-colorado-sb24-205")?.subJurisdiction).toBe("US-CO");
  });

  it("a revision bump updates an untouched record and appends history", () => {
    const db = memoryDb();
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = 2;
      rec.legalStatus = "In force; applies from 25 May 2018 (REV-2-TEST)";
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)?.legalStatus).toBe("In force; applies from 25 May 2018 (REV-2-TEST)");
    expect(sourceSeedMeta(db, GDPR)?.seedRev).toBe(2);
    const h = changes(db, GDPR);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ action: "reference_update", note: "Reference update rev 2." });
    expect(h[0].changes).toEqual([{ field: "legalStatus", from: "In force; applies from 25 May 2018", to: "In force; applies from 25 May 2018 (REV-2-TEST)" }]);
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
    // Applying the same seed again changes nothing.
    seedReferenceData(db, seed);
    expect(changes(db, GDPR)).toHaveLength(1);
  });

  it("never overwrites a locally edited record: it flags the newer version with a diff, and accept or keep resolves it", () => {
    const db = memoryDb();
    const current = lib.getSource(db, GDPR)!;
    lib.updateSourceMetadata(db, GDPR, metadataOf(current, { subjects: [...current.subjects, "local-tag"] }));
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = 2;
      rec.url = "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng";
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)?.url).toBe(current.url);
    expect(lib.getSource(db, GDPR)?.subjects).toContain("local-tag");
    const pending = pendingReferenceUpdates(db, seed);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ entity: "source", key: GDPR, fromRev: 1, toRev: 2 });
    expect(pending[0].changes.map((c) => c.field).sort()).toEqual(["subjects", "url"]);

    decideReferenceUpdate(db, "source", GDPR, "accept", "owner", seed);
    expect(lib.getSource(db, GDPR)).toMatchObject({ url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng" });
    expect(lib.getSource(db, GDPR)?.subjects).not.toContain("local-tag");
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
    expect(changes(db, GDPR).map((c) => c.action)).toEqual(["reference_accepted", "edit"]);
    expect(() => decideReferenceUpdate(db, "source", GDPR, "keep", "owner", seed)).toThrow(/already been decided/);
  });

  it("keeping the local version records the decision and offers the next revision again", () => {
    const db = memoryDb();
    const current = lib.getSource(db, GDPR)!;
    lib.updateSourceMetadata(db, GDPR, metadataOf(current, { title: `${current.title} (local)` }));
    const rev2 = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = 2;
      rec.authority = "European Parliament and Council (REV 2)";
    });
    seedReferenceData(db, rev2);
    decideReferenceUpdate(db, "source", GDPR, "keep", "owner", rev2);
    expect(lib.getSource(db, GDPR)?.title).toBe(`${current.title} (local)`);
    expect(pendingReferenceUpdates(db, rev2)).toEqual([]);
    expect(changes(db, GDPR)[0]).toMatchObject({ action: "reference_kept" });
    const rev3 = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = 3;
      rec.authority = "European Parliament and Council (REV 3)";
    });
    seedReferenceData(db, rev3);
    expect(lib.getSource(db, GDPR)?.authority).toBe(current.authority);
    expect(pendingReferenceUpdates(db, rev3).map((p) => p.toRev)).toEqual([3]);
  });

  it("a reference update that changes the verification decision appends it to the verification history", () => {
    const db = memoryDb();
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = 2;
      rec.verificationNotes = `${rec.verificationNotes} Art. 14 re-read against the OJ text on 2026-11-20.`;
      (rec.verifiedProvisions as unknown[]).push("Art. 14");
      rec.verification = { by: "Claude (agent, fictional-test-task), counsel to re-check", date: "2026-11-20", method: "agent" };
    });
    seedReferenceData(db, seed);
    const history = lib.listVerificationHistory(db, GDPR);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ method: "agent", verifiedDate: "2026-11-20", verifiedBy: "Claude (agent, fictional-test-task), counsel to re-check" });
    expect(history[0].provisions).toContain("Art. 14");
    expect(listProvisionChecks(db, GDPR).find((c) => c.provision === "Art. 14")).toMatchObject({ status: "VERIFIED", verifiedDate: "2026-11-20" });
    expect(lib.getSource(db, GDPR)).toMatchObject({ lastVerifiedDate: "2026-11-20", verificationStatus: "VERIFIED" });
  });

  it("brings a database seeded before revisions were tracked up to date, without touching records edited there", () => {
    const db = memoryDb();
    // Recreate the state an older app version left: no revision bookkeeping, no provision checks, an old version string.
    db.update(s.sources).set({ seedRev: null, seedHash: null, subJurisdiction: null }).run();
    db.update(s.comparisonEntries).set({ seedRev: null, seedHash: null }).run();
    db.update(s.regulatoryDevelopments).set({ seedRev: null, seedHash: null }).run();
    db.delete(s.sourceProvisions).run();
    db.update(s.meta).set({ value: "1" }).where(eq(s.meta.key, "seed_version")).run();
    // The old app could change a verification decision (overwriting the note); simulate that on one record.
    db.update(s.sources).set({ verificationNotes: "Re-checked by hand.", verifiedBy: "Local Reviewer", lastVerifiedDate: "2026-11-10" }).where(eq(s.sources.id, "eu-ccd2-2023-2225")).run();

    seedReferenceData(db, loadReferenceSeed());

    expect(listProvisionChecks(db, GDPR).length).toBe(7);
    expect(sourceSeedMeta(db, GDPR)?.seedRev).toBe(1);
    expect(lib.getSource(db, "us-colorado-sb24-205")?.subJurisdiction).toBe("US-CO");
    expect(changes(db, "us-colorado-sb24-205")[0]).toMatchObject({ action: "reference_update" });

    expect(sourceSeedMeta(db, "eu-ccd2-2023-2225")).toEqual({ seedRev: 0, seedHash: LOCAL_EDIT_MARK });
    expect(lib.getSource(db, "eu-ccd2-2023-2225")).toMatchObject({ verifiedBy: "Local Reviewer", verificationNotes: "Re-checked by hand." });
    expect(listProvisionChecks(db, "eu-ccd2-2023-2225")).toEqual([]);
    const pending = pendingReferenceUpdates(db);
    expect(pending.map((p) => p.key)).toEqual(["eu-ccd2-2023-2225"]);
    expect(pending[0].changes.map((c) => c.field)).toEqual(expect.arrayContaining(["verificationNotes", "verifiedBy", "lastVerifiedDate", "provision Art. 18(1)"]));
    expect(referenceDataStatus(db)).toMatchObject({ upToDate: true, pending: 1 });
  });

  it("versions developments and comparison entries by key", () => {
    const db = memoryDb();
    const devKey = developmentsFile.developments[0].key;
    const cmpId = comparisonFile.entries[0].id;
    const seed = seedWith((raw) => {
      const d = raw.developments.developments.find((x) => x.key === devKey)!;
      d.rev = 2;
      d.instrumentStatus = "In force (REV-2-TEST)";
      const c = raw.comparison.entries.find((x) => x.id === cmpId)!;
      c.rev = 2;
      c.summary = `${c.summary} (REV-2-TEST)`;
      c.asOf = "2026-11-17";
    });
    seedReferenceData(db, seed);
    const dev = db.select().from(s.regulatoryDevelopments).where(eq(s.regulatoryDevelopments.seedKey, devKey)).get()!;
    expect(dev).toMatchObject({ instrumentStatus: "In force (REV-2-TEST)", seedRev: 2 });
    const cmp = db.select().from(s.comparisonEntries).where(eq(s.comparisonEntries.id, cmpId)).get()!;
    expect(cmp).toMatchObject({ asOf: "2026-11-17", seedRev: 2 });
    expect(cmp.summary).toMatch(/REV-2-TEST/);
    expect(changes(db, devKey, "development")[0]).toMatchObject({ action: "reference_update" });
    expect(changes(db, cmpId, "comparison")[0].changes.map((c) => c.field).sort()).toEqual(["asOf", "summary"]);
  });

  it("records a reference record added to an existing database, and never touches user records", () => {
    const db = memoryDb();
    lib.createSource(db, { id: "user-own-note", title: "My own record", authority: "Me", jurisdiction: "EU", sourceType: "commentary" });
    const seed = seedWith((raw) => {
      raw.sources.sources.push({ ...structuredClone(raw.sources.sources.find((x) => x.id === "kleinberg-2016-tradeoffs")!), id: "fictional-test-addition", title: "Fictional test addition" });
      raw.sources.sources.push({ id: "user-own-note", title: "Seed attempt to overwrite", authority: "X", jurisdiction: "EU", sourceType: "commentary", verificationStatus: "UNVERIFIED", verificationNotes: "Not fetched.", rev: 5 });
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, "fictional-test-addition")).toMatchObject({ origin: "seed" });
    expect(changes(db, "fictional-test-addition")[0]).toMatchObject({ action: "reference_insert" });
    expect(lib.getSource(db, "user-own-note")).toMatchObject({ title: "My own record", origin: "user" });
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
  });
});
