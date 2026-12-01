/**
 * Compliance Lab reports: the full per-system report and the engagement-level
 * report for one organisation. Every recorded field is printed in full — no
 * truncation — and findings are laid out by obligation.
 *
 * The database a report is built from decides its framing: a client matter
 * file gets the neutral confidentiality legend and a document-control block;
 * the study database keeps the teaching framing for fictional organisations.
 */
import { GROUP_LABELS, INDICATION_LABELS, QUESTIONS, isRelevant, naReasonKey, type Finding, type ScreeningResult } from "@/lib/assessment/classification";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { auditDetails, auditForOrganization, auditForSystem, auditRecordLabel, type AuditRow } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { isRepoEvidence, repoEvidenceSources } from "@/lib/services/repo-evidence-state";
import { EVIDENCE_KIND_LABELS, evidenceLocationText, evidenceRef, listEvidence, type EvidenceKind, type LinkedEvidence } from "@/lib/services/evidence";
import {
  LIKELIHOOD_LABELS,
  RISK_BAND_LABELS,
  RISK_CATEGORY_LABELS,
  RISK_STATUS_LABELS,
  SEVERITY_LABELS,
  listRisks,
  riskBand,
  riskMatrix,
  riskRef,
  riskScore,
  type LinkedRisk,
  type RiskCategory,
  type RiskStatus,
} from "@/lib/services/impact";
import { getMatterInfo, type MatterInfo } from "@/lib/services/matters";
import { modelDraftedFields, modelOriginText } from "@/lib/services/repo-assessment";
import { REMEDIATION_STATUS_LABELS, listRemediation, remediationRef, type RemediationRow, type RemediationStatus } from "@/lib/services/remediation";
import { getSourcesByIds, type SourceRow } from "@/lib/services/library";
import { provisionChecksBySource, type ProvisionCheckRow } from "@/lib/services/provisions";
import { deadlineText } from "@/lib/services/deadlines";
import { systemProposals, type DecidedProposal, type Proposal } from "@/lib/services/obligation-catalogue";
import { CONFIDENTIALITY_LEGEND, NOT_RECORDED, orNot, shiftHeadings, type Block, type ReportDoc } from "./document";

type IARow = NonNullable<ReturnType<typeof c.getImpactAssessment>>;
type Classification = NonNullable<ReturnType<typeof c.latestClassification>>;
/** An obligation with its basis as it stands on the preparation date (lib/services/provisions.ts) and why it is voluntary, if it is. */
export type ReportObligation = c.AssessedObligation;

/**
 * Report options. `changeLog` appends the optional "Change log" annex built
 * from the audit trail; `preparedOn` (YYYY-MM-DD, default today) is the date
 * the report is prepared as at, so a stored version can be rebuilt unchanged.
 */
export type ReportOptions = { changeLog?: boolean; preparedOn?: string };

export type SystemReportData = {
  matter: MatterInfo | null;
  organization: c.OrganizationRow;
  system: c.SystemRow;
  components: c.ComponentRow[];
  dependsOn: { name: string; nature: string }[];
  dependedOnBy: { name: string; nature: string }[];
  classification: Classification | null;
  impactAssessment: IARow | null;
  /** The impact assessment's risk register, in register order (R1, R2, …). */
  risks: LinkedRisk[];
  /** The evidence register, in register order (E1, E2, …). */
  evidence: LinkedEvidence[];
  /** The connection label and short commit of each repository-scan evidence item (repoEvidenceSources). */
  repoSources: Map<number, string>;
  /** The remediation plan, in plan order (A1, A2, …). */
  remediation: RemediationRow[];
  /** Every obligation that applies: the system's own, then the organisation-level ones (systemId null). */
  obligations: ReportObligation[];
  /** The controls that can address them: the system's own, then the organisation-level ones. */
  controls: c.LinkedControl[];
  gaps: c.Gap[];
  sources: SourceRow[];
  /** Provision checks recorded on each cited source, by source id. */
  provisionChecks: Map<string, ProvisionCheckRow[]>;
  preparedOn: string;
  /** Audit rows for the optional Change log annex, or null when it was not requested. */
  changeLog: AuditRow[] | null;
  /** Obligation-catalogue proposals on the latest screening: rejected (considered, not applied) and not yet decided. */
  proposals: { rejected: DecidedProposal[]; pending: Proposal[] };
  /** Inventory fields whose text was accepted from a model suggestion (M11.5), by field: how each is labelled (modelOriginText). */
  modelDrafted: Record<string, string>;
};

export function loadSystemReportData(db: DB, systemId: number, preparedOn = new Date().toISOString().slice(0, 10), opts: ReportOptions = {}): SystemReportData | null {
  const system = c.getSystem(db, systemId);
  if (!system) return null;
  const organization = c.getOrganization(db, system.organizationId)!;
  const { obligations, controls, gaps } = c.systemGapView(db, systemId);
  const citedIds = obligations.map((o) => o.sourceId).filter((x): x is string => Boolean(x));
  const names = new Map(c.listSystems(db).map((x) => [x.id, x.name]));
  const evidence = listEvidence(db, systemId);
  const allDeps = c.listSystems(db).flatMap((x) => c.listDependencies(db, x.id));
  return {
    matter: getMatterInfo(db),
    organization,
    system,
    components: c.listComponents(db, systemId),
    dependsOn: allDeps.filter((d) => d.systemId === systemId).map((d) => ({ name: names.get(d.dependsOnSystemId) ?? `#${d.dependsOnSystemId}`, nature: d.nature })),
    dependedOnBy: allDeps.filter((d) => d.dependsOnSystemId === systemId).map((d) => ({ name: names.get(d.systemId) ?? `#${d.systemId}`, nature: d.nature })),
    classification: c.latestClassification(db, systemId),
    impactAssessment: c.getImpactAssessment(db, systemId),
    risks: listRisks(db, systemId),
    evidence,
    repoSources: repoEvidenceSources(db, evidence),
    remediation: listRemediation(db, systemId),
    obligations,
    controls,
    gaps,
    sources: [...getSourcesByIds(db, citedIds).values()],
    provisionChecks: provisionChecksBySource(db, citedIds),
    preparedOn,
    changeLog: opts.changeLog ? auditForSystem(db, systemId, system.organizationId) : null,
    proposals: (() => {
      const p = systemProposals(db, systemId);
      return { rejected: p.decided.filter((d) => d.decision === "rejected"), pending: p.pending };
    })(),
    modelDrafted: Object.fromEntries(Object.entries(modelDraftedFields(db, systemId)).map(([k, o]) => [k, modelOriginText(db, system, k, o)])),
  };
}

// ---------------------------------------------------------------- change log annex

/** The Change log annex: every audited change, oldest first, printed in full. `code` renders the Record and What changed columns as inert code (for records holding repository text). */
export function changeLogBlocks(rows: AuditRow[], opts: { code?: boolean } = {}): Block[] {
  const B: Block[] = [
    {
      t: "p",
      text: "Every change recorded in this workspace's audit trail for the records in this report, oldest first, including records deleted since. Seeded example records, and records created before the audit trail existed, have no creation entry.",
    },
  ];
  if (!rows.length) B.push({ t: "p", text: "No changes recorded." });
  else
    B.push({
      t: "table",
      head: ["When (UTC)", "By", "Record", "Action", "What changed"],
      ...(opts.code ? { code: [2, 4] } : {}),
      rows: rows.map((r) => [r.at.slice(0, 19).replace("T", " "), r.actor, auditRecordLabel(r), r.action, auditDetails(r)]),
    });
  return B;
}

// ---------------------------------------------------------------- framing

/**
 * The opening of every Compliance Lab product: the draft notice, the fictional
 * or teaching note, and in a matter the matter's identity. Who prepared and
 * reviewed the document, its version and status are in the document-control
 * block (lib/reports/control.ts), not here.
 */
export function framing(matter: MatterInfo | null, organizations: c.OrganizationRow[]): Block[] {
  const out: Block[] = [];
  const where = matter ? `a local client-matter workspace (matter "${matter.name}")` : "a local study environment";
  out.push({
    t: "p",
    style: "note",
    text: `DRAFT FOR REVIEW. This report is generated from records in ${where}. It is not an audit opinion, a certification or a statement that the organisation is compliant or non-compliant with any law. All findings require independent legal review.`,
  });
  for (const o of organizations) {
    if (o.orgType !== "fictional") continue;
    out.push({ t: "p", style: "note", text: matter ? `The organisation (${o.name}) is recorded as fictional.` : `The organisation (${o.name}) is fictional and used for teaching.` });
  }
  if (matter) {
    out.push({
      t: "kv",
      rows: [
        ["Matter", `${matter.name} (${matter.slug})`],
        ["Client", orNot(matter.clientName)],
        ["Confidentiality", matter.confidentiality],
      ],
    });
  }
  return out;
}

const fmtFindings = (items: Finding[]) => items.map((f) => `${f.text} (${f.ref})${f.caveat ? ` — ${f.caveat}` : ""}`);

// ---------------------------------------------------------------- per-system body

/**
 * The full per-system body. Section headings are level 2; shift them to embed
 * the body in an annex. `orgLevelByReference` (the engagement report) prints an
 * organisation-level obligation's record once, in the cross-cutting section,
 * and only refers to it here.
 */
export function systemReportBody(d: SystemReportData, opts: { orgLevelByReference?: boolean } = {}): Block[] {
  const B: Block[] = [];
  const s = d.system;
  const sourceById = new Map(d.sources.map((x) => [x.id, x]));
  let n = 0;
  const section = (title: string) => B.push({ t: "h", level: 2, text: `${++n}. ${title}` });

  section("Scope");
  B.push({
    t: "kv",
    rows: [
      ["Organisation", `${d.organization.name} (${c.ORG_TYPE_LABELS[d.organization.orgType as c.OrgType] ?? d.organization.orgType})`],
      ["Organisation jurisdiction", orNot(d.organization.jurisdiction)],
      ["Sector", orNot(d.organization.sector)],
      ["System", s.name],
      ["Prepared on", d.preparedOn],
    ],
  });

  section("Assumptions");
  B.push({
    t: "ul",
    items: [
      "The inventory record, screening, impact assessment, obligations matrix and control register are complete and accurate as entered.",
      "Legal sources are read as recorded in the library on the preparation date; statuses other than VERIFIED have not been checked.",
      "No testing of the system itself was performed; findings concern documentation and records only.",
    ],
  });

  section("System inventory record");
  B.push({
    t: "kv",
    rows: c.SYSTEM_FIELD_LABELS.map(([k, label]) => {
      const v = String(s[k] ?? "");
      if (k === "euNexus") return [label, c.EU_NEXUS_LABELS[v as keyof typeof c.EU_NEXUS_LABELS] ?? orNot(v)];
      if (k === "autonomyLevel") return [label, v ? (c.AUTONOMY_LABELS[v as keyof typeof c.AUTONOMY_LABELS] ?? v) : NOT_RECORDED];
      const drafted = d.modelDrafted[k];
      return [label, drafted ? `${orNot(v)} [${drafted}]` : orNot(v)];
    }),
  });
  B.push({ t: "kv", rows: [["Record origin", s.origin], ["Provenance", orNot(s.provenance)]] });
  B.push({ t: "h", level: 3, text: "Components" });
  if (d.components.length) B.push({ t: "table", head: ["Component", "Kind", "Supplier", "Model / version", "Description"], rows: d.components.map((x) => [x.name, x.kind, x.supplier, x.modelVersion, x.description]) });
  else B.push({ t: "p", text: "No components recorded." });
  B.push({ t: "h", level: 3, text: "Dependencies" });
  const deps = [...d.dependsOn.map((x) => `Depends on ${x.name}${x.nature ? ` — ${x.nature}` : ""}`), ...d.dependedOnBy.map((x) => `Used by ${x.name}${x.nature ? ` — ${x.nature}` : ""}`)];
  B.push(deps.length ? { t: "ul", items: deps } : { t: "p", text: "No dependencies on other recorded systems." });
  const plugin = Object.entries(s.pluginData ?? {});
  if (plugin.length) {
    B.push({ t: "h", level: 3, text: "Plugin record (ai-governance-legal, unreviewed)" });
    B.push({ t: "kv", rows: plugin.map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]) });
  }

  section("Regulatory classification (screening)");
  B.push(...classificationBlocks(d.classification));

  section("Impact assessment");
  if (d.impactAssessment) {
    const ia = d.impactAssessment;
    B.push({ t: "kv", rows: [["Review status", ia.reviewStatus], ["Reviewer", orNot(ia.reviewer)], ["Provenance", orNot(ia.provenance)]] });
    B.push({ t: "kv", rows: c.IA_FIELDS.map(([k, label]) => [label, ia[k]?.trim() ? ia[k] : "not completed"]) });
  } else B.push({ t: "p", text: "No impact assessment recorded." });
  B.push(...riskRegisterBlocks(d));

  section("Findings by obligation");
  B.push({
    t: "p",
    text: "Substantive findings (whether a duty is met: controls, implementation, evidence, open questions) are listed under each obligation. Record-hygiene findings (missing owners, testing methods, unverified sources, unlinked controls) are in the Record hygiene annex.",
  });
  if (!d.obligations.length) {
    B.push({ t: "p", text: "Not assessed: no obligations have been recorded for this system. The absence of findings does not mean that no obligations apply." });
  }
  d.obligations.forEach((o, i) => {
    const orgLevel = o.systemId === null;
    B.push({ t: "h", level: 3, text: `Obligation ${i + 1} — ${o.provision} (${o.actor})${orgLevel ? " — organisation-level" : ""}` });
    if (orgLevel && opts.orgLevelByReference)
      B.push({ t: "p", text: `Recorded once for ${d.organization.name} and applying to every system of the organisation: its full record is under "Cross-cutting obligations" in this report. Its controls and findings for this system follow.` });
    else B.push({ t: "kv", rows: obligationRows(o, sourceById, d.organization) });
    const linked = d.controls.filter((x) => x.obligationIds.includes(o.id));
    if (linked.length) B.push({ t: "table", head: ["Linked control", "Recorded for", "Status", "Owner", "Testing method", "Evidence", "Review date"], rows: linked.map((x) => [x.description, x.systemId === null ? "organisation" : "this system", x.status, x.owner, x.testingMethod, controlEvidenceText(x, d.evidence), x.reviewDate ?? ""]) });
    else B.push({ t: "p", text: "No control is linked to this obligation." });
    const gaps = d.gaps.filter((g) => g.obligationId === o.id && g.category === "substantive");
    B.push(gaps.length ? { t: "ul", items: gaps.map(gapLine) } : { t: "p", text: "No substantive findings for this obligation." });
  });
  const controlOnly = d.gaps.filter((g) => g.category === "substantive" && g.obligationId === undefined && g.controlId !== undefined);
  if (controlOnly.length) {
    const ctl = new Map(d.controls.map((x) => [x.id, x.description]));
    B.push({ t: "h", level: 3, text: "Findings about controls that address no obligation" });
    B.push({ t: "ul", items: controlOnly.map((g) => `${ctl.get(g.controlId!) ?? `control #${g.controlId}`}: ${gapLine(g)}`) });
  }
  B.push(...proposalBlocks(d.proposals));

  section("Control register");
  if (d.controls.length) {
    B.push({
      t: "table",
      head: ["Control", "Recorded for", "Purpose", "Obligations addressed", "Owner", "Testing method", "Evidence", "Review date", "Status"],
      rows: d.controls.map((x) => [x.description, x.systemId === null ? "organisation" : "this system", x.purpose, addressedText(x, d.obligations), x.owner, x.testingMethod, controlEvidenceText(x, d.evidence), x.reviewDate ?? "", x.status]),
    });
  } else B.push({ t: "p", text: "No controls recorded." });

  section("Evidence register");
  B.push(...evidenceRegisterBlocks(d));

  section("Gap analysis summary");
  const sub = (sev: c.Gap["severity"]) => String(c.countGaps(d.gaps, "substantive", sev));
  if (!d.obligations.length && !d.controls.length) B.push({ t: "p", text: "Not assessed: nothing has been recorded to compare." });
  else {
    B.push({ t: "kv", rows: [["Substantive — high", sub("high")], ["Substantive — medium", sub("medium")], ["Substantive — low", sub("low")], ["Record hygiene (annex)", String(c.countGaps(d.gaps, "record_hygiene"))]] });
    const voluntary = d.gaps.filter((g) => g.voluntary).length;
    if (voluntary) B.push({ t: "p", text: `${voluntary} finding(s) concern voluntary commitments (non-binding frameworks, technical standards or obligations marked voluntary); they are not legal gaps and are never rated above low.` });
    if (!d.gaps.length) B.push({ t: "p", text: "No gaps detected in the recorded data. This does not mean that no gaps exist." });
  }

  section("Remediation plan");
  B.push(...remediationBlocks(d));

  section("Recommendations");
  const highs = d.gaps.filter((g) => g.category === "substantive" && g.severity === "high");
  B.push({
    t: "ul",
    items: [
      ...highs.map((g) => `Address: ${g.message}`),
      "Resolve every open legal or factual question listed in this report before relying on the classification.",
      "Re-verify every legal source not marked VERIFIED.",
    ],
  });

  section("Limitations");
  B.push({ t: "ul", items: ["Generated mechanically from recorded data; it cannot detect issues that were never recorded.", "No interviews, system testing or document inspection were performed.", "Application dates reflect the sources as checked on the preparation date and may change."] });

  section("Items requiring independent legal review");
  B.push({ t: "ul", items: legalReviewItems(d) });

  section("Sources");
  B.push(d.sources.length ? { t: "ul", items: d.sources.map((src) => sourceLine(src, d.provisionChecks.get(src.id) ?? [])) } : { t: "p", text: "No library sources are linked to this system's obligations." });
  return B;
}

export function sourceLine(src: SourceRow, checks: ProvisionCheckRow[]): string {
  const byStatus = (st: string) => checks.filter((k) => k.status === st).map((k) => k.provision);
  const verified = byStatus("VERIFIED");
  const outdated = byStatus("REQUIRES_UPDATE");
  const unchecked = byStatus("UNVERIFIED");
  const provisions = [
    verified.length ? `provisions verified: ${verified.join(", ")}` : "no provision recorded as verified",
    outdated.length ? `requiring update: ${outdated.join(", ")}` : "",
    unchecked.length ? `recorded as not verified: ${unchecked.join(", ")}` : "",
  ].filter(Boolean);
  return `${src.title}${src.url ? ` <${src.url}>` : ""} — ${src.verificationStatus}${src.lastVerifiedDate ? `, checked ${src.lastVerifiedDate}` : ""}; ${provisions.join("; ")} (library id ${src.id}${src.origin === "library-snapshot" ? ", copied from the study library" : ""})`;
}

/**
 * A control's evidence as printed: its evidence field and the evidence-register
 * items linked to it, named by reference from this system's register (an item
 * of another system's register is counted, not named). With no register
 * (null), linked items are counted.
 */
function controlEvidenceText(x: c.LinkedControl, evidence: LinkedEvidence[] | null): string {
  const refs = new Map((evidence ?? []).map((e, i) => [e.id, `${evidenceRef(i)} ${e.title}${isRepoEvidence(e) ? " (technical presence only)" : ""}`]));
  const named = x.evidenceItemIds.filter((id) => refs.has(id)).map((id) => refs.get(id)!);
  const others = x.evidenceItemIds.length - named.length;
  const otherText = !others ? "" : evidence ? `${others} evidence item(s) recorded for another system` : `${others} linked evidence item(s) (see each system's evidence register)`;
  const parts = [x.evidence.trim(), ...named, otherText].filter(Boolean);
  return parts.length ? parts.join("; ") : "none";
}

const score = (l: number | null, sv: number | null) => {
  const n = riskScore(l, sv);
  return n === null ? "not scored" : `${n} (${RISK_BAND_LABELS[riskBand(n)]}; L${l} × S${sv})`;
};

/** The risk register and its likelihood × severity matrices (inherent and residual), as tables. */
export function riskRegisterBlocks(d: Pick<SystemReportData, "risks" | "controls">): Block[] {
  const B: Block[] = [{ t: "h", level: 3, text: "Risk register" }];
  if (!d.risks.length) {
    B.push({ t: "p", text: "No risk rows recorded. The narrative fields above are the only record of the risks." });
    return B;
  }
  const ctl = new Map(d.controls.map((x) => [x.id, x.description]));
  B.push({
    t: "p",
    text: "Likelihood (L) and severity (S) are rated 1–5 by the assessor; the score is L × S, with an indicative band (1–4 low, 5–9 medium, 10–16 high, 20–25 very high) that is not a legal threshold. Draft rows from a template are unscored prompts that have not been assessed.",
  });
  B.push({
    t: "table",
    head: ["Ref", "Category", "Risk", "Affected persons", "Inherent score", "Residual score", "Owner", "Linked controls", "Status"],
    rows: d.risks.map((r, i) => [
      riskRef(i),
      RISK_CATEGORY_LABELS[r.category as RiskCategory] ?? r.category,
      r.description,
      orNot(r.affectedPersons),
      score(r.likelihood, r.severity),
      score(r.residualLikelihood, r.residualSeverity),
      orNot(r.owner),
      r.controlIds.length ? r.controlIds.map((id) => ctl.get(id) ?? `control #${id}`).join("\n") : "none",
      `${RISK_STATUS_LABELS[r.status as RiskStatus] ?? r.status}${r.origin === "template" ? " — added from a template" : ""}`,
    ]),
  });
  for (const which of ["inherent", "residual"] as const) {
    const m = riskMatrix(d.risks, which);
    B.push({ t: "h", level: 4, text: `Likelihood × severity matrix (${which})` });
    B.push({
      t: "table",
      head: ["Severity \\ Likelihood", ...LIKELIHOOD_LABELS.map((l, i) => `${i + 1} ${l}`)],
      rows: [5, 4, 3, 2, 1].map((sv) => [`${sv} ${SEVERITY_LABELS[sv - 1]}`, ...[1, 2, 3, 4, 5].map((l) => m.cells.find((x) => x.severity === sv && x.likelihood === l)!.refs.join(", ") || "—")]),
    });
    if (m.unscored.length) B.push({ t: "p", style: "small", text: `Not placed (no ${which} score recorded): ${m.unscored.join(", ")}.` });
  }
  return B;
}

/** The evidence register: each item, where it is, and the controls it supports. */
export function evidenceRegisterBlocks(d: Pick<SystemReportData, "evidence" | "controls" | "repoSources">): Block[] {
  if (!d.evidence.length) return [{ t: "p", text: "No evidence items recorded. Evidence written into a control's or an obligation's evidence field is printed with that record." }];
  const ctl = new Map(d.controls.map((x) => [x.id, x.description]));
  return [
    { t: "p", text: "Evidence items recorded for this system. A file location is a path in the matter's own files folder; the report lists the items and does not assess their contents." },
    {
      t: "table",
      head: ["Ref", "Kind", "Title", "Location", "Date", "Provider", "Supports controls", "Description"],
      rows: d.evidence.map((e, i) => [
        evidenceRef(i),
        `${EVIDENCE_KIND_LABELS[e.kind as EvidenceKind] ?? e.kind}${isRepoEvidence(e) ? " — technical presence only (repository scan)" : ""}`,
        e.title,
        `${evidenceLocationText(e)}${d.repoSources.has(e.id) ? `\n(${d.repoSources.get(e.id)})` : ""}`,
        orNot(e.evidenceDate),
        orNot(e.provider),
        e.controlIds.length ? e.controlIds.map((id) => ctl.get(id) ?? `control #${id}`).join("\n") : "none",
        orNot(e.description),
      ]),
    },
  ];
}

export const REMEDIATION_HEAD = ["Ref", "Action", "Linked to", "From finding", "Owner", "Due date", "Priority", "Status"];

/** The remediation plan's rows (REMEDIATION_HEAD), in plan order. */
export function remediationRows(d: Pick<SystemReportData, "remediation" | "obligations" | "controls" | "risks">): string[][] {
  const ob = new Map(d.obligations.map((o) => [o.id, o.provision]));
  const ctl = new Map(d.controls.map((x) => [x.id, x.description]));
  const risk = new Map(d.risks.map((r, i) => [r.id, riskRef(i)]));
  const links = (a: RemediationRow) =>
    [
      a.obligationId !== null ? `Obligation: ${ob.get(a.obligationId) ?? `#${a.obligationId} (deleted or no longer applicable)`}` : "",
      a.controlId !== null ? `Control: ${ctl.get(a.controlId) ?? `#${a.controlId} (deleted)`}` : "",
      a.riskId !== null ? `Risk: ${risk.get(a.riskId) ?? `#${a.riskId}`}` : "",
    ]
      .filter(Boolean)
      .join("\n") || "none";
  return d.remediation.map((a, i) => [
        remediationRef(i),
        a.description.trim() ? `${a.title}\n${a.description}` : a.title,
        links(a),
        a.gapKind ? `[${a.gapKind.replace(/_/g, " ")}] ${a.gapMessage}` : "recorded by hand",
        orNot(a.owner),
        a.dueDate ? `${a.dueDate}${a.dueDateBasis ? ` — ${a.dueDateBasis}` : ""}` : a.dueDateBasis ? `no date — ${a.dueDateBasis}` : NOT_RECORDED,
        a.priority,
        REMEDIATION_STATUS_LABELS[a.status as RemediationStatus] ?? a.status,
      ]);
}

/** The remediation plan: each action, what it is linked to, and the finding it was created from. */
export function remediationBlocks(d: Pick<SystemReportData, "remediation" | "obligations" | "controls" | "risks">): Block[] {
  if (!d.remediation.length) return [{ t: "p", text: "No remediation actions recorded." }];
  return [
    { t: "p", text: "Actions recorded to close findings or treat risks. An action created from a gap-analysis finding keeps that finding as it read when the action was created." },
    { t: "table", head: REMEDIATION_HEAD, rows: remediationRows(d) },
  ];
}

export const gapLine = (g: c.Gap) => `[${g.severity}] ${g.kind.replace(/_/g, " ")}: ${g.message}`;

/** What a control addresses, by provision; links outside this view (another system's obligation) are named as such. */
function addressedText(x: c.LinkedControl, obligations: { id: number; provision: string }[]): string {
  const prov = new Map(obligations.map((o) => [o.id, o.provision]));
  const parts = x.obligationIds.map((id) => prov.get(id) ?? "an obligation of another system");
  if (x.deletedObligationIds.length) parts.push(`${x.deletedObligationIds.length} deleted obligation(s)`);
  return parts.length ? parts.join("; ") : "none";
}

/** An obligation's full record. */
function obligationRows(o: ReportObligation, sourceById: Map<string, SourceRow>, org: c.OrganizationRow): [string, string][] {
  const src = o.sourceId ? sourceById.get(o.sourceId) : undefined;
  return [
    ["Recorded for", o.systemId === null ? `the organisation (${org.name}) — applies to every system of the organisation` : "this system"],
    ["Legal source", src ? `${src.title} — source ${src.verificationStatus}${src.url ? ` <${src.url}>` : ""}` : o.sourceId ? `${o.sourceId} (not in this workspace's library)` : "no library source linked"],
    ["Cited provision status", o.basis.refs.length ? o.basis.refs.map((r) => `${r.ref}: ${r.status}${r.checkedAs && r.checkedAs !== r.ref ? ` (checked as ${r.checkedAs})` : r.checkedAs ? "" : src && src.verificationStatus !== "VERIFIED" ? ` (source ${src.verificationStatus})` : " (no provision check recorded)"}`).join("; ") : "none"],
    ["Provision", o.provision],
    ["Obligation", o.obligation],
    ["Actor", o.actor],
    ["Voluntary commitment", o.voluntaryBasis ? `yes — ${o.voluntaryBasis}; findings about it are not legal gaps` : "no"],
    ["Applicability rationale", orNot(o.applicabilityRationale)],
    ["Required controls", orNot(o.requiredControls)],
    ["Evidence (as recorded)", orNot(o.evidence)],
    ["Control owner", orNot(o.controlOwner)],
    ["Implementation status", o.implementationStatus],
    ["Deadline", orNot(deadlineText(o))],
    ["Legal basis verification", o.verificationStatus === o.recordedVerificationStatus ? `${o.verificationStatus} — ${o.basis.reason}` : `${o.verificationStatus} (recorded as ${o.recordedVerificationStatus}) — ${o.basis.reason}`],
    ["Open question", o.openQuestion.trim() ? o.openQuestion : "none recorded"],
    ["Provenance", orNot(o.provenance)],
  ];
}

/** Obligation-catalogue entries the screening proposed that were not applied: rejected (with the reason) or not yet decided. */
export function proposalBlocks(p: SystemReportData["proposals"]): Block[] {
  const B: Block[] = [{ t: "h", level: 3, text: "Obligation catalogue: considered, not applied" }];
  if (!p.rejected.length && !p.pending.length) {
    B.push({ t: "p", text: "None: every obligation the catalogue proposed on the latest screening was accepted, or it proposed none." });
    return B;
  }
  if (p.rejected.length)
    B.push({
      t: "table",
      head: ["Catalogue entry", "Provision", "Recorded for", "Reason not applied", "Decided"],
      rows: p.rejected.map((d) => [d.entry?.title ?? d.entryId, d.entry?.provision ?? "", d.systemId === null ? "organisation" : "this system", d.reason, `${d.createdAt.slice(0, 10)} by ${d.decidedBy}`]),
    });
  if (p.pending.length) B.push({ t: "p", text: `Proposed by the screening and not yet decided: ${p.pending.map((x) => `${x.entry.title} (${x.entry.provision})`).join("; ")}.` });
  return B;
}

/** The Record hygiene annex: findings about incomplete records, by obligation and by control. */
export function hygieneBlocks(d: Pick<SystemReportData, "gaps" | "obligations" | "controls">): Block[] {
  const { hygiene } = c.groupGaps(d.gaps, d.obligations, d.controls);
  const B: Block[] = [{ t: "p", text: "Findings about the completeness of the records rather than about whether a duty is met: missing control owners and testing methods, legal bases not yet verified, and controls not linked to an obligation." }];
  if (!hygiene.obligations.length && !hygiene.controls.length) {
    B.push({ t: "p", text: "No record-hygiene findings." });
    return B;
  }
  const ob = new Map(d.obligations.map((o) => [o.id, o]));
  const ctl = new Map(d.controls.map((x) => [x.id, x]));
  const rows = [
    ...hygiene.obligations.flatMap((g) => g.gaps.map((x) => [`Obligation: ${ob.get(g.obligationId)?.provision ?? `#${g.obligationId}`}`, x.severity, x.kind.replace(/_/g, " "), x.message])),
    ...hygiene.controls.flatMap((g) => g.gaps.map((x) => [`Control: ${ctl.get(g.controlId)?.description ?? `#${g.controlId}`}`, x.severity, x.kind.replace(/_/g, " "), x.message])),
  ];
  B.push({ t: "table", head: ["Record", "Severity", "Type", "Finding"], rows });
  return B;
}

export function legalReviewItems(d: SystemReportData): string[] {
  const items: string[] = [];
  for (const o of d.obligations) if (o.openQuestion.trim()) items.push(`${o.provision}: ${o.openQuestion}`);
  const r = d.classification?.result;
  for (const f of r?.outstandingQuestions ?? []) items.push(`Screening question (${f.ref}): ${f.text.replace(/^Unanswered: /, "")}`);
  for (const na of r?.notApplicable ?? []) items.push(`Confirm "not applicable" (${na.ref}) — reason given: ${na.reason}`);
  if (Object.keys(d.system.pluginData ?? {}).length) items.push("The plugin's role and tier analysis recorded in the inventory (unreviewed draft).");
  items.push("The screening classification and every applicability rationale.");
  return items;
}

export function classificationBlocks(cls: Classification | null): Block[] {
  if (!cls) return [{ t: "p", text: "No screening recorded." }];
  const r: ScreeningResult = cls.result;
  const B: Block[] = [];
  B.push({ t: "p", text: `Screening recorded ${cls.createdAt.slice(0, 10)} with ruleset ${cls.rulesetVersion}.` });
  B.push({
    t: "kv",
    rows: [
      ["EU nexus (Art. 2(1))", r.euNexus ? INDICATION_LABELS[r.euNexus.status] : "not recorded in this ruleset version"],
      ["EU AI Act applicability", INDICATION_LABELS[r.applicability]],
      ["Provider role", INDICATION_LABELS[r.roles.provider]],
      ["Deployer role", INDICATION_LABELS[r.roles.deployer]],
      ["Prohibited practices", INDICATION_LABELS[r.prohibited.status]],
      ["High-risk", `${INDICATION_LABELS[r.highRisk.status]}${r.highRisk.route ? ` — ${r.highRisk.route}` : ""}${r.highRisk.applicationDate ? `; applies from ${r.highRisk.applicationDate}` : ""}`],
    ],
  });
  const group = (title: string, items: Finding[], empty: string) => {
    B.push({ t: "h", level: 3, text: title });
    B.push(items.length ? { t: "ul", items: fmtFindings(items) } : { t: "p", text: empty });
  };
  if (r.euNexus) group("EU nexus — basis", r.euNexus.basis, "No basis recorded.");
  group("Role analysis", r.roles.notes, "No role notes on the answers given.");
  group("Prohibited-practice screening", r.prohibited.flags, "No prohibited practice flagged on the answers given.");
  group("High-risk screening", r.highRisk.findings, "No high-risk findings recorded.");
  group("Transparency obligations", r.transparency, "None indicated on the answers given.");
  group("General-purpose AI", r.gpai, "None indicated on the answers given.");
  group("Privacy and data protection", r.privacy, "None indicated on the answers given.");
  group("Other sectoral regulation (EU)", r.sectoral, "None indicated on the answers given.");
  for (const m of r.modules ?? []) {
    B.push({ t: "h", level: 3, text: `Jurisdiction module: ${m.label} (ruleset ${m.rulesetVersion})` });
    B.push({ t: "kv", rows: [["Module applies (gate)", INDICATION_LABELS[m.gate]]] });
    B.push(m.findings.length ? { t: "ul", items: fmtFindings(m.findings) } : { t: "p", text: m.gate === "indicated" ? "No findings on the answers given." : "Module not run: its gate question is not answered yes." });
    B.push({ t: "p", style: "small", text: m.caveat });
  }
  group(`Answered "not applicable" (${(r.notApplicable ?? []).length})`, (r.notApplicable ?? []).map((x) => ({ text: `${x.text} — reason: ${x.reason}`, ref: x.ref })), "None.");
  group(`Outstanding factual questions (${r.outstandingQuestions.length})`, r.outstandingQuestions, "None — every relevant question was answered.");
  B.push({ t: "h", level: 3, text: "Analyst notes" });
  B.push({ t: "p", text: cls.analystNotes.trim() ? cls.analystNotes : "none recorded" });
  B.push({ t: "h", level: 3, text: "Answers recorded" });
  B.push({
    t: "table",
    head: ["Group", "Question", "Answer"],
    rows: QUESTIONS.map((q) => {
      const v = cls.answers[q.id] ?? "unknown";
      const label = v === "na" ? `not applicable — ${cls.answers[naReasonKey(q.id)] || "no reason given"}` : v;
      return [GROUP_LABELS[q.group], q.text, isRelevant(q, cls.answers) ? label : `${label} (not relevant on the other answers)`];
    }),
  });
  B.push({ t: "p", style: "small", text: r.disclaimer });
  return B;
}

// ---------------------------------------------------------------- documents

export function buildSystemReport(d: SystemReportData): ReportDoc {
  const annex: Block[] = [{ t: "pagebreak" }, { t: "h", level: 2, text: "Annex — Record hygiene" }, ...hygieneBlocks(d)];
  if (d.changeLog) annex.push({ t: "pagebreak" }, { t: "h", level: 2, text: "Annex — Change log" }, ...changeLogBlocks(d.changeLog));
  return {
    title: `Draft AI audit report — ${d.system.name}`,
    legend: d.matter ? CONFIDENTIALITY_LEGEND : null,
    blocks: [...framing(d.matter, [d.organization]), ...systemReportBody(d), ...annex],
  };
}

export function systemReport(db: DB, systemId: number, opts: ReportOptions = {}): ReportDoc | null {
  const d = loadSystemReportData(db, systemId, opts.preparedOn, opts);
  return d ? buildSystemReport(d) : null;
}

const normKey = (o: c.ObligationRow) => `${o.sourceId ?? ""}::${o.provision.toLowerCase().replace(/\s+/g, " ").trim()}`;

/** The organisation-level records an engagement report prints once: obligations, the controls linked to them, and their sources. */
export type OrganizationLevelData = { obligations: ReportObligation[]; controls: c.LinkedControl[]; ownControls: c.LinkedControl[]; sources: SourceRow[]; systemNames: Map<number, string> };

const NO_ORG_LEVEL: OrganizationLevelData = { obligations: [], controls: [], ownControls: [], sources: [], systemNames: new Map() };

export function loadOrganizationLevelData(db: DB, organizationId: number): OrganizationLevelData {
  const obligations = c.assessObligations(db, c.listOrganizationObligations(db, organizationId));
  const ids = new Set(obligations.map((o) => o.id));
  const systems = c.listSystems(db, organizationId);
  const ownControls = c.listOrganizationControls(db, organizationId);
  const controls = [...ownControls, ...systems.flatMap((x) => c.listControls(db, x.id))].filter((x) => x.obligationIds.some((id) => ids.has(id)));
  const citedIds = obligations.map((o) => o.sourceId).filter((x): x is string => Boolean(x));
  return { obligations, controls, ownControls, sources: [...getSourcesByIds(db, citedIds).values()], systemNames: new Map(systems.map((x) => [x.id, x.name])) };
}

export function buildEngagementReport(
  organization: c.OrganizationRow,
  systems: SystemReportData[],
  matter: MatterInfo | null,
  preparedOn: string,
  changeLog: AuditRow[] | null = null,
  orgLevel: OrganizationLevelData = NO_ORG_LEVEL,
): ReportDoc {
  const B: Block[] = [...framing(matter, [organization])];
  B.push({ t: "h", level: 2, text: "1. Scope" });
  B.push({
    t: "kv",
    rows: [
      ["Organisation", organization.name],
      ["Organisation type", c.ORG_TYPE_LABELS[organization.orgType as c.OrgType] ?? organization.orgType],
      ["Jurisdiction", orNot(organization.jurisdiction)],
      ["Sector", orNot(organization.sector)],
      ["Description", orNot(organization.description)],
      ...(matter ? ([["Matter description", orNot(matter.description)]] as [string, string][]) : []),
      ["Systems covered", String(systems.length)],
      ["Prepared on", preparedOn],
    ],
  });

  B.push({ t: "h", level: 2, text: "2. Systems in scope" });
  if (!systems.length) B.push({ t: "p", text: "No AI systems are recorded for this organisation." });
  else
    B.push({
      t: "table",
      head: ["Annex", "System", "Lifecycle", "EU nexus", "EU AI Act applicability", "Prohibited", "High-risk", "Autonomy", "Obligations", "Substantive high findings", "Open questions"],
      rows: systems.map((d, i) => {
        const r = d.classification?.result;
        const openQs = d.obligations.filter((o) => o.systemId !== null && o.openQuestion.trim()).length + (r?.outstandingQuestions.length ?? 0);
        return [
          `A${i + 1}`,
          d.system.name,
          d.system.lifecycleStage,
          c.EU_NEXUS_LABELS[d.system.euNexus as keyof typeof c.EU_NEXUS_LABELS] ?? d.system.euNexus,
          r ? INDICATION_LABELS[r.applicability] : "not screened",
          r ? INDICATION_LABELS[r.prohibited.status] : "not screened",
          r ? `${INDICATION_LABELS[r.highRisk.status]}${r.highRisk.route ? ` (${r.highRisk.route})` : ""}` : "not screened",
          d.system.autonomyLevel ? (c.AUTONOMY_LABELS[d.system.autonomyLevel as keyof typeof c.AUTONOMY_LABELS] ?? d.system.autonomyLevel) : NOT_RECORDED,
          d.obligations.length ? String(d.obligations.length) : "none (not assessed)",
          String(c.countGaps(d.gaps, "substantive", "high")),
          String(openQs),
        ];
      }),
    });
  const deps = systems.flatMap((d) => d.dependsOn.map((x) => `${d.system.name} depends on ${x.name}${x.nature ? ` — ${x.nature}` : ""}`));
  if (deps.length) {
    B.push({ t: "h", level: 3, text: "Dependencies between systems" });
    B.push({ t: "ul", items: deps });
  }

  B.push({ t: "h", level: 2, text: "3. Cross-cutting obligations" });
  B.push({ t: "h", level: 3, text: "Organisation-level obligations" });
  if (!orgLevel.obligations.length) B.push({ t: "p", text: "No organisation-level obligations are recorded." });
  else {
    B.push({ t: "p", text: `Recorded once for ${organization.name}; each applies to every system of the organisation. The system annexes refer to them and give each system's findings.` });
    const orgSources = new Map(orgLevel.sources.map((x) => [x.id, x]));
    orgLevel.obligations.forEach((o, i) => {
      B.push({ t: "h", level: 4, text: `Organisation-level obligation ${i + 1} — ${o.provision} (${o.actor})` });
      B.push({ t: "kv", rows: obligationRows(o, orgSources, organization) });
      const linked = orgLevel.controls.filter((x) => x.obligationIds.includes(o.id));
      if (linked.length)
        B.push({ t: "table", head: ["Linked control", "Recorded for", "Status", "Owner", "Evidence"], rows: linked.map((x) => [x.description, x.systemId === null ? "organisation (all systems)" : (orgLevel.systemNames.get(x.systemId) ?? `system #${x.systemId}`), x.status, x.owner, controlEvidenceText(x, null)]) });
      else B.push({ t: "p", text: "No control is linked to this obligation." });
      if (systems.length)
        B.push({
          t: "table",
          head: ["System", "Substantive findings for this obligation"],
          rows: systems.map((d) => {
            const gaps = d.gaps.filter((g) => g.obligationId === o.id && g.category === "substantive");
            return [d.system.name, gaps.length ? gaps.map(gapLine).join("\n") : "none"];
          }),
        });
    });
  }
  if (orgLevel.obligations.length || orgLevel.ownControls.length) {
    B.push({ t: "h", level: 3, text: "Record hygiene of the organisation-level records" });
    B.push(...hygieneBlocks({ gaps: c.gapAnalysis(orgLevel.obligations, orgLevel.ownControls), obligations: orgLevel.obligations, controls: orgLevel.ownControls }));
  }
  const groups = new Map<string, { o: c.ObligationRow; systems: { name: string; status: string; verification: string }[] }>();
  for (const d of systems)
    for (const o of d.obligations) {
      if (o.systemId === null) continue;
      const k = normKey(o);
      const g = groups.get(k) ?? { o, systems: [] };
      g.systems.push({ name: d.system.name, status: o.implementationStatus, verification: o.verificationStatus });
      groups.set(k, g);
    }
  const cross = [...groups.values()].filter((g) => new Set(g.systems.map((x) => x.name)).size > 1);
  B.push({ t: "h", level: 3, text: "The same obligation recorded for several systems" });
  if (cross.length) {
    const sources = new Map(systems.flatMap((d) => d.sources).map((x) => [x.id, x]));
    B.push({ t: "p", text: "Obligations recorded separately against more than one system (same provision and source). They can be recorded once at organisation level, where one record applies to every system and one control can address it." });
    B.push({
      t: "table",
      head: ["Provision", "Source", "Obligation (first recorded wording)", "Systems and status"],
      rows: cross.map((g) => [g.o.provision, g.o.sourceId ? (sources.get(g.o.sourceId)?.title ?? g.o.sourceId) : "no library source", g.o.obligation, g.systems.map((x) => `${x.name}: ${x.status} (basis ${x.verification})`).join("\n")]),
    });
  } else B.push({ t: "p", text: "No obligation is recorded separately against more than one system." });
  const findingCount = new Map<string, { text: string; systems: Set<string> }>();
  for (const d of systems) {
    const r = d.classification?.result;
    if (!r) continue;
    for (const f of [...r.transparency, ...r.gpai, ...r.privacy, ...r.sectoral, ...(r.modules ?? []).flatMap((m) => m.findings)]) {
      const e = findingCount.get(f.ref) ?? { text: f.text, systems: new Set<string>() };
      e.systems.add(d.system.name);
      findingCount.set(f.ref, e);
    }
  }
  const sharedFindings = [...findingCount.entries()].filter(([, e]) => e.systems.size > 1);
  if (sharedFindings.length) {
    B.push({ t: "h", level: 3, text: "Screening findings shared by several systems" });
    B.push({ t: "table", head: ["Reference", "Finding", "Systems"], rows: sharedFindings.map(([ref, e]) => [ref, e.text, [...e.systems].join("\n")]) });
  }

  B.push({ t: "h", level: 2, text: "4. Consolidated open questions" });
  const qs = new Map<string, { ref: string; text: string; systems: Set<string> }>();
  const addQ = (ref: string, text: string, system: string) => {
    const k = `${ref}::${text}`;
    const e = qs.get(k) ?? { ref, text, systems: new Set<string>() };
    e.systems.add(system);
    qs.set(k, e);
  };
  for (const d of systems) {
    for (const o of d.obligations) if (o.openQuestion.trim()) addQ(o.provision, o.openQuestion, o.systemId === null ? "organisation-level (all systems)" : d.system.name);
    for (const f of d.classification?.result.outstandingQuestions ?? []) addQ(f.ref, f.text.replace(/^Unanswered: /, ""), d.system.name);
  }
  if (qs.size) B.push({ t: "table", head: ["Reference", "Question", "Systems"], rows: [...qs.values()].map((e) => [e.ref, e.text, [...e.systems].join("\n")]) });
  else B.push({ t: "p", text: "No open questions recorded." });
  const unscreened = systems.filter((d) => !d.classification).map((d) => d.system.name);
  if (unscreened.length) B.push({ t: "p", text: `Not yet screened: ${unscreened.join("; ")}.` });

  B.push({ t: "h", level: 2, text: "5. Findings summary" });
  if (systems.length)
    B.push({
      t: "table",
      head: ["System", "Substantive high", "Substantive medium", "Substantive low", "Record hygiene", "Note"],
      rows: systems.map((d) => {
        const n = (sev: c.Gap["severity"]) => String(c.countGaps(d.gaps, "substantive", sev));
        return [d.system.name, n("high"), n("medium"), n("low"), String(c.countGaps(d.gaps, "record_hygiene")), d.obligations.length ? "" : "Not assessed: no obligations recorded"];
      }),
    });
  B.push({ t: "p", text: "Findings are mechanical comparisons of the recorded obligations and controls. Substantive findings bear on whether a duty is met; record-hygiene findings concern incomplete records. Findings about voluntary commitments are not legal gaps and are never rated above low. See each annex for the substantive findings by obligation and its record-hygiene list." });

  B.push({ t: "h", level: 2, text: "6. Limitations and legal review" });
  B.push({
    t: "ul",
    items: [
      "Generated mechanically from recorded data; it cannot detect issues that were never recorded.",
      "Screening results are indications, not legal classifications; every one requires review by counsel against the current text.",
      "No interviews, system testing or document inspection were performed.",
    ],
  });

  systems.forEach((d, i) => {
    B.push({ t: "pagebreak" });
    B.push({ t: "h", level: 2, text: `Annex A${i + 1} — ${d.system.name}` });
    B.push(...shiftHeadings(systemReportBody(d, { orgLevelByReference: true }), 1));
    B.push({ t: "h", level: 3, text: "Record hygiene" });
    B.push(...hygieneBlocks({ ...d, obligations: d.obligations.filter((o) => o.systemId !== null) }));
  });

  if (changeLog) {
    B.push({ t: "pagebreak" });
    B.push({ t: "h", level: 2, text: "Annex B — Change log" });
    B.push(...changeLogBlocks(changeLog));
  }

  return {
    title: `Draft AI governance engagement report — ${organization.name}`,
    legend: matter ? CONFIDENTIALITY_LEGEND : null,
    blocks: B,
  };
}

export function engagementReport(db: DB, organizationId: number, opts: ReportOptions = {}): ReportDoc | null {
  const org = c.getOrganization(db, organizationId);
  if (!org) return null;
  const preparedOn = opts.preparedOn ?? new Date().toISOString().slice(0, 10);
  const systems = c
    .listSystems(db, organizationId)
    .map((x) => loadSystemReportData(db, x.id, preparedOn))
    .filter((x): x is SystemReportData => x !== null);
  let changeLog: AuditRow[] | null = null;
  if (opts.changeLog) {
    // Every system ever recorded under the organisation, deleted ones included: the trail keeps them.
    const everSystems = db.select({ id: s.aiSystems.id, organizationId: s.aiSystems.organizationId }).from(s.aiSystems).all();
    changeLog = auditForOrganization(db, organizationId, everSystems.filter((x) => x.organizationId === organizationId).map((x) => x.id));
  }
  return buildEngagementReport(org, systems, getMatterInfo(db), preparedOn, changeLog, loadOrganizationLevelData(db, organizationId));
}
