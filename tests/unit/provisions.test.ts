import { describe, expect, it } from "vitest";
import { covers, deriveProvisionBasis, expandRange, instrumentKey, parseProvisions, recordInstrument, splitReference } from "@/lib/sources/provisions";

const refs = (t: string) => parseProvisions(t).refs;

describe("provision references", () => {
  it("splits real citations into canonical atomic references", () => {
    expect(refs("Art. 26(1)-(2)")).toEqual(["Art. 26(1)", "Art. 26(2)"]);
    expect(refs("Art. 26(1),(2),(4)")).toEqual(["Art. 26(1)", "Art. 26(2)", "Art. 26(4)"]);
    expect(refs("Art. 6(2) and Annex III point 5(b)")).toEqual(["Art. 6(2)", "Annex III point 5(b)"]);
    expect(refs("Art. 3(3), 3(11); Art. 16")).toEqual(["Art. 3(3)", "Art. 3(11)", "Art. 16"]);
    expect(refs("GDPR Art. 22(1)-(3); CJEU C-634/21")).toEqual(["GDPR Art. 22(1)", "GDPR Art. 22(2)", "GDPR Art. 22(3)"]);
    expect(refs("Directive (EU) 2023/2225 Art. 18(1), 18(3) (via national transposition)")).toEqual(["Directive (EU) 2023/2225 Art. 18(1)", "Directive (EU) 2023/2225 Art. 18(3)"]);
    expect(refs("Art. 27(1) (as amended by Reg. (EU) 2026/1744 as to paras 4-5)")).toEqual(["Art. 27(1)"]);
    expect(refs("Art. 5(1)(ba)-(bb)")).toEqual(["Art. 5(1)(ba)", "Art. 5(1)(bb)"]);
    expect(refs("Arts. 13-15")).toEqual(["Art. 13", "Art. 14", "Art. 15"]);
    expect(refs("Articles 22 and 99")).toEqual(["Art. 22", "Art. 99"]);
    expect(refs("Article 26 paragraph 1")).toEqual(["Art. 26(1)"]);
    expect(refs("Part 1 §3 (trustworthiness characteristics)")).toEqual(["Part 1 Sec. 3"]);
    expect(refs("Art. 5(1)(i)-(iii)")).toEqual(["Art. 5(1)(i)", "Art. 5(1)(ii)", "Art. 5(1)(iii)"]);
  });

  it("reads an annex's Part as part of the annex reference (Cyber Resilience Act Annex I)", () => {
    expect(refs("Annex I Part II(1)")).toEqual(["Annex I Part II(1)"]);
    expect(refs("Annex I Part I(2)(a)-(c)")).toEqual(["Annex I Part I(2)(a)", "Annex I Part I(2)(b)", "Annex I Part I(2)(c)"]);
    expect(refs("Annex I Part I; Annex IV point 2")).toEqual(["Annex I Part I", "Annex IV point 2"]);
    expect(covers("Annex I", "Annex I Part II(1)")).toBe(true);
    expect(covers("Annex I Part II", "Annex I Part II(1)")).toBe(true);
    expect(covers("Annex I Part I", "Annex I Part II(1)")).toBe(false);
  });

  it("does not read a gloss on the cited provision as a provision of its own", () => {
    expect(refs("Art. 1(6) (new AI Act Art. 4a)")).toEqual(["Art. 1(6)"]);
    expect(refs("Art. 1(5) (new Art. 4 AI Act)")).toEqual(["Art. 1(5)"]);
    expect(refs("Art. 1(6) (i.e. AI Act Art. 4a); Art. 4")).toEqual(["Art. 1(6)", "Art. 4"]);
    // A parenthetical that cites rather than describes is still read.
    expect(refs("AI Act Art. 4 (as replaced by Reg. (EU) 2026/1744 Art. 1(5))")).toEqual(["AI Act Art. 4", "Reg. (EU) 2026/1744 Art. 1(5)"]);
  });

  it("does not read a judgment's operative part as a Part of an instrument", () => {
    expect(parseProvisions("Operative part 1")).toEqual({ refs: ["Operative part 1"], structured: false });
    expect(parseProvisions("C-203/22, operative part 1").structured).toBe(false);
    expect(parseProvisions("Operative part").structured).toBe(false);
    expect(refs("Part 1 §3 (trustworthiness characteristics)")).toEqual(["Part 1 Sec. 3"]);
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

  it("keeps an instrument designation immediately before a reference as part of it", () => {
    expect(refs("AI Act Art. 4 (as replaced by Reg. (EU) 2026/1744 Art. 1(5))")).toEqual(["AI Act Art. 4", "Reg. (EU) 2026/1744 Art. 1(5)"]);
    expect(refs("GDPR Arts. 22 and 99; Art. 5")).toEqual(["GDPR Art. 22", "GDPR Art. 99", "Art. 5"]);
    expect(splitReference("Reg. (EU) 2026/1744 Art. 1(5)")).toEqual({ instrument: "Reg. (EU) 2026/1744", provision: "Art. 1(5)" });
    expect(instrumentKey("GDPR")).toBe(instrumentKey("Regulation (EU) 2016/679"));
    expect(instrumentKey("AI  Act")).toBe(instrumentKey("reg. (EU) 2024/1689"));
    expect(instrumentKey("Directive (EU) 2023/2225")).not.toBe(instrumentKey("Regulation (EU) 2023/2225"));
  });

  it("covers a qualified reference only by a check for the same instrument, or by an unqualified check on that instrument's own record", () => {
    expect(covers("GDPR Art. 22", "Regulation (EU) 2016/679 Art. 22(1)")).toBe(true);
    expect(covers("GDPR Art. 22", "AI Act Art. 22(1)")).toBe(false);
    expect(covers("Art. 4", "AI Act Art. 4", true, instrumentKey("Regulation (EU) 2026/1744"))).toBe(false);
    expect(covers("Art. 4", "AI Act Art. 4", true, instrumentKey("Regulation (EU) 2024/1689"))).toBe(true);
    expect(covers("Art. 4", "AI Act Art. 4")).toBe(false);
  });

  it("takes a record's own instrument from the designation its title starts with", () => {
    expect(recordInstrument("Regulation (EU) 2016/679 (General Data Protection Regulation)")).toBe(instrumentKey("GDPR"));
    expect(recordInstrument("Regulation (EU) 2026/1744 amending Regulations (EU) 2024/1689, (EU) 2018/1139")).toBe(instrumentKey("Reg. (EU) 2026/1744"));
    expect(recordInstrument("Case C-634/21, OQ v Land Hessen")).toBeNull();
    expect(recordInstrument("AI Act — Shaping Europe's digital future (European Commission policy page)")).toBeNull();
  });

  it("does not treat a page whose title starts with a short name as that instrument", () => {
    const page = { verificationStatus: "VERIFIED", title: "AI Act — Shaping Europe's digital future (European Commission policy page)" };
    expect(deriveProvisionBasis(page, [{ provision: "Art. 6", status: "VERIFIED" }], "AI Act Art. 6(2)").status).toBe("UNVERIFIED");
    const act = { verificationStatus: "VERIFIED", title: "Regulation (EU) 2024/1689 laying down harmonised rules on artificial intelligence (Artificial Intelligence Act)" };
    expect(deriveProvisionBasis(act, [{ provision: "Art. 26(1)", status: "VERIFIED" }], "AI Act Art. 26(1)").status).toBe("VERIFIED");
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

  it("takes the weakest covering check, names the most specific one, and a weaker check on a part lowers the whole", () => {
    expect(deriveProvisionBasis(verified, checks, "Art. 26(1)").status).toBe("VERIFIED");
    const part = deriveProvisionBasis(verified, checks, "Art. 26(3)(a)");
    expect(part.status).toBe("REQUIRES_UPDATE");
    expect(part.refs[0].checkedAs).toBe("Art. 26(3)");
    expect(deriveProvisionBasis(verified, checks, "Art. 26").status).toBe("REQUIRES_UPDATE");
    expect(deriveProvisionBasis(verified, checks, "Art. 35").status).toBe("UNVERIFIED");
  });

  it("is lowered by a weaker check on a broader provision, even over a VERIFIED check on the cited one", () => {
    const downgraded = [
      { provision: "Art. 26", status: "REQUIRES_UPDATE" },
      { provision: "Art. 26(1)", status: "VERIFIED" },
    ];
    const b = deriveProvisionBasis(verified, downgraded, "Art. 26(1)");
    expect(b.status).toBe("REQUIRES_UPDATE");
    expect(b.refs[0]).toEqual({ ref: "Art. 26(1)", status: "REQUIRES_UPDATE", checkedAs: "Art. 26(1)" });
  });

  it("does not let a same-numbered check on the linked record cover another instrument's provision", () => {
    const omnibus = { verificationStatus: "VERIFIED", title: "Regulation (EU) 2026/1744 amending Regulations (EU) 2024/1689" };
    const own = [
      { provision: "Art. 1(5)", status: "VERIFIED" },
      { provision: "Art. 4", status: "VERIFIED" },
    ];
    const b = deriveProvisionBasis(omnibus, own, "AI Act Art. 4 (as replaced by Reg. (EU) 2026/1744 Art. 1(5))");
    expect(b.status).toBe("UNVERIFIED");
    expect(b.reason).toBe("AI Act Art. 4 is not recorded as verified on this source.");
    expect(deriveProvisionBasis(omnibus, own, "Reg. (EU) 2026/1744 Art. 1(5)").status).toBe("VERIFIED");
    expect(deriveProvisionBasis(omnibus, [...own, { provision: "AI Act Art. 4", status: "VERIFIED" }], "AI Act Art. 4").status).toBe("VERIFIED");
    const judgment = { verificationStatus: "VERIFIED", title: "Case C-203/22, CK v Magistrat der Stadt Wien" };
    expect(deriveProvisionBasis(judgment, [{ provision: "GDPR Art. 15(1)(h)", status: "VERIFIED" }], "GDPR Art. 15(1)(h)").status).toBe("VERIFIED");
    expect(deriveProvisionBasis(judgment, [{ provision: "GDPR Art. 15(1)(h)", status: "VERIFIED" }], "Directive (EU) 2016/943 Art. 15(1)(h)").status).toBe("UNVERIFIED");
  });

  it("is capped by the source's own status", () => {
    expect(deriveProvisionBasis({ verificationStatus: "UNVERIFIED" }, checks, "Art. 22(1)").status).toBe("UNVERIFIED");
    const outdated = deriveProvisionBasis({ verificationStatus: "REQUIRES_UPDATE" }, checks, "Art. 22(1)");
    expect(outdated.status).toBe("REQUIRES_UPDATE");
    expect(outdated.reason).toMatch(/source itself/);
    expect(deriveProvisionBasis(null, checks, "Art. 22(1)").status).toBe("UNVERIFIED");
  });
});
