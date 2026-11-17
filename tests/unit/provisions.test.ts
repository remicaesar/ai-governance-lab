import { describe, expect, it } from "vitest";
import { covers, deriveProvisionBasis, expandRange, parseProvisions } from "@/lib/sources/provisions";

const refs = (t: string) => parseProvisions(t).refs;

describe("provision references", () => {
  it("splits real citations into canonical atomic references", () => {
    expect(refs("Art. 26(1)-(2)")).toEqual(["Art. 26(1)", "Art. 26(2)"]);
    expect(refs("Art. 26(1),(2),(4)")).toEqual(["Art. 26(1)", "Art. 26(2)", "Art. 26(4)"]);
    expect(refs("Art. 6(2) and Annex III point 5(b)")).toEqual(["Art. 6(2)", "Annex III point 5(b)"]);
    expect(refs("Art. 3(3), 3(11); Art. 16")).toEqual(["Art. 3(3)", "Art. 3(11)", "Art. 16"]);
    expect(refs("GDPR Art. 22(1)-(3); CJEU C-634/21")).toEqual(["Art. 22(1)", "Art. 22(2)", "Art. 22(3)"]);
    expect(refs("Directive (EU) 2023/2225 Art. 18(1), 18(3) (via national transposition)")).toEqual(["Art. 18(1)", "Art. 18(3)"]);
    expect(refs("Art. 27(1) (as amended by Reg. (EU) 2026/1744 as to paras 4-5)")).toEqual(["Art. 27(1)"]);
    expect(refs("Art. 5(1)(ba)-(bb)")).toEqual(["Art. 5(1)(ba)", "Art. 5(1)(bb)"]);
    expect(refs("Arts. 13-15")).toEqual(["Art. 13", "Art. 14", "Art. 15"]);
    expect(refs("Articles 22 and 99")).toEqual(["Art. 22", "Art. 99"]);
    expect(refs("Article 26 paragraph 1")).toEqual(["Art. 26(1)"]);
    expect(refs("Part 1 §3 (trustworthiness characteristics)")).toEqual(["Part 1 Sec. 3"]);
    expect(refs("Art. 5(1)(i)-(iii)")).toEqual(["Art. 5(1)(i)", "Art. 5(1)(ii)", "Art. 5(1)(iii)"]);
  });

  it("keeps text with no provision reference whole, compared only for an exact match", () => {
    expect(parseProvisions("The five principles")).toEqual({ refs: ["The five principles"], structured: false });
    expect(covers("The five principles", "The five principles", false)).toBe(true);
    expect(covers("The five", "The five principles", false)).toBe(false);
  });

  it("falls back to the parent when a range cannot be expanded (stricter, never wider)", () => {
    expect(expandRange("1", "3")).toEqual(["1", "2", "3"]);
    expect(expandRange("a", "c")).toEqual(["a", "b", "c"]);
    expect(expandRange("3", "1")).toBeNull();
    expect(refs("Art. 5(1)(a)-(3)")).toEqual(["Art. 5(1)"]);
  });

  it("covers a provision's parts but never a different provision with the same prefix", () => {
    expect(covers("Art. 26", "Art. 26(1)(a)")).toBe(true);
    expect(covers("Art. 26(1)", "Art. 26(1)")).toBe(true);
    expect(covers("Art. 26(1)", "Art. 26")).toBe(false);
    expect(covers("Art. 2", "Art. 26")).toBe(false);
    expect(covers("Art. 6(1)", "Art. 6(10)")).toBe(false);
    expect(covers("Art. 5", "Art. 5a")).toBe(false);
    expect(covers("Annex I", "Annex III")).toBe(false);
    expect(covers("Annex III", "Annex III point 5(b)")).toBe(true);
  });
});

describe("basis derived from provision checks", () => {
  const verified = { verificationStatus: "VERIFIED" };
  const checks = [
    { provision: "Art. 22(1)", status: "VERIFIED" },
    { provision: "Art. 22(2)", status: "VERIFIED" },
    { provision: "Art. 26", status: "VERIFIED" },
    { provision: "Art. 26(3)", status: "REQUIRES_UPDATE" },
    { provision: "Art. 35", status: "UNVERIFIED" },
  ];

  it("is VERIFIED only when every cited provision falls under a VERIFIED check", () => {
    expect(deriveProvisionBasis(verified, checks, "Art. 22(1)").status).toBe("VERIFIED");
    expect(deriveProvisionBasis(verified, checks, "Art. 22(1)-(2)").status).toBe("VERIFIED");
    const partly = deriveProvisionBasis(verified, checks, "Art. 22(1)-(3)");
    expect(partly.status).toBe("UNVERIFIED");
    expect(partly.reason).toMatch(/Art\. 22\(3\) is not recorded as verified/);
  });

  it("names the provision that is not verified", () => {
    const b = deriveProvisionBasis(verified, checks, "Art. 14");
    expect(b.status).toBe("UNVERIFIED");
    expect(b.reason).toBe("Art. 14 is not recorded as verified on this source.");
  });

  it("uses the most specific check, and a weaker check on a part lowers the whole", () => {
    expect(deriveProvisionBasis(verified, checks, "Art. 26(1)").status).toBe("VERIFIED");
    expect(deriveProvisionBasis(verified, checks, "Art. 26(3)(a)").status).toBe("REQUIRES_UPDATE");
    expect(deriveProvisionBasis(verified, checks, "Art. 26").status).toBe("REQUIRES_UPDATE");
    expect(deriveProvisionBasis(verified, checks, "Art. 35").status).toBe("UNVERIFIED");
  });

  it("is capped by the source's own status", () => {
    expect(deriveProvisionBasis({ verificationStatus: "UNVERIFIED" }, checks, "Art. 22(1)").status).toBe("UNVERIFIED");
    const outdated = deriveProvisionBasis({ verificationStatus: "REQUIRES_UPDATE" }, checks, "Art. 22(1)");
    expect(outdated.status).toBe("REQUIRES_UPDATE");
    expect(outdated.reason).toMatch(/source itself/);
    expect(deriveProvisionBasis(null, checks, "Art. 22(1)").status).toBe("UNVERIFIED");
  });
});
