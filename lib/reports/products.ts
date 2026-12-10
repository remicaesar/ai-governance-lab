/**
 * The report products added to the per-system and engagement reports: the
 * executive summary, the AI impact assessment / FRIA document, the obligations
 * and controls register, the remediation plan and the client questionnaire.
 * Like the reports in ./compliance-report, each is built from the records of
 * one workspace, prints recorded text in full, and takes its framing from the
 * workspace: a client matter gets the confidentiality legend, the study
 * workspace keeps the teaching framing. The catalogue (./catalogue) lists them.
 */
import { INDICATION_LABELS, type ScreeningResult } from "@/lib/assessment/classification";
import type { DB } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { deadlineView } from "@/lib/services/deadlines";
import { EVIDENCE_KIND_LABELS, type EvidenceKind, type LinkedEvidence } from "@/lib/services/evidence";
import { riskRef } from "@/lib/services/impact";
import { getSourcesByIds } from "@/lib/services/library";
import { getMatterInfo, type MatterInfo } from "@/lib/services/matters";
import { systemProgress } from "@/lib/services/matter-progress";
import { provisionChecksBySource } from "@/lib/services/provisions";
import { REMEDIATION_STATUS_LABELS, remediationRef, type RemediationStatus } from "@/lib/services/remediation";
import {
  REMEDIATION_HEAD,
  framing,
  gapLine,
  loadOrganizationLevelData,
  loadSystemReportData,
  remediationRows,
  riskRegisterBlocks,
  type OrganizationLevelData,
  type ReportObligation,
  type SystemReportData,
} from "./compliance-report";
import type { CsvTable } from "./csv";
import { NOT_RECORDED, orNot, type Block, type ReportDoc } from "./document";
import { legendFor } from "./template";

const today = () => new Date().toISOString().slice(0, 10);

/** Everything an organisation-level product is built from. */
export type OrganizationProductData = {
  matter: MatterInfo | null;
  organization: c.OrganizationRow;
  systems: SystemReportData[];
  orgLevel: OrganizationLevelData;
  preparedOn: string;
};

export function loadOrganizationProductData(db: DB, organizationId: number, preparedOn = today()): OrganizationProductData | null {
  const organization = c.getOrganization(db, organizationId);
  if (!organization) return null;
  const systems = c
    .listSystems(db, organizationId)
    .map((x) => loadSystemReportData(db, x.id, preparedOn))
    .filter((x): x is SystemReportData => x !== null);
  return { matter: getMatterInfo(db), organization, systems, orgLevel: loadOrganizationLevelData(db, organizationId), preparedOn };
}

const scopeRows = (d: OrganizationProductData): [string, string][] => [
  ["Organisation", d.organization.name],
  ["Organisation type", c.ORG_TYPE_LABELS[d.organization.orgType as c.OrgType] ?? d.organization.orgType],
  ["Jurisdiction", orNot(d.organization.jurisdiction)],
  ...(d.matter ? ([["Matter description", orNot(d.matter.description)]] as [string, string][]) : []),
  ["Systems covered", d.systems.length ? d.systems.map((x) => x.system.name).join("; ") : "none recorded"],
  ["Prepared as at", d.preparedOn],
];

const doc = (title: string, d: { matter: MatterInfo | null }, blocks: Block[]): ReportDoc => ({ title, legend: legendFor(d.matter !== null), blocks });

/** Substantive findings of every system, organisation-level obligations' findings once (not once per system). */
function substantiveFindings(d: OrganizationProductData): { system: string; gap: c.Gap }[] {
  const seen = new Set<string>();
  const out: { system: string; gap: c.Gap }[] = [];
  const orgLevel = new Set(d.orgLevel.obligations.map((o) => o.id));
  for (const s of d.systems)
    for (const g of s.gaps) {
      if (g.category !== "substantive") continue;
      const shared = g.obligationId !== undefined && orgLevel.has(g.obligationId);
      const key = `${shared ? "org" : s.system.id}::${g.kind}::${g.obligationId ?? ""}::${g.controlId ?? ""}::${g.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ system: shared ? "organisation-level" : s.system.name, gap: g });
    }
  const order = { high: 0, medium: 1, low: 2 } as const;
  return out.sort((a, b) => order[a.gap.severity] - order[b.gap.severity]);
}

/** Open questions: the screening's outstanding factual questions and the open questions on obligations. */
function openQuestionCount(s: SystemReportData): number {
  return s.obligations.filter((o) => o.systemId !== null && o.openQuestion.trim()).length + (s.classification?.result.outstandingQuestions.length ?? 0);
}

// ---------------------------------------------------------------- executive summary

export const TOP_FINDINGS = 8;
export const KEY_DATES_SHOWN = 10;

/** Dated events on or after the preparation date: obligation deadlines and high-risk application dates from screenings. */
export function keyDatesAhead(d: OrganizationProductData): { date: string; what: string; systems: string[] }[] {
  const byKey = new Map<string, { date: string; what: string; systems: Set<string> }>();
  const add = (date: string | null, what: string, system: string) => {
    if (!date || date < d.preparedOn) return;
    const k = `${date}::${what}`;
    const e = byKey.get(k) ?? { date, what, systems: new Set<string>() };
    e.systems.add(system);
    byKey.set(k, e);
  };
  for (const s of d.systems) {
    for (const o of s.obligations) add(deadlineView(o).date, `Deadline: ${o.provision} — ${o.obligation}`, o.systemId === null ? "organisation-level" : s.system.name);
    const r = s.classification?.result;
    if (r?.highRisk.applicationDate) add(r.highRisk.applicationDate, `High-risk requirements apply (screening indication${r.highRisk.route ? `, ${r.highRisk.route}` : ""})`, s.system.name);
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.what.localeCompare(b.what)).map((e) => ({ date: e.date, what: e.what, systems: [...e.systems] }));
}

const roleText = (r: ScreeningResult) => {
  const roles = [r.roles.provider === "indicated" ? "provider" : "", r.roles.deployer === "indicated" ? "deployer" : ""].filter(Boolean);
  return roles.length ? `${roles.join(" and ")} indicated` : "no role indicated on the answers given";
};

export function buildExecutiveSummary(d: OrganizationProductData): ReportDoc {
  const B: Block[] = [...framing(d.matter, [d.organization])];
  B.push({ t: "h", level: 2, text: "1. Scope" });
  B.push({ t: "kv", rows: scopeRows(d) });

  B.push({ t: "h", level: 2, text: "2. Systems and screening indications" });
  if (!d.systems.length) B.push({ t: "p", text: "No AI systems are recorded for this organisation." });
  else
    B.push({
      t: "table",
      head: ["System", "EU AI Act applicability", "Role", "High-risk", "Prohibited practices", "Obligations recorded", "Substantive findings (high / medium / low)"],
      rows: d.systems.map((s) => {
        const r = s.classification?.result;
        const n = (sev: c.Gap["severity"]) => c.countGaps(s.gaps, "substantive", sev);
        return [
          s.system.name,
          r ? INDICATION_LABELS[r.applicability] : "not screened",
          r ? roleText(r) : "not screened",
          r ? `${INDICATION_LABELS[r.highRisk.status]}${r.highRisk.route ? ` (${r.highRisk.route})` : ""}` : "not screened",
          r ? INDICATION_LABELS[r.prohibited.status] : "not screened",
          s.obligations.length ? String(s.obligations.length) : "none (not assessed)",
          `${n("high")} / ${n("medium")} / ${n("low")}`,
        ];
      }),
    });

  B.push({ t: "h", level: 2, text: "3. Principal substantive findings" });
  const findings = substantiveFindings(d);
  if (!findings.length) B.push({ t: "p", text: d.systems.some((s) => s.obligations.length) ? "No substantive findings in the recorded data. This does not mean that none exist." : "Not assessed: no obligations have been recorded." });
  else {
    B.push({ t: "ul", items: findings.slice(0, TOP_FINDINGS).map((f) => `${f.system}: ${gapLine(f.gap)}`) });
    if (findings.length > TOP_FINDINGS) B.push({ t: "p", text: `${findings.length - TOP_FINDINGS} further substantive finding(s) are listed in the engagement report.` });
  }

  B.push({ t: "h", level: 2, text: "4. Key dates ahead" });
  const dates = keyDatesAhead(d);
  if (!dates.length) B.push({ t: "p", text: `No recorded deadline or application date falls on or after ${d.preparedOn}.` });
  else {
    B.push({ t: "table", head: ["Date", "What", "Systems"], rows: dates.slice(0, KEY_DATES_SHOWN).map((x) => [x.date, x.what, x.systems.join("\n")]) });
    if (dates.length > KEY_DATES_SHOWN) B.push({ t: "p", text: `${dates.length - KEY_DATES_SHOWN} later date(s) are recorded on the obligations.` });
  }

  B.push({ t: "h", level: 2, text: "5. Open questions and remediation" });
  const orgQs = d.orgLevel.obligations.filter((o) => o.openQuestion.trim()).length;
  const perSystem = d.systems.map((s) => [s.system.name, openQuestionCount(s)] as const);
  const totalQs = orgQs + perSystem.reduce((n, [, q]) => n + q, 0);
  const actions = d.systems.flatMap((s) => s.remediation);
  const count = (st: RemediationStatus) => actions.filter((a) => a.status === st).length;
  const overdue = actions.filter((a) => a.dueDate && a.dueDate < d.preparedOn && (a.status === "open" || a.status === "in_progress")).length;
  B.push({
    t: "kv",
    rows: [
      ["Open questions", `${totalQs}${totalQs ? ` (${[orgQs ? `organisation-level ${orgQs}` : "", ...perSystem.filter(([, q]) => q).map(([n, q]) => `${n} ${q}`)].filter(Boolean).join("; ")}); listed in the client questionnaire` : ""}`],
      ["Remediation actions", actions.length ? `${actions.length}: ${(["open", "in_progress", "done", "risk_accepted"] as const).map((st) => `${REMEDIATION_STATUS_LABELS[st].toLowerCase()} ${count(st)}`).join(", ")}` : "none recorded"],
      ["Overdue actions", String(overdue)],
    ],
  });

  B.push({ t: "h", level: 2, text: "6. Basis and limits" });
  B.push({
    t: "ul",
    items: [
      "Generated mechanically from the records in this workspace as at the preparation date; it cannot detect issues that were never recorded.",
      "Screening results are indications, not legal classifications; every one requires review by counsel against the current text.",
      "The engagement report, the registers and the impact assessments give the full detail behind this summary.",
    ],
  });
  return doc(`Executive summary — ${d.organization.name}`, d, B);
}

// ---------------------------------------------------------------- impact assessment / FRIA

/**
 * AI Act Art. 27(1)(a)-(f), quoted from the Official Journal text
 * (Regulation (EU) 2024/1689, OJ L, 12.7.2024; checked 2026-11-17). Art. 27(4)
 * and (5) were amended by Regulation (EU) 2026/1744; paragraph 1 was not.
 */
export const ART_27_1_ELEMENTS = [
  ["a", "a description of the deployer’s processes in which the high-risk AI system will be used in line with its intended purpose"],
  ["b", "a description of the period of time within which, and the frequency with which, each high-risk AI system is intended to be used"],
  ["c", "the categories of natural persons and groups likely to be affected by its use in the specific context"],
  ["d", "the specific risks of harm likely to have an impact on the categories of natural persons or groups of persons identified pursuant to point (c) of this paragraph, taking into account the information given by the provider pursuant to Article 13"],
  ["e", "a description of the implementation of human oversight measures, according to the instructions for use"],
  ["f", "the measures to be taken in the case of the materialisation of those risks, including the arrangements for internal governance and complaint mechanisms"],
] as const;

const AI_ACT = "eu-ai-act-2024-1689";

export function buildImpactAssessmentDocument(db: DB, d: SystemReportData): ReportDoc {
  const ia = d.impactAssessment;
  const s = d.system;
  const field = (k: c.IAField) => (ia?.[k]?.trim() ? ia[k] : NOT_RECORDED);
  const sysField = (v: string | null | undefined) => orNot(v);
  const B: Block[] = [...framing(d.matter, [d.organization])];
  let n = 0;
  const section = (title: string) => B.push({ t: "h", level: 2, text: `${++n}. ${title}` });

  section("About this assessment");
  B.push({
    t: "p",
    text: "This document sets out the impact assessment recorded for the system, arranged by the elements of a fundamental rights impact assessment in AI Act Art. 27(1). Whether Art. 27 applies to this deployer and this system is a legal question for counsel; the screening indications below are not that determination.",
  });
  const r = d.classification?.result;
  const art27 = d.obligations.filter((o) => /Art\.\s*27\b/.test(o.provision));
  const src = getSourcesByIds(db, [AI_ACT]).get(AI_ACT);
  const check = provisionChecksBySource(db, [AI_ACT]).get(AI_ACT)?.find((x) => x.provision === "Art. 27(1)" || x.provision === "Art. 27");
  B.push({
    t: "kv",
    rows: [
      ["Organisation", d.organization.name],
      ["System", s.name],
      ["Prepared as at", d.preparedOn],
      ["Deployer role (screening)", r ? INDICATION_LABELS[r.roles.deployer] : "not screened"],
      ["High-risk (screening)", r ? `${INDICATION_LABELS[r.highRisk.status]}${r.highRisk.route ? ` — ${r.highRisk.route}` : ""}` : "not screened"],
      ["Art. 27 obligations recorded", art27.length ? art27.map((o) => `${o.provision}: ${o.implementationStatus}`).join("; ") : "none"],
      ["Assessment review status", ia ? `${ia.reviewStatus}${ia.reviewer.trim() ? ` (reviewer: ${ia.reviewer})` : ""}` : "no impact assessment recorded"],
      ["Legal source", src ? `${src.title} — source ${src.verificationStatus}; Art. 27(1) ${check ? check.status : "has no provision check recorded"}` : "The AI Act is not in this workspace's library; check Art. 27 against the current text."],
    ],
  });
  if (!ia) B.push({ t: "p", style: "note", text: "No impact assessment has been recorded for this system. Every element below is printed from the inventory record only." });

  section("The elements of Art. 27(1)");
  const element = (key: string, rows: [string, string][], extra: Block[] = []) => {
    const text = ART_27_1_ELEMENTS.find(([k]) => k === key)![1];
    B.push({ t: "h", level: 3, text: `Art. 27(1)(${key})` });
    B.push({ t: "p", style: "small", text: `“${text}”` });
    B.push({ t: "kv", rows });
    B.push(...extra);
  };
  element("a", [
    ["Intended purpose (impact assessment)", field("intendedPurpose")],
    ["Business purpose (inventory)", sysField(s.businessPurpose)],
    ["Deployment context (inventory)", sysField(s.deploymentContext)],
    ["Role in decisions (inventory)", sysField(s.decisionRole)],
  ]);
  element("b", [["Period and frequency of use", field("usagePeriod")]]);
  const riskPersons = [...new Set(d.risks.map((x) => x.affectedPersons.trim()).filter(Boolean))];
  element("c", [
    ["Affected persons (impact assessment)", field("affectedPersons")],
    ["Intended users (inventory)", sysField(s.intendedUsers)],
    ["Persons named on risk rows", riskPersons.length ? riskPersons.join("\n") : "none"],
  ]);
  element(
    "d",
    [
      ["Risks to fundamental rights", field("fundamentalRightsRisks")],
      ["Discrimination", field("discriminationRisks")],
      ["Privacy and data protection", field("privacyRisks")],
      ["Safety", field("safetyRisks")],
      ["Security", field("securityRisks")],
      ["Reliability", field("reliabilityRisks")],
      ["Provider (inventory)", sysField(s.provider)],
      ["Provider information and documentation (Art. 13) as recorded", sysField(s.documentation)],
    ],
    riskRegisterBlocks(d),
  );
  element("e", [
    ["Human oversight (impact assessment)", field("humanOversight")],
    ["Human oversight (inventory)", sysField(s.humanOversight)],
    ["Approval gates", sysField(s.approvalGates)],
    ["Stop or override (kill switch)", sysField(s.killSwitch)],
  ]);
  const riskIds = new Set(d.risks.map((x) => x.id));
  const riskRefs = new Map(d.risks.map((x, i) => [x.id, riskRef(i)]));
  const riskActions = d.remediation.map((a, i) => ({ a, ref: remediationRef(i) })).filter(({ a }) => a.riskId !== null && riskIds.has(a.riskId));
  element(
    "f",
    [
      ["Mitigations", field("mitigations")],
      ["Residual risks", field("residualRisks")],
      ["Risk owners", field("riskOwners")],
      ["Internal governance and complaint mechanisms", field("governanceAndComplaints")],
    ],
    riskActions.length
      ? [
          { t: "p", text: "Remediation actions recorded against risks in the register:" },
          {
            t: "table",
            head: ["Ref", "Risk", "Action", "Owner", "Due date", "Status"],
            rows: riskActions.map(({ a, ref }) => [ref, riskRefs.get(a.riskId!) ?? "", a.title, orNot(a.owner), orNot(a.dueDate), REMEDIATION_STATUS_LABELS[a.status as RemediationStatus] ?? a.status]),
          },
        ]
      : [{ t: "p", text: "No remediation action is linked to a risk in the register." }],
  );

  section("Data protection impact assessment");
  B.push({
    t: "p",
    text: "Under Art. 27(4), as replaced by Regulation (EU) 2026/1744 Art. 1(13), if any of the obligations in Art. 27 is already met through a data protection impact assessment (GDPR Art. 35), the deployer may “include cross-references to the relevant sections of that data protection impact assessment or include relevant parts thereof” in this assessment. Counsel should re-check the cross-referenced sections against each Art. 27(1) element before relying on them.",
  });
  B.push({ t: "kv", rows: [["DPIA reference", field("dpiaReference")], ["Privacy and data protection risks (this assessment)", field("privacyRisks")]] });
  const dpiaEvidence = d.evidence.filter((e: LinkedEvidence) => /\bDPIA\b|data protection impact/i.test(`${e.title} ${e.description}`));
  if (dpiaEvidence.length) B.push({ t: "ul", items: dpiaEvidence.map((e) => `Evidence item: ${e.title} (${EVIDENCE_KIND_LABELS[e.kind as EvidenceKind] ?? e.kind})`) });

  section("Evidence requirements");
  B.push({ t: "p", text: field("evidenceRequirements") });

  section("Items requiring independent legal review");
  const missing = ART_27_1_ELEMENTS.filter(([k]) => {
    const keys: Record<string, c.IAField[]> = {
      a: ["intendedPurpose"],
      b: ["usagePeriod"],
      c: ["affectedPersons"],
      d: ["fundamentalRightsRisks", "discriminationRisks", "privacyRisks", "safetyRisks", "securityRisks", "reliabilityRisks"],
      e: ["humanOversight"],
      f: ["mitigations", "governanceAndComplaints"],
    };
    return keys[k].every((f) => !ia?.[f]?.trim());
  });
  B.push({
    t: "ul",
    items: [
      "Whether Art. 27(1) applies: the deployer's status (a body governed by public law, a private entity providing public services, or a deployer of an Annex III point 5(b) or (c) system) and the exception for Annex III point 2.",
      "Art. 27(2): the assessment applies to the first use; it must be updated when an element changes or is no longer up to date.",
      "Art. 27(3): the notification of the results to the market surveillance authority, with the template the AI Office provides (Art. 27(5) as amended).",
      ...(missing.length ? [`Elements with no content recorded in the impact assessment: ${missing.map(([k]) => `(${k})`).join(", ")}.`] : []),
    ],
  });

  return doc(`AI impact assessment (fundamental rights) — ${s.name}`, d, B);
}

// ---------------------------------------------------------------- obligations and controls register

type RegisterRow = { o: ReportObligation; recordedFor: string };

function registerData(d: OrganizationProductData) {
  const obligations: RegisterRow[] = [
    ...d.orgLevel.obligations.map((o) => ({ o, recordedFor: "organisation (all systems)" })),
    ...d.systems.flatMap((s) => s.obligations.filter((o) => o.systemId !== null).map((o) => ({ o, recordedFor: s.system.name }))),
  ];
  const seen = new Set<number>();
  const controls: { x: c.LinkedControl; recordedFor: string }[] = [];
  const addControl = (x: c.LinkedControl, recordedFor: string) => {
    if (seen.has(x.id)) return;
    seen.add(x.id);
    controls.push({ x, recordedFor });
  };
  for (const x of d.orgLevel.ownControls) addControl(x, "organisation (all systems)");
  for (const s of d.systems) for (const x of s.controls) if (x.systemId !== null) addControl(x, s.system.name);
  const oRef = new Map(obligations.map((r, i) => [r.o.id, `O${i + 1}`]));
  const cRef = new Map(controls.map((r, i) => [r.x.id, `C${i + 1}`]));
  const evidence = new Map(d.systems.flatMap((s) => s.evidence).map((e) => [e.id, e.title]));
  const sources = new Map([...d.orgLevel.sources, ...d.systems.flatMap((s) => s.sources)].map((x) => [x.id, x]));
  const evidenceText = (x: c.LinkedControl) => [x.evidence.trim(), ...x.evidenceItemIds.map((id) => evidence.get(id) ?? `evidence item #${id}`)].filter(Boolean).join("\n") || "none";
  const sourceText = (o: ReportObligation) => (o.sourceId ? `${sources.get(o.sourceId)?.title ?? o.sourceId}` : "no library source linked");
  const addresses = (x: c.LinkedControl) =>
    [...x.obligationIds.map((id) => oRef.get(id) ?? `obligation #${id}`), ...(x.deletedObligationIds.length ? [`${x.deletedObligationIds.length} deleted obligation(s)`] : [])].join(", ") || "none";
  return { obligations, controls, oRef, cRef, evidenceText, sourceText, addresses };
}

export const OBLIGATION_REGISTER_HEAD = ["Ref", "Recorded for", "Provision", "Obligation", "Actor", "Legal source", "Basis verification", "Implementation status", "Deadline", "Control owner", "Controls", "Open question", "Voluntary"];
export const CONTROL_REGISTER_HEAD = ["Ref", "Control", "Recorded for", "Purpose", "Obligations addressed", "Owner", "Testing method", "Evidence", "Review date", "Status"];

export function buildObligationsRegister(d: OrganizationProductData): ReportDoc {
  const r = registerData(d);
  const B: Block[] = [...framing(d.matter, [d.organization])];
  B.push({ t: "h", level: 2, text: "1. Scope" });
  B.push({ t: "kv", rows: scopeRows(d) });
  B.push({ t: "p", text: "Every obligation and control recorded for the organisation and its systems. An organisation-level record applies to every system. Basis verification is the legal basis as it stands on the preparation date; a voluntary commitment is not a legal duty." });
  B.push({ t: "h", level: 2, text: "2. Obligations register" });
  if (!r.obligations.length) B.push({ t: "p", text: "Not assessed: no obligations have been recorded. The absence of entries does not mean that no obligations apply." });
  else
    B.push({
      t: "table",
      head: OBLIGATION_REGISTER_HEAD,
      rows: r.obligations.map(({ o, recordedFor }) => {
        const linked = r.controls.filter(({ x }) => x.obligationIds.includes(o.id)).map(({ x }) => r.cRef.get(x.id)!);
        return [
          r.oRef.get(o.id)!,
          recordedFor,
          o.provision,
          o.obligation,
          o.actor,
          r.sourceText(o),
          o.verificationStatus,
          o.implementationStatus,
          orNot(deadlineView(o).date),
          orNot(o.controlOwner),
          linked.length ? linked.join(", ") : "none",
          o.openQuestion.trim() ? o.openQuestion : "none",
          o.voluntaryBasis ? `yes — ${o.voluntaryBasis}` : "no",
        ];
      }),
    });
  B.push({ t: "h", level: 2, text: "3. Controls register" });
  if (!r.controls.length) B.push({ t: "p", text: "No controls recorded." });
  else
    B.push({
      t: "table",
      head: CONTROL_REGISTER_HEAD,
      rows: r.controls.map(({ x, recordedFor }) => [r.cRef.get(x.id)!, x.description, recordedFor, orNot(x.purpose), r.addresses(x), orNot(x.owner), orNot(x.testingMethod), r.evidenceText(x), orNot(x.reviewDate), x.status]),
    });
  return doc(`Obligations and controls register — ${d.organization.name}`, d, B);
}

/** The register as one flat CSV: one line per obligation–control pair; an obligation with no control and a control linked to no obligation each get a line of their own. */
export function obligationsRegisterCsv(d: OrganizationProductData): CsvTable {
  const r = registerData(d);
  const head = [
    "Obligation ref", "Obligation recorded for", "Provision", "Obligation", "Actor", "Legal source", "Basis verification", "Implementation status", "Deadline", "Control owner", "Open question", "Voluntary",
    "Control ref", "Control", "Control recorded for", "Control purpose", "Control owner (control)", "Testing method", "Evidence", "Review date", "Control status",
  ];
  const ob = ({ o, recordedFor }: RegisterRow) => [r.oRef.get(o.id)!, recordedFor, o.provision, o.obligation, o.actor, r.sourceText(o), o.verificationStatus, o.implementationStatus, deadlineView(o).date ?? "", o.controlOwner, o.openQuestion, o.voluntaryBasis ? `yes — ${o.voluntaryBasis}` : "no"];
  const ct = ({ x, recordedFor }: { x: c.LinkedControl; recordedFor: string }) => [r.cRef.get(x.id)!, x.description, recordedFor, x.purpose, x.owner, x.testingMethod, r.evidenceText(x), x.reviewDate ?? "", x.status];
  const emptyOb = ob({ o: { id: -1 } as ReportObligation, recordedFor: "" }).map(() => "");
  const emptyCt = Array(9).fill("");
  const rows: string[][] = [];
  for (const row of r.obligations) {
    const linked = r.controls.filter(({ x }) => x.obligationIds.includes(row.o.id));
    if (!linked.length) rows.push([...ob(row), ...emptyCt]);
    for (const x of linked) rows.push([...ob(row), ...ct(x)]);
  }
  for (const x of r.controls) if (!x.x.obligationIds.some((id) => r.oRef.has(id))) rows.push([...emptyOb, ...ct(x)]);
  return { head, rows };
}

// ---------------------------------------------------------------- remediation plan

export function buildRemediationPlan(d: OrganizationProductData): ReportDoc {
  const B: Block[] = [...framing(d.matter, [d.organization])];
  B.push({ t: "h", level: 2, text: "1. Scope" });
  B.push({ t: "kv", rows: scopeRows(d) });
  const actions = d.systems.flatMap((s) => s.remediation.map((a) => ({ s, a })));
  const overdue = actions.filter(({ a }) => a.dueDate && a.dueDate < d.preparedOn && (a.status === "open" || a.status === "in_progress"));
  B.push({
    t: "kv",
    rows: [
      ["Actions", String(actions.length)],
      ...(["open", "in_progress", "done", "risk_accepted"] as const).map((st) => [REMEDIATION_STATUS_LABELS[st], String(actions.filter(({ a }) => a.status === st).length)] as [string, string]),
      ["Overdue on the preparation date", overdue.length ? overdue.map(({ s, a }) => `${s.system.name}: ${a.title} (due ${a.dueDate})`).join("\n") : "none"],
    ],
  });
  B.push({ t: "h", level: 2, text: "2. Actions by system" });
  B.push({ t: "p", text: "Actions recorded to close findings or treat risks. An action created from a gap-analysis finding keeps that finding as it read when the action was created. References (A1, A2, …) are each system's own." });
  if (!d.systems.length) B.push({ t: "p", text: "No AI systems are recorded for this organisation." });
  for (const s of d.systems) {
    B.push({ t: "h", level: 3, text: s.system.name });
    B.push(s.remediation.length ? { t: "table", head: REMEDIATION_HEAD, rows: remediationRows(s) } : { t: "p", text: "No remediation actions recorded." });
  }
  return doc(`Remediation plan — ${d.organization.name}`, d, B);
}

export function remediationPlanCsv(d: OrganizationProductData): CsvTable {
  return { head: ["System", ...REMEDIATION_HEAD], rows: d.systems.flatMap((s) => remediationRows(s).map((r) => [s.system.name, ...r])) };
}

// ---------------------------------------------------------------- client questionnaire

type Question = { topic: string; question: string };

export function questionnaireQuestions(db: DB, s: SystemReportData): Question[] {
  const out: Question[] = [];
  const r = s.classification?.result;
  if (!r) out.push({ topic: "Screening", question: "The system has not been screened yet. Please describe what it does, who uses it, where, and on whose decisions it acts; the screening questions will follow." });
  for (const f of r?.outstandingQuestions ?? []) out.push({ topic: `Screening (${f.ref})`, question: f.text.replace(/^Unanswered: /, "") });
  for (const na of r?.notApplicable ?? []) out.push({ topic: `Screening (${na.ref})`, question: `Please confirm that this does not apply: ${na.text} (reason recorded: ${na.reason})` });
  for (const o of s.obligations) if (o.systemId !== null && o.openQuestion.trim()) out.push({ topic: `Obligation ${o.provision}`, question: o.openQuestion });
  for (const label of systemProgress(db, s.system.id)?.inventory.missing ?? []) out.push({ topic: "System description", question: `Please describe: ${label}.` });
  const ia = s.impactAssessment;
  for (const [k, label] of c.IA_FIELDS) if (!ia?.[k]?.trim()) out.push({ topic: "Impact assessment", question: `Please provide: ${label}.` });
  return out;
}

const ANSWER = " ";

export function buildClientQuestionnaire(db: DB, d: OrganizationProductData): ReportDoc {
  const B: Block[] = [...framing(d.matter, [d.organization])];
  B.push({
    t: "p",
    text: d.matter
      ? "The questions below are open in our records. Please answer each one in the Answer column, or tell us who can. Where a question does not apply, please say why."
      : "Practice questionnaire: the questions the records leave open, as they would be put to a client. The organisation is fictional; answer from the case materials.",
  });
  B.push({ t: "kv", rows: scopeRows(d) });
  let n = 0;
  const table = (qs: Question[]) => ({ t: "table" as const, head: ["No.", "Topic", "Question", "Answer"], rows: qs.map((q) => [String(++n), q.topic, q.question, ANSWER]) });
  const orgQs = d.orgLevel.obligations.filter((o) => o.openQuestion.trim()).map((o) => ({ topic: `Obligation ${o.provision}`, question: o.openQuestion }));
  let total = 0;
  if (orgQs.length) {
    B.push({ t: "h", level: 2, text: "Organisation-wide" });
    B.push(table(orgQs));
    total += orgQs.length;
  }
  for (const s of d.systems) {
    const qs = questionnaireQuestions(db, s);
    B.push({ t: "h", level: 2, text: `System: ${s.system.name}` });
    B.push(qs.length ? table(qs) : { t: "p", text: "No open questions recorded for this system." });
    total += qs.length;
  }
  if (!d.systems.length && !orgQs.length) B.push({ t: "p", text: "No AI systems are recorded for this organisation." });
  B.push({ t: "p", style: "small", text: `${total} question(s). The questions come from the records as at ${d.preparedOn}: unanswered screening questions, answers to confirm, open questions on obligations, and fields of the system description and impact assessment not yet completed.` });
  return doc(`${d.matter ? "Client questionnaire" : "Practice questionnaire"} — ${d.organization.name}`, d, B);
}
