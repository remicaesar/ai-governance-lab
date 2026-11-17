import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { addControlAction, addObligationAction, deleteRecordAction, updateControlAction, updateObligationAction, updateObligationStatusAction } from "@/app/actions/compliance";
import { getDb } from "@/lib/db";
import * as c from "@/lib/services/compliance";

withTempData();

/** The seeded fictional case: its organisation and system in the study workspace. */
const SYSTEM = 1;
const ORG = 1;

/**
 * The fields the "Add an obligation" form sends (components/compliance/ObligationViews.tsx):
 * an unticked "voluntary" checkbox sends nothing, so it is absent here unless set.
 */
const obligationForm = (scope: Record<string, string>, over: Record<string, string> = {}) => ({
  ws: "study",
  ...scope,
  sourceId: "",
  provision: "AI Act Art. 4",
  actor: "deployer",
  obligation: "ORG-ACTION-OBLIGATION take measures to ensure AI literacy of staff",
  applicabilityRationale: "",
  requiredControls: "",
  evidence: "",
  controlOwner: "",
  implementationStatus: "not_started",
  deadline: "",
  verificationStatus: "UNVERIFIED",
  openQuestion: "",
  ...over,
});

/** The fields the "Add a control" form sends; `obligationIds` is one value per ticked checkbox. */
const controlForm = (scope: Record<string, string>, obligationIds: string[], over: Record<string, string> = {}) => ({
  ws: "study",
  ...scope,
  description: "ORG-ACTION-CONTROL company-wide literacy programme",
  obligationIds,
  purpose: "",
  owner: "",
  testingMethod: "",
  evidence: "",
  reviewDate: "",
  status: "design",
  ...over,
});

describe("organisation-level obligations and many-to-many controls through the real forms", () => {
  it("adds an organisation-level obligation from the organisation page's form (organizationId, no systemId), voluntary box ticked", async () => {
    const out = await submit(addObligationAction, obligationForm({ organizationId: String(ORG) }, { obligation: "ORG-ACTION-VOLUNTARY code of conduct", provision: "Code s. 1", voluntary: "on" }));
    expect(out).toEqual({ kind: "result", result: { ok: true, message: "Obligation added (basis recorded as UNVERIFIED)." } });
    const row = c.listOrganizationObligations(getDb(), ORG).find((o) => o.obligation === "ORG-ACTION-VOLUNTARY code of conduct")!;
    expect(row).toMatchObject({ organizationId: ORG, systemId: null, voluntary: true });
    expect(c.listApplicableObligations(getDb(), SYSTEM).map((o) => o.id)).toContain(row.id);
  });

  it("edits an organisation-level obligation and its status from the organisation page; the system scope cannot", async () => {
    const ob = c.listOrganizationObligations(getDb(), ORG).find((o) => o.obligation === "ORG-ACTION-VOLUNTARY code of conduct")!;
    // The edit form sends every field; an unticked "voluntary" box is absent.
    const edit = obligationForm({ organizationId: String(ORG) }, { id: String(ob.id), provision: "Code s. 1", obligation: "ORG-ACTION-VOLUNTARY code of conduct (edited)" });
    expect(await submit(updateObligationAction, edit)).toEqual({ kind: "result", result: { ok: true, message: "Obligation saved (basis recorded as UNVERIFIED)." } });
    expect(c.getObligation(getDb(), { organizationId: ORG }, ob.id)).toMatchObject({ obligation: "ORG-ACTION-VOLUNTARY code of conduct (edited)", voluntary: false });

    const fromSystem = await submit(updateObligationAction, { ...edit, organizationId: "", systemId: String(SYSTEM) });
    expect(fromSystem).toEqual({ kind: "result", result: { ok: false, message: "Unknown obligation." } });

    const status = await submit(updateObligationStatusAction, { ws: "study", organizationId: String(ORG), id: String(ob.id), implementationStatus: "in_progress" });
    expect(status).toEqual({ kind: "result", result: { ok: true, message: "Status set to in_progress." } });
  });

  it("refuses a record form that names neither a system nor an organisation", async () => {
    expect(await submit(addObligationAction, obligationForm({}))).toEqual({ kind: "result", result: { ok: false, message: "Choose a system or an organisation." } });
  });

  it("adds an organisation-level control addressing three obligations, which clears 'no control' for all three", async () => {
    const db = getDb();
    // Two of the system's own obligations and the organisation-level one added above, none with a control yet.
    const view = c.systemGapView(db, SYSTEM);
    const uncovered = new Set(view.gaps.filter((g) => g.kind === "no_control").map((g) => g.obligationId));
    const three = [...view.obligations.filter((o) => o.systemId !== null && uncovered.has(o.id)).slice(0, 2), view.obligations.find((o) => o.systemId === null && uncovered.has(o.id))!];
    expect(three.every(Boolean) && three.length).toBe(3);
    const out = await submit(addControlAction, controlForm({ organizationId: String(ORG) }, three.map((o) => String(o.id)), { status: "implemented", testingMethod: "Annual attestation", evidence: "Attestation register" }));
    expect(out).toEqual({ kind: "result", result: { ok: true, message: "Control added, addressing 3 obligation(s)." } });
    const ctl = c.listOrganizationControls(db, ORG).find((x) => x.description.startsWith("ORG-ACTION-CONTROL"))!;
    expect(ctl).toMatchObject({ systemId: null, obligationIds: three.map((o) => o.id).sort((a, b) => a - b) });
    const after = c.systemGapView(db, SYSTEM).gaps.filter((g) => g.kind === "no_control" && three.some((o) => o.id === g.obligationId));
    expect(after).toEqual([]);
  });

  it("changes a system control's links from its edit form, and refuses another organisation's obligation", async () => {
    const db = getDb();
    const ctl = c.listControls(db, SYSTEM)[0];
    const [x, y] = c.listObligations(db, SYSTEM).slice(-2);
    const form = { ws: "study", id: String(ctl.id), systemId: String(SYSTEM), description: ctl.description, purpose: ctl.purpose, owner: ctl.owner, testingMethod: ctl.testingMethod, evidence: ctl.evidence, reviewDate: ctl.reviewDate ?? "", status: ctl.status };
    expect(await submit(updateControlAction, { ...form, obligationIds: [String(x.id), String(y.id)] })).toEqual({ kind: "result", result: { ok: true, message: "Control updated." } });
    expect(c.getControl(db, SYSTEM, ctl.id)!.obligationIds).toEqual([x.id, y.id]);
    // No box ticked: the control is left linked to nothing.
    expect(await submit(updateControlAction, form)).toEqual({ kind: "result", result: { ok: true, message: "Control updated." } });
    expect(c.getControl(db, SYSTEM, ctl.id)!.obligationIds).toEqual([]);

    const other = c.createOrganization(db, { name: "Elsewhere (fictional)" });
    const sys = c.createSystem(db, { organizationId: other.id, name: "Elsewhere system", businessPurpose: "p", jurisdiction: "EU" });
    const foreign = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 50(1)", actor: "provider", obligation: "Inform people" });
    const refused = await submit(updateControlAction, { ...form, obligationIds: [String(foreign.id)] });
    expect(refused).toEqual({ kind: "result", result: { ok: false, message: "An addressed obligation belongs to another system or organisation, or was deleted." } });
  });

  it("deleting an organisation from its own page returns to the Compliance Lab", async () => {
    const org = c.createOrganization(getDb(), { name: "To delete (fictional)" });
    expect(await submit(deleteRecordAction, { ws: "study", entity: "organization", id: String(org.id), reason: "", returnToLab: "1" })).toEqual({ kind: "redirect", url: "/compliance?ws=study" });
  });
});
