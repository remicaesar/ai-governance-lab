import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import {
  addComponentAction,
  addControlAction,
  addObligationAction,
  deleteComponentAction,
  saveClassificationAction,
  updateControlAction,
  updateObligationStatusAction,
} from "@/app/actions/compliance";
import { setMatterStatusAction } from "@/app/actions/matters";
import { getDb } from "@/lib/db";
import { getMatterStore } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";

withTempData();

/** The seeded fictional case system in the study workspace. */
const SYSTEM = 1;

/** Field names and the values an untouched "Add an obligation" form sends (app/compliance/systems/[id]/page.tsx). */
const obligationForm = (over: Record<string, string> = {}) => ({
  ws: "study",
  systemId: String(SYSTEM),
  sourceId: "",
  provision: "Art. 26(1)",
  actor: "deployer",
  obligation: "ACTION-TEST-OBLIGATION use the system in accordance with the instructions for use",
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

describe("compliance server actions with real form data", () => {
  it("adds an obligation from the form exactly as the browser submits it (empty optional fields included)", async () => {
    const out = await submit(addObligationAction, obligationForm());
    expect(out).toEqual({ kind: "result", result: { ok: true, message: "Obligation added (basis recorded as UNVERIFIED)." } });
    const row = c.listObligations(getDb(), SYSTEM).find((o) => o.obligation.startsWith("ACTION-TEST-OBLIGATION"));
    expect(row).toMatchObject({ provision: "Art. 26(1)", actor: "deployer", implementationStatus: "not_started", deadline: null });
  });

  it("rejects an obligation with a missing required field, with a message and no write", async () => {
    const before = c.listObligations(getDb(), SYSTEM).length;
    const out = await submit(addObligationAction, obligationForm({ provision: "" }));
    expect(out.kind).toBe("result");
    if (out.kind === "result") expect(out.result.ok).toBe(false);
    expect(c.listObligations(getDb(), SYSTEM).length).toBe(before);
  });

  it("adds a control and then updates its status, evidence and testing method", async () => {
    const ob = c.listObligations(getDb(), SYSTEM).find((o) => o.obligation.startsWith("ACTION-TEST-OBLIGATION"))!;
    const added = await submit(addControlAction, {
      ws: "study",
      systemId: String(SYSTEM),
      description: "ACTION-TEST-CONTROL operator follows the instructions for use",
      obligationIds: String(ob.id),
      purpose: "",
      owner: "",
      testingMethod: "",
      evidence: "",
      reviewDate: "",
      status: "design",
    });
    expect(added).toEqual({ kind: "result", result: { ok: true, message: "Control added, addressing 1 obligation(s)." } });
    const ctl = c.listControls(getDb(), SYSTEM).find((x) => x.description.startsWith("ACTION-TEST-CONTROL"))!;
    expect(ctl.status).toBe("design");

    // The control card's edit form (components/compliance/RecordForms.tsx) sends every field of the control.
    const controlForm = (over: Record<string, string>) => ({
      ws: "study",
      id: String(ctl.id),
      systemId: String(SYSTEM),
      description: ctl.description,
      obligationIds: String(ob.id),
      purpose: "",
      owner: "",
      reviewDate: "",
      status: "design",
      testingMethod: "",
      evidence: "",
      ...over,
    });
    const updated = await submit(updateControlAction, controlForm({ status: "tested", testingMethod: "Quarterly sample review", evidence: "Review log 2026-Q4" }));
    expect(updated).toEqual({ kind: "result", result: { ok: true, message: "Control updated." } });
    expect(c.listControls(getDb(), SYSTEM).find((x) => x.id === ctl.id)).toMatchObject({ status: "tested", testingMethod: "Quarterly sample review", evidence: "Review log 2026-Q4" });

    const bad = await submit(updateControlAction, controlForm({ status: "certified" }));
    expect(bad).toEqual({ kind: "result", result: { ok: false, message: "Invalid status." } });
  });

  it("saves a screening from the wizard's fields: unanswered questions become 'unknown', then redirects to the system", async () => {
    const out = await submit(saveClassificationAction, { ws: "study", systemId: String(SYSTEM), nx_placed_in_eu: "yes", is_ai_system: "yes", analystNotes: "ACTION-TEST-NOTES" });
    expect(out).toEqual({ kind: "redirect", url: `/compliance/systems/${SYSTEM}?tab=classification&ws=study` });
    const latest = c.latestClassification(getDb(), SYSTEM)!;
    expect(latest.answers).toMatchObject({ nx_placed_in_eu: "yes", is_ai_system: "yes", nx_deployer_in_eu: "unknown" });
    expect(latest.analystNotes).toBe("ACTION-TEST-NOTES");
  });

  it("refuses a screening without a registered system, with a message", async () => {
    const before = c.listClassifications(getDb(), SYSTEM).length;
    expect(await submit(saveClassificationAction, { ws: "study", systemId: "", analystNotes: "" })).toEqual({ kind: "result", result: { ok: false, message: "Choose a registered system." } });
    expect(c.listClassifications(getDb(), SYSTEM).length).toBe(before);
  });

  it("in a closed matter, a status update or removal returns a message instead of throwing, and writes nothing", async () => {
    const store = getMatterStore();
    const { db } = store.create({ slug: "closed-action-test", name: "Closed action test (fictional)" });
    const org = c.createOrganization(db, { name: "Fictional Org", orgType: "fictional", jurisdiction: "EU", sector: "", description: "" });
    const sys = c.createSystem(db, { organizationId: org.id, name: "Fictional System", businessPurpose: "p", jurisdiction: "EU" });
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 50(1)", actor: "provider", obligation: "Inform people", implementationStatus: "not_started" });
    expect((await submit(addComponentAction, { ws: "closed-action-test", systemId: String(sys.id), name: "Model", kind: "model", supplier: "", modelVersion: "", description: "" })).kind).toBe("result");
    const comp = c.listComponents(db, sys.id)[0];

    expect(await submit(setMatterStatusAction, { slug: "closed-action-test", status: "closed" })).toEqual({ kind: "result", result: { ok: true, message: 'Matter "closed-action-test" closed (read-only).' } });

    const status = await submit(updateObligationStatusAction, { ws: "closed-action-test", id: String(ob.id), systemId: String(sys.id), implementationStatus: "implemented" });
    expect(status.kind).toBe("result");
    if (status.kind === "result") {
      expect(status.result.ok).toBe(false);
      expect(status.result.message).toMatch(/closed/);
    }
    expect(c.listObligations(store.db("closed-action-test"), sys.id)[0].implementationStatus).toBe("not_started");

    const removal = await submit(deleteComponentAction, { ws: "closed-action-test", systemId: String(sys.id), id: String(comp.id) });
    expect(removal.kind === "result" && removal.result.ok).toBe(false);
    expect(c.listComponents(store.db("closed-action-test"), sys.id)).toHaveLength(1);
  });

  it("updates an obligation's status in an open workspace, and rejects an unknown status with a message", async () => {
    const ob = c.listObligations(getDb(), SYSTEM).find((o) => o.obligation.startsWith("ACTION-TEST-OBLIGATION"))!;
    expect(await submit(updateObligationStatusAction, { ws: "study", id: String(ob.id), systemId: String(SYSTEM), implementationStatus: "in_progress" })).toEqual({ kind: "result", result: { ok: true, message: "Status set to in_progress." } });
    expect(c.listObligations(getDb(), SYSTEM).find((o) => o.id === ob.id)!.implementationStatus).toBe("in_progress");
    expect(await submit(updateObligationStatusAction, { ws: "study", id: String(ob.id), systemId: String(SYSTEM), implementationStatus: "done" })).toEqual({ kind: "result", result: { ok: false, message: "Invalid implementation status." } });
  });

  it("removing a component that is not there says so", async () => {
    expect(await submit(deleteComponentAction, { ws: "study", systemId: String(SYSTEM), id: "999999" })).toEqual({ kind: "result", result: { ok: false, message: "Unknown component; it may already have been removed." } });
  });
});
