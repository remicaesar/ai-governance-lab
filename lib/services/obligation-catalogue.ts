/**
 * From screening to obligations. After a system is screened, the obligation
 * catalogue (data/frameworks/obligation-catalogue.json) proposes the entries
 * whose conditions hold on the system's latest screening. The analyst accepts
 * a proposal (optionally editing its wording first), which records a draft
 * obligation with its source, provision, the basis the source's provision
 * checks support and its provenance; or rejects it with a reason, which the
 * reports print as "considered, not applied". Nothing is accepted
 * automatically, and nothing here is a legal conclusion.
 *
 * A system entry is decided for that system; an organisation-level entry (for
 * example AI literacy) is decided once for the organisation and recorded as an
 * organisation-level obligation. Undecided proposals are derived, not stored.
 */
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { RULESET_VERSION, US_RULESET_VERSION, type ScreeningAnswers, type ScreeningResult } from "@/lib/assessment/classification";
import { CATALOGUE, CATALOGUE_VERSION, KEY_DATES_VERSION, type CatalogueCondition, type CatalogueEntry } from "@/lib/content/frameworks";
import { auditActor, inTransaction, recordAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { provisionBasis, provisionRefs } from "@/lib/services/provisions";
import { covers } from "@/lib/sources/provisions";

export type ProposalDecisionRow = typeof s.obligationProposals.$inferSelect;

/** What a condition means, as the proposal explains why it was made. */
export const CONDITION_LABELS: Record<CatalogueCondition, string> = {
  eu_ai_act_not_ruled_out: "EU AI Act applicability not ruled out",
  high_risk_indicated: "high-risk indicated",
  provider_not_ruled_out: "provider role not ruled out",
  deployer_role: "deployer role indicated",
  provider_or_deployer: "provider or deployer role indicated",
  annex_iii_area_5: "Annex III area 5 (essential private and public services)",
  interacts_with_people: "interacts directly with natural persons",
  generates_synthetic_content: "generates synthetic content",
  personal_data: "processes personal data",
  solely_automated_decisions: "solely automated decisions with legal or similarly significant effects",
  consumer_credit: "used in assessing consumer creditworthiness",
  us_credit_decisions: "US module: used in credit decisions",
  us_colorado_consequential: "US module: consequential decisions about Colorado consumers",
};

const yes = (answers: ScreeningAnswers, id: string) => answers[id] === "yes";

export function conditionHolds(cond: CatalogueCondition, r: ScreeningResult, answers: ScreeningAnswers): boolean {
  switch (cond) {
    case "eu_ai_act_not_ruled_out":
      return r.applicability !== "not_indicated_on_answers";
    case "high_risk_indicated":
      return r.highRisk.status === "indicated";
    case "provider_not_ruled_out":
      return r.roles.provider !== "not_indicated_on_answers";
    case "deployer_role":
      return r.roles.deployer === "indicated";
    case "provider_or_deployer":
      return r.roles.provider === "indicated" || r.roles.deployer === "indicated";
    case "annex_iii_area_5":
      return answers["hr_annex_iii_area"] === "5";
    case "interacts_with_people":
      return yes(answers, "t_interacts");
    case "generates_synthetic_content":
      return yes(answers, "t_synthetic");
    case "personal_data":
      return yes(answers, "d_personal_data");
    case "solely_automated_decisions":
      return yes(answers, "d_solely_automated");
    case "consumer_credit":
      return yes(answers, "s_consumer_credit");
    case "us_credit_decisions":
      return yes(answers, "us_nexus") && yes(answers, "us_credit_decisions");
    case "us_colorado_consequential":
      return yes(answers, "us_nexus") && yes(answers, "us_co_consequential");
  }
}

/** The key date a proposal's deadline is tied to: for a high-risk entry on the Annex I route, the Annex I date. */
export function entryDeadlineKey(entry: CatalogueEntry, r: ScreeningResult): string | null {
  if (entry.deadlineKeyAnnexI && (r.highRisk.route ?? "").startsWith("Art. 6(1)")) return entry.deadlineKeyAnnexI;
  return entry.deadlineKey;
}

export type Screening = NonNullable<ReturnType<typeof c.latestClassification>>;

/** Why a screening should be run again, or nothing when it is current. */
export function rescreenReasons(cls: { rulesetVersion: string; result: ScreeningResult } | null): string[] {
  if (!cls) return [];
  const out: string[] = [];
  if (cls.rulesetVersion !== RULESET_VERSION) out.push(`it was saved under ruleset ${cls.rulesetVersion}; the current ruleset is ${RULESET_VERSION}`);
  const us = (cls.result.modules ?? []).find((m) => m.id === "us");
  if (us && us.rulesetVersion !== US_RULESET_VERSION) out.push(`its US module ran under ${us.rulesetVersion}; the current US module is ${US_RULESET_VERSION}`);
  if (cls.result.keyDatesVersion && cls.result.keyDatesVersion !== KEY_DATES_VERSION) out.push(`its dates came from ${cls.result.keyDatesVersion}; the key dates are now ${KEY_DATES_VERSION}`);
  return out;
}

export type Proposal = {
  entry: CatalogueEntry;
  /** Where an accepted obligation is recorded: the system's own, or organisation-level. */
  scope: c.RecordScope;
  deadlineKey: string | null;
  because: string[];
  /** Live obligations already recorded in scope that cite the same source and an overlapping provision (a hint, not a match). */
  alreadyRecorded: c.ObligationRow[];
};

export type DecidedProposal = ProposalDecisionRow & { entry: CatalogueEntry | null; obligationLive: boolean };

export type SystemProposals = {
  screening: Screening | null;
  /** Non-empty when the screening is outdated (lib/services/obligation-catalogue.ts rescreenReasons). */
  rescreen: string[];
  pending: Proposal[];
  /** Decisions on this system's entries and on its organisation's organisation-level entries, newest first. */
  decided: DecidedProposal[];
};

/** The decisions that apply to a system: its own, and its organisation's organisation-level ones. */
export function listDecisions(db: DB, systemId: number): ProposalDecisionRow[] {
  const sys = c.getSystem(db, systemId);
  if (!sys) return [];
  const own = db.select().from(s.obligationProposals).where(eq(s.obligationProposals.systemId, systemId)).all();
  const org = db
    .select()
    .from(s.obligationProposals)
    .where(and(eq(s.obligationProposals.organizationId, sys.organizationId), isNull(s.obligationProposals.systemId)))
    .all();
  return [...own, ...org].sort((a, b) => b.id - a.id);
}

/** Same source, and one of the two provisions falls under the other ("Art. 26(1)" and "Art. 26(1)-(2)", or "Art. 26"). */
function overlaps(o: c.ObligationRow, entry: CatalogueEntry): boolean {
  if (o.sourceId !== entry.sourceId) return false;
  const mine = provisionRefs(entry.provision);
  return provisionRefs(o.provision).some((r) => mine.some((m) => covers(m, r) || covers(r, m)));
}

/** The proposals for one system from its latest screening, and the decisions already taken. */
export function systemProposals(db: DB, systemId: number, catalogue: readonly CatalogueEntry[] = CATALOGUE): SystemProposals {
  const sys = c.getSystem(db, systemId);
  const screening = sys ? c.latestClassification(db, systemId) : null;
  if (!sys || !screening) return { screening, rescreen: [], pending: [], decided: [] };
  const decisions = listDecisions(db, systemId);
  const live = new Set(c.listApplicableObligations(db, systemId).map((o) => o.id));
  const decided: DecidedProposal[] = decisions.map((d) => ({ ...d, entry: catalogue.find((e) => e.id === d.entryId) ?? null, obligationLive: d.obligationId !== null && live.has(d.obligationId) }));
  const decidedKey = new Set(decisions.map((d) => `${d.systemId ?? "org"}::${d.entryId}`));
  const r = screening.result;
  const applicable = c.listApplicableObligations(db, systemId);
  const pending: Proposal[] = [];
  for (const entry of catalogue) {
    if (!entry.when.every((cond) => conditionHolds(cond, r, screening.answers))) continue;
    const scope: c.RecordScope = entry.scope === "organization" ? { organizationId: sys.organizationId, systemId: null } : { organizationId: sys.organizationId, systemId };
    if (decidedKey.has(`${scope.systemId ?? "org"}::${entry.id}`)) continue;
    pending.push({
      entry,
      scope,
      deadlineKey: entryDeadlineKey(entry, r),
      because: entry.when.map((cond) => CONDITION_LABELS[cond]),
      alreadyRecorded: applicable.filter((o) => (o.systemId === null) === (scope.systemId === null) && overlaps(o, entry)),
    });
  }
  return { screening, rescreen: rescreenReasons(screening), pending, decided };
}

/** The fields an analyst may edit before accepting; the source and provision stay the catalogue entry's. */
export const acceptInputSchema = z.object({
  obligation: z.string().trim().min(1).max(4000),
  actor: z.string().trim().min(1).max(200),
  applicabilityRationale: z.string().max(4000).default(""),
  requiredControls: z.string().max(4000).default(""),
  evidence: z.string().max(4000).default(""),
  controlOwner: z.string().max(1000).default(""),
  deadline: z.string().default(""),
  deadlineKey: z.string().default(""),
  openQuestion: z.string().max(4000).default(""),
});

function pendingProposal(db: DB, systemId: number, entryId: string): Proposal & { screening: Screening } {
  const view = systemProposals(db, systemId);
  if (!view.screening) throw new Error("The system has no screening, so nothing is proposed.");
  const p = view.pending.find((x) => x.entry.id === entryId);
  if (!p) throw new Error("This proposal is not open: it was already decided, or the latest screening no longer proposes it. Reload the page.");
  return { ...p, screening: view.screening };
}

/**
 * Accepts a proposal: records the obligation as a draft (not started) in the
 * proposal's scope, with the entry's source and provision, the basis the
 * source's provision checks support, the deadline tied to the entry's key date
 * (unless edited) and its provenance; and records the decision. In a matter,
 * a study-library source is copied into the matter file first (`library`).
 */
export function acceptProposal(db: DB, systemId: number, entryId: string, input: z.input<typeof acceptInputSchema>, opts: { library?: DB } = {}) {
  const v = acceptInputSchema.parse(input);
  const p = pendingProposal(db, systemId, entryId);
  const e = p.entry;
  return inTransaction(db, (tx) => {
    const src = c.ensureSourceInWorkspace(tx, e.sourceId, opts.library);
    if (!src) throw new Error(`Catalogue entry ${e.id} cites source ${e.sourceId}, which is not in the library.`);
    const basis = provisionBasis(tx, src.id, e.provision);
    const provenance = `Accepted from obligation catalogue entry ${e.id} (${CATALOGUE_VERSION}), proposed by the screening saved ${p.screening.createdAt.slice(0, 10)} under ruleset ${p.screening.rulesetVersion}. Draft for review.`;
    const row = c.addObligation(
      tx,
      p.scope.systemId === null ? { organizationId: p.scope.organizationId } : p.scope.systemId,
      { ...v, sourceId: e.sourceId, provision: e.provision, implementationStatus: "not_started", verificationStatus: basis.status, voluntary: e.voluntary, provenance },
      opts,
    );
    const decision = tx
      .insert(s.obligationProposals)
      .values({ ...p.scope, entryId: e.id, catalogueVersion: CATALOGUE_VERSION, classificationId: p.screening.id, rulesetVersion: p.screening.rulesetVersion, decision: "accepted", obligationId: row.id, decidedBy: auditActor(tx) })
      .returning()
      .get();
    recordAudit(tx, "obligation_proposal", decision.id, "create", null, decision);
    return { obligation: row, decision };
  });
}

/** Rejects a proposal with a reason (required); reports print it as "considered, not applied". */
export function rejectProposal(db: DB, systemId: number, entryId: string, reason: string): ProposalDecisionRow {
  const why = reason.trim().slice(0, 2000);
  if (!why) throw new Error("Give the reason for rejecting the proposal; reports print it.");
  const p = pendingProposal(db, systemId, entryId);
  return inTransaction(db, (tx) => {
    const decision = tx
      .insert(s.obligationProposals)
      .values({ ...p.scope, entryId: p.entry.id, catalogueVersion: CATALOGUE_VERSION, classificationId: p.screening.id, rulesetVersion: p.screening.rulesetVersion, decision: "rejected", reason: why, decidedBy: auditActor(tx) })
      .returning()
      .get();
    recordAudit(tx, "obligation_proposal", decision.id, "create", null, decision);
    return decision;
  });
}

/**
 * Reopens a decision so the entry is proposed again: a rejection, or an
 * acceptance whose obligation has since been deleted. The audit trail keeps
 * the decision removed.
 */
export function reopenProposal(db: DB, systemId: number, decisionId: number): void {
  const d = systemProposals(db, systemId).decided.find((x) => x.id === decisionId);
  if (!d) throw new Error("Unknown decision for this system.");
  if (d.decision === "accepted" && d.obligationLive) throw new Error("The accepted obligation is still recorded; delete it first if the proposal should be decided again.");
  inTransaction(db, (tx) => {
    const before = tx.select().from(s.obligationProposals).where(eq(s.obligationProposals.id, d.id)).get() ?? null;
    tx.delete(s.obligationProposals).where(eq(s.obligationProposals.id, d.id)).run();
    recordAudit(tx, "obligation_proposal", d.id, "delete", before, null);
  });
}
