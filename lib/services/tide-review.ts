/**
 * TIDE 5: storing and reading Claude's review of a check run (docs/TIDE.md,
 * "Claude review in the Action"). The review is made in the GitHub Action,
 * never here: this module only stores what the intake received, validated
 * with modelReviewSchema (lib/tide/schema.ts), and reads it back for the pull
 * request's page. Nothing here makes a network request.
 *
 * A review is labelled model-generated with its model and time wherever it is
 * shown. It is advisory: no code path here touches a check run's exit code or
 * outcome, TIDE's status for a pull request, or a decision. Each cited
 * provision's stored status is the lab's at check time (the schema sets it
 * from the provision catalogue), never the model's; the pull request's page
 * shows the Library's current status instead (libraryProvisionStatuses).
 * Every write records an audit row in the same transaction.
 */
import { asc, eq } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { inTransaction, recordAudit } from "@/lib/services/audit";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { listProvisionChecks } from "@/lib/services/provisions";
import { deriveProvisionBasis } from "@/lib/sources/provisions";
import { CATALOGUE_SOURCE_ID } from "@/lib/tide/provision-catalogue";
import { modelReviewSchema, type ModelReviewInput } from "@/lib/tide/schema";

export type ModelReviewRow = typeof s.tideModelReviews.$inferSelect;
export type ChangeReviewRow = typeof s.tideChangeReviews.$inferSelect;
type Change = typeof s.tideChanges.$inferSelect;

export function modelReviewOf(db: DB, checkRunId: number): ModelReviewRow | null {
  return db.select().from(s.tideModelReviews).where(eq(s.tideModelReviews.checkRunId, checkRunId)).get() ?? null;
}

/**
 * Stores a run's review, mapping each item's position (in the run's listed
 * changes) to the stored change row. Refused, with nothing stored, when the
 * run already has a review or an item names a change the run does not list.
 */
export function recordModelReview(db: DB, checkRunId: number, changes: Change[], input: ModelReviewInput): ModelReviewRow {
  const v = modelReviewSchema.parse(input);
  for (const item of v.items) if (item.change >= changes.length) throw new Error(`The model review names change ${item.change}, but the run lists ${changes.length}.`);
  return inTransaction(db, (tx) => {
    if (modelReviewOf(tx, checkRunId)) throw new Error(`Check run #${checkRunId} already has a model review.`);
    const row = tx
      .insert(s.tideModelReviews)
      .values({
        checkRunId,
        status: v.status,
        model: v.model,
        requestedModel: v.requestedModel,
        generatedAt: v.generatedAt,
        reason: v.reason,
        summary: v.summary,
        diffTruncated: v.diffTruncated,
        changesNotReviewed: v.changesNotReviewed,
        inputTokens: v.usage?.inputTokens ?? null,
        outputTokens: v.usage?.outputTokens ?? null,
      })
      .returning()
      .get();
    for (const item of v.items)
      tx.insert(s.tideChangeReviews)
        .values({ modelReviewId: row.id, changeId: changes[item.change].id, explanation: item.explanation, obligations: item.obligations, controls: item.controls, remediation: item.remediation, acceptRationale: item.acceptRationale, confidence: item.confidence })
        .run();
    recordAudit(tx, "tide_model_review", row.id, "create", null, { checkRunId, status: row.status, model: row.model, requestedModel: row.requestedModel, generatedAt: row.generatedAt, items: v.items.length });
    return row;
  });
}

export type RunReview = { review: ModelReviewRow; byChange: Map<number, ChangeReviewRow> };

/** A run's review and its per-change text keyed by change row id; null when the run has none. */
export function runReview(db: DB, checkRunId: number): RunReview | null {
  const review = modelReviewOf(db, checkRunId);
  if (!review) return null;
  const rows = db.select().from(s.tideChangeReviews).where(eq(s.tideChangeReviews.modelReviewId, review.id)).orderBy(asc(s.tideChangeReviews.id)).all();
  return { review, byChange: new Map(rows.map((r) => [r.changeId, r])) };
}

/**
 * Each provision a run's review cites, with the status the study database's
 * Library record of the AI Act (CATALOGUE_SOURCE_ID) and its provision checks
 * support now. Unverified when the record is missing or no check covers the
 * provision; the status stored with the review is never used. Read only.
 */
export function libraryProvisionStatuses(studyDb: DB, review: RunReview): Map<string, VerificationStatus> {
  const source = studyDb.select().from(s.sources).where(eq(s.sources.id, CATALOGUE_SOURCE_ID)).get() ?? null;
  const checks = source ? listProvisionChecks(studyDb, source.id) : [];
  const out = new Map<string, VerificationStatus>();
  for (const item of review.byChange.values()) for (const o of item.obligations) if (!out.has(o.provision)) out.set(o.provision, deriveProvisionBasis(source, checks, o.provision).status);
  return out;
}
