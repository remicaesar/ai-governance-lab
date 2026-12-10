import { describe, expect, it } from "vitest";
import * as c from "@/lib/services/compliance";
import * as p from "@/lib/services/policy";
import { setVerification } from "@/lib/services/library";
import { auditMarkdown } from "@/lib/services/reports";
import { documentText } from "@/lib/reports/document";
import { systemReport } from "@/lib/reports/compliance-report";
import { memoryDb } from "./helpers";

describe("compliance lab services", () => {
  it("seeds the fictional fintech example with obligations, controls and a draft impact assessment", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    expect(sys.name).toMatch(/fictional/i);
    // 12 of the system's own, and AI literacy (Art. 4) recorded once for the organisation.
    expect(c.listObligations(db, sys.id).length).toBe(12);
    expect(c.listOrganizationObligations(db, sys.organizationId).map((o) => o.provision)).toEqual(["AI Act Art. 4 (as replaced by Reg. (EU) 2026/1744 Art. 1(5))"]);
    expect(c.listApplicableObligations(db, sys.id).length).toBe(13);
    expect(c.getImpactAssessment(db, sys.id)?.reviewStatus).toBe("draft");
    expect(c.getOrganization(db, sys.organizationId)?.orgType).toBe("fictional");
  });

  it("gap analysis reports missing controls, missing evidence and open questions", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const gaps = c.systemGapView(db, sys.id).gaps;
    const kinds = new Set(gaps.map((g) => g.kind));
    for (const k of ["no_control", "no_evidence", "open_question", "control_not_implemented", "source_unverified"]) expect(kinds.has(k), k).toBe(true);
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

  it("verifies an obligation's basis per provision: GDPR is verified for Arts. 3, 5, 6, 9, 12, 14(1)-(3), 15(1), 22, 25, 28, 32-34, 35(1)-(3), 35(7), 35(9), 35(11), 36(1) and 99(2) only", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const art13 = c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 13", obligation: "PROVISION-TEST information at collection", actor: "controller", verificationStatus: "VERIFIED" });
    expect(art13.verificationStatus).toBe("UNVERIFIED");
    // Corpus v2 (M12) recorded an agent proposal on Art. 13: a check, but an unverified one.
    expect(art13.basis.reason).toBe("Recorded check: Art. 13 (unverified).");
    expect(c.obligationBasisMessage(art13)).toBe("Obligation added (basis recorded as UNVERIFIED, not VERIFIED: Recorded check: Art. 13 (unverified).)");
    // The Week 6 agent checks (2026-12-10) made Art. 6 a verified basis.
    expect(c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 6(1)", obligation: "PROVISION-TEST lawful basis", actor: "controller", verificationStatus: "VERIFIED" }).verificationStatus).toBe("VERIFIED");
    const art22 = c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 22(1)", obligation: "PROVISION-TEST no solely automated decision", actor: "controller", verificationStatus: "VERIFIED" });
    expect(art22.verificationStatus).toBe("VERIFIED");
    expect(c.obligationBasisMessage(art22)).toBe("Obligation added (basis recorded as VERIFIED).");
    expect(c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 14(2)(g)", obligation: "x", actor: "controller", verificationStatus: "VERIFIED" }).verificationStatus).toBe("VERIFIED");
    // The Week 7 agent checks (2026-12-10) verified Art. 35(2), (9) and (11); paragraphs (4)-(6), (8) and (10) are still agent proposals.
    expect(c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 35(2)", obligation: "x", actor: "controller", verificationStatus: "VERIFIED" }).verificationStatus).toBe("VERIFIED");
    expect(c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 35(4)", obligation: "x", actor: "controller", verificationStatus: "VERIFIED" }).verificationStatus).toBe("UNVERIFIED");
  });

  it("shows an obligation's basis as the lower of what was recorded and what its source supports today", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 22(1)", obligation: "DOWNGRADE-TEST", actor: "controller", verificationStatus: "VERIFIED" });
    const effective = () => c.withEffectiveBasis(db, c.listObligations(db, sys.id)).find((o) => o.id === ob.id)!;
    expect(effective().verificationStatus).toBe("VERIFIED");

    setVerification(db, "eu-gdpr-2016-679", { verificationStatus: "REQUIRES_UPDATE", verificationNotes: "Fictional test: amendment reported; re-read before relying on it.", verifiedBy: "Reviewer" });
    expect(effective()).toMatchObject({ verificationStatus: "REQUIRES_UPDATE", recordedVerificationStatus: "VERIFIED" });
    const gaps = c.gapAnalysis(c.withEffectiveBasis(db, c.listObligations(db, sys.id)), c.listControls(db, sys.id));
    expect(gaps.find((g) => g.obligationId === ob.id && g.kind === "basis_requires_update")).toBeDefined();
    const text = documentText(systemReport(db, sys.id)!);
    expect(text).toContain("REQUIRES_UPDATE (recorded as VERIFIED) — The source itself is marked as requiring update.");

    setVerification(db, "eu-gdpr-2016-679", { verificationStatus: "UNVERIFIED", verificationNotes: "", verifiedBy: "" });
    expect(effective().verificationStatus).toBe("UNVERIFIED");
    expect(c.gapAnalysis([effective()], []).some((g) => g.kind === "source_unverified")).toBe(true);
  });

  it("a provision marked as requiring update lowers the obligations that cite it", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.addObligation(db, sys.id, { sourceId: "eu-ai-act-2024-1689", provision: "Art. 113(c)", obligation: "DATES-TEST", actor: "deployer", verificationStatus: "VERIFIED" });
    expect(ob.verificationStatus).toBe("UNVERIFIED");
    const eff = c.withEffectiveBasis(db, [ob])[0];
    expect(eff.verificationStatus).toBe("REQUIRES_UPDATE");
    expect(eff.basis.reason).toMatch(/Art\. 113\(c\) \(requires update\)/);
    const text = documentText(systemReport(db, sys.id)!);
    expect(text).toContain("Art. 113(c): REQUIRES_UPDATE (checked as Art. 113)");
    // The reference record's REQUIRES_UPDATE checks: provisions replaced by Regulation (EU) 2026/1744.
    const outdated = (text.match(/requiring update: (.*?)(?:;| \(library id )/)?.[1] ?? "").split(", ");
    expect(outdated).toEqual(expect.arrayContaining(["Art. 4", "Art. 113", "Art. 25(2)", "Art. 25(4)", "Art. 43(3)", "Art. 99(4)", "Art. 111(2)"]));
  });

  it("an obligation recorded as requiring update keeps that status (the basis select offers it)", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const ob = c.addObligation(db, sys.id, { sourceId: "eu-gdpr-2016-679", provision: "Art. 22(1)", obligation: "x", actor: "controller", verificationStatus: "REQUIRES_UPDATE" });
    expect(ob.verificationStatus).toBe("REQUIRES_UPDATE");
    expect(c.withEffectiveBasis(db, [ob])[0].verificationStatus).toBe("REQUIRES_UPDATE");
  });

  it("every seeded case obligation recorded VERIFIED rests on verified provisions (none is lowered on display)", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const lowered: string[] = [];
    for (const o of c.withEffectiveBasis(db, c.listApplicableObligations(db, sys.id))) {
      if (o.verificationStatus === o.recordedVerificationStatus) continue;
      lowered.push(`${o.sourceId} | ${o.provision} | ${o.verificationStatus} | ${o.basis.reason}`);
    }
    expect(lowered).toEqual([]);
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
    const { created } = c.importPluginInventory(db, yaml, org.id, "ai-systems.yaml");
    const sys = c.getSystem(db, created[0])!;
    expect(sys).toMatchObject({ origin: "plugin-import", lifecycleStage: "in_production" });
    expect(sys.provenance).toMatch(/ai-governance-legal.*sys-001/);
    expect(sys.documentation).toMatch(/Plugin tier: high_risk/);
    expect(c.listClassifications(db, sys.id)).toHaveLength(0);
  });

  it("keeps the fields a real engagement needs, a three-valued EU nexus and components; skips re-imports", () => {
    const db = memoryDb();
    const org = c.listOrganizations(db)[0];
    const yaml = [
      "systems:",
      "  - id: sys-010",
      "    name: Support agent",
      "    owner: Ops",
      "    description: Answers tickets and issues refunds",
      "    status: in_production",
      "    eu_nexus: depends",
      "    eu_nexus_basis: Depends on whether EU customers are onboarded",
      "    provider: Built in-house on a vendor model",
      "    users: [support staff, customers]",
      "    data_categories: [contact details, order history]",
      "    decision_role: Approves refunds under a threshold",
      "    oversight: Weekly sample review",
      "    autonomy: human on the loop",
      "    tools: refund API (irreversible)",
      "    role: provider",
      "    tier: limited",
      "    custom_plugin_field: kept",
      "    components:",
      "      - { name: Router, kind: agent, model_version: v2 }",
      "  - id: sys-011",
      "    name: Legacy flag",
      "    eu_nexus: false",
    ].join("\n");
    const first = c.importPluginInventory(db, yaml, org.id, "ai-systems.yaml");
    const [a, b] = first.created.map((id) => c.getSystem(db, id)!);
    expect(a).toMatchObject({
      euNexus: "depends",
      euNexusBasis: "Depends on whether EU customers are onboarded",
      provider: "Built in-house on a vendor model",
      intendedUsers: "support staff; customers",
      dataCategories: "contact details; order history",
      decisionRole: "Approves refunds under a threshold",
      humanOversight: "Weekly sample review",
      autonomyLevel: "human_on_the_loop",
      toolsAndActions: "refund API (irreversible)",
    });
    expect(a.pluginData).toMatchObject({ id: "sys-010", role: "provider", tier: "limited", custom_plugin_field: "kept" });
    expect(b.euNexus).toBe("no");
    expect(c.listComponents(db, a.id)).toEqual([expect.objectContaining({ name: "Router", kind: "agent", modelVersion: "v2" })]);
    expect(c.importPluginInventory(db, yaml, org.id, "ai-systems.yaml")).toEqual({ created: [], skipped: ["sys-010", "sys-011"], skippedDeleted: [] });

    // Export back in the plugin's shape and re-import into a fresh database: nothing is lost.
    const out = c.exportPluginInventory(db, org.id);
    expect(out).toMatch(/id: sys-010/);
    const fresh = memoryDb();
    const freshOrg = c.listOrganizations(fresh)[0];
    const again = c.importPluginInventory(fresh, out, freshOrg.id, "export.yaml");
    const round = again.created.map((id) => c.getSystem(fresh, id)!).find((x) => x.name === "Support agent")!;
    for (const k of ["euNexus", "euNexusBasis", "provider", "intendedUsers", "dataCategories", "decisionRole", "humanOversight", "autonomyLevel", "toolsAndActions"] as const) expect(round[k], k).toBe(a[k]);
    expect(round.pluginData).toMatchObject({ id: "sys-010", role: "provider", tier: "limited", custom_plugin_field: "kept" });
    expect(c.listComponents(fresh, round.id)).toHaveLength(1);
  });

  it("re-importing a plugin record whose system was deleted skips it and points to Deleted records", () => {
    const db = memoryDb();
    const org = c.listOrganizations(db)[0];
    const yaml = ["systems:", "  - id: inv-1", "    name: Triage bot", "  - id: inv-2", "    name: Scoring model"].join("\n");
    const [first] = c.importPluginInventory(db, yaml, org.id, "ai-systems.yaml").created;
    c.softDeleteRecord(db, "system", first, "Imported by mistake");
    const r = c.importPluginInventory(db, yaml, org.id, "ai-systems.yaml");
    expect(r).toEqual({ created: [], skipped: ["inv-2"], skippedDeleted: [{ id: "inv-1", restore: 'system "Triage bot"' }] });
    expect(c.getSystem(db, first)).toBeNull();
    const msg = c.pluginImportMessage(r, "the study workspace");
    expect(msg).toContain("skipped 1 already imported (inv-2)");
    expect(msg).toContain('skipped inv-1: restore system "Triage bot" from Deleted records on the Compliance Lab page');
  });

  it("re-importing a plugin record hidden by a deleted organisation names the organisation to restore", () => {
    const db = memoryDb();
    const orgA = c.createOrganization(db, { name: "Org A" });
    const orgB = c.createOrganization(db, { name: "Org B" });
    const yaml = ["systems:", "  - id: inv-1", "    name: Triage bot"].join("\n");
    const [first] = c.importPluginInventory(db, yaml, orgA.id, "ai-systems.yaml").created;
    c.softDeleteRecord(db, "organization", orgA.id);
    const r = c.importPluginInventory(db, yaml, orgB.id, "ai-systems.yaml");
    expect(r).toEqual({ created: [], skipped: [], skippedDeleted: [{ id: "inv-1", restore: 'organisation "Org A"' }] });
    expect(c.listDeletedRecords(db).map((d) => [d.entity, d.id])).toEqual([["organization", orgA.id]]);
    expect(c.getSystem(db, first)).toBeNull();
    expect(c.pluginImportMessage(r, "the study workspace")).toContain('skipped inv-1: restore organisation "Org A" from Deleted records on the Compliance Lab page');
  });

  it("produces a draft audit report that disclaims compliance and lists items for legal review", () => {
    const db = memoryDb();
    const sys = c.getExampleSystem(db, "fintech-credit-scoring")!;
    const md = auditMarkdown(db, sys.id)!;
    expect(md).toMatch(/DRAFT FOR REVIEW/);
    expect(md).toMatch(/not an audit opinion, a certification or a statement that the organisation is compliant/);
    for (const h of ["Scope", "Assumptions", "Findings by obligation", "Control register", "Impact assessment", "Recommendations", "Limitations", "Items requiring independent legal review"]) expect(md).toContain(h);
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
