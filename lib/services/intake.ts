/**
 * Startup intake: a short questionnaire that opens a client matter and
 * pre-fills its organisation, AI-system inventory and a first screening for
 * each system. The mapping is deliberately conservative: an answer is
 * pre-filled only where the intake response establishes it; everything else
 * stays "unknown" and shows up as an outstanding question. The screening is
 * labelled as pre-filled from the intake so nobody mistakes it for analysis.
 */
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { matterInputSchema, type MatterStore } from "@/lib/services/matters";

const ynu = c.enumOr(["yes", "no", "unknown"] as const, "unknown");
export type YNU = z.infer<typeof ynu>;

export const DECISION_AREAS = {
  none: { label: "No decisions about people", area: "none" },
  credit: { label: "Credit or lending", area: "5" },
  insurance: { label: "Life or health insurance pricing or eligibility", area: "5" },
  essential_services: { label: "Access to other essential private or public services", area: "5" },
  employment: { label: "Hiring, workforce management or worker evaluation", area: "4" },
  education: { label: "Education admission or assessment", area: "3" },
  other: { label: "Other decisions about people", area: "unknown" },
  unknown: { label: "Not yet known", area: "unknown" },
} as const;
export type DecisionArea = keyof typeof DECISION_AREAS;

export const BUILT_BY = { in_house: "Built in-house", vendor: "Supplied by a vendor", mixed: "In-house on a vendor model or service", unknown: "Not yet known" } as const;
export const USER_TYPES = { consumers: "Consumers", businesses: "Business customers", employees: "Own staff (internal tool)", mixed: "A mix of the above", unknown: "Not yet known" } as const;

export const intakeSystemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  purpose: z.string().trim().max(4000).default(""),
  builtBy: c.enumOr(Object.keys(BUILT_BY) as [keyof typeof BUILT_BY, ...(keyof typeof BUILT_BY)[]], "unknown"),
  foundationModel: z.string().trim().max(300).default(""),
  offeredUnderOwnName: ynu,
  users: c.enumOr(Object.keys(USER_TYPES) as [keyof typeof USER_TYPES, ...(keyof typeof USER_TYPES)[]], "unknown"),
  personalData: ynu,
  chatbot: ynu,
  generatesContent: ynu,
  decisions: c.enumOr(Object.keys(DECISION_AREAS) as [DecisionArea, ...DecisionArea[]], "unknown"),
  takesActions: ynu,
  actions: z.string().trim().max(4000).default(""),
  payments: ynu,
});

export const intakeSchema = z.object({
  matter: matterInputSchema,
  organization: z.object({
    name: z.string().trim().min(1, "Organisation name is required.").max(200),
    orgType: c.enumOr(c.ORG_TYPES, "real_client"),
    jurisdiction: z.string().trim().max(100).default(""),
    sector: z.string().trim().max(200).default(""),
    description: z.string().max(4000).default(""),
  }),
  markets: z.object({ establishedInEu: ynu, euUsers: ynu, usUsers: ynu }),
  systems: z.array(intakeSystemSchema).max(20).default([]),
});
export type IntakeInput = z.input<typeof intakeSchema>;
export type Intake = z.output<typeof intakeSchema>;
type IntakeSystem = z.output<typeof intakeSystemSchema>;

const label = (v: YNU) => (v === "yes" ? "yes" : v === "no" ? "no" : "not yet known");

/** Screening answers established by the intake. Keys left out stay "unknown". */
export function intakeAnswers(m: Intake["markets"], x: IntakeSystem): Record<string, string> {
  const a: Record<string, string> = {};
  const set = (id: string, v: YNU) => {
    if (v !== "unknown") a[id] = v;
  };
  // Art. 2(1)(a): a provider offering the system to EU users places it on the EU market.
  if (m.euUsers === "yes" && x.offeredUnderOwnName === "yes") a.nx_placed_in_eu = "yes";
  if (m.euUsers === "no") a.nx_placed_in_eu = "no";
  set("nx_deployer_in_eu", m.establishedInEu);
  if (m.euUsers === "yes") a.nx_output_in_eu = "yes";
  if ((x.builtBy === "in_house" || x.builtBy === "mixed") && x.offeredUnderOwnName === "yes") a.role_provider = "yes";
  if (x.builtBy === "vendor" && x.offeredUnderOwnName === "no") a.role_provider = "no";
  if (x.users === "employees") a.role_deployer = "yes";
  if (x.foundationModel) a.g_built_on_gpai = "yes";
  set("t_interacts", x.chatbot);
  set("t_synthetic", x.generatesContent);
  set("d_personal_data", x.personalData);
  const area = DECISION_AREAS[x.decisions].area;
  if (area !== "unknown") a.hr_annex_iii_area = area;
  if (x.decisions === "credit" && x.users === "consumers") a.s_consumer_credit = "yes";
  set("us_nexus", m.usUsers);
  if (m.usUsers === "yes") {
    set("us_payments", x.payments);
    if (x.decisions === "credit") a.us_credit_decisions = "yes";
  }
  return a;
}

/** The inventory record the intake supports for one system. */
export function intakeSystemRecord(o: Intake["organization"], m: Intake["markets"], x: IntakeSystem, organizationId: number) {
  const euNexus = m.euUsers === "yes" || m.establishedInEu === "yes" ? "yes" : m.euUsers === "no" && m.establishedInEu === "no" ? "no" : "unknown";
  return {
    organizationId,
    name: x.name,
    businessPurpose: x.purpose || "(not stated in the intake)",
    jurisdiction: [o.jurisdiction && `Established: ${o.jurisdiction}`, `EU users: ${label(m.euUsers)}`, `US users: ${label(m.usUsers)}`].filter(Boolean).join("; "),
    euNexus: euNexus as "yes" | "no" | "unknown",
    euNexusBasis: `Intake: established in the EU — ${label(m.establishedInEu)}; users in the EU — ${label(m.euUsers)}.`,
    provider: [BUILT_BY[x.builtBy], x.foundationModel && `foundation model: ${x.foundationModel}`].filter(Boolean).join("; "),
    intendedUsers: USER_TYPES[x.users],
    dataCategories: x.personalData === "yes" ? "Personal data (categories to be specified)" : x.personalData === "no" ? "No personal data (per intake)" : "",
    decisionRole: DECISION_AREAS[x.decisions].label,
    autonomyLevel: x.takesActions === "no" ? ("none" as const) : ("" as const),
    toolsAndActions: x.takesActions === "yes" ? x.actions || "Takes actions (to be described)" : "",
  };
}

/** Opens a new matter and writes the organisation, systems and first screenings into it — and nowhere else. */
export function createMatterFromIntake(store: MatterStore, input: IntakeInput, today = new Date().toISOString().slice(0, 10)) {
  const intake = intakeSchema.parse(input);
  const { info, db } = store.create({ ...intake.matter, clientName: intake.matter.clientName || intake.organization.name });
  try {
    return { slug: info.slug, ...writeIntake(db, intake, today) };
  } catch (e) {
    store.delete(info.slug, info.slug); // never leave a half-written matter behind
    throw e;
  }
}

export function writeIntake(db: DB, intake: Intake, today: string) {
  return db.transaction((tx) => {
    const t = tx as unknown as DB;
    const org = c.createOrganization(t, intake.organization);
    const systemIds: number[] = [];
    for (const x of intake.systems) {
      const sys = c.createSystem(t, intakeSystemRecord(intake.organization, intake.markets, x, org.id), "intake", `Created from the startup intake on ${today}.`);
      if (x.foundationModel) c.addComponent(t, sys.id, { name: x.foundationModel, kind: "model", supplier: x.builtBy === "in_house" ? "" : "vendor (per intake)", description: "Foundation model named in the intake." });
      c.saveClassification(t, sys.id, intakeAnswers(intake.markets, x), `Pre-filled from the startup intake on ${today}. Each answer reflects the intake response only; confirm every answer before relying on this screening.`);
      systemIds.push(sys.id);
    }
    return { organizationId: org.id, systemIds };
  });
}
