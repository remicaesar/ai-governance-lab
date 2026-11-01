import { describe, expect, it } from "vitest";
import * as c from "@/lib/services/compliance";
import * as p from "@/lib/services/policy";
import { auditMarkdown } from "@/lib/services/reports";
import { memoryDb } from "./helpers";

describe("compliance lab services", () => {
  it("seeds the fictional fintech example with obligations, controls and a draft impact assessment", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    expect(sys.name).toMatch(/fictional/i);
    expect(c.listObligations(db, sys.id).length).toBe(13);
    expect(c.getImpactAssessment(db, sys.id)?.reviewStatus).toBe("draft");
    expect(c.getOrganization(db, sys.organizationId)?.isFictional).toBe(true);
  });

  it("gap analysis reports missing controls, missing evidence and open questions", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const gaps = c.gapAnalysis(c.listObligations(db, sys.id), c.listControls(db, sys.id));
    const kinds = new Set(gaps.map((g) => g.kind));
    for (const k of ["no_control", "no_evidence", "open_question", "control_incomplete", "source_unverified"]) expect(kinds.has(k), k).toBe(true);
    expect(gaps[0].severity).toBe("high");
  });

  it("an obligation cannot be more verified than its source", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const row = c.addObligation(db, sys.id, { sourceId: "us-colorado-sb24-205", provision: "s. 1", obligation: "x", actor: "deployer", verificationStatus: "VERIFIED" });
    expect(row.verificationStatus).toBe("UNVERIFIED");
    const row2 = c.addObligation(db, sys.id, { sourceId: "", provision: "s. 1", obligation: "x", actor: "deployer", verificationStatus: "VERIFIED" });
    expect(row2.verificationStatus).toBe("UNVERIFIED");
  });

  it("adds an obligation submitted the way the form submits it (missing fields arrive as empty strings)", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    // addObligationAction reads every key with str(), which turns an absent field into "".
    const fromForm = { sourceId: "", provision: "Art. 50(1)", obligation: "x", actor: "provider", applicabilityRationale: "", requiredControls: "", evidence: "", controlOwner: "", implementationStatus: "", deadline: "", verificationStatus: "UNVERIFIED", openQuestion: "" };
    const row = c.addObligation(db, sys.id, fromForm as never);
    expect(row.implementationStatus).toBe("not_started");
  });

  it("saves a screening with its ruleset version", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    c.saveClassification(db, sys.id, { eu_nexus: "yes" }, "notes");
    const latest = c.latestClassification(db, sys.id)!;
    expect(latest.rulesetVersion).toMatch(/^aia-screening-/);
    expect(latest.result.applicability).toBe("undetermined");
  });

  it("requires a named reviewer before an impact assessment is marked reviewed", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    expect(() => c.saveImpactAssessment(db, sys.id, { reviewStatus: "reviewed_internal", reviewer: "" })).toThrow(/reviewer/);
    c.saveImpactAssessment(db, sys.id, { mitigations: "m", reviewStatus: "in_review", reviewer: "" });
    expect(c.getImpactAssessment(db, sys.id)?.mitigations).toBe("m");
  });

  it("imports ai-governance-legal ai-inventory YAML with provenance and no classification", () => {
    const db = memoryDb();
    const org = c.listOrganizations(db)[0];
    const yaml = `systems:\n  - id: sys-001\n    name: "Resume screener"\n    owner: "HR"\n    description: "Filters CVs"\n    status: in_production\n    eu_nexus: true\n    role: deployer\n    tier: high_risk\n    tier_basis: "Annex III(4)(a) [verify]"\n`;
    const ids = c.importPluginInventory(db, yaml, org.id, "ai-systems.yaml");
    const sys = c.getSystem(db, ids[0])!;
    expect(sys).toMatchObject({ origin: "plugin-import", lifecycleStage: "in_production" });
    expect(sys.provenance).toMatch(/ai-governance-legal.*sys-001/);
    expect(sys.documentation).toMatch(/Plugin tier: high_risk/);
    expect(c.listClassifications(db, sys.id)).toHaveLength(0);
  });

  it("produces a draft audit report that disclaims compliance and lists items for legal review", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const md = auditMarkdown(db, sys.id)!;
    expect(md).toMatch(/DRAFT FOR INTERNAL REVIEW/);
    expect(md).toMatch(/not an audit opinion, a certification or a statement that the organisation is compliant/);
    for (const h of ["Scope", "Assumptions", "Findings", "Evidence", "Risk assessment", "Recommendations", "Limitations", "Items requiring independent legal review"]) expect(md).toContain(h);
  });
});

describe("policy observatory", () => {
  it("manual developments are UNVERIFIED and need a source or URL", () => {
    const db = memoryDb();
    expect(() => p.addDevelopment(db, { jurisdiction: "TR", title: "Something", eventType: "proposal", eventDate: "2026-10-01", sourceId: "", url: "" })).toThrow();
    const row = p.addDevelopment(db, { jurisdiction: "TR", title: "Something", eventType: "proposal", eventDate: "2026-10", sourceId: "", url: "https://www.tbmm.gov.tr/" });
    expect(row.verificationStatus).toBe("UNVERIFIED");
    expect(row.origin).toBe("user");
  });
  it("comparison entries need at least one existing source and start UNVERIFIED", () => {
    const db = memoryDb();
    expect(() => p.addComparisonEntry(db, { jurisdiction: "TR", dimension: "transparency", summary: "A precise claim here", nature: "law", sourceIds: [] })).toThrow();
    expect(() => p.addComparisonEntry(db, { jurisdiction: "TR", dimension: "transparency", summary: "A precise claim here", nature: "law", sourceIds: ["nope"] })).toThrow();
    const id = p.addComparisonEntry(db, { jurisdiction: "TR", dimension: "transparency", summary: "A precise claim here", nature: "law", sourceIds: ["tr-law-6698"] });
    expect(p.listComparisonEntries(db).find((e) => e.id === id)?.verificationStatus).toBe("UNVERIFIED");
  });
});
