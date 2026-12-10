import { describe, expect, it } from "vitest";
import { listProvisionChecks, provisionBasis } from "@/lib/services/provisions";
import { CORPORA, corpusWithStatus } from "@/lib/corpus";
import sourcesFile from "@/data/seed/sources.json";
import { memoryDb } from "./helpers";

const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const CONSOLIDATED = "eu-ai-act-consolidated";
const TASK = "Claude (agent, aigl-edu-aiact-core), counsel to re-check";
const V1 = "Claude (agent, aigl-m6-corpus-v1), counsel to re-check";

type Entry = string | { provision: string; status?: string; note?: string; verifiedBy?: string; date?: string; deleted?: boolean };
const record = (id: string) => (sourcesFile.sources as { id: string; provisions: string[]; verifiedProvisions: Entry[] }[]).find((s) => s.id === id)!;
const entries = (id: string) => record(id).verifiedProvisions.filter((e): e is Exclude<Entry, string> => typeof e !== "string");

/**
 * Agent re-check of 2026-12-10 (aigl-edu-aiact-core) of the AI Act provisions Weeks 4-7 rest on: the corpus v1 proposals for
 * Arts. 9-15, 19, 72 and 73 (Art. 53 and Annex IV held), and the provider, sandbox, governance, enforcement and GPAI-fine articles the record
 * did not list. VERIFIED where Regulation (EU) 2026/1744 left the text alone, REQUIRES UPDATE where it replaced it, with the
 * amending points verified on the 2026/1744 record and the amended text on the consolidated record.
 */
describe("AI Act core provisions re-checked on 2026-12-10", () => {
  const db = memoryDb();
  const status = (sourceId: string, provision: string) => provisionBasis(db, sourceId, provision).status;

  it("the corpus v1 provisions 2026/1744 left unchanged resolve VERIFIED on the AI Act record", () => {
    for (const p of ["Art. 9(1)", "Art. 9(2)(a)", "Art. 9(8)", "Art. 10(2)", "Art. 10(3)", "Art. 10(4)", "Art. 11(2)", "Art. 11(3)", "Art. 12(1)", "Art. 12(3)", "Art. 13(3)(b)", "Art. 14(4)(e)", "Art. 15(5)", "Art. 19(1)", "Art. 72(1)", "Art. 72(4)", "Art. 73(2)", "Art. 73(11)"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
    }
  });

  it("the paragraphs 2026/1744 replaced or deleted stay REQUIRES UPDATE; no check covers the whole article", () => {
    for (const p of ["Art. 10(1)", "Art. 10(5)", "Art. 10(6)", "Art. 11(1)", "Art. 72(3)"]) expect(status(AIA, p), p).toBe("REQUIRES_UPDATE");
    // A citation no check covers is UNVERIFIED (deriveProvisionBasis): the checks are per paragraph, never of the whole article.
    for (const p of ["Art. 10", "Art. 11", "Art. 72"]) expect(status(AIA, p), p).toBe("UNVERIFIED");
    // Art. 4a is outside this re-check: its corpus v1 proposal is untouched.
    expect(status(AIA, "Art. 4a(1)")).toBe("UNVERIFIED");
    const art4a = entries(AIA).find((e) => e.provision === "Art. 4a(1)-(2)")!;
    expect(art4a.verifiedBy).toBe(V1);
  });

  it("holds Art. 53 at its corpus v1 proposal while Week 2 lesson (c) still names it as not yet verified", () => {
    for (const p of ["Art. 53", "Art. 53(1)", "Art. 53(1)(a)", "Art. 53(4)"]) {
      expect(status(AIA, p), p).toBe("UNVERIFIED");
      expect(status(CONSOLIDATED, p), p).toBe("UNVERIFIED");
    }
    expect(entries(AIA).find((e) => e.provision === "Art. 53(1)-(7)")!.verifiedBy).toBe(V1);
    expect(entries(CONSOLIDATED).find((e) => e.provision === "Art. 53")!.verifiedBy).toBe(V1);
  });

  it("holds Annex IV at its corpus v1 proposal while Week 2 lesson (b) still says it is not verified in this library", () => {
    const points = Array.from({ length: 9 }, (_, i) => `Annex IV point ${i + 1}`);
    for (const p of ["Annex IV", ...points, "Annex IV point 2(a)", "Annex IV point 2(f)"]) {
      expect(status(AIA, p), p).toBe("UNVERIFIED");
      expect(status(CONSOLIDATED, p), p).toBe("UNVERIFIED");
    }
    const aia = entries(AIA).filter((e) => e.provision.includes("Annex IV"));
    expect(aia.map((e) => [e.provision, e.status, e.verifiedBy, e.date])).toEqual([[points.join("; "), "UNVERIFIED", V1, "2026-12-03"]]);
    expect(entries(CONSOLIDATED).find((e) => e.provision === "Annex IV")!.verifiedBy).toBe(V1);
  });

  it("adds the provider, standards, sandbox, governance, enforcement and GPAI-fine articles to the record, each with its status", () => {
    const listed = record(AIA).provisions;
    for (const n of [17, 23, 24, 40, 41, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 74, 75, 76, 77, 78, 79, 81, 82, 83, 84, 85, 87, 88, 89, 90, 91, 92, 93, 94, 101]) {
      expect(listed, `Art. ${n}`).toContain(`Art. ${n}`);
    }
    for (const p of ["Art. 17(1)(g)", "Art. 17(3)", "Art. 23", "Art. 24(1)", "Art. 40(1)", "Art. 41", "Art. 57(6)", "Art. 57(9)(a)", "Art. 57(12)", "Art. 58(4)", "Art. 59", "Art. 60(4)", "Art. 60(7)", "Art. 61", "Art. 62", "Art. 63(2)", "Art. 64(1)", "Art. 65", "Art. 66", "Art. 67", "Art. 68(3)", "Art. 69(1)", "Art. 70(1)", "Art. 70(9)", "Art. 74(12)", "Art. 74(13)", "Art. 75(2)", "Art. 75(3)", "Art. 76(3)", "Art. 77(3)", "Art. 79(5)", "Art. 81", "Art. 82(1)", "Art. 83(1)", "Art. 84", "Art. 85", "Art. 86(1)", "Art. 86(2)", "Art. 86(3)", "Art. 87", "Art. 88(1)", "Art. 89(2)", "Art. 90", "Art. 91", "Art. 92(3)", "Art. 93(1)(c)", "Art. 94"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
    }
    for (const p of ["Art. 17(2)", "Art. 40(2)", "Art. 57(1)", "Art. 57(3)", "Art. 57(5)", "Art. 57(9)(e)", "Art. 57(10)", "Art. 57(14)", "Art. 58(1)", "Art. 60(1)", "Art. 60(2)", "Art. 63(1)", "Art. 69(2)", "Art. 70(8)", "Art. 75(1)", "Art. 76(1)", "Art. 77(1)"]) {
      expect(status(AIA, p), p).toBe("REQUIRES_UPDATE");
    }
    // An article one of whose paragraphs was replaced is checked paragraph by paragraph, so no check covers a citation of the whole.
    for (const p of ["Art. 17", "Art. 57", "Art. 75", "Art. 77"]) expect(status(AIA, p), p).toBe("UNVERIFIED");
    // Paragraphs and articles 2026/1744 inserted are not in this text: they are read on the 2026/1744 and consolidated records.
    for (const p of ["Art. 57(3a)", "Art. 64(3)", "Art. 75(1a)", "Art. 77(1a)", "Art. 60a", "Art. 75a"]) expect(status(AIA, p), p).toBe("UNVERIFIED");
    // Arts. 78 and 101 are listed but held without a check while Week 2 lesson (a) names them as not verified in this library.
    for (const p of ["Art. 78", "Art. 78(1)", "Art. 101", "Art. 101(1)"]) expect(status(AIA, p), p).toBe("UNVERIFIED");
    expect(entries(AIA).filter((e) => /^Art\. (78|101)\b/.test(e.provision))).toEqual([]);
  });

  it("verifies the amending points on the 2026/1744 record, replacing the corpus v1 proposals", () => {
    for (const p of ["Art. 1(9)", "Art. 1(10)", "Art. 1(11)", "Art. 1(17)", "Art. 1(18)", "Art. 1(22)", "Art. 1(23)", "Art. 1(24)", "Art. 1(25)", "Art. 1(26)", "Art. 1(27)", "Art. 1(28)", "Art. 1(29)", "Art. 1(30)", "Art. 1(31)", "Art. 1(31)(c)", "Art. 1(32)", "Art. 1(33)", "Art. 1(34)"]) {
      expect(status(OMNIBUS, p), p).toBe("VERIFIED");
    }
    expect(entries(OMNIBUS).some((e) => e.verifiedBy === V1)).toBe(false);
  });

  it("verifies the amended and inserted articles on the consolidated record, replacing the corpus v1 proposals", () => {
    for (const p of ["Art. 9", "Art. 10(1)", "Art. 11(1)", "Art. 13", "Art. 72(3)", "Art. 73", "Art. 17(2)", "Art. 40(2)", "Art. 57(3a)", "Art. 60a", "Art. 64(3)", "Art. 75(1a)", "Art. 75a(4)", "Art. 75c(5)", "Art. 75d", "Art. 77(1b)"]) {
      expect(status(CONSOLIDATED, p), p).toBe("VERIFIED");
    }
    expect(entries(CONSOLIDATED).filter((e) => e.verifiedBy === V1).map((e) => e.provision)).toEqual(["Art. 53", "Annex IV"]);
  });

  it("each check of this task is a dated agent check that says what it read; no corpus v1 proposal remains except Arts. 4a and 53 and Annex IV", () => {
    const mine = [AIA, OMNIBUS, CONSOLIDATED].flatMap((id) => entries(id).filter((e) => e.verifiedBy === TASK).map((e) => ({ id, e })));
    expect(mine.length).toBeGreaterThan(60);
    for (const { id, e } of mine) {
      const at = `${id} ${e.provision}`;
      expect(e.date, at).toBe("2026-12-10");
      expect(e.status, at).toMatch(/^(VERIFIED|REQUIRES_UPDATE)$/);
      expect(e.note, at).toContain("2026-12-10");
      if (e.status === "VERIFIED") expect(e.note, at).toMatch(/32024R1689|32026R1744|02024R1689-20260727/);
      else expect(e.note, at).toMatch(/2026\/1744 Art\. 1\(\d+\)/);
    }
    const left = [AIA, OMNIBUS, CONSOLIDATED].flatMap((id) => entries(id).filter((e) => e.verifiedBy === V1).map((e) => `${id} ${e.provision}`));
    expect(left.sort()).toEqual([`${AIA} Art. 4a(1)-(2)`, `${AIA} Art. 53(1)-(7)`, `${AIA} ${Array.from({ length: 9 }, (_, i) => `Annex IV point ${i + 1}`).join("; ")}`, `${CONSOLIDATED} Art. 53`, `${CONSOLIDATED} Annex IV`].sort());
    const stored = listProvisionChecks(db, AIA).find((c) => c.provision === "Art. 9(1)")!;
    expect(stored.verifiedBy).toBe(TASK);
    expect(stored.verifiedDate).toBe("2026-12-10");
  });

  it("the corpus v1 chunks now show VERIFIED for unchanged text, REQUIRES UPDATE for replaced text and UNVERIFIED only for Arts. 4a and 53 and Annex IV", () => {
    const chunks = corpusWithStatus(CORPORA.find((c) => c.sourceId === AIA)!).chunks;
    for (const c of chunks) {
      const replaced = /^Art\. (10(\(1\)|\(6\))?|11(\(1\))?|72(\(3\))?)$/.test(c.reference) || /^Art\. (10\((1|6)\)|11\(1\)|72\(3\))\(/.test(c.reference);
      if (c.reference.startsWith("Art. 4a") || c.reference.startsWith("Art. 53") || c.reference.startsWith("Annex IV")) expect(c.status, c.reference).toBe("UNVERIFIED");
      else if (replaced) expect(c.status, c.reference).toBe("REQUIRES_UPDATE");
      else expect(c.status, c.reference).toBe("VERIFIED");
    }
  });
});
