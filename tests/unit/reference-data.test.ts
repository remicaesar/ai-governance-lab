import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import sourcesFile from "@/data/seed/sources.json";
import developmentsFile from "@/data/seed/developments.json";
import comparisonFile from "@/data/jurisdictions/comparison.json";
import * as s from "@/lib/db/schema";
import { openDatabase } from "@/lib/db/open";
import { seedReferenceData } from "@/lib/db/seed";
import * as c from "@/lib/services/compliance";
import * as lib from "@/lib/services/library";
import { listProvisionChecks, provisionBasis } from "@/lib/services/provisions";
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
type SeedRec = Json & { rev?: number; verifiedProvisions?: unknown[]; verification?: { verifier: string; date: string; method: string } };
const gdprSeed = (sourcesFile.sources as SeedRec[]).find((x) => x.id === GDPR)!;
/** The GDPR record's current revision in data/seed, and the next one a later commit would ship. */
const REV = gdprSeed.rev ?? 1;
const NEXT = REV + 1;
/** A seed provision entry's reference, whether written as a string or an object. */
const provisionOf = (p: unknown) => (typeof p === "string" ? p : (p as { provision: string }).provision);
const changes = (db: ReturnType<typeof memoryDb>, key: string, entity = "source") => lib.listReferenceChanges(db, entity, key);

describe("versioned reference data", () => {
  it("updates prior AI Act and Omnibus databases with the Week 4 notified-body checks, marking replaced Art. 30(2) REQUIRES_UPDATE", () => {
    const aiActId = "eu-ai-act-2024-1689";
    const omnibusId = "eu-ai-omnibus-2026-1744";
    const prior = seedWith((raw) => {
      const aiAct = raw.sources.sources.find((x) => x.id === aiActId)! as SeedRec;
      aiAct.rev = 11;
      aiAct.verifiedProvisions = aiAct.verifiedProvisions!.filter(
        (p) => !["Art. 28(1)", "Art. 30(1),(3)-(4)", "Art. 30(2)"].includes(provisionOf(p)),
      );
      const omnibus = raw.sources.sources.find((x) => x.id === omnibusId)! as SeedRec;
      omnibus.rev = 7;
      omnibus.verifiedProvisions = omnibus.verifiedProvisions!.filter((p) => provisionOf(p) !== "Art. 1(16)");
    });
    const db = openDatabase(":memory:", { seed: false });
    try {
      seedReferenceData(db, prior);
      for (const p of ["Art. 28(1)", "Art. 30(1),(3)-(4)", "Art. 30(2)"]) {
        expect(provisionBasis(db, aiActId, p).status).toBe("UNVERIFIED");
      }
      expect(provisionBasis(db, omnibusId, "Art. 1(16)").status).toBe("UNVERIFIED");
      seedReferenceData(db, loadReferenceSeed());
      expect(sourceSeedMeta(db, aiActId)!.seedRev).toBeGreaterThan(11);
      expect(sourceSeedMeta(db, omnibusId)!.seedRev).toBeGreaterThan(7);
      for (const p of ["Art. 28(1)", "Art. 30(1),(3)-(4)"]) {
        expect(provisionBasis(db, aiActId, p).status).toBe("VERIFIED");
      }
      expect(provisionBasis(db, aiActId, "Art. 30(2)").status).toBe("REQUIRES_UPDATE");
      expect(provisionBasis(db, aiActId, "Art. 30(1)-(4)").status).toBe("REQUIRES_UPDATE");
      expect(provisionBasis(db, omnibusId, "Art. 1(16)").status).toBe("VERIFIED");
      expect(changes(db, aiActId)).toEqual([expect.objectContaining({ action: "reference_update" })]);
      expect(changes(db, omnibusId)).toEqual([expect.objectContaining({ action: "reference_update" })]);
      seedReferenceData(db, loadReferenceSeed());
      expect(changes(db, aiActId)).toHaveLength(1);
      expect(changes(db, omnibusId)).toHaveLength(1);
    } finally {
      db.$client.close();
    }
  });

  it("seeds a fresh database at the current revision, with provision checks and a first verification entry, and no history noise", () => {
    const db = memoryDb();
    expect(sourceSeedMeta(db, GDPR)).toMatchObject({ seedRev: REV });
    // VERIFIED checks include the 2026-11 runs, Week 6 and Week 7 checks, and Art. 4(4).
    // Remaining corpus v2 (M12) agent proposals are UNVERIFIED.
    expect(listProvisionChecks(db, GDPR).filter((c) => c.status === "VERIFIED").map((c) => `${c.provision}:${c.status}:${c.verifiedDate}`)).toEqual([
      "Art. 12:VERIFIED:2026-12-10",
      "Art. 14(1):VERIFIED:2026-11-17",
      "Art. 14(2):VERIFIED:2026-11-17",
      "Art. 14(3):VERIFIED:2026-11-17",
      "Art. 15(1):VERIFIED:2026-11-17",
      "Art. 22(1):VERIFIED:2026-11-01",
      "Art. 22(2):VERIFIED:2026-11-01",
      "Art. 22(3):VERIFIED:2026-11-01",
      "Art. 22(4):VERIFIED:2026-11-01",
      "Art. 25:VERIFIED:2026-12-10",
      "Art. 28:VERIFIED:2026-12-10",
      "Art. 3:VERIFIED:2026-11-17",
      "Art. 32:VERIFIED:2026-12-10",
      "Art. 33:VERIFIED:2026-12-10",
      "Art. 34:VERIFIED:2026-12-10",
      "Art. 35(1):VERIFIED:2026-11-17",
      "Art. 35(11):VERIFIED:2026-12-10",
      "Art. 35(2):VERIFIED:2026-12-10",
      "Art. 35(3):VERIFIED:2026-11-17",
      "Art. 35(7):VERIFIED:2026-11-17",
      "Art. 35(9):VERIFIED:2026-12-10",
      "Art. 36(1):VERIFIED:2026-12-10",
      "Art. 4(4):VERIFIED:2026-12-10",
      "Art. 5:VERIFIED:2026-12-10",
      "Art. 6:VERIFIED:2026-12-10",
      "Art. 9:VERIFIED:2026-12-10",
      "Art. 99(2):VERIFIED:2026-11-01",
    ]);
    const proposals = listProvisionChecks(db, GDPR).filter((c) => c.status !== "VERIFIED");
    // Week 6, Week 7 and Art. 4(4) checks supersede the corresponding corpus v2 proposals.
    // Art. 4 retains 25 UNVERIFIED points other than (4).
    expect(proposals.length).toBe(43);
    expect(proposals.filter((c) => c.provision.startsWith("Art. 4(")).map((c) => c.provision)).not.toContain("Art. 4(4)");
    for (const c of proposals) expect(`${c.provision}:${c.status}:${c.verifiedDate}`).toMatch(/:UNVERIFIED:2026-12-04$/);
    // Provisions checked in the first run keep that run's verifier; the record's own (agent) verifier covers the rest.
    expect(listProvisionChecks(db, GDPR).find((c) => c.provision === "Art. 22(1)")!.verifiedBy).toMatch(/^claude-code build session 2026-11-01/);
    expect(listProvisionChecks(db, GDPR).find((c) => c.provision === "Art. 3")!.verifiedBy).toBe(gdprSeed.verification!.verifier);
    const history = lib.listVerificationHistory(db, GDPR);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ status: "VERIFIED", method: "agent", verifiedDate: "2026-11-17", verifiedBy: gdprSeed.verification!.verifier });
    expect(db.select().from(s.referenceChanges).all()).toEqual([]);
    expect(referenceDataStatus(db)).toMatchObject({ upToDate: true, pending: 0 });
    expect(lib.getSource(db, "us-colorado-sb24-205")?.subJurisdiction).toBe("US-CO");
  });

  it("a revision bump updates an untouched record and appends history", () => {
    const db = memoryDb();
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.url = "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng";
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)?.url).toBe("https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng");
    expect(sourceSeedMeta(db, GDPR)?.seedRev).toBe(NEXT);
    const h = changes(db, GDPR);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ action: "reference_update", note: `Reference update rev ${NEXT}.` });
    expect(h[0].changes).toEqual([{ field: "url", from: gdprSeed.url, to: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng" }]);
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
    // Applying the same seed again changes nothing.
    seedReferenceData(db, seed);
    expect(changes(db, GDPR)).toHaveLength(1);
  });

  it("refuses a revision that changes the legal status of a record staying VERIFIED, automatically and on acceptance", () => {
    const db = memoryDb();
    const before = lib.getSource(db, GDPR)!;
    expect(before.verificationStatus).toBe("VERIFIED");
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.legalStatus = "In force; applies from 25 May 2018 (UNCHECKED-STATEMENT-TEST)";
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)).toMatchObject({ legalStatus: before.legalStatus, verificationStatus: "VERIFIED" });
    expect(sourceSeedMeta(db, GDPR)?.seedRev).toBe(REV);
    expect(changes(db, GDPR)).toEqual([]);
    const [refused] = pendingReferenceUpdates(db, seed);
    expect(refused).toMatchObject({ key: GDPR, fromRev: REV, toRev: NEXT, refused: expect.stringMatching(/stays VERIFIED/) });
    expect(refused.changes.map((c) => c.field)).toEqual(["legalStatus"]);
    expect(referenceDataStatus(db, seed)).toMatchObject({ pending: 0, refused: 1 });
    expect(() => decideReferenceUpdate(db, "source", GDPR, "owner", seed)).toThrow(/stays VERIFIED/);
    expect(lib.getSource(db, GDPR)).toMatchObject({ legalStatus: before.legalStatus, verificationStatus: "VERIFIED" });
  });

  it("a local edit of a VERIFIED record's legal status never blocks a later revision that leaves the legal status alone", () => {
    const db = memoryDb();
    const current = lib.getSource(db, GDPR)!;
    expect(current.verificationStatus).toBe("VERIFIED");
    lib.updateSourceMetadata(db, GDPR, metadataOf(current, { legalStatus: "In force; applies from 25 May 2018 (owner's wording)" }));
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.url = "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng";
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)).toMatchObject({ url: current.url, legalStatus: "In force; applies from 25 May 2018 (owner's wording)" });
    const [pending] = pendingReferenceUpdates(db, seed);
    expect(pending).toMatchObject({ key: GDPR, fromRev: REV, toRev: NEXT });
    expect(pending.refused).toBeUndefined();
    expect(pending.changes.map((c) => c.field).sort()).toEqual(["legalStatus", "url"]);
    expect(referenceDataStatus(db, seed)).toMatchObject({ pending: 1, refused: 0 });
    decideReferenceUpdate(db, "source", GDPR, "owner", seed);
    expect(lib.getSource(db, GDPR)).toMatchObject({ url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng", legalStatus: current.legalStatus, verificationStatus: "VERIFIED" });
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
  });

  it("refuses a revision rewriting a VERIFIED record's legal status even when the record was edited locally", () => {
    const db = memoryDb();
    const current = lib.getSource(db, GDPR)!;
    lib.updateSourceMetadata(db, GDPR, metadataOf(current, { title: `${current.title} (local)` }));
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.legalStatus = "In force; applies from 25 May 2018 (UNCHECKED-STATEMENT-TEST)";
    });
    seedReferenceData(db, seed);
    expect(pendingReferenceUpdates(db, seed)[0]).toMatchObject({ key: GDPR, refused: expect.stringMatching(/stays VERIFIED/) });
    expect(() => decideReferenceUpdate(db, "source", GDPR, "owner", seed)).toThrow(/stays VERIFIED/);
    expect(lib.getSource(db, GDPR)).toMatchObject({ legalStatus: current.legalStatus, title: `${current.title} (local)` });
  });

  it("applies a revision that changes the legal status together with a non-VERIFIED status", () => {
    const db = memoryDb();
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.legalStatus = "In force; applies from 25 May 2018 (NEW-STATEMENT-TEST)";
      rec.verificationStatus = "REQUIRES_UPDATE";
      rec.verificationNotes = `${rec.verificationNotes} New legal-status statement not yet re-read (fictional test).`;
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)).toMatchObject({ legalStatus: "In force; applies from 25 May 2018 (NEW-STATEMENT-TEST)", verificationStatus: "REQUIRES_UPDATE" });
    expect(sourceSeedMeta(db, GDPR)?.seedRev).toBe(NEXT);
    expect(changes(db, GDPR)[0].changes.map((c) => c.field)).toEqual(expect.arrayContaining(["legalStatus", "verificationStatus"]));
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
  });

  it("the shipped CPPA revision reaches a database holding its VERIFIED rev 1 without tripping the legal-status guard", () => {
    const db = memoryDb();
    const CPPA = "us-ca-cppa-admt-regulations";
    const CPPA_REV1_LEGAL_STATUS = "Adopted by the Agency Board 24 July 2025; approved by the Office of Administrative Law 22 September 2025; effective 1 January 2026 (later compliance dates for some duties are in the regulations — not checked)";
    const shipped = (sourcesFile.sources as SeedRec[]).find((x) => x.id === CPPA)! as SeedRec & { legalStatus: string; verificationNotes: string };
    // The state rev 1 left: VERIFIED for the dates on the Agency's rulemaking page, before the M12 note.
    db.update(s.sources).set({ legalStatus: CPPA_REV1_LEGAL_STATUS, verificationStatus: "VERIFIED", verificationNotes: shipped.verificationNotes.split(" 2026-12-04 (agent, M12)")[0] }).where(eq(s.sources.id, CPPA)).run();
    db.delete(s.sourceProvisions).where(eq(s.sourceProvisions.sourceId, CPPA)).run();
    db.update(s.sources).set({ seedRev: 1, seedHash: lib.stateHash(lib.sourceState(db, lib.getSource(db, CPPA)!)) }).where(eq(s.sources.id, CPPA)).run();
    db.update(s.meta).set({ value: "before-m12" }).where(eq(s.meta.key, "seed_version")).run();

    seedReferenceData(db, loadReferenceSeed());

    expect(lib.getSource(db, CPPA)).toMatchObject({ legalStatus: shipped.legalStatus, verificationStatus: "REQUIRES_UPDATE", verificationNotes: shipped.verificationNotes });
    expect(sourceSeedMeta(db, CPPA)?.seedRev).toBe(shipped.rev);
    expect(changes(db, CPPA)[0]).toMatchObject({ action: "reference_update" });
    expect(pendingReferenceUpdates(db)).toEqual([]);
  });

  it("a revision that drops a provision check removes it from an untouched record, lists the removal, and lowers obligations citing it", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.addObligation(db, sys.id, { sourceId: GDPR, provision: "Art. 99(2)", obligation: "DROPPED-CHECK-TEST", actor: "controller", verificationStatus: "VERIFIED" });
    expect(ob.verificationStatus).toBe("VERIFIED");
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.verifiedProvisions = (rec.verifiedProvisions as unknown[]).filter((p) => provisionOf(p) !== "Art. 99(2)");
    });
    seedReferenceData(db, seed);
    expect(listProvisionChecks(db, GDPR).map((k) => k.provision)).not.toContain("Art. 99(2)");
    const h = changes(db, GDPR);
    expect(h[0]).toMatchObject({ action: "reference_update" });
    expect(h[0].changes).toEqual([{ field: "provision Art. 99(2)", from: expect.stringMatching(/^VERIFIED/), to: null }]);
    const effective = c.withEffectiveBasis(db, c.listObligations(db, sys.id)).find((o) => o.id === ob.id)!;
    expect(effective.verificationStatus).toBe("UNVERIFIED");
    expect(effective.basis.reason).toBe("Art. 99(2) is not recorded as verified on this source.");
  });

  it("lists the provision checks accepting a reference version would remove, and accepting takes its checks exactly", () => {
    const db = memoryDb();
    const current = lib.getSource(db, GDPR)!;
    lib.updateSourceMetadata(db, GDPR, metadataOf(current, { title: `${current.title} (local)` }));
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.verifiedProvisions = (rec.verifiedProvisions as unknown[]).filter((p) => provisionOf(p) !== "Art. 99(2)");
    });
    seedReferenceData(db, seed);
    expect(listProvisionChecks(db, GDPR).map((k) => k.provision)).toContain("Art. 99(2)");
    const [pending] = pendingReferenceUpdates(db, seed);
    expect(pending.changes).toContainEqual({ field: "provision Art. 99(2)", from: expect.stringMatching(/^VERIFIED/), to: null });
    decideReferenceUpdate(db, "source", GDPR, "owner", seed);
    expect(listProvisionChecks(db, GDPR).map((k) => k.provision)).not.toContain("Art. 99(2)");
    expect(changes(db, GDPR)[0].changes).toContainEqual({ field: "provision Art. 99(2)", from: expect.stringMatching(/^VERIFIED/), to: null });
  });

  it("never overwrites a locally edited record: it flags the newer version with a diff until it is accepted", () => {
    const db = memoryDb();
    const current = lib.getSource(db, GDPR)!;
    lib.updateSourceMetadata(db, GDPR, metadataOf(current, { subjects: [...current.subjects, "local-tag"] }));
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.url = "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng";
    });
    seedReferenceData(db, seed);
    expect(lib.getSource(db, GDPR)?.url).toBe(current.url);
    expect(lib.getSource(db, GDPR)?.subjects).toContain("local-tag");
    const pending = pendingReferenceUpdates(db, seed);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ entity: "source", key: GDPR, fromRev: REV, toRev: NEXT });
    expect(pending[0].changes.map((c) => c.field).sort()).toEqual(["subjects", "url"]);

    seedReferenceData(db, seed);
    expect(pendingReferenceUpdates(db, seed)).toHaveLength(1);
    decideReferenceUpdate(db, "source", GDPR, "owner", seed);
    expect(lib.getSource(db, GDPR)).toMatchObject({ url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng" });
    expect(lib.getSource(db, GDPR)?.subjects).not.toContain("local-tag");
    expect(pendingReferenceUpdates(db, seed)).toEqual([]);
    expect(changes(db, GDPR).map((c) => c.action)).toEqual(["reference_accepted", "edit"]);
    expect(() => decideReferenceUpdate(db, "source", GDPR, "owner", seed)).toThrow(/already been accepted/);
  });

  it("a reference update that changes the verification decision appends it to the verification history", () => {
    const db = memoryDb();
    const seed = seedWith((raw) => {
      const rec = raw.sources.sources.find((x) => x.id === GDPR)!;
      rec.rev = NEXT;
      rec.verificationStatus = "REQUIRES_UPDATE";
      rec.verificationNotes = `${rec.verificationNotes} Superseded text noted; re-read needed (fictional test).`;
      (rec.verifiedProvisions as unknown[]).push("Art. 14");
    });
    seedReferenceData(db, seed);
    const history = lib.listVerificationHistory(db, GDPR);
    expect(history).toHaveLength(2);
    // The record carries its own verifier (an agent check), so the new decision is recorded under it, not the file's run.
    expect(history[0]).toMatchObject({ status: "REQUIRES_UPDATE", method: "agent", verifiedDate: gdprSeed.verification!.date, verifiedBy: gdprSeed.verification!.verifier });
    expect(history[0].provisions).toContain("Art. 14");
    expect(listProvisionChecks(db, GDPR).find((k) => k.provision === "Art. 14")).toMatchObject({ status: "VERIFIED", verifiedDate: gdprSeed.verification!.date });
    expect(lib.getSource(db, GDPR)).toMatchObject({ verificationStatus: "REQUIRES_UPDATE" });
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

    expect(listProvisionChecks(db, GDPR).length).toBe(70); // 27 VERIFIED checks and 43 corpus v2 agent proposals
    expect(sourceSeedMeta(db, GDPR)?.seedRev).toBe(REV);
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
    });
    seedReferenceData(db, seed);
    const dev = db.select().from(s.regulatoryDevelopments).where(eq(s.regulatoryDevelopments.seedKey, devKey)).get()!;
    expect(dev).toMatchObject({ instrumentStatus: "In force (REV-2-TEST)", seedRev: 2 });
    const cmp = db.select().from(s.comparisonEntries).where(eq(s.comparisonEntries.id, cmpId)).get()!;
    expect(cmp).toMatchObject({ asOf: comparisonFile.asOf, seedRev: 2 });
    expect(cmp.summary).toMatch(/REV-2-TEST/);
    expect(changes(db, devKey, "development")[0]).toMatchObject({ action: "reference_update" });
    expect(changes(db, cmpId, "comparison")[0].changes.map((c) => c.field)).toEqual(["summary"]);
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
