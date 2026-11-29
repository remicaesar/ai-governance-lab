/**
 * The catalogue of report products: every deliverable the Compliance Lab
 * produces from a workspace (a client matter or the study workspace), what it
 * is about (one system or one organisation), who it is for, and its formats.
 * Every product is reached through one route, app/api/export/report/[product],
 * and every product can be prepared, reviewed and issued as numbered versions
 * (lib/services/report-issues.ts).
 */
import type { DB } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { safeFilename } from "@/lib/exports/markdown";
import { engagementReport, loadSystemReportData, systemReport, type ReportOptions } from "./compliance-report";
import type { CsvTable } from "./csv";
import type { ReportDoc } from "./document";
import {
  buildClientQuestionnaire,
  buildExecutiveSummary,
  buildImpactAssessmentDocument,
  buildObligationsRegister,
  buildRemediationPlan,
  loadOrganizationProductData,
  obligationsRegisterCsv,
  remediationPlanCsv,
} from "./products";
import { buildRepoAssessment } from "./repo-assessment-report";

export const PRODUCT_FORMATS = ["md", "docx", "csv"] as const;
export type ProductFormat = (typeof PRODUCT_FORMATS)[number];
export const FORMAT_LABELS: Record<ProductFormat, string> = { md: "Markdown", docx: "Word", csv: "CSV" };

export type SubjectKind = "system" | "organization";

/** What a product is built from: the preparation date, and whether to add the change-log annex (the two existing reports only). */
export type BuildContext = { preparedOn: string; changeLog?: boolean };
export type BuiltProduct = { doc: ReportDoc; csv: CsvTable | null };

export type Product = {
  id: string;
  title: string;
  subject: SubjectKind;
  audience: string;
  description: string;
  formats: readonly ProductFormat[];
  /** The file name stem (after the matter slug, before the subject). */
  fileStem: string;
  /** Whether the `changelog=1` option (the Change log annex) applies. */
  changeLog: boolean;
  build: (db: DB, subjectId: number, ctx: BuildContext) => BuiltProduct | null;
};

const orgBuilt = (doc: ReportDoc | null, csv: CsvTable | null = null): BuiltProduct | null => (doc ? { doc, csv } : null);

export const PRODUCTS = [
  {
    id: "system-report",
    title: "Draft AI audit report",
    subject: "system",
    audience: "Counsel and the client's AI governance lead",
    description: "The full record of one system: inventory, screening, impact assessment and risk register, findings by obligation, registers, remediation, legal-review items and sources.",
    formats: ["md", "docx"],
    fileStem: "draft-audit",
    changeLog: true,
    build: (db, id, ctx) => orgBuilt(systemReport(db, id, ctx as ReportOptions)),
  },
  {
    id: "engagement-report",
    title: "Engagement report",
    subject: "organization",
    audience: "Counsel and the client's governance team",
    description: "The organisation and every system: systems in scope, cross-cutting obligations, consolidated open questions, findings summary and one annex per system.",
    formats: ["md", "docx"],
    fileStem: "engagement-report",
    changeLog: true,
    build: (db, id, ctx) => orgBuilt(engagementReport(db, id, ctx)),
  },
  {
    id: "executive-summary",
    title: "Executive summary",
    subject: "organization",
    audience: "Board and senior management",
    description: "About two pages: scope, systems and screening indications, the principal substantive findings, key dates ahead, open questions and remediation status.",
    formats: ["md", "docx"],
    fileStem: "executive-summary",
    changeLog: false,
    build: (db, id, ctx) => {
      const d = loadOrganizationProductData(db, id, ctx.preparedOn);
      return d ? orgBuilt(buildExecutiveSummary(d)) : null;
    },
  },
  {
    id: "impact-assessment",
    title: "AI impact assessment (FRIA)",
    subject: "system",
    audience: "The deployer's governance team and counsel",
    description: "The system's impact assessment arranged by the elements of AI Act Art. 27(1)(a)-(f), with the risk register, remediation against risks and the DPIA cross-reference (Art. 27(4)).",
    formats: ["md", "docx"],
    fileStem: "impact-assessment",
    changeLog: false,
    build: (db, id, ctx) => {
      const d = loadSystemReportData(db, id, ctx.preparedOn);
      return d ? orgBuilt(buildImpactAssessmentDocument(db, d)) : null;
    },
  },
  {
    id: "obligations-register",
    title: "Obligations and controls register",
    subject: "organization",
    audience: "Compliance and control owners",
    description: "Every obligation and control of the organisation and its systems, cross-referenced (O1…, C1…). The CSV has one line per obligation–control pair.",
    formats: ["md", "docx", "csv"],
    fileStem: "obligations-register",
    changeLog: false,
    build: (db, id, ctx) => {
      const d = loadOrganizationProductData(db, id, ctx.preparedOn);
      return d ? orgBuilt(buildObligationsRegister(d), obligationsRegisterCsv(d)) : null;
    },
  },
  {
    id: "remediation-plan",
    title: "Remediation plan",
    subject: "organization",
    audience: "Action owners and the programme lead",
    description: "Every remediation action by system, with links, the finding it came from, owner, due date, priority and status; overdue actions counted.",
    formats: ["md", "docx", "csv"],
    fileStem: "remediation-plan",
    changeLog: false,
    build: (db, id, ctx) => {
      const d = loadOrganizationProductData(db, id, ctx.preparedOn);
      return d ? orgBuilt(buildRemediationPlan(d), remediationPlanCsv(d)) : null;
    },
  },
  {
    id: "client-questionnaire",
    title: "Client questionnaire",
    subject: "organization",
    audience: "The client's contacts (fact-finding)",
    description: "The questions the records leave open, grouped by system, with an answer column: unanswered screening questions, answers to confirm, open questions on obligations, and missing description and impact-assessment fields.",
    formats: ["md", "docx"],
    fileStem: "questionnaire",
    changeLog: false,
    build: (db, id, ctx) => {
      const d = loadOrganizationProductData(db, id, ctx.preparedOn);
      return d ? orgBuilt(buildClientQuestionnaire(db, d)) : null;
    },
  },
  {
    id: "repo-governance-assessment",
    title: "Repository governance assessment",
    subject: "system",
    audience: "Counsel and the client's engineering and governance leads",
    description: "A system confirmed from a repository scan: scan scope and limits, discovered architecture, every finding with its location and review, where each inventory field came from, missing facts, the screening and proposed obligations, the gap snapshot and the review history.",
    formats: ["md", "docx"],
    fileStem: "repo-assessment",
    changeLog: false,
    build: (db, id, ctx) => orgBuilt(buildRepoAssessment(db, id, ctx.preparedOn)),
  },
] as const satisfies readonly Product[];

export type ProductId = (typeof PRODUCTS)[number]["id"];
export const PRODUCT_IDS = PRODUCTS.map((p) => p.id) as [ProductId, ...ProductId[]];

export function getProduct(id: string): Product | undefined {
  return (PRODUCTS as readonly Product[]).find((p) => p.id === id);
}

/** The name of a product's subject in this workspace, or null when it does not exist (or is deleted). */
export function subjectName(db: DB, kind: SubjectKind, id: number): string | null {
  return kind === "system" ? (c.getSystem(db, id)?.name ?? null) : (c.getOrganization(db, id)?.name ?? null);
}

/** The workspace facts a download's file name depends on. */
export type FilenameScope = { matterSlug: string | null; heightened: boolean };

/**
 * A download's file name without extension. In a matter it starts with the
 * matter slug. Under heightened confidentiality no organisation, system or
 * client name appears: the subject is named by its kind and number instead.
 */
export function downloadBasename(scope: FilenameScope, product: Pick<Product, "fileStem" | "subject">, subject: { id: number; name: string }, version?: number): string {
  const who = scope.heightened ? `${product.subject === "system" ? "system" : "organisation"}-${subject.id}` : safeFilename(subject.name);
  return `${scope.matterSlug ? `${scope.matterSlug}-` : ""}${product.fileStem}-${who}${version ? `-v${version}` : ""}`;
}
