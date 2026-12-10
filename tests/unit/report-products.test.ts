import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { naReasonKey } from "@/lib/assessment/classification";
import { openDatabase } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import * as ev from "@/lib/services/evidence";
import * as ia from "@/lib/services/impact";
import * as rm from "@/lib/services/remediation";
import { MatterStore } from "@/lib/services/matters";
import { PRODUCTS, downloadBasename, getProduct, type Product } from "@/lib/reports/catalogue";
import { csvField, renderCsv } from "@/lib/reports/csv";
import { CONFIDENTIALITY_LEGEND, documentText, type ReportDoc } from "@/lib/reports/document";
import { renderDocx } from "@/lib/reports/render-docx";
import { renderMarkdown } from "@/lib/reports/render-markdown";
import { TEMPLATE } from "@/lib/reports/template";
import { ART_27_1_ELEMENTS } from "@/lib/reports/products";
import { getIssueVersion, issueVersion, listIssues, markReviewed, prepareDraft, workingCopy } from "@/lib/services/report-issues";

let dir: string;
let store: MatterStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-products-"));
  store = new MatterStore(dir);
});
afterEach(() => {
  store.closeAll();
  fs.rmSync(dir, { recursive: true, force: true });
});

const docxText = async (doc: ReportDoc) => (await JSZip.loadAsync(await renderDocx(doc))).file("word/document.xml")!.async("string");

/** A matter with one organisation and one system, every field the products print filled with a distinct marker (all fictional). */
function recordedMatter(slug = "products-a", confidentiality: "standard" | "heightened" = "standard") {
  const study = openDatabase(":memory:");
  const { db } = store.create({ slug, name: "Products review", clientName: "Harrowgate Client (fictional)", preparedBy: "P. Preparer", confidentiality });
  const org = c.createOrganization(db, { name: "Harrowgate Lending (fictional)", orgType: "real_client", jurisdiction: "EU" });
  const sys = c.createSystem(db, {
    organizationId: org.id,
    name: "Tenancy screening",
    businessPurpose: "MK-purpose",
    jurisdiction: "EU",
    provider: "MK-provider",
    intendedUsers: "MK-users",
    deploymentContext: "MK-deployment",
    decisionRole: "MK-decisionRole",
    humanOversight: "MK-sysOversight",
    documentation: "MK-documentation",
    approvalGates: "MK-gates",
    killSwitch: "MK-killSwitch",
  });
  c.saveClassification(db, sys.id, { nx_placed_in_eu: "yes", t_interacts: "yes", s_consumer_credit: "na", [naReasonKey("s_consumer_credit")]: "MK-naReason" }, "notes");
  c.saveImpactAssessment(db, sys.id, { ...Object.fromEntries(c.IA_FIELDS.map(([k]) => [k, `MK-ia-${k}`])), reviewStatus: "in_review", reviewer: "MK-iaReviewer" });
  const ob = c.addObligation(
    db,
    sys.id,
    { sourceId: "eu-ai-act-2024-1689", provision: "Art. 26(5)", obligation: "MK-obligation", actor: "deployer", controlOwner: "MK-controlOwner", deadline: "2099-01-31", openQuestion: "MK-openQuestion" },
    { library: study },
  );
  const orgOb = c.addObligation(db, { organizationId: org.id }, { sourceId: "", provision: "Art. 4", obligation: "MK-orgObligation", actor: "deployer", openQuestion: "MK-orgQuestion" });
  const ctl = c.addControl(db, sys.id, { obligationIds: [ob.id], description: "MK-control", purpose: "MK-controlPurpose", owner: "MK-controlOwner2", testingMethod: "MK-testing", evidence: "MK-controlEvidence", reviewDate: "2099-02-01", status: "implemented" });
  c.addControl(db, { organizationId: org.id }, { obligationIds: [orgOb.id], description: "MK-orgControl", owner: "MK-orgOwner", testingMethod: "MK-orgTesting", status: "design" });
  const risk = ia.addRisk(db, sys.id, { category: "discrimination", description: "MK-risk", affectedPersons: "MK-riskPersons", likelihood: "4", severity: "5", owner: "MK-riskOwner", status: "open", controlIds: [String(ctl.id)] });
  ev.addEvidence(db, sys.id, { kind: "document", title: "MK-evidence DPIA record", externalRef: "DMS-1", description: "MK-evidenceDescription", controlIds: [String(ctl.id)] }, { filesDir: null });
  rm.addRemediation(db, sys.id, { title: "MK-action", description: "MK-actionDescription", riskId: String(risk.id), owner: "MK-actionOwner", dueDate: "2000-01-01", dueDateBasis: "MK-dueBasis", priority: "high", status: "open" });
  return { db, org, sys, ob, study };
}

/** What each product must print from the fixture above, in full. */
const EXPECTED: Record<string, string[]> = {
  "system-report": ["MK-purpose", "MK-obligation", "MK-control", "MK-risk", "MK-evidence", "MK-action", ...c.IA_FIELDS.map(([k]) => `MK-ia-${k}`)],
  "engagement-report": ["MK-orgObligation", "MK-obligation", "MK-control", "MK-openQuestion", "MK-orgQuestion", "MK-action"],
  "executive-summary": ["Tenancy screening", "MK-openQuestion", "2099-01-31", "MK-obligation", "Overdue actions"],
  "impact-assessment": [...c.IA_FIELDS.map(([k]) => `MK-ia-${k}`), "MK-purpose", "MK-deployment", "MK-decisionRole", "MK-users", "MK-riskPersons", "MK-provider", "MK-documentation", "MK-sysOversight", "MK-gates", "MK-killSwitch", "MK-risk", "MK-action", "MK-evidence DPIA record", ...ART_27_1_ELEMENTS.map(([k]) => `Art. 27(1)(${k})`)],
  "obligations-register": ["MK-obligation", "MK-orgObligation", "MK-controlOwner", "MK-openQuestion", "2099-01-31", "MK-control", "MK-controlPurpose", "MK-controlOwner2", "MK-testing", "MK-controlEvidence", "MK-evidence DPIA record", "2099-02-01", "MK-orgControl", "MK-orgOwner"],
  "remediation-plan": ["MK-action", "MK-actionDescription", "MK-actionOwner", "MK-dueBasis", "Tenancy screening"],
  "client-questionnaire": ["MK-openQuestion", "MK-orgQuestion", "MK-naReason", "Does the system infer", "Please describe:"],
  // The fixture system was registered by hand, so the product says no scan is linked and still prints the record it has.
  "repo-governance-assessment": ["No repository scan is linked to this system", "Tenancy screening", "Draft for review by counsel — not a certification."],
};

const subjectOf = (p: Product, f: { org: { id: number }; sys: { id: number } }) => (p.subject === "system" ? f.sys.id : f.org.id);

describe("report product catalogue", () => {
  it("has every product of the plan, each with Markdown and Word", () => {
    expect(PRODUCTS.map((p) => p.id).sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const p of PRODUCTS) expect(p.formats).toEqual(expect.arrayContaining(["md", "docx"]));
    expect(getProduct("obligations-register")!.formats).toContain("csv");
    expect(getProduct("remediation-plan")!.formats).toContain("csv");
  });

  for (const p of PRODUCTS) {
    it(`${p.id}: matter mode prints every expected record in full, with the legend and document control, in Markdown and Word`, async () => {
      const f = recordedMatter();
      const built = workingCopy(f.db, p.id, subjectOf(p, f))!;
      expect(built.doc.legend).toBe(CONFIDENTIALITY_LEGEND);
      const md = renderMarkdown(built.doc);
      expect(md.startsWith(`> **${CONFIDENTIALITY_LEGEND}**`)).toBe(true);
      expect(md).toContain("Document control");
      expect(md).toContain("Working copy — not an issued version");
      expect(md).not.toMatch(/used for teaching/);
      const text = documentText(built.doc);
      const xml = await docxText(built.doc);
      for (const k of EXPECTED[p.id]) {
        expect(text, `${p.id} text: ${k}`).toContain(k);
        expect(md, `${p.id} md: ${k}`).toContain(k);
        expect(xml, `${p.id} docx: ${k}`).toContain(k);
      }
      expect(xml).toContain(CONFIDENTIALITY_LEGEND);
    });

    it(`${p.id}: study mode keeps the teaching framing and no client legend`, async () => {
      const study = openDatabase(":memory:");
      const sys = c.getExampleSystem(study, "fintech-credit-scoring")!;
      const built = workingCopy(study, p.id, p.subject === "system" ? sys.id : sys.organizationId)!;
      expect(built.doc.legend).toBeNull();
      const md = renderMarkdown(built.doc);
      expect(md).toMatch(/is fictional and used for teaching/);
      expect(md).toMatch(/practice on fictional records/);
      expect(md).not.toContain(CONFIDENTIALITY_LEGEND);
      expect((await docxText(built.doc)).length).toBeGreaterThan(1000);
    });
  }

  it("the FRIA document quotes the six elements of Art. 27(1) and marks elements with no record", () => {
    const { db } = store.create({ slug: "fria-empty", name: "FRIA empty" });
    const org = c.createOrganization(db, { name: "Empty Org (fictional)", orgType: "real_client" });
    const sys = c.createSystem(db, { organizationId: org.id, name: "Bare system", businessPurpose: "p", jurisdiction: "EU" });
    const text = documentText(workingCopy(db, "impact-assessment", sys.id)!.doc);
    for (const [k, t] of ART_27_1_ELEMENTS) {
      expect(text).toContain(`Art. 27(1)(${k})`);
      expect(text).toContain(t);
    }
    expect(text).toContain("No impact assessment has been recorded for this system.");
  });

  it("the FRIA document states Art. 27(4) in its 2026 wording, as the library's check of the replaced paragraph records it", () => {
    const seed = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/seed/sources.json"), "utf8")) as { sources: { id: string; verifiedProvisions?: (string | { provision: string; note: string })[] }[] };
    const check = seed.sources.find((s) => s.id === "eu-ai-act-2024-1689")!.verifiedProvisions!.find((p) => typeof p === "object" && p.provision === "Art. 27(4)-(5)") as { note: string };
    const replaced = "include cross-references to the relevant sections of that data protection impact assessment or include relevant parts thereof";
    expect(check.note).toContain(replaced);
    const { db } = store.create({ slug: "fria-dpia", name: "FRIA DPIA" });
    const org = c.createOrganization(db, { name: "Empty Org (fictional)", orgType: "real_client" });
    const sys = c.createSystem(db, { organizationId: org.id, name: "Bare system", businessPurpose: "p", jurisdiction: "EU" });
    const text = documentText(workingCopy(db, "impact-assessment", sys.id)!.doc);
    expect(text).toContain(replaced);
    expect(text).toContain("2026/1744 Art. 1(13)");
    expect(text).not.toMatch(/complement/i);
  });

  it("the executive summary lists key dates on or after the preparation date only, and counts overdue actions", () => {
    const f = recordedMatter();
    const text = documentText(workingCopy(f.db, "executive-summary", f.org.id, { preparedOn: "2050-01-01" })!.doc);
    expect(text).toContain("2099-01-31");
    expect(text).toMatch(/Overdue actions\n1/);
    const later = documentText(workingCopy(f.db, "executive-summary", f.org.id, { preparedOn: "2099-06-01" })!.doc);
    expect(later).not.toContain("2099-01-31");
  });
});

describe("CSV", () => {
  it("quotes every field per RFC 4180, doubles quotes, keeps line breaks and ends records with CRLF", () => {
    expect(csvField('say "hi", then\nleave')).toBe('"say ""hi"", then\nleave"');
    expect(renderCsv({ head: ["a", "b"], rows: [["1", "x,y"]] })).toBe('"a","b"\r\n"1","x,y"\r\n');
  });

  it("guards against formula injection", () => {
    for (const v of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd"]) expect(csvField(v).startsWith(`"'`), v).toBe(true);
    expect(csvField("2026-12-02")).toBe('"2026-12-02"');
    expect(csvField("plain")).toBe('"plain"');
  });

  it("the registers' CSV carries the recorded values, guarded", () => {
    const f = recordedMatter();
    c.addControl(f.db, f.sys.id, { obligationIds: [], description: "=cmd|' /C calc'!A0", testingMethod: "t", status: "design" });
    const reg = workingCopy(f.db, "obligations-register", f.org.id)!;
    const csv = renderCsv(reg.csv!);
    expect(csv).toContain('"MK-obligation"');
    expect(csv).toContain('"MK-control"');
    expect(csv).toContain(`"'=cmd|' /C calc'!A0"`); // an unlinked control gets its own line, guarded
    expect(csv).not.toMatch(/(^|,)"=/m);
    const plan = renderCsv(workingCopy(f.db, "remediation-plan", f.org.id)!.csv!);
    expect(plan.split("\r\n")[0]).toBe('"System","Ref","Action","Linked to","From finding","Owner","Due date","Priority","Status"');
    expect(plan).toContain('"Tenancy screening","A1"');
  });
});

describe("review and issue", () => {
  it("issue v1, edit an obligation, issue v2: the document control lists both versions and a non-empty change summary", async () => {
    const f = recordedMatter();
    const v1 = prepareDraft(f.db, { product: "engagement-report", subjectId: f.org.id, preparedBy: "P. Preparer" });
    expect(v1.version).toBe(1);
    expect(v1.changeSummary).toBe("First version.");
    markReviewed(f.db, v1.id, { reviewedBy: "R. Reviewer", reviewedOn: "2026-11-17" });
    issueVersion(f.db, v1.id, { issuedOn: "2026-11-17" });

    c.updateObligation(
      f.db,
      f.sys.id,
      f.ob.id,
      { sourceId: "eu-ai-act-2024-1689", provision: "Art. 26(5)", obligation: "MK-obligation-edited", actor: "deployer", controlOwner: "MK-controlOwner", deadline: "2099-01-31", openQuestion: "MK-openQuestion" },
      { library: f.study },
    );

    const v2 = prepareDraft(f.db, { product: "engagement-report", subjectId: f.org.id, preparedBy: "P. Preparer", notes: "Second issue" });
    expect(v2.changeSummary).toMatch(/^1 recorded change\(s\) since v1: obligation update 1\./);
    expect(v2.changeSummary).toContain("(obligation)");
    markReviewed(f.db, v2.id, { reviewedBy: "R. Reviewer", reviewedOn: "2026-11-18" });
    const issued = issueVersion(f.db, v2.id, { issuedOn: "2026-11-18" });

    const history = listIssues(f.db, "engagement-report", f.org.id);
    expect(history.map((r) => [r.version, r.status])).toEqual([[1, "superseded"], [2, "issued"]]);
    expect(issued.markdown).toContain("| v1 | Superseded |");
    expect(issued.markdown).toContain("| v2 | Issued |");
    expect(issued.markdown).toContain("MK-obligation-edited");
    expect(issued.markdown).toContain("Reviewed by:** R. Reviewer on 2026-11-18");
    expect(issued.markdown).not.toContain("not yet reviewed");
    const ctl = (issued.doc as unknown as ReportDoc).control!;
    const table = ctl.find((b) => b.t === "table");
    expect(table && table.t === "table" && table.rows.map((r) => r[0])).toEqual(["v1", "v2"]);
    expect(table && table.t === "table" && table.rows[1][5]).toMatch(/since v1/);
    // v1 is kept exactly as issued.
    const old = getIssueVersion(f.db, "engagement-report", f.org.id, 1)!;
    expect(old.markdown).toContain("MK-obligation");
    expect(old.markdown).not.toContain("MK-obligation-edited");
    expect(await docxText(issued.doc as unknown as ReportDoc)).toContain("MK-obligation-edited");
  });

  it("refuses 'reviewed' without a named reviewer, and issuing before review", () => {
    const f = recordedMatter();
    const v1 = prepareDraft(f.db, { product: "executive-summary", subjectId: f.org.id, preparedBy: "P. Preparer" });
    expect(() => markReviewed(f.db, v1.id, { reviewedBy: "   ", reviewedOn: "2026-11-17" })).toThrow(/named reviewer/);
    expect(() => issueVersion(f.db, v1.id)).toThrow(/after a named reviewer/);
    expect(listIssues(f.db, "executive-summary", f.org.id)[0].status).toBe("draft");
  });

  it("refuses to review a draft whose records changed after it was prepared, and a newer draft supersedes an unissued one", () => {
    const f = recordedMatter();
    const v1 = prepareDraft(f.db, { product: "remediation-plan", subjectId: f.org.id, preparedBy: "P. Preparer" });
    rm.addRemediation(f.db, f.sys.id, { title: "MK-late-action", priority: "low", status: "open" });
    expect(() => markReviewed(f.db, v1.id, { reviewedBy: "R. Reviewer", reviewedOn: "2026-11-17" })).toThrow(/changed after it was prepared/);
    const v2 = prepareDraft(f.db, { product: "remediation-plan", subjectId: f.org.id, preparedBy: "P. Preparer" });
    expect(listIssues(f.db, "remediation-plan", f.org.id).map((r) => r.status)).toEqual(["superseded", "draft"]);
    expect(v2.csv).toContain("MK-late-action");
    expect(markReviewed(f.db, v2.id, { reviewedBy: "R. Reviewer", reviewedOn: "2026-11-17" }).status).toBe("reviewed");
  });

  it("a prepared version needs a preparer, and the versions live only in the matter's own file", () => {
    const f = recordedMatter();
    expect(() => prepareDraft(f.db, { product: "client-questionnaire", subjectId: f.org.id, preparedBy: "" })).toThrow(/who prepared/);
    prepareDraft(f.db, { product: "client-questionnaire", subjectId: f.org.id, preparedBy: "P. Preparer" });
    const other = store.create({ slug: "products-b", name: "Other matter" }).db;
    expect(listIssues(other, "client-questionnaire", f.org.id)).toEqual([]);
    expect(store.exportJson("products-a").data.reportIssues).toHaveLength(1);
  });
});

describe("heightened confidentiality", () => {
  it("download file names leave out the client, organisation and system names", () => {
    const sys = getProduct("impact-assessment")!;
    const org = getProduct("executive-summary")!;
    expect(downloadBasename({ matterSlug: "m-1", heightened: false }, sys, { id: 3, name: "Tenancy screening" }, 2)).toBe("m-1-impact-assessment-tenancy-screening-v2");
    expect(downloadBasename({ matterSlug: "m-1", heightened: true }, sys, { id: 3, name: "Tenancy screening" }, 2)).toBe("m-1-impact-assessment-system-3-v2");
    expect(downloadBasename({ matterSlug: "m-1", heightened: true }, org, { id: 1, name: "Harrowgate Lending" })).toBe("m-1-executive-summary-organisation-1");
  });
});

describe("no product claims compliance or certification", () => {
  // A sentence that mentions these words must be a disclaimer (it negates them); anything else reads as a claim.
  const CLAIM = /\b(compliant|certified|certification)\b/i;
  const NEGATION = /\b(not|never|no|nor|without)\b/i;

  it("in every rendered product, matter and study, working copy and issued version", () => {
    const f = recordedMatter();
    const study = openDatabase(":memory:");
    const ex = c.getExampleSystem(study, "fintech-credit-scoring")!;
    const docs: [string, ReportDoc][] = [];
    for (const p of PRODUCTS) {
      docs.push([`matter ${p.id}`, workingCopy(f.db, p.id, subjectOf(p, f))!.doc]);
      docs.push([`study ${p.id}`, workingCopy(study, p.id, p.subject === "system" ? ex.id : ex.organizationId)!.doc]);
    }
    const v = prepareDraft(f.db, { product: "engagement-report", subjectId: f.org.id, preparedBy: "P. Preparer" });
    docs.push(["issued", issueVersion(f.db, markReviewed(f.db, v.id, { reviewedBy: "R. Reviewer", reviewedOn: "2026-11-17" }).id).doc as unknown as ReportDoc]);
    let checked = 0;
    for (const [name, d] of docs) {
      const sentences = renderMarkdown(d).split(/(?<=[.;:!?])\s+|\n/);
      for (const sentence of sentences)
        if (CLAIM.test(sentence)) {
          checked++;
          expect(sentence, `${name}: ${sentence}`).toMatch(NEGATION);
        }
    }
    // The disclaimers themselves use the words, so the check is not vacuous; and a claim would fail it.
    expect(checked).toBeGreaterThanOrEqual(docs.length);
    expect("The organisation is compliant with the AI Act.").not.toMatch(NEGATION);
  });

  it("the template identity stays neutral", () => {
    expect(TEMPLATE.legend).toBe("Confidential - draft for review by counsel");
    expect(TEMPLATE.letterhead).toEqual([]);
  });
});
