import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { naReasonKey } from "@/lib/assessment/classification";
import { openDatabase, type DB } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { MatterStore } from "@/lib/services/matters";
import { setVerification } from "@/lib/services/library";
import { CONFIDENTIALITY_LEGEND, documentText } from "@/lib/reports/document";
import { engagementReport, systemReport } from "@/lib/reports/compliance-report";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { renderDocx } from "@/lib/reports/render-docx";

let dir: string;
let store: MatterStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-reports-"));
  store = new MatterStore(dir);
});
afterEach(() => {
  store.closeAll();
  fs.rmSync(dir, { recursive: true, force: true });
});

// Long values (well past the old 90-character cut-off) with a unique tail, so truncation would drop the tail.
const long = (tag: string) => `${"Recorded detail ".repeat(12)}END-${tag}`;

/** Fills every recorded field of a system with a distinct marker and returns the markers. */
function fullyRecordedSystem(db: DB, orgId: number, prefix: string, library?: DB) {
  const markers: string[] = [];
  const m = (k: string) => {
    const v = long(`${prefix}-${k}`);
    markers.push(`END-${prefix}-${k}`);
    return v;
  };
  const sys = c.createSystem(db, {
    organizationId: orgId,
    name: `${prefix} System`,
    businessPurpose: m("purpose"),
    jurisdiction: m("jurisdiction"),
    modelType: m("modelType"),
    provider: m("provider"),
    intendedUsers: m("users"),
    dataCategories: m("data"),
    deploymentContext: m("deployment"),
    decisionRole: m("decisionRole"),
    humanOversight: m("oversight"),
    lifecycleStage: "in_production",
    responsibleOwner: m("owner"),
    documentation: m("documentation"),
    euNexus: "depends",
    euNexusBasis: m("nexusBasis"),
    autonomyLevel: "human_on_the_loop",
    toolsAndActions: m("tools"),
    reversibility: m("reversibility"),
    approvalGates: m("gates"),
    killSwitch: m("killSwitch"),
    subProcessors: m("subprocessors"),
    dataRetention: m("retention"),
  });
  c.addComponent(db, sys.id, { name: `${prefix} planner agent`, kind: "agent", supplier: m("compSupplier"), modelVersion: m("compVersion"), description: m("compDescription") });
  c.saveClassification(db, sys.id, { nx_placed_in_eu: "no", nx_deployer_in_eu: "no", nx_output_in_eu: "unknown", t_interacts: "yes", s_consumer_credit: "na", [naReasonKey("s_consumer_credit")]: m("naReason"), us_nexus: "yes", us_payments: "yes" }, m("analystNotes"));
  c.saveImpactAssessment(db, sys.id, { ...Object.fromEntries(c.IA_FIELDS.map(([k]) => [k, m(`ia-${k}`)])), reviewStatus: "in_review", reviewer: m("reviewer") });
  const ob = c.addObligation(
    db,
    sys.id,
    { sourceId: "eu-ai-act-2024-1689", provision: "Art. 50(1)", obligation: m("obligation"), actor: "provider", applicabilityRationale: m("rationale"), requiredControls: m("requiredControls"), evidence: m("obEvidence"), controlOwner: m("controlOwner"), deadline: "2026-12-02", openQuestion: m("openQuestion") },
    { library },
  );
  c.addControl(db, sys.id, { obligationIds: [ob.id], description: m("control"), purpose: m("controlPurpose"), owner: m("controlOwner2"), testingMethod: m("testing"), evidence: m("controlEvidence"), reviewDate: "2027-01-01", status: "design" });
  return { sys, markers };
}

describe("per-system report", () => {
  it("prints every recorded field in full, in Markdown and in Word", async () => {
    const study = openDatabase(":memory:");
    const { db } = store.create({ slug: "client-a", name: "Client A review", clientName: "Client A", preparedBy: "A. Analyst" });
    const org = c.createOrganization(db, { name: "Client A Inc", orgType: "real_client" });
    const { sys, markers } = fullyRecordedSystem(db, org.id, "S1", study);
    const doc = systemReport(db, sys.id)!;
    const md = renderMarkdown(doc);
    for (const k of markers) expect(md, k).toContain(k);
    for (const h of ["Scope", "System inventory record", "Regulatory classification (screening)", "Impact assessment", "Findings by obligation", "Control register", "Gap analysis summary", "Recommendations", "Limitations", "Items requiring independent legal review", "Sources"]) expect(md).toContain(h);
    // Screening detail beyond the old summary: Art. 50, the US module, N/A reasons and outstanding questions listed.
    expect(md).toContain("Art. 50(1)");
    expect(md).toMatch(/Jurisdiction module: United States/);
    expect(md).toMatch(/Regulation E/);
    expect(md).toMatch(/Answered "not applicable" \(1\)/);
    expect(md).toMatch(/Unanswered: Does the system infer/);

    const xml = await (await JSZip.loadAsync(await renderDocx(doc))).file("word/document.xml")!.async("string");
    for (const k of markers) expect(xml, k).toContain(k);
    expect(xml).toContain(CONFIDENTIALITY_LEGEND);
  });

  it("client-matter exports carry the neutral legend and never the teaching line", () => {
    const { db } = store.create({ slug: "client-b", name: "Client B" });
    const org = c.createOrganization(db, { name: "Client B Ltd", orgType: "real_client" });
    const sys = c.createSystem(db, { organizationId: org.id, name: "Assistant", businessPurpose: "p", jurisdiction: "EU" });
    const md = renderMarkdown(systemReport(db, sys.id)!);
    expect(md.startsWith(`> **${CONFIDENTIALITY_LEGEND}**`)).toBe(true);
    expect(md).not.toMatch(/used for teaching|fictional/);
    expect(md).toMatch(/Matter:\*\* Client B \(client-b\)/);
    expect(md).toMatch(/Not assessed: no obligations have been recorded/);
  });

  it("study exports of the fictional case keep the teaching framing and no client legend", () => {
    const study = openDatabase(":memory:");
    const sys = c.getExampleSystem(study, "fintech-credit-scoring")!;
    const doc = systemReport(study, sys.id)!;
    expect(doc.legend).toBeNull();
    const md = renderMarkdown(doc);
    expect(md).toMatch(/is fictional and used for teaching/);
    expect(md).toMatch(/not an audit opinion, a certification or a statement that the organisation is compliant/);
    expect(md).not.toContain(CONFIDENTIALITY_LEGEND);
  });

  it("a downgraded source's cited provisions name the source status, not a missing provision check", () => {
    const study = openDatabase(":memory:");
    const sys = c.getExampleSystem(study, "fintech-credit-scoring")!;
    setVerification(study, "eu-gdpr-2016-679", { verificationStatus: "REQUIRES_UPDATE", verificationNotes: "Fictional test: amendment reported.", verifiedBy: "Reviewer" });
    const md = renderMarkdown(systemReport(study, sys.id)!);
    const line = md.split("\n").find((l) => l.includes("Cited provision status") && l.includes("Art. 22(1)"));
    expect(line).toBeDefined();
    expect(line).toMatch(/REQUIRES_UPDATE \(source REQUIRES_UPDATE\)/);
    expect(line).not.toContain("no provision check recorded");
  });
});

describe("engagement report", () => {
  it("has a cover, system table, cross-cutting obligations, consolidated questions and per-system annexes", async () => {
    const study = openDatabase(":memory:");
    const { db } = store.create({ slug: "client-c", name: "Client C engagement", description: "ENGAGEMENT-SCOPE-MARKER" });
    const org = c.createOrganization(db, { name: "Client C", orgType: "own_company" });
    const a = fullyRecordedSystem(db, org.id, "SA", study);
    const b = fullyRecordedSystem(db, org.id, "SB", study);
    c.addDependency(db, a.sys.id, b.sys.id, "delegates payments");
    c.createSystem(db, { organizationId: org.id, name: "Unscreened helper", businessPurpose: "p", jurisdiction: "EU" });
    const doc = engagementReport(db, org.id)!;
    const text = documentText(doc);
    expect(doc.legend).toBe(CONFIDENTIALITY_LEGEND);
    expect(doc.title).toMatch(/engagement report — Client C/);
    for (const h of ["1. Scope", "2. Systems in scope", "3. Cross-cutting obligations", "4. Consolidated open questions", "5. Findings summary", "Annex A1 — SA System", "Annex A2 — SB System", "Annex A3 — Unscreened helper"]) expect(text, h).toContain(h);
    expect(text).toContain("ENGAGEMENT-SCOPE-MARKER");
    // Art. 50(1) is recorded for both systems, so it is cross-cutting.
    const cross = doc.blocks.find((x) => x.t === "table" && x.head[0] === "Provision");
    expect(cross && cross.t === "table" && cross.rows[0][0]).toBe("Art. 50(1)");
    expect(text).toContain("SA System depends on SB System — delegates payments");
    expect(text).toContain("Not yet screened: Unscreened helper.");
    // Every per-system marker survives into the annexes, in Markdown and Word.
    const md = renderMarkdown(doc);
    for (const k of [...a.markers, ...b.markers]) expect(md, k).toContain(k);
    const xml = await (await JSZip.loadAsync(await renderDocx(doc))).file("word/document.xml")!.async("string");
    for (const k of [...a.markers, ...b.markers]) expect(xml, k).toContain(k);
  });
});
