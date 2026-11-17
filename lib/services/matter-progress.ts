/**
 * Where a matter stands, system by system: how complete the inventory record
 * is, whether the latest screening is current, the impact assessment's state,
 * the obligation-catalogue proposals and their decisions, the obligations,
 * controls, open questions and substantive gaps. Counts only; it judges
 * nothing that is not recorded. Works on any workspace database.
 */
import type { DB } from "@/lib/db/open";
import * as c from "@/lib/services/compliance";
import { systemProposals } from "@/lib/services/obligation-catalogue";

export type ScreeningState = "none" | "current" | "outdated";

export type SystemProgress = {
  systemId: number;
  name: string;
  organization: string;
  inventory: { filled: number; total: number; missing: string[] };
  screening: { state: ScreeningState; savedOn: string | null; reasons: string[] };
  impactAssessment: { status: string; completed: number; total: number };
  proposals: { pending: number; accepted: number; rejected: number };
  /** Obligations that apply: the system's own and its organisation's organisation-level ones. */
  obligations: { own: number; organizationLevel: number };
  /** Controls that can address them: the system's own and the organisation-level ones. */
  controls: number;
  /** Open questions recorded on applicable obligations plus the screening's outstanding factual questions. */
  openQuestions: number;
  substantiveGaps: { total: number; high: number };
};

/** An inventory field counts as filled when it holds something other than its "not known" default. */
function filled(sys: c.SystemRow, key: (typeof c.SYSTEM_FIELD_LABELS)[number][0]): boolean {
  const v = String(sys[key] ?? "").trim();
  if (key === "euNexus") return v !== "" && v !== "unknown";
  return v !== "";
}

export function systemProgress(db: DB, systemId: number): SystemProgress | null {
  const sys = c.getSystem(db, systemId);
  if (!sys) return null;
  const org = c.getOrganization(db, sys.organizationId)!;
  const missing = c.SYSTEM_FIELD_LABELS.filter(([k]) => !filled(sys, k)).map(([, label]) => label);
  const p = systemProposals(db, systemId);
  const ia = c.getImpactAssessment(db, systemId);
  const { obligations, controls, gaps } = c.systemGapView(db, systemId);
  return {
    systemId,
    name: sys.name,
    organization: org.name,
    inventory: { filled: c.SYSTEM_FIELD_LABELS.length - missing.length, total: c.SYSTEM_FIELD_LABELS.length, missing },
    screening: { state: !p.screening ? "none" : p.rescreen.length ? "outdated" : "current", savedOn: p.screening?.createdAt.slice(0, 10) ?? null, reasons: p.rescreen },
    impactAssessment: { status: ia ? ia.reviewStatus : "none", completed: ia ? c.IA_FIELDS.filter(([k]) => ia[k].trim()).length : 0, total: c.IA_FIELDS.length },
    proposals: {
      pending: p.pending.length,
      accepted: p.decided.filter((d) => d.decision === "accepted").length,
      rejected: p.decided.filter((d) => d.decision === "rejected").length,
    },
    obligations: { own: obligations.filter((o) => o.systemId !== null).length, organizationLevel: obligations.filter((o) => o.systemId === null).length },
    controls: controls.length,
    openQuestions: obligations.filter((o) => o.openQuestion.trim()).length + (p.screening?.result.outstandingQuestions.length ?? 0),
    substantiveGaps: { total: c.countGaps(gaps, "substantive"), high: c.countGaps(gaps, "substantive", "high") },
  };
}

/** Every live system of the workspace, in inventory order. */
export function matterProgress(db: DB): SystemProgress[] {
  return c
    .listSystems(db)
    .map((x) => systemProgress(db, x.id))
    .filter((x): x is SystemProgress => x !== null);
}
