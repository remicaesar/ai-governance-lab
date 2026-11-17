import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { createSourceAction, decideReferenceUpdateAction, recordVerificationAction, refreshSnapshotAction, updateSourceMetadataAction } from "@/app/actions/library";
import { addObligationAction } from "@/app/actions/compliance";
import { setMatterStatusAction } from "@/app/actions/matters";
import { getDb } from "@/lib/db";
import * as s from "@/lib/db/schema";
import { getMatterStore } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import * as lib from "@/lib/services/library";
import { listProvisionChecks } from "@/lib/services/provisions";
import { LOCAL_EDIT_MARK, pendingReferenceUpdates } from "@/lib/services/reference-data";

withTempData();

/** Field names and values the "Record a verification" form sends (app/library/[id]/page.tsx). */
const verificationForm = (over: Record<string, string> = {}) => ({
  id: "eu-gdpr-2016-679",
  scope: "source",
  verificationStatus: "VERIFIED",
  provisions: "",
  verificationNotes: "",
  verifiedBy: "",
  method: "manual",
  ...over,
});

/** Field names the "Edit metadata" form sends, filled from the record as the page renders them. */
function metadataForm(id: string, over: Record<string, string> = {}) {
  const r = lib.getSource(getDb(), id)!;
  return {
    id,
    title: r.title,
    authority: r.authority,
    jurisdiction: r.jurisdiction,
    subJurisdiction: r.subJurisdiction ?? "",
    sourceType: r.sourceType,
    legalStatus: r.legalStatus,
    publicationDate: r.publicationDate ?? "",
    effectiveDate: r.effectiveDate ?? "",
    url: r.url ?? "",
    reviewIntervalMonths: String(r.reviewIntervalMonths),
    subjects: r.subjects.join(", "),
    provisions: r.provisions.join("; "),
    ...over,
  };
}

const result = (o: Awaited<ReturnType<typeof submit>>) => (o.kind === "result" ? o.result : { ok: false, message: `redirect ${o.url}` });

describe("library server actions with real form data", () => {
  it("records a provision-only check and keeps the record's status", async () => {
    const r = result(
      await submit(recordVerificationAction, verificationForm({ scope: "provisions", provisions: "Art. 14(1)-(2)", verificationNotes: "Fictional test: read Art. 14(1)-(2) in the OJ text.", verifiedBy: "Test Reviewer" })),
    );
    expect(r).toEqual({ ok: true, message: "Provision check added to the history; the record's own status is unchanged. Provisions recorded as verified: Art. 14(1), Art. 14(2)." });
    expect(listProvisionChecks(getDb(), "eu-gdpr-2016-679").find((k) => k.provision === "Art. 14(1)")).toMatchObject({ status: "VERIFIED", verifiedBy: "Test Reviewer" });
    expect(lib.listVerificationHistory(getDb(), "eu-gdpr-2016-679")[0]).toMatchObject({ scope: "provisions", method: "manual" });
  });

  it("refuses VERIFIED without a note and a verifier, and writes nothing", async () => {
    const before = lib.listVerificationHistory(getDb(), "eu-ccd2-2023-2225").length;
    const r = result(await submit(recordVerificationAction, verificationForm({ id: "eu-ccd2-2023-2225" })));
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/verificationNotes/);
    expect(lib.listVerificationHistory(getDb(), "eu-ccd2-2023-2225").length).toBe(before);
  });

  it("then lets an obligation on Art. 14(1) keep a VERIFIED basis, while Art. 15(1)(h) is named as unverified", async () => {
    const base = { ws: "study", systemId: "1", sourceId: "eu-gdpr-2016-679", actor: "controller", applicabilityRationale: "", requiredControls: "", evidence: "", controlOwner: "", implementationStatus: "not_started", deadline: "", openQuestion: "", verificationStatus: "VERIFIED" };
    expect(result(await submit(addObligationAction, { ...base, provision: "Art. 14(1)", obligation: "ACTION-BASIS-1" }))).toEqual({ ok: true, message: "Obligation added (basis recorded as VERIFIED)." });
    expect(result(await submit(addObligationAction, { ...base, provision: "Art. 15(1)(h)", obligation: "ACTION-BASIS-2" })).message).toBe(
      "Obligation added (basis recorded as UNVERIFIED, not VERIFIED: Recorded check: Art. 15(1)(h) (unverified).)",
    );
    expect(result(await submit(addObligationAction, { ...base, provision: "Art. 22(1)", obligation: "ACTION-BASIS-3", verificationStatus: "REQUIRES_UPDATE" }))).toEqual({ ok: true, message: "Obligation added (basis recorded as REQUIRES_UPDATE)." });
  });

  it("edits metadata from the form, records the change and leaves the status alone", async () => {
    const before = lib.getSource(getDb(), "us-colorado-sb24-205")!;
    const r = result(await submit(updateSourceMetadataAction, metadataForm("us-colorado-sb24-205", { legalStatus: "Fictional test edit: status under review", reviewIntervalMonths: "2" })));
    expect(r).toEqual({ ok: true, message: "Saved 2 change(s): legalStatus, reviewIntervalMonths. Verification status unchanged." });
    expect(lib.getSource(getDb(), "us-colorado-sb24-205")).toMatchObject({ legalStatus: "Fictional test edit: status under review", reviewIntervalMonths: 2, verificationStatus: before.verificationStatus, subJurisdiction: "US-CO" });
    expect(result(await submit(updateSourceMetadataAction, metadataForm("us-colorado-sb24-205")))).toEqual({ ok: true, message: "No changes to save." });
    const bad = result(await submit(updateSourceMetadataAction, metadataForm("us-colorado-sb24-205", { subJurisdiction: "EU-DE" })));
    expect(bad.ok).toBe(false);
  });

  it("keeps a related-provision label that contains commas intact", async () => {
    const r = result(await submit(updateSourceMetadataAction, metadataForm("nist-ai-rmf-1-0")));
    expect(r).toEqual({ ok: true, message: "No changes to save." });
    expect(lib.getSource(getDb(), "nist-ai-rmf-1-0")?.provisions).toContain("Part 2 (Core: GOVERN, MAP, MEASURE, MANAGE)");
  });

  it("creates a source with a sub-jurisdiction from the add form", async () => {
    const out = await submit(createSourceAction, { id: "fictional-state-rule", title: "Fictional State Rule", authority: "Fictional State Agency", jurisdiction: "US", subJurisdiction: "US-TX", sourceType: "regulatory_guidance", legalStatus: "", publicationDate: "", effectiveDate: "", url: "", reviewIntervalMonths: "", subjects: "", provisions: "", notes: "" });
    expect(out).toEqual({ kind: "redirect", url: "/library/fictional-state-rule" });
    expect(lib.getSource(getDb(), "fictional-state-rule")).toMatchObject({ subJurisdiction: "US-TX", verificationStatus: "UNVERIFIED" });
  });

  it("accepts or keeps a newer reference version of a locally edited record", async () => {
    // A record edited before revisions were tracked waits for a decision on the shipped revision.
    const db = getDb();
    for (const id of ["edpb-index", "oecd-ai-observatory"]) {
      db.update(s.sources).set({ seedRev: 0, seedHash: LOCAL_EDIT_MARK, title: `LOCAL TITLE ${id}` }).where(eq(s.sources.id, id)).run();
    }
    expect(pendingReferenceUpdates(db).map((p) => p.key).sort()).toEqual(["edpb-index", "oecd-ai-observatory"]);
    expect(result(await submit(decideReferenceUpdateAction, { entity: "source", key: "edpb-index", decision: "accept" }))).toEqual({ ok: true, message: "Reference version applied (1 change(s)) and recorded in the history." });
    expect(lib.getSource(db, "edpb-index")?.title).not.toMatch(/^LOCAL TITLE/);
    expect(result(await submit(decideReferenceUpdateAction, { entity: "source", key: "oecd-ai-observatory", decision: "keep" }))).toEqual({ ok: true, message: "Local version kept; the decision is recorded in the history." });
    expect(lib.getSource(db, "oecd-ai-observatory")?.title).toBe("LOCAL TITLE oecd-ai-observatory");
    expect(pendingReferenceUpdates(db)).toEqual([]);
    expect(result(await submit(decideReferenceUpdateAction, { entity: "source", key: "edpb-index", decision: "accept" })).ok).toBe(false);
    expect(result(await submit(decideReferenceUpdateAction, { entity: "nonsense", key: "edpb-index", decision: "accept" })).ok).toBe(false);
  });

  it("refreshes a matter's copy of a library source, and refuses in a closed matter", async () => {
    const store = getMatterStore();
    const { db: mdb } = store.create({ slug: "snapshot-test", name: "Fictional snapshot matter" });
    const org = c.createOrganization(mdb, { name: "Fictional Org", orgType: "fictional", jurisdiction: "EU" });
    const sys = c.createSystem(mdb, { organizationId: org.id, name: "Fictional System", businessPurpose: "p", jurisdiction: "EU" });
    c.addObligation(mdb, sys.id, { sourceId: "eu-ccd2-2023-2225", provision: "Art. 18(1)", obligation: "x", actor: "creditor", verificationStatus: "VERIFIED" }, { library: getDb() });
    lib.setVerification(getDb(), "eu-ccd2-2023-2225", { verificationStatus: "REQUIRES_UPDATE", verificationNotes: "Fictional test: amendment reported.", verifiedBy: "Test Reviewer" });
    expect(lib.snapshotDrift(mdb, getDb()).map((d) => d.sourceId)).toEqual(["eu-ccd2-2023-2225"]);

    await submit(setMatterStatusAction, { slug: "snapshot-test", status: "closed" });
    const closed = result(await submit(refreshSnapshotAction, { ws: "snapshot-test", sourceId: "eu-ccd2-2023-2225" }));
    expect(closed.ok).toBe(false);
    expect(closed.message).toMatch(/closed/);
    await submit(setMatterStatusAction, { slug: "snapshot-test", status: "open" });

    const r = result(await submit(refreshSnapshotAction, { ws: "snapshot-test", sourceId: "eu-ccd2-2023-2225" }));
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/^Matter copy refreshed \(\d+ change\(s\)\); recorded in the matter's history\.$/);
    expect(lib.getSource(mdb, "eu-ccd2-2023-2225")?.verificationStatus).toBe("REQUIRES_UPDATE");
    expect(lib.listReferenceChanges(mdb, "source", "eu-ccd2-2023-2225")[0]).toMatchObject({ action: "snapshot_refresh" });
    expect(result(await submit(refreshSnapshotAction, { ws: "study", sourceId: "eu-ccd2-2023-2225" })).ok).toBe(false);
  });
});
