/**
 * The remediation plan of a system: actions created from a gap-analysis
 * finding or by hand, each optionally linked to an obligation that applies to
 * the system, a control in its scope and a risk of its impact assessment,
 * with an owner, a due date (or a key date of the law), a priority and a
 * status (open, in progress, done, risk accepted).
 *
 * An action created from a finding keeps the finding's kind, text, obligation
 * and control as they were at creation, so the plan still says what it answered after the finding
 * itself is cleared. Every write records an audit_log row in the same
 * transaction.
 */
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { changedFields, inTransaction, recordAudit } from "@/lib/services/audit";
import { enumOr, getSystem, listApplicableObligations, listControlsInScope, systemGapView, type Gap } from "@/lib/services/compliance";
import { listRisks } from "@/lib/services/impact";
import { optionalId, optionalIsoDate } from "@/lib/validation/common";

export const REMEDIATION_STATUSES = ["open", "in_progress", "done", "risk_accepted"] as const;
export type RemediationStatus = (typeof REMEDIATION_STATUSES)[number];
export const REMEDIATION_STATUS_LABELS: Record<RemediationStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  risk_accepted: "Risk accepted",
};

export const REMEDIATION_PRIORITIES = ["high", "medium", "low"] as const;
export type RemediationPriority = (typeof REMEDIATION_PRIORITIES)[number];

export type RemediationRow = typeof s.remediationActions.$inferSelect;

export const remediationInputSchema = z.object({
  title: z.string().trim().min(1, "Say what is to be done.").max(1000),
  description: z.string().max(4000).default(""),
  obligationId: optionalId,
  controlId: optionalId,
  riskId: optionalId,
  owner: z.string().trim().max(500).default(""),
  dueDate: optionalIsoDate,
  dueDateBasis: z.string().trim().max(1000).default(""),
  priority: enumOr(REMEDIATION_PRIORITIES, "medium"),
  status: enumOr(REMEDIATION_STATUSES, "open"),
});
export type RemediationInput = z.input<typeof remediationInputSchema>;

/** The system's remediation actions, in the order recorded. */
export function listRemediation(db: DB, systemId: number): RemediationRow[] {
  if (!getSystem(db, systemId)) return [];
  return db.select().from(s.remediationActions).where(eq(s.remediationActions.systemId, systemId)).orderBy(asc(s.remediationActions.id)).all();
}

export function getRemediation(db: DB, systemId: number, id: number): RemediationRow | null {
  return listRemediation(db, systemId).find((x) => x.id === id) ?? null;
}

/** The reference an action is printed under: A1, A2, … in plan order. */
export const remediationRef = (index: number) => `A${index + 1}`;

/**
 * Throws unless each link names a live record the system can address: an
 * obligation that applies to it, a control in its scope, a risk of its
 * impact assessment. A link left unchanged on an edit is kept even when its
 * record was deleted since, so editing another field does not drop it.
 */
function checkLinks(db: DB, systemId: number, v: Pick<RemediationRow, "obligationId" | "controlId" | "riskId">, current?: RemediationRow) {
  const check = (id: number | null, allowed: () => number[], kept: number | null | undefined, what: string) => {
    if (id === null || id === kept) return;
    if (!allowed().includes(id)) throw new Error(`The linked ${what} does not belong to this system (or its organisation), or was deleted.`);
  };
  check(v.obligationId, () => listApplicableObligations(db, systemId).map((o) => o.id), current?.obligationId, "obligation");
  check(v.controlId, () => listControlsInScope(db, systemId).map((x) => x.id), current?.controlId, "control");
  check(v.riskId, () => listRisks(db, systemId).map((r) => r.id), current?.riskId, "risk");
}

/** Records an action by hand. */
export function addRemediation(db: DB, systemId: number, input: RemediationInput): RemediationRow {
  const v = remediationInputSchema.parse(input);
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  checkLinks(db, systemId, v);
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.remediationActions).values({ ...v, systemId, origin: "user" }).returning().get();
    recordAudit(tx, "remediation", row.id, "create", null, row);
    return row;
  });
}

/** Identifies a finding of the gap analysis: its kind and the obligation and control it is about. */
export type GapKey = { kind: string; obligationId: number | null; controlId: number | null };
const sameGap = (g: Pick<Gap, "kind" | "obligationId" | "controlId">, k: GapKey) => g.kind === k.kind && (g.obligationId ?? null) === k.obligationId && (g.controlId ?? null) === k.controlId;

/** The action already created from this finding, if any (whatever its status or current links). */
export function actionForGap(actions: RemediationRow[], g: Pick<Gap, "kind" | "obligationId" | "controlId">): RemediationRow | null {
  return actions.find((a) => a.origin === "gap" && sameGap(g, { kind: a.gapKind ?? "", obligationId: a.gapObligationId, controlId: a.gapControlId })) ?? null;
}

export const PRIORITY_FOR_SEVERITY: Record<Gap["severity"], RemediationPriority> = { high: "high", medium: "medium", low: "low" };

/**
 * Creates an action from a finding of the system's current gap analysis. The
 * finding is looked up again here (not taken from the form), its text becomes
 * the title and is kept as the finding, its severity sets the priority, and
 * the action is linked to the finding's obligation and control. Refuses a
 * finding that is no longer in the analysis or already has an action.
 */
export function createRemediationFromGap(db: DB, systemId: number, key: GapKey): RemediationRow {
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  const gap = systemGapView(db, systemId).gaps.find((g) => sameGap(g, key));
  if (!gap) throw new Error("That finding is no longer in the gap analysis; reload the page.");
  if (actionForGap(listRemediation(db, systemId), gap)) throw new Error("A remediation action already exists for this finding; edit it in the Remediation plan.");
  return inTransaction(db, (tx) => {
    const row = tx
      .insert(s.remediationActions)
      .values({
        systemId,
        title: gap.message.slice(0, 1000),
        obligationId: gap.obligationId ?? null,
        controlId: gap.controlId ?? null,
        gapKind: gap.kind,
        gapObligationId: gap.obligationId ?? null,
        gapControlId: gap.controlId ?? null,
        gapMessage: gap.message,
        priority: PRIORITY_FOR_SEVERITY[gap.severity],
        origin: "gap",
      })
      .returning()
      .get();
    recordAudit(tx, "remediation", row.id, "create", null, row);
    return row;
  });
}

/** Edits an action. Returns false (and writes nothing) when nothing changed. */
export function updateRemediation(db: DB, systemId: number, id: number, input: RemediationInput): boolean {
  const v = remediationInputSchema.parse(input);
  const before = getRemediation(db, systemId, id);
  if (!before) throw new Error("Unknown remediation action.");
  checkLinks(db, systemId, v, before);
  if (!changedFields(before, { ...before, ...v }).length) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.remediationActions).set({ ...v, updatedAt: new Date().toISOString() }).where(eq(s.remediationActions.id, id)).returning().get();
    recordAudit(tx, "remediation", id, "update", before, after);
    return true;
  });
}

/** Removes an action from the plan. Returns the number of rows removed; the audit row keeps what was removed. */
export function deleteRemediation(db: DB, systemId: number, id: number): number {
  const before = getRemediation(db, systemId, id);
  if (!before) return 0;
  return inTransaction(db, (tx) => {
    const n = tx.delete(s.remediationActions).where(eq(s.remediationActions.id, id)).run().changes;
    recordAudit(tx, "remediation", id, "delete", before, null);
    return n;
  });
}
