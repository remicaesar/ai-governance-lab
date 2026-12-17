import { describe, expect, it } from "vitest";
import { listProvisionChecks, provisionBasis } from "@/lib/services/provisions";
import { CORPORA, corpusWithStatus } from "@/lib/corpus";
import { catalogueStatus } from "@/lib/tide/provision-catalogue";
import sourcesFile from "@/data/seed/sources.json";
import { memoryDb } from "./helpers";

const AIA = "eu-ai-act-2024-1689";
const CONSOLIDATED = "eu-ai-act-consolidated";
const GDPR = "eu-gdpr-2016-679";
const TASK = "Claude (agent, aigl-edu-art53-verify), counsel to re-check";
const V1 = "Claude (agent, aigl-m6-corpus-v1), counsel to re-check";
const V2 = "Claude (agent, aigl-m12-corpus-v2), counsel to re-check";

type Entry = string | { provision: string; status?: string; note?: string; verifiedBy?: string; date?: string };
const record = (id: string) => (sourcesFile.sources as { id: string; provisions: string[]; verifiedProvisions: Entry[] }[]).find((s) => s.id === id)!;
const entries = (id: string) => record(id).verifiedProvisions.filter((e): e is Exclude<Entry, string> => typeof e !== "string");

/**
 * Agent check of 2026-12-10 (aigl-edu-art53-verify) of the provisions the AI Act core task (#77) and the Week 2 task (#78) held
 * back only because Week 2 lessons named them as not yet verified: AI Act Art. 53, Annex IV (its introductory words and points 1-9),
 * Art. 78 and Art. 101, and GDPR Art. 4(4). Each was compared verbatim between the OJ text and the consolidated text; Regulation (EU)
 * 2026/1744 amends none of them, so each is VERIFIED, with the 'counsel to re-check' label.
 */
describe("Art. 53, Annex IV, Art. 78, Art. 101 and GDPR Art. 4(4) checked on 2026-12-10", () => {
  const db = memoryDb();
  const status = (sourceId: string, provision: string) => provisionBasis(db, sourceId, provision).status;

  it("Art. 53, the whole article and each paragraph and point, resolves VERIFIED on the AI Act and consolidated records", () => {
    for (const p of ["Art. 53", "Art. 53(1)", "Art. 53(1)(a)", "Art. 53(1)(b)", "Art. 53(1)(c)", "Art. 53(1)(d)", "Art. 53(2)", "Art. 53(3)", "Art. 53(4)", "Art. 53(5)", "Art. 53(6)", "Art. 53(7)"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
      expect(status(CONSOLIDATED, p), p).toBe("VERIFIED");
    }
  });

  it("Annex IV, its introductory words and every point, resolves VERIFIED on the AI Act and consolidated records", () => {
    const points = Array.from({ length: 9 }, (_, i) => `Annex IV point ${i + 1}`);
    for (const p of ["Annex IV", ...points, "Annex IV point 1(b)", "Annex IV point 2(a)", "Annex IV point 2(f)", "Annex IV point 2(g)"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
      expect(status(CONSOLIDATED, p), p).toBe("VERIFIED");
    }
  });

  it("Art. 78 and Art. 101 resolve VERIFIED on the AI Act record", () => {
    for (const p of ["Art. 78", "Art. 78(1)", "Art. 78(1)(a)", "Art. 78(2)", "Art. 78(3)", "Art. 101", "Art. 101(1)", "Art. 101(1)(c)", "Art. 101(2)", "Art. 101(5)"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
    }
  });

  it("GDPR Art. 4(4) resolves VERIFIED; the rest of Art. 4 keeps its corpus v2 proposal, narrowed so that it no longer lowers point (4)", () => {
    expect(status(GDPR, "Art. 4(4)")).toBe("VERIFIED");
    for (const p of ["Art. 4", "Art. 4(1)", "Art. 4(11)", "Art. 4(26)"]) expect(status(GDPR, p), p).toBe("UNVERIFIED");
    const art4 = entries(GDPR).filter((e) => /^Art\. 4\b/.test(e.provision));
    expect(art4.map((e) => [e.provision, e.status, e.verifiedBy])).toEqual([
      ["Art. 4(1)-(3),(5)-(26)", "UNVERIFIED", V2],
      ["Art. 4(4)", "VERIFIED", TASK],
    ]);
  });

  it("each check of this task is a dated agent check that names the texts read and quotes only what they say", () => {
    const mine = [AIA, CONSOLIDATED, GDPR].flatMap((id) => entries(id).filter((e) => e.verifiedBy === TASK).map((e) => ({ id, e })));
    expect(mine.map(({ id, e }) => `${id} ${e.provision}`).sort()).toEqual([`${AIA} Art. 78`, `${AIA} Art. 101`, `${GDPR} Art. 4(4)`].sort());
    // The owner signed off this task's checks of Art. 53 and Annex IV on 2026-12-17 (tests/unit/aiact-signoff-p01.test.ts);
    // each keeps this task's note after the sign-off prefix.
    const signed = [AIA, CONSOLIDATED].flatMap((id) => entries(id).filter((e) => e.note?.includes("of the agent check by Claude (agent, aigl-edu-art53-verify) on 2026-12-10: ")).map((e) => `${id} ${e.provision}`));
    expect(signed.sort()).toEqual(
      [
        `${AIA} Art. 53; Art. 53(1)-(7)`,
        `${AIA} Annex IV; ${Array.from({ length: 9 }, (_, i) => `Annex IV point ${i + 1}`).join("; ")}`,
        `${CONSOLIDATED} Art. 53`,
        `${CONSOLIDATED} Annex IV`,
      ].sort(),
    );
    for (const { id, e } of mine) {
      const at = `${id} ${e.provision}`;
      expect(e.status, at).toBe("VERIFIED");
      expect(e.date, at).toBe("2026-12-10");
      expect(e.note, at).toContain("2026-12-10");
      for (const text of id === GDPR ? ["32016R0679", "02016R0679-20160504"] : ["32024R1689", "02024R1689-20260727"]) expect(e.note, at).toContain(text);
    }
    const stored = listProvisionChecks(db, AIA).find((c) => c.provision === "Art. 78")!;
    expect(stored.verifiedBy).toBe(TASK);
    expect(stored.verifiedDate).toBe("2026-12-10");
  });

  it("no corpus v1 proposal remains (Art. 4a, the last, moved to the 2026/1744 and consolidated records on 2026-12-17)", () => {
    const left = [AIA, CONSOLIDATED].flatMap((id) => entries(id).filter((e) => e.verifiedBy === V1).map((e) => `${id} ${e.provision}`));
    expect(left).toEqual([]);
  });

  it("the corpus chunks of Art. 53, Annex IV and GDPR Art. 4(4) now show VERIFIED; the TIDE catalogue follows", () => {
    const aia = corpusWithStatus(CORPORA.find((c) => c.sourceId === AIA)!).chunks;
    const ours = aia.filter((c) => c.reference.startsWith("Art. 53") || c.reference.startsWith("Annex IV"));
    expect(ours.length).toBeGreaterThan(30);
    for (const c of ours) expect(c.status, c.reference).toBe("VERIFIED");
    const gdpr = corpusWithStatus(CORPORA.find((c) => c.sourceId === GDPR)!).chunks;
    expect(gdpr.find((c) => c.reference === "Art. 4(4)")!.status).toBe("VERIFIED");
    expect(gdpr.find((c) => c.reference === "Art. 4(1)")!.status).toBe("UNVERIFIED");
    for (const p of ["Art. 53(1)", "Art. 53(2)", "Annex IV point 2", "Annex IV point 9", "Art. 78", "Art. 101"]) expect(catalogueStatus(p), p).toBe("VERIFIED");
  });
});
