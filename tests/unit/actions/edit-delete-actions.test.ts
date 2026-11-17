import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { deleteRecordAction, restoreRecordAction, updateObligationAction, updateOrganizationAction } from "@/app/actions/compliance";
import { setMatterStatusAction } from "@/app/actions/matters";
import { getDb } from "@/lib/db";
import { getMatterStore } from "@/lib/db/workspace";
import { listAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { listSources, setVerification } from "@/lib/services/library";

withTempData();

/** The seeded fictional case system and organisation in the study workspace. */
const SYSTEM = 1;

/**
 * The fields the edit forms in components/compliance/RecordForms.tsx send.
 * Obligation edit form: ws, id, systemId and every obligation field.
 */
const obligationEditForm = (o: c.ObligationRow, over: Record<string, string> = {}) => ({
  ws: "study",
  id: String(o.id),
  systemId: String(SYSTEM),
  sourceId: o.sourceId ?? "",
  provision: o.provision,
  actor: o.actor,
  obligation: o.obligation,
  applicabilityRationale: o.applicabilityRationale,
  requiredControls: o.requiredControls,
  evidence: o.evidence,
  controlOwner: o.controlOwner,
  implementationStatus: o.implementationStatus,
  deadline: o.deadline ?? "",
  verificationStatus: o.verificationStatus,
  openQuestion: o.openQuestion,
  ...over,
});

describe("edit, delete and restore actions with real form data", () => {
  it("edits an organisation from the study form (no type field there) and reports a save that changed nothing", async () => {
    const org = c.listOrganizations(getDb())[0];
    const form = { ws: "study", id: String(org.id), name: org.name, jurisdiction: org.jurisdiction, sector: "EDITED-SECTOR consumer credit", description: org.description };
    expect(await submit(updateOrganizationAction, form)).toEqual({ kind: "result", result: { ok: true, message: "Organisation saved." } });
    expect(c.getOrganization(getDb(), org.id)).toMatchObject({ sector: "EDITED-SECTOR consumer credit", orgType: "fictional" });
    expect(await submit(updateOrganizationAction, form)).toEqual({ kind: "result", result: { ok: true, message: "No changes to save." } });
    const bad = await submit(updateOrganizationAction, { ...form, name: "" });
    expect(bad.kind === "result" && bad.result.ok).toBe(false);
  });

  it("saves an edited obligation and re-applies the verification cap", async () => {
    const ob = c.listObligations(getDb(), SYSTEM)[0];
    const unverified = listSources(getDb()).find((x) => x.verificationStatus === "UNVERIFIED")!;
    const out = await submit(updateObligationAction, obligationEditForm(ob, { obligation: "EDITED-OBLIGATION-ACTION text", sourceId: unverified.id, verificationStatus: "VERIFIED", deadline: "" }));
    expect(out).toEqual({ kind: "result", result: { ok: true, message: "Obligation saved (basis recorded as UNVERIFIED, not VERIFIED: The source itself is not verified.)" } });
    expect(c.getObligation(getDb(), SYSTEM, ob.id)).toMatchObject({ obligation: "EDITED-OBLIGATION-ACTION text", sourceId: unverified.id, verificationStatus: "UNVERIFIED", deadline: null });
    const missing = await submit(updateObligationAction, obligationEditForm(ob, { provision: "" }));
    expect(missing.kind === "result" && missing.result.ok).toBe(false);
  });

  it("names the unverified provision when an edit asks for VERIFIED on it", async () => {
    const ob = c.listObligations(getDb(), SYSTEM)[2];
    const out = await submit(updateObligationAction, obligationEditForm(ob, { sourceId: "eu-gdpr-2016-679", provision: "Art. 14", verificationStatus: "VERIFIED" }));
    expect(out).toEqual({ kind: "result", result: { ok: true, message: "Obligation saved (basis recorded as UNVERIFIED, not VERIFIED: Art. 14 is not recorded as verified on this source.)" } });
    const ok = await submit(updateObligationAction, obligationEditForm(c.getObligation(getDb(), SYSTEM, ob.id)!, { provision: "Art. 22(1)", verificationStatus: "VERIFIED" }));
    expect(ok).toEqual({ kind: "result", result: { ok: true, message: "Obligation saved (basis recorded as VERIFIED)." } });
  });

  it("an edit of an unrelated field after a source downgrade keeps the recorded basis, so re-verifying restores it", async () => {
    const db = getDb();
    const ob = c.listObligations(db, SYSTEM)[3];
    await submit(updateObligationAction, obligationEditForm(ob, { sourceId: "eu-gdpr-2016-679", provision: "Art. 22(1)", verificationStatus: "VERIFIED" }));
    setVerification(db, "eu-gdpr-2016-679", { verificationStatus: "REQUIRES_UPDATE", verificationNotes: "Fictional test: amendment reported.", verifiedBy: "Test Reviewer" });
    const shown = c.withEffectiveBasis(db, [c.getObligation(db, SYSTEM, ob.id)!])[0];
    expect(shown.verificationStatus).toBe("REQUIRES_UPDATE");
    const form = obligationEditForm(shown, { controlOwner: "EDITED-OWNER only", verificationStatus: shown.recordedVerificationStatus });
    expect(await submit(updateObligationAction, form)).toMatchObject({ kind: "result", result: { ok: true } });
    expect(c.getObligation(db, SYSTEM, ob.id)).toMatchObject({ controlOwner: "EDITED-OWNER only", verificationStatus: "VERIFIED" });
    setVerification(db, "eu-gdpr-2016-679", { verificationStatus: "VERIFIED", verificationNotes: "Fictional test: re-read against the OJ text after the report.", verifiedBy: "Test Reviewer" });
    expect(c.withEffectiveBasis(db, [c.getObligation(db, SYSTEM, ob.id)!])[0].verificationStatus).toBe("VERIFIED");
  });

  it("deletes an obligation with a reason, then restores it from the Deleted records panel", async () => {
    const ob = c.listObligations(getDb(), SYSTEM)[1];
    const del = await submit(deleteRecordAction, { ws: "study", entity: "obligation", id: String(ob.id), systemId: String(SYSTEM), reason: "Recorded twice" });
    expect(del).toEqual({ kind: "result", result: { ok: true, message: "Obligation deleted. Restore it from Deleted records on the Compliance Lab page." } });
    expect(c.listObligations(getDb(), SYSTEM).map((o) => o.id)).not.toContain(ob.id);
    expect(c.listDeletedRecords(getDb())).toContainEqual(expect.objectContaining({ entity: "obligation", id: ob.id, deletedReason: "Recorded twice" }));

    const again = await submit(deleteRecordAction, { ws: "study", entity: "obligation", id: String(ob.id), systemId: String(SYSTEM), reason: "" });
    expect(again).toEqual({ kind: "result", result: { ok: false, message: "This obligation is already deleted." } });

    expect(await submit(restoreRecordAction, { ws: "study", entity: "obligation", id: String(ob.id) })).toEqual({ kind: "result", result: { ok: true, message: "Obligation restored." } });
    expect(c.listObligations(getDb(), SYSTEM).map((o) => o.id)).toContain(ob.id);
    expect(listAudit(getDb()).filter((r) => r.entity === "obligation" && r.entityId === ob.id).map((r) => r.action)).toEqual(["delete", "restore"]);
  });

  it("deleting a system from its page redirects to the Compliance Lab; restoring a control of that system says it stays hidden", async () => {
    const db = getDb();
    const org = c.listOrganizations(db)[0];
    const sys = c.createSystem(db, { organizationId: org.id, name: "Fictional chatbot", businessPurpose: "Answers questions", jurisdiction: "EU" });
    const ctl = c.addControl(db, sys.id, { obligationId: null, description: "Disclosure banner" });
    await submit(deleteRecordAction, { ws: "study", entity: "control", id: String(ctl.id), systemId: String(sys.id), reason: "" });
    expect(await submit(deleteRecordAction, { ws: "study", entity: "system", id: String(sys.id), reason: "Out of scope" })).toEqual({ kind: "redirect", url: "/compliance?ws=study" });
    expect(c.getSystem(db, sys.id)).toBeNull();

    expect(await submit(restoreRecordAction, { ws: "study", entity: "control", id: String(ctl.id) })).toEqual({
      kind: "result",
      result: { ok: true, message: "Control restored, but it stays hidden until its organisation or system is restored too." },
    });
    expect(await submit(restoreRecordAction, { ws: "study", entity: "system", id: String(sys.id) })).toEqual({ kind: "result", result: { ok: true, message: "System restored." } });
    expect(c.listControls(db, sys.id).map((x) => x.id)).toEqual([ctl.id]);
  });

  it("deleting an organisation says how many systems are hidden with it", async () => {
    const db = getDb();
    const org = c.createOrganization(db, { name: "Fictional Org To Delete" });
    c.createSystem(db, { organizationId: org.id, name: "A", businessPurpose: "p", jurisdiction: "EU" });
    c.createSystem(db, { organizationId: org.id, name: "B", businessPurpose: "p", jurisdiction: "EU" });
    expect(await submit(deleteRecordAction, { ws: "study", entity: "organization", id: String(org.id), reason: "" })).toEqual({
      kind: "result",
      result: { ok: true, message: "Organisation deleted; its 2 system(s) are hidden with it. Restore it from Deleted records on the Compliance Lab page." },
    });
    expect(c.listSystems(db, org.id)).toEqual([]);
  });

  it("refuses an unknown kind of record, and refuses every write in a closed matter", async () => {
    expect(await submit(deleteRecordAction, { ws: "study", entity: "source", id: "1", reason: "" })).toEqual({ kind: "result", result: { ok: false, message: "Unknown kind of record." } });

    const store = getMatterStore();
    const { db } = store.create({ slug: "closed-edit-test", name: "Closed edit test (fictional)" });
    const org = c.createOrganization(db, { name: "Fictional Org", orgType: "fictional" });
    const sys = c.createSystem(db, { organizationId: org.id, name: "Fictional System", businessPurpose: "p", jurisdiction: "EU" });
    const ob = c.addObligation(db, sys.id, { sourceId: "", provision: "Art. 50(1)", actor: "provider", obligation: "Inform people" });
    c.softDeleteRecord(db, "obligation", ob.id);
    await submit(setMatterStatusAction, { slug: "closed-edit-test", status: "closed" });
    const before = listAudit(store.db("closed-edit-test")).length;

    for (const [action, fields] of [
      [updateOrganizationAction, { ws: "closed-edit-test", id: String(org.id), name: "Renamed", jurisdiction: "", sector: "", description: "", orgType: "fictional" }],
      [deleteRecordAction, { ws: "closed-edit-test", entity: "system", id: String(sys.id), reason: "" }],
      [restoreRecordAction, { ws: "closed-edit-test", entity: "obligation", id: String(ob.id) }],
    ] as const) {
      const out = await submit(action, fields);
      expect(out.kind === "result" && !out.result.ok && /closed/.test(out.result.message)).toBe(true);
    }
    expect(listAudit(store.db("closed-edit-test"))).toHaveLength(before);
    expect(c.getOrganization(store.db("closed-edit-test"), org.id)?.name).toBe("Fictional Org");
  });
});
