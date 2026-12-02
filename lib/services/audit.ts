/**
 * Audit trail of the compliance records.
 *
 * Every service in lib/services/compliance.ts that creates, edits, deletes or
 * restores an organisation, system, component, dependency, impact assessment,
 * obligation or control, every service in lib/services/{impact,evidence,
 * remediation}.ts that changes a risk, an evidence item or a remediation
 * action, and every decision on an obligation-catalogue proposal
 * (lib/services/obligation-catalogue.ts), and every repository connection, scan,
 * finding review and scan-to-inventory link (lib/services/repo-assessment.ts),
 * and every TIDE tracked repository, pull request, check run and decision
 * (lib/services/tide.ts, lib/services/tide-tracking.ts), writes one audit_log row in the same
 * transaction as the change. The row goes into the database the change was made in, so a
 * client matter's trail lives only in that matter's file.
 *
 * Screenings are not audited here: each screening is already its own
 * immutable, timestamped row in `classifications`.
 */
import { asc } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { getMatterInfo } from "@/lib/services/matters";

export const AUDIT_ENTITIES = ["organization", "system", "component", "dependency", "impact_assessment", "obligation", "control", "risk", "evidence", "remediation", "obligation_proposal", "repo_connection", "repo_scan", "repo_finding", "repo_system_link", "model_assist_run", "model_suggestion", "tide_repo", "tide_pull_request", "tide_check_run", "tide_decision", "tide_model_review"] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];
export const AUDIT_ENTITY_LABELS: Record<AuditEntity, string> = {
  organization: "Organisation",
  system: "System",
  component: "Component",
  dependency: "Dependency",
  impact_assessment: "Impact assessment",
  obligation: "Obligation",
  control: "Control",
  risk: "Risk",
  evidence: "Evidence item",
  remediation: "Remediation action",
  obligation_proposal: "Catalogue proposal decision",
  repo_connection: "Repository connection",
  repo_scan: "Repository scan",
  repo_finding: "Repository finding review",
  repo_system_link: "Inventory entry from a repository scan",
  model_assist_run: "Model assist run (model-generated suggestions)",
  model_suggestion: "Model suggestion decision",
  tide_repo: "TIDE tracked repository",
  tide_pull_request: "TIDE pull request",
  tide_check_run: "TIDE check run (with its changes)",
  tide_decision: "TIDE decision on a pull-request change",
  tide_model_review: "TIDE model review of a check run (model-generated)",
};

export type AuditAction = "create" | "update" | "delete" | "restore";
export type AuditRow = typeof s.auditLog.$inferSelect;
type Snapshot = Record<string, unknown>;

/** The name recorded on audit rows: the matter's "prepared by", else "owner" (also in the study database). */
export function auditActor(db: DB): string {
  return getMatterInfo(db)?.preparedBy.trim() || "owner";
}

/** Bookkeeping columns that change on every save and do not count as a change. */
const IGNORED_FIELDS = new Set(["updatedAt"]);

/** Field names whose values differ between two snapshots of the same record. */
export function changedFields(before: Snapshot | null, after: Snapshot | null): string[] {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter((k) => !IGNORED_FIELDS.has(k) && JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null));
}

/**
 * Runs `fn` in a transaction (a savepoint when already inside one) and hands it
 * the transaction as a DB, so a change and its audit row commit together.
 */
export function inTransaction<T>(db: DB, fn: (tx: DB) => T): T {
  return db.transaction((tx) => fn(tx as unknown as DB));
}

/** Writes one audit row. Call it inside the transaction that makes the change. */
export function recordAudit(db: DB, entity: AuditEntity, entityId: number, action: AuditAction, before: object | null, after: object | null): AuditRow {
  return db
    .insert(s.auditLog)
    .values({ entity, entityId, action, before: (before as Snapshot | null) ?? null, after: (after as Snapshot | null) ?? null, actor: auditActor(db) })
    .returning()
    .get();
}

/** Every audit row in this workspace, oldest first. */
export function listAudit(db: DB): AuditRow[] {
  return db.select().from(s.auditLog).orderBy(asc(s.auditLog.id)).all();
}

const num = (v: unknown) => (typeof v === "number" ? v : null);

/** True when the audit row concerns the given system or one of its own records. */
export function auditConcernsSystem(row: AuditRow, systemId: number): boolean {
  if (row.entity === "system") return row.entityId === systemId;
  if (row.entity === "organization") return false;
  for (const snap of [row.after, row.before]) {
    if (!snap) continue;
    if (num(snap.systemId) === systemId) return true;
    if (row.entity === "dependency" && num(snap.dependsOnSystemId) === systemId) return true;
  }
  return false;
}

/** True when the audit row concerns an organisation-level obligation or control of the given organisation. */
export function auditConcernsOrganizationLevel(row: AuditRow, organizationId: number): boolean {
  if (row.entity !== "obligation" && row.entity !== "control" && row.entity !== "obligation_proposal") return false;
  return [row.after, row.before].some((snap) => snap !== null && snap.systemId === null && num(snap.organizationId) === organizationId);
}

/**
 * The audit rows for one system and its records (obligations, controls,
 * components, dependencies, impact assessment, risks, evidence items,
 * remediation actions; their snapshots carry the systemId), and, when its organisation is
 * given, for the organisation-level obligations and controls that apply to it.
 */
export function auditForSystem(db: DB, systemId: number, organizationId?: number): AuditRow[] {
  return listAudit(db).filter((r) => auditConcernsSystem(r, systemId) || (organizationId !== undefined && auditConcernsOrganizationLevel(r, organizationId)));
}

/** The audit rows for one organisation, its organisation-level records and every system recorded under it, deleted systems included. */
export function auditForOrganization(db: DB, organizationId: number, systemIds: number[]): AuditRow[] {
  const ids = new Set(systemIds);
  return listAudit(db).filter(
    (r) => (r.entity === "organization" && r.entityId === organizationId) || auditConcernsOrganizationLevel(r, organizationId) || [...ids].some((id) => auditConcernsSystem(r, id)),
  );
}

/** A short human label for the record an audit row concerns, from its snapshot. */
export function auditRecordLabel(row: AuditRow): string {
  const snap = row.after ?? row.before ?? {};
  const pick = (k: string) => (typeof snap[k] === "string" && (snap[k] as string).trim() ? (snap[k] as string) : "");
  const detail = pick("provision") || pick("name") || pick("title") || pick("description") || pick("entryId") || pick("subject") || pick("label") || "";
  return `${AUDIT_ENTITY_LABELS[row.entity as AuditEntity] ?? row.entity} #${row.entityId}${detail ? ` (${detail})` : ""}`;
}

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "(empty)" : typeof v === "string" ? v : JSON.stringify(v));

/** What changed, in full (nothing is shortened): one line per changed field for an edit. */
export function auditDetails(row: AuditRow): string {
  switch (row.action) {
    case "create":
      return "Created.";
    case "restore":
      return "Restored.";
    case "delete": {
      if (!row.after) return "Removed.";
      const reason = typeof row.after.deletedReason === "string" ? row.after.deletedReason.trim() : "";
      return `Deleted${reason ? ` — reason: ${reason}` : ""}.`;
    }
    default:
      return changedFields(row.before, row.after)
        .map((k) => `${k}: ${show(row.before?.[k])} → ${show(row.after?.[k])}`)
        .join("\n");
  }
}
