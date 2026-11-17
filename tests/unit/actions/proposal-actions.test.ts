import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { acceptProposalAction, addObligationAction, rejectProposalAction, reopenProposalAction, updateObligationAction } from "@/app/actions/compliance";
import { setMatterStatusAction } from "@/app/actions/matters";
import { getDb } from "@/lib/db";
import { getMatterStore } from "@/lib/db/workspace";
import { CATALOGUE } from "@/lib/content/frameworks";
import * as c from "@/lib/services/compliance";
import * as cat from "@/lib/services/obligation-catalogue";
import { createMatterFromIntake } from "@/lib/services/intake";

withTempData();

/** A screened system in the study workspace whose screening proposes Art. 50(1), Art. 4 and GDPR Art. 35. */
function screenedSystem() {
  const db = getDb();
  const org = c.createOrganization(db, { name: "Proposal Actions Co (fictional)" });
  const sys = c.createSystem(db, { organizationId: org.id, name: "PROPOSAL-ACTIONS chatbot", businessPurpose: "Answers questions", jurisdiction: "EU" });
  c.saveClassification(db, sys.id, { nx_placed_in_eu: "yes", is_ai_system: "yes", excluded_scope: "no", role_provider: "yes", t_interacts: "yes", d_personal_data: "yes" }, "");
  return sys;
}

/** The fields the accept form sends (components/compliance/Proposals.tsx), prefilled from the catalogue entry. */
function acceptForm(systemId: number, entryId: string, over: Record<string, string> = {}) {
  const e = CATALOGUE.find((x) => x.id === entryId)!;
  return {
    ws: "study",
    systemId: String(systemId),
    entryId,
    obligation: e.obligation,
    actor: e.actor,
    controlOwner: "",
    evidence: e.suggestedEvidence,
    applicabilityRationale: e.rationale,
    requiredControls: e.suggestedControls,
    openQuestion: e.openQuestion,
    deadlineKey: e.deadlineKey ?? "",
    deadline: "",
    ...over,
  };
}

describe("obligation-catalogue proposal actions with real form data", () => {
  it("accepts a proposal from the form, recording the obligation with its derived basis and tied deadline", async () => {
    const sys = screenedSystem();
    const out = await submit(acceptProposalAction, acceptForm(sys.id, "aia-50-1", { controlOwner: "Product lead" }));
    expect(out.kind).toBe("result");
    if (out.kind !== "result") return;
    expect(out.result.ok).toBe(true);
    expect(out.result.message).toMatch(/^Proposal accepted: Art\. 50\(1\) recorded as a draft obligation \(basis VERIFIED/);
    const ob = c.listObligations(getDb(), sys.id).find((o) => o.provision === "Art. 50(1)")!;
    expect(ob).toMatchObject({ sourceId: "eu-ai-act-2024-1689", controlOwner: "Product lead", deadlineKey: "eu-aia-general-application", deadline: "2026-08-02", verificationStatus: "VERIFIED" });
    expect(ob.provenance).toContain("aia-50-1");
  });

  it("accepts an organisation-level proposal as an organisation-level obligation", async () => {
    const sys = screenedSystem();
    const out = await submit(acceptProposalAction, acceptForm(sys.id, "aia-4"));
    expect(out).toMatchObject({ kind: "result", result: { ok: true } });
    if (out.kind === "result") expect(out.result.message).toContain("organisation-level obligation");
    expect(c.listOrganizationObligations(getDb(), sys.organizationId).map((o) => o.provision)).toEqual(["AI Act Art. 4 (as replaced by Reg. (EU) 2026/1744 Art. 1(5))"]);
  });

  it("refuses an accept whose date contradicts its key date, with a message and no write", async () => {
    const sys = screenedSystem();
    const out = await submit(acceptProposalAction, acceptForm(sys.id, "aia-50-1", { deadline: "2030-01-01" }));
    expect(out).toMatchObject({ kind: "result", result: { ok: false } });
    if (out.kind === "result") expect(out.result.message).toMatch(/deadline: The deadline is tied to/);
    expect(c.listObligations(getDb(), sys.id)).toHaveLength(0);
  });

  it("rejects with a reason, refuses a rejection without one, and reopens", async () => {
    const sys = screenedSystem();
    const empty = await submit(rejectProposalAction, { ws: "study", systemId: String(sys.id), entryId: "gdpr-35", reason: "" });
    expect(empty).toMatchObject({ kind: "result", result: { ok: false } });
    const out = await submit(rejectProposalAction, { ws: "study", systemId: String(sys.id), entryId: "gdpr-35", reason: "ACTION-REJECT DPIA already recorded" });
    expect(out).toMatchObject({ kind: "result", result: { ok: true } });
    const decided = cat.systemProposals(getDb(), sys.id).decided;
    expect(decided).toHaveLength(1);
    expect(decided[0]).toMatchObject({ decision: "rejected", reason: "ACTION-REJECT DPIA already recorded" });
    const again = await submit(reopenProposalAction, { ws: "study", systemId: String(sys.id), decisionId: String(decided[0].id) });
    expect(again).toMatchObject({ kind: "result", result: { ok: true } });
    expect(cat.systemProposals(getDb(), sys.id).pending.map((p) => p.entry.id)).toContain("gdpr-35");
  });

  it("the add and edit obligation forms tie a deadline to a key date", async () => {
    const sys = screenedSystem();
    const form = { ws: "study", systemId: String(sys.id), sourceId: "", provision: "Art. 26(1)", actor: "deployer", obligation: "ACTION-DEADLINE-KEY", applicabilityRationale: "", requiredControls: "", evidence: "", controlOwner: "", implementationStatus: "not_started", deadlineKey: "eu-aia-annex-iii-high-risk-application", deadline: "", verificationStatus: "UNVERIFIED", openQuestion: "" };
    expect(await submit(addObligationAction, form)).toMatchObject({ kind: "result", result: { ok: true } });
    const ob = c.listObligations(getDb(), sys.id).find((o) => o.obligation === "ACTION-DEADLINE-KEY")!;
    expect(ob).toMatchObject({ deadline: "2027-12-02", deadlineKey: "eu-aia-annex-iii-high-risk-application" });
    // Choosing "no key date" and typing a date unties it.
    expect(await submit(updateObligationAction, { ...form, id: String(ob.id), deadlineKey: "", deadline: "2027-05-31" })).toMatchObject({ kind: "result", result: { ok: true } });
    expect(c.getObligation(getDb(), sys.id, ob.id)).toMatchObject({ deadline: "2027-05-31", deadlineKey: null });
    const bad = await submit(updateObligationAction, { ...form, id: String(ob.id), deadlineKey: "", deadline: "31/05/2027" });
    expect(bad).toMatchObject({ kind: "result", result: { ok: false } });
  });

  it("refuses to accept in a closed matter", async () => {
    const store = getMatterStore();
    const { slug, systemIds } = createMatterFromIntake(store, { matter: { slug: "proposal-closed", name: "Closed proposals (fictional)" }, organization: { name: "Closed Proposals Ltd (fictional)" }, markets: { establishedInEu: "yes", euUsers: "yes", usUsers: "no" }, systems: [{ name: "Bot", builtBy: "in_house", offeredUnderOwnName: "yes", chatbot: "yes" }] });
    expect(cat.systemProposals(store.db(slug), systemIds[0]).pending.map((p) => p.entry.id)).toContain("aia-50-1");
    await submit(setMatterStatusAction, { slug, status: "closed" });
    const out = await submit(acceptProposalAction, { ...acceptForm(systemIds[0], "aia-50-1"), ws: slug });
    expect(out).toMatchObject({ kind: "result", result: { ok: false } });
    if (out.kind === "result") expect(out.result.message).toMatch(/closed/);
    expect(c.listObligations(store.db(slug), systemIds[0])).toHaveLength(0);
  });
});
