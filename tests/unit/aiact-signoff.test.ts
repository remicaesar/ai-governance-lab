import { describe, expect, it } from "vitest";
import { listProvisionChecks, provisionBasis } from "@/lib/services/provisions";
import { getCase } from "@/lib/content/cases";
import { memoryDb } from "./helpers";

const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const CONSOLIDATED = "eu-ai-act-consolidated";
const OWNER = "Emir Murat Sezer";

/** The owner's 2026-12-01 sign-off of the agent re-check of the AI Act against Regulation (EU) 2026/1744. */
describe("AI Act sign-off of 2026-12-01", () => {
  const db = memoryDb();
  const status = (sourceId: string, provision: string) => provisionBasis(db, sourceId, provision).status;

  it("round 1: the provisions 2026/1744 left unchanged resolve VERIFIED on the AI Act record", () => {
    for (const p of ["Art. 16", "Art. 16(a)", "Art. 49", "Art. 49(2)", "Art. 25(1)", "Art. 25(3)", "Art. 25(5)", "Art. 43(1)", "Art. 43(2)", "Art. 43(4)", "Art. 43(5)", "Art. 43(6)", "Art. 111(1)", "Art. 111(3)"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
    }
    for (const point of ["1", "2", "3", "4", "5(a)", "5(b)", "5(c)", "5(d)", "6", "7", "8"]) {
      expect(status(AIA, `Annex III point ${point}`), point).toBe("VERIFIED");
    }
    expect(status(AIA, "Art. 6(2) and Annex III point 5(b)")).toBe("VERIFIED");
  });

  it("round 1 and 2: the amending provisions resolve VERIFIED on the Regulation (EU) 2026/1744 record", () => {
    for (const p of ["Art. 1(12)", "Art. 1(19)", "Art. 1(38)(b)", "Art. 1(39)(a)", "Art. 1(42)"]) expect(status(OMNIBUS, p), p).toBe("VERIFIED");
    // Only point (b) of Art. 1(38) was signed off.
    expect(status(OMNIBUS, "Art. 1(38)(a)")).toBe("UNVERIFIED");
    expect(status(OMNIBUS, "Art. 1(38)(c)")).toBe("UNVERIFIED");
    expect(status(OMNIBUS, "Art. 1(38)")).toBe("UNVERIFIED");
  });

  it("the replaced paragraphs and Art. 99(4) stay REQUIRES UPDATE on the AI Act record; Art. 99(3) and (5) keep their check", () => {
    for (const p of ["Art. 25(2)", "Art. 25(4)", "Art. 43(3)", "Art. 111(2)", "Art. 99(4)", "Art. 4", "Art. 113"]) expect(status(AIA, p), p).toBe("REQUIRES_UPDATE");
    expect(status(AIA, "Art. 99(3)")).toBe("VERIFIED");
    expect(status(AIA, "Art. 99(5)")).toBe("VERIFIED");
    // Art. 99(4) was not part of the owner's sign-off: the REQUIRES UPDATE mark is an agent check.
    const art994 = listProvisionChecks(db, AIA).find((c) => c.provision === "Art. 99(4)")!;
    expect(art994.verifiedBy).toBe("Claude (agent, aigl-aiact-signoff), counsel to re-check");
  });

  it("each signed-off check names the owner, the date and what was read; the interpretation is labelled", () => {
    const signed = [...listProvisionChecks(db, AIA), ...listProvisionChecks(db, OMNIBUS)].filter((c) => c.verifiedBy === OWNER);
    expect(signed.length).toBeGreaterThan(0);
    expect(signed.map((c) => c.provision)).not.toContain("Art. 99(4)");
    for (const c of signed) {
      // 2026-12-17: the owner's sign-off of packs 1-3 (tests/unit/aiact-signoff-p01.test.ts).
      expect(["2026-12-01", "2026-12-17"], c.provision).toContain(c.verifiedDate);
      expect(c.note, c.provision).toMatch(/32024R1689|32026R1744/);
    }
    const first = signed.filter((c) => c.verifiedDate === "2026-12-01").map((c) => c.provision);
    for (const p of ["Art. 16", "Art. 25(1)", "Art. 43(1)", "Art. 49", "Art. 111(1)", "Art. 1(12)", "Art. 1(19)", "Art. 1(38)(b)", "Art. 1(39)(a)", "Art. 1(42)"]) expect(first, p).toContain(p);
    const interp = listProvisionChecks(db, OMNIBUS).find((c) => c.provision === "Art. 1(39)(a)")!;
    expect(interp.note).toContain("Interpretation, counsel to re-check");
    expect(interp.note).toMatch(/2 December 2027 for Annex III systems and 2 August 2028 for Annex I systems/);
    // The consolidated record was not part of this sign-off; the owner signed some of its checks on 2026-12-17.
    expect(listProvisionChecks(db, CONSOLIDATED).filter((c) => c.verifiedBy === OWNER).every((c) => c.verifiedDate === "2026-12-17")).toBe(true);
    expect(status(CONSOLIDATED, "Art. 16")).toBe("UNVERIFIED");
  });

  it("the Quillmere provider-obligations row reflects the Art. 16 sign-off and the 2026-12-10 Art. 3(11) check, and its stored status stays UNVERIFIED", () => {
    const pack = getCase("fintech-credit-scoring")!.pack;
    expect(pack.rev).toBe(4);
    const row = pack.obligations.find((o) => o.key === "aia-provider-role")!;
    expect(row.applicabilityRationale).not.toMatch(/not re-read/);
    expect(row.applicabilityRationale).toContain("2026-12-01");
    expect(row.applicabilityRationale).toContain("2026-12-10");
    expect(status(AIA, "Art. 16")).toBe("VERIFIED");
    // Every cited provision is verified now; the stored status is the learner's to raise.
    expect(provisionBasis(db, AIA, row.provision).status).toBe("VERIFIED");
    expect(row.verificationStatus).toBe("UNVERIFIED");
  });
});
