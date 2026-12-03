/**
 * TIDE 5 and M8: storing and reading Claude's review of a check run
 * (docs/TIDE.md, "Claude review in the Action" and "Grounded review"). The
 * review is made in the GitHub Action, never here: this module only stores
 * what the intake received, validated with modelReviewSchema (a TIDE 5 review
 * from aigl-tide-intake/1) or groundedReviewSchema (aigl-tide-intake/2), and
 * reads it back for the pull request's page. Nothing here makes a network
 * request.
 *
 * A review is labelled model-generated with its model and time wherever it is
 * shown. It is advisory: no code path here touches a check run's exit code or
 * outcome, TIDE's status for a pull request, or a decision. Each cited
 * provision's stored status is the lab's at check time (the schema sets it
 * from the provision catalogue), never the model's; the pull request's page
 * shows the Library's current status instead (libraryProvisionStatuses), and
 * whether a cited chunk's basis may have changed now (M13,
 * libraryChunkFreshness).
 * Every write records an audit row in the same transaction.
 */
import { asc, eq } from "drizzle-orm";
import type { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { inTransaction, recordAudit } from "@/lib/services/audit";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import type { ChunkFreshness } from "@/lib/corpus/freshness";
import { corpusChunksWithStatus } from "@/lib/services/corpus";
import { listProvisionChecks } from "@/lib/services/provisions";
import { deriveProvisionBasis } from "@/lib/sources/provisions";
import { CATALOGUE_SOURCE_ID } from "@/lib/tide/provision-catalogue";
import { groundedReviewSchema, isGroundedReview, modelReviewSchema, type AnyModelReviewInput } from "@/lib/tide/schema";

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
export function recordModelReview(db: DB, checkRunId: number, changes: Change[], input: AnyModelReviewInput): ModelReviewRow {
  const grounded = isGroundedReview(input) ? groundedReviewSchema.parse(input) : null;
  const v = grounded ?? modelReviewSchema.parse(input);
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
        ...(grounded
          ? { format: grounded.format, systemFacts: grounded.systemFacts, systemFactsNote: grounded.systemFactsNote, chunksSent: grounded.chunksSent, chunksNotSent: grounded.chunksNotSent, dropped: grounded.dropped }
          : {}),
      })
      .returning()
      .get();
    if (grounded)
      for (const item of grounded.items)
        tx.insert(s.tideChangeReviews)
          .values({
            modelReviewId: row.id,
            changeId: changes[item.change].id,
            explanation: item.explanation,
            obligations: item.obligations,
            evidence: item.evidence,
            abstainCode: item.abstain?.code ?? "",
            abstainNote: item.abstain?.note ?? "",
            controls: item.controls,
            remediation: item.remediation,
            acceptRationale: item.acceptRationale,
            confidence: item.confidence,
          })
          .run();
    else
      for (const item of v.items as z.output<typeof modelReviewSchema>["items"])
        tx.insert(s.tideChangeReviews)
          .values({ modelReviewId: row.id, changeId: changes[item.change].id, explanation: item.explanation, obligations: item.obligations, controls: item.controls, remediation: item.remediation, acceptRationale: item.acceptRationale, confidence: item.confidence })
          .run();
    const removed = grounded ? grounded.dropped.reduce((n, d) => n + d.count, 0) : 0;
    recordAudit(tx, "tide_model_review", row.id, "create", null, {
      checkRunId,
      status: row.status,
      model: row.model,
      requestedModel: row.requestedModel,
      generatedAt: row.generatedAt,
      items: v.items.length,
      ...(grounded ? { format: grounded.format, systemFacts: grounded.systemFacts, chunksSent: grounded.chunksSent.length, claimsRemoved: removed } : {}),
    });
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

/** The key a cited provision's live status is read under: a grounded review's chunk id, or a TIDE 5 review's AI Act label. */
export const provisionKey = (o: { provision: string; chunkId?: string }) => o.chunkId ?? o.provision;

/**
 * Each provision a run's review cites, with the status the study database's
 * Library record and its provision checks support now: the chunk's record for
 * a grounded review (keyed by chunk id), the AI Act record
 * (CATALOGUE_SOURCE_ID) for a TIDE 5 review (keyed by its label).
 * Unverified when the record is missing or no check covers the provision;
 * the status stored with the review is never used. Read only.
 */
export function libraryProvisionStatuses(studyDb: DB, review: RunReview): Map<string, VerificationStatus> {
  const records = new Map<string, { source: typeof s.sources.$inferSelect | null; checks: ReturnType<typeof listProvisionChecks> }>();
  const record = (sourceId: string) => {
    let r = records.get(sourceId);
    if (!r) {
      const source = studyDb.select().from(s.sources).where(eq(s.sources.id, sourceId)).get() ?? null;
      r = { source, checks: source ? listProvisionChecks(studyDb, source.id) : [] };
      records.set(sourceId, r);
    }
    return r;
  };
  const out = new Map<string, VerificationStatus>();
  for (const item of review.byChange.values())
    for (const o of item.obligations) {
      const key = provisionKey(o);
      if (out.has(key)) continue;
      const r = record(o.sourceId ?? CATALOGUE_SOURCE_ID);
      out.set(key, deriveProvisionBasis(r.source, r.checks, o.provision).status);
    }
  return out;
}

/**
 * The freshness of each corpus chunk the review cites, read from the study
 * library now (M13, lib/services/corpus.ts): its watch list, source checks,
 * Library freshness and discovery queue. Chunks no corpus holds are left out.
 */
export function libraryChunkFreshness(studyDb: DB, review: RunReview): Map<string, ChunkFreshness> {
  const cited = new Map<string, Set<string>>();
  for (const item of review.byChange.values())
    for (const o of item.obligations) if (o.chunkId && o.sourceId) cited.set(o.sourceId, (cited.get(o.sourceId) ?? new Set()).add(o.chunkId));
  const out = new Map<string, ChunkFreshness>();
  for (const [sourceId, ids] of cited) for (const c of corpusChunksWithStatus(studyDb, sourceId)) if (ids.has(c.chunkId)) out.set(c.chunkId, c.freshness);
  return out;
}
