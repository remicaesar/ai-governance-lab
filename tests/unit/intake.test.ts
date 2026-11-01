import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { MatterStore } from "@/lib/services/matters";
import { createMatterFromIntake, intakeAnswers, intakeSchema, type IntakeInput } from "@/lib/services/intake";
import { fullBackup } from "@/lib/services/backup";

let dir: string;
let store: MatterStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-intake-"));
  store = new MatterStore(dir);
});
afterEach(() => {
  store.closeAll();
  fs.rmSync(dir, { recursive: true, force: true });
});

const intake: IntakeInput = {
  matter: { slug: "northwind-ai", name: "Northwind AI readiness" },
  organization: { name: "Northwind Robotics Inc (fictional)", orgType: "own_company", jurisdiction: "US-DE", sector: "Fintech" },
  markets: { establishedInEu: "no", euUsers: "yes", usUsers: "yes" },
  systems: [
    { name: "Lending assistant", purpose: "Answers loan questions and pre-screens applicants", builtBy: "mixed", foundationModel: "Vendor LLM v4", offeredUnderOwnName: "yes", users: "consumers", personalData: "yes", chatbot: "yes", generatesContent: "yes", decisions: "credit", takesActions: "no", payments: "no" },
    { name: "Payout agent", purpose: "Schedules supplier payouts", builtBy: "in_house", offeredUnderOwnName: "yes", users: "businesses", personalData: "unknown", decisions: "none", takesActions: "yes", actions: "Initiates ACH payouts up to a limit", payments: "yes" },
  ],
};

describe("startup intake", () => {
  it("maps only what the answers establish and leaves the rest unknown", () => {
    const i = intakeSchema.parse(intake);
    const a = intakeAnswers(i.markets, i.systems[0]);
    expect(a).toMatchObject({ nx_placed_in_eu: "yes", nx_deployer_in_eu: "no", nx_output_in_eu: "yes", role_provider: "yes", g_built_on_gpai: "yes", t_interacts: "yes", t_synthetic: "yes", d_personal_data: "yes", hr_annex_iii_area: "5", s_consumer_credit: "yes", us_nexus: "yes", us_credit_decisions: "yes", us_payments: "no" });
    expect(a.is_ai_system).toBeUndefined(); // a legal judgement, never pre-filled
    expect(a.hr_profiling).toBeUndefined();
    const b = intakeAnswers(i.markets, i.systems[1]);
    expect(b).toMatchObject({ hr_annex_iii_area: "none", us_payments: "yes" });
    expect(b.d_personal_data).toBeUndefined();
  });

  it("opens a new matter with organisation, inventory and first screenings — and writes nothing elsewhere", () => {
    const study = openDatabase(":memory:");
    const before = JSON.stringify(fullBackup(study).data);
    store.create({ slug: "other", name: "Other" });
    const r = createMatterFromIntake(store, intake, "2026-11-01");
    const db = store.db(r.slug);
    const org = c.getOrganization(db, r.organizationId)!;
    expect(org).toMatchObject({ orgType: "own_company", name: "Northwind Robotics Inc (fictional)" });
    const systems = c.listSystems(db);
    expect(systems.map((x) => x.origin)).toEqual(["intake", "intake"]);
    expect(systems[0]).toMatchObject({ euNexus: "yes", intendedUsers: "Consumers", decisionRole: "Credit or lending" });
    expect(systems[1]).toMatchObject({ toolsAndActions: "Initiates ACH payouts up to a limit", autonomyLevel: "" });
    expect(c.listComponents(db, systems[0].id).map((x) => x.name)).toEqual(["Vendor LLM v4"]);
    const cls = c.latestClassification(db, systems[0].id)!;
    expect(cls.analystNotes).toMatch(/Pre-filled from the startup intake on 2026-11-01/);
    expect(cls.result.euNexus?.status).toBe("indicated");
    expect(cls.result.outstandingQuestions.length).toBeGreaterThan(0);
    expect(store.list().find((m) => m.slug === "northwind-ai")?.clientName).toBe("Northwind Robotics Inc (fictional)");
    expect(c.listSystems(store.db("other"))).toHaveLength(0);
    expect(JSON.stringify(fullBackup(study).data)).toBe(before);
  });

  it("refuses an intake without an organisation name and leaves no matter behind", () => {
    expect(() => createMatterFromIntake(store, { ...intake, organization: { name: "" } })).toThrow();
    expect(store.exists("northwind-ai")).toBe(false);
  });
});
