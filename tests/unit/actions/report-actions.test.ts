import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { issueVersionAction, prepareDraftAction, reviewVersionAction } from "@/app/actions/reports";
import { GET as reportGET } from "@/app/api/export/report/[product]/route";
import { GET as auditGET } from "@/app/api/export/audit/[systemId]/route";
import { GET as backupGET } from "@/app/api/matters/[slug]/backup/route";
import { GET as exportGET } from "@/app/api/matters/[slug]/export/route";
import { getMatterStore } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { listIssues } from "@/lib/services/report-issues";

withTempData();

/** A matter with one organisation, one system and one obligation; all names fictional. */
function matter(slug: string, confidentiality: "standard" | "heightened" = "standard") {
  const { db } = getMatterStore().create({ slug, name: `Reports ${slug}`, clientName: "Quarrybrook Client (fictional)", preparedBy: "A. Preparer", confidentiality });
  const org = c.createOrganization(db, { name: "Quarrybrook Holdings (fictional)", orgType: "real_client" });
  const sys = c.createSystem(db, { organizationId: org.id, name: "Claims triage", businessPurpose: "p", jurisdiction: "EU" });
  c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 26(1)", obligation: "ACTION-OBLIGATION", actor: "deployer" });
  return { db, org, sys };
}

/** The fields of the "Prepare draft" form (app/compliance/reports/page.tsx, IssuePanel). */
const draftForm = (ws: string, product: string, subjectId: number, over: Record<string, string> = {}) => ({ ws, product, subjectId: String(subjectId), preparedBy: "A. Preparer", notes: "", ...over });
/** The fields of the "Mark reviewed" form. */
const reviewForm = (ws: string, id: number, over: Record<string, string> = {}) => ({ ws, id: String(id), reviewedBy: "B. Reviewer", reviewedOn: "2026-11-17", notes: "", ...over });

const result = (o: Awaited<ReturnType<typeof submit>>) => (o.kind === "result" ? o.result : { ok: false, message: `redirect ${o.url}` });
const call = <P,>(fn: (req: Request, ctx: { params: Promise<P> }) => Promise<Response>, url: string, params: P) => fn(new Request(`http://127.0.0.1${url}`), { params: Promise.resolve(params) });

describe("report actions (real form fields)", () => {
  it("prepare, refuse review without a reviewer, review, issue", async () => {
    const { db, org } = matter("rep-actions");
    expect(result(await submit(prepareDraftAction, draftForm("rep-actions", "engagement-report", org.id)))).toEqual({ ok: true, message: "Engagement report v1 prepared as a draft. It needs a named reviewer before it can be issued." });
    const v1 = listIssues(db, "engagement-report", org.id)[0];

    const refused = result(await submit(reviewVersionAction, reviewForm("rep-actions", v1.id, { reviewedBy: "" })));
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/named reviewer/);
    expect(listIssues(db, "engagement-report", org.id)[0].status).toBe("draft");

    const early = result(await submit(issueVersionAction, { ws: "rep-actions", id: String(v1.id) }));
    expect(early).toMatchObject({ ok: false });

    expect(result(await submit(reviewVersionAction, reviewForm("rep-actions", v1.id)))).toMatchObject({ ok: true, message: expect.stringMatching(/reviewed by B\. Reviewer \(a record of review, not a legal approval\)/) });
    expect(result(await submit(issueVersionAction, { ws: "rep-actions", id: String(v1.id) }))).toMatchObject({ ok: true, message: expect.stringMatching(/^v1 issued on \d{4}-\d{2}-\d{2}\.$/) });
    expect(listIssues(db, "engagement-report", org.id)[0]).toMatchObject({ status: "issued", reviewedBy: "B. Reviewer", preparedBy: "A. Preparer" });
  });

  it("refuses an unknown product, a missing preparer and a closed matter", async () => {
    const { org } = matter("rep-refuse");
    expect(result(await submit(prepareDraftAction, draftForm("rep-refuse", "no-such-product", org.id))).ok).toBe(false);
    expect(result(await submit(prepareDraftAction, draftForm("rep-refuse", "remediation-plan", org.id, { preparedBy: "" }))).message).toMatch(/who prepared/);
    getMatterStore().setStatus("rep-refuse", "closed");
    expect(result(await submit(prepareDraftAction, draftForm("rep-refuse", "remediation-plan", org.id))).message).toMatch(/closed/);
  });
});

describe("report route", () => {
  it("serves a working copy and a stored version, by format", async () => {
    const { db, org, sys } = matter("rep-route");
    const live = await call(reportGET, `/api/export/report/obligations-register?ws=rep-route&subject=${org.id}&format=csv`, { product: "obligations-register" });
    expect(live.status).toBe(200);
    expect(live.headers.get("content-disposition")).toBe('attachment; filename="rep-route-obligations-register-quarrybrook-holdings-fictional.csv"');
    expect(await live.text()).toContain('"ACTION-OBLIGATION"');

    expect((await call(reportGET, `/api/export/report/executive-summary?ws=rep-route&subject=${org.id}&format=csv`, { product: "executive-summary" })).status).toBe(400);
    expect((await call(reportGET, `/api/export/report/nope?ws=rep-route&subject=${org.id}`, { product: "nope" })).status).toBe(404);
    expect((await call(reportGET, `/api/export/report/impact-assessment?ws=rep-route&subject=${sys.id}&version=1`, { product: "impact-assessment" })).status).toBe(404);

    await submit(prepareDraftAction, draftForm("rep-route", "impact-assessment", sys.id));
    const v1 = await call(reportGET, `/api/export/report/impact-assessment?ws=rep-route&subject=${sys.id}&format=md&version=1`, { product: "impact-assessment" });
    expect(v1.headers.get("content-disposition")).toBe('attachment; filename="rep-route-impact-assessment-claims-triage-v1.md"');
    const md = await v1.text();
    expect(md).toBe(listIssues(db, "impact-assessment", sys.id)[0].markdown);
    expect(md).toContain("**Version:** v1");

    const docx = await call(reportGET, `/api/export/report/impact-assessment?ws=rep-route&subject=${sys.id}&format=docx&version=1`, { product: "impact-assessment" });
    expect(docx.headers.get("content-type")).toMatch(/wordprocessingml/);
  });
});

describe("heightened confidentiality", () => {
  it("leaves the client, organisation and system names out of report file names", async () => {
    const { org, sys } = matter("rep-secret", "heightened");
    const eng = await call(reportGET, `/api/export/report/engagement-report?ws=rep-secret&subject=${org.id}&format=docx`, { product: "engagement-report" });
    const name = eng.headers.get("content-disposition")!;
    expect(name).toBe('attachment; filename="rep-secret-engagement-report-organisation-1.docx"');
    const audit = await call(auditGET, `/api/export/audit/${sys.id}?ws=rep-secret&format=md`, { systemId: String(sys.id) });
    expect(audit.headers.get("content-disposition")).toBe(`attachment; filename="rep-secret-draft-audit-system-${sys.id}.md"`);
    for (const h of [name, audit.headers.get("content-disposition")!]) expect(h).not.toMatch(/quarrybrook|claims/i);
  });

  it("requires the slug to be retyped to download the matter file or its JSON export", async () => {
    matter("rep-locked", "heightened");
    matter("rep-open");
    for (const route of [backupGET, exportGET]) {
      expect((await call(route, "/api/matters/rep-locked/x", { slug: "rep-locked" })).status).toBe(403);
      expect((await call(route, "/api/matters/rep-locked/x?confirm=rep-lock", { slug: "rep-locked" })).status).toBe(403);
      expect((await call(route, "/api/matters/rep-locked/x?confirm=rep-locked", { slug: "rep-locked" })).status).toBe(200);
      expect((await call(route, "/api/matters/rep-open/x", { slug: "rep-open" })).status).toBe(200);
    }
  });
});
