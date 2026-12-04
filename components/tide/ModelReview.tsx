import { corpusChunk } from "@/lib/corpus";
import type { ChunkFreshness } from "@/lib/corpus/freshness";
import { asVerificationStatus, VERIFICATION_LABELS, type VerificationStatus } from "@/lib/models/taxonomy";
import { provisionKey, type ChangeReviewRow, type ModelReviewRow } from "@/lib/services/tide-review";
import { CATALOGUE_INSTRUMENT } from "@/lib/tide/provision-catalogue";
import { ABSTAIN_CODES, ABSTAIN_LABELS, APPLIES_IF, APPLIES_IF_LABELS, DROP_REASON_LABELS, DROP_REASONS, type AbstainCode, type AppliesIf, type DropReason } from "@/lib/tide/schema";
import { Pill } from "@/components/ui/Badges";

/**
 * TIDE 5 and M8: Claude's review on a pull request's page (docs/TIDE.md).
 * Always labelled model-generated with its model and time, and set apart from
 * the scanner's findings and the owner's decisions by a dashed accent border.
 * It is advisory: nothing here feeds TIDE's status or a decision. A cited
 * provision's status is the Library's now (libraryProvisionStatuses), with the
 * status stored at check time shown only when it differs, and a cited chunk
 * whose basis may have changed now says so and why (M13, libraryChunkFreshness),
 * with any pending related development as a non-blocking note. A grounded review
 * (M8) also shows the verified quotes from the diff and the provision, the
 * condition each provision is stated under, any abstention, the facts state
 * and how many claims the checker removed. Model text is rendered as text
 * (React escapes it).
 */
const isGrounded = (r: ModelReviewRow) => r.format !== "";
const known = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);
const when = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
const STATUS_TONE = { VERIFIED: "ok", UNVERIFIED: "warn", REQUIRES_UPDATE: "bad" } as const;

export function ModelReviewLabel({ review }: { review: ModelReviewRow }) {
  return (
    <span className="text-xs text-muted">
      <Pill tone="info">Model-generated</Pill> Claude · <span className="font-mono">{review.model}</span>
      {review.model !== review.requestedModel ? ` (asked for ${review.requestedModel})` : ""} · {when(review.generatedAt)}
    </span>
  );
}

/** The run-level part: what the review is, its summary, or why there is none. */
export function ModelReviewSummary({ review }: { review: ModelReviewRow }) {
  return (
    <div className="mb-4 max-w-3xl rounded border border-dashed border-accent bg-accent-soft/30 p-3 text-sm" data-testid="tide-model-review" data-status={review.status}>
      <ModelReviewLabel review={review} />
      {review.status === "ok" ? (
        <>
          {review.summary ? <p className="mt-2 whitespace-pre-wrap text-ink">{review.summary}</p> : null}
          {isGrounded(review) ? <GroundingNotes review={review} /> : null}
          <p className="mt-2 text-xs text-muted">
            Made in the GitHub Action from this pull request&apos;s diff (secret-like values redacted) and the check&apos;s findings
            {isGrounded(review) ? ", against the provisions of the lab's corpus its obligation-to-signal map selects. Every quote shown was checked word for word against the diff or the provision's text in the Action" : ""}. Interpretation only: not legal advice, not a compliance determination, and no law or source is verified by it. Provisions are those the lab records, each with its current status in the Library. It never changes the check&apos;s result, TIDE&apos;s status or a decision.
            {review.diffTruncated ? " The diff was too large and was cut before it was sent." : ""}
            {review.changesNotReviewed ? ` ${review.changesNotReviewed} lower-significance change(s) were not sent for review.` : ""}
            {review.inputTokens !== null && review.outputTokens !== null ? ` ${review.inputTokens} input and ${review.outputTokens} output tokens.` : ""}
          </p>
        </>
      ) : (
        <p className="mt-2 text-ink" data-testid="tide-model-review-reason">
          {review.status === "skipped" ? "Claude review not run" : "Claude review unavailable"}: {review.reason}
        </p>
      )}
    </div>
  );
}

/** M8: what the grounded review was given and what verification removed. */
function GroundingNotes({ review }: { review: ModelReviewRow }) {
  const removed = review.dropped.reduce((n, d) => n + d.count, 0);
  return (
    <ul className="mt-2 list-disc pl-4 text-xs text-ink">
      <li data-testid="tide-model-review-dropped" data-count={removed}>
        {removed ? (
          <>
            <span className="font-medium">{removed} claim(s) removed</span> because they failed verification:{" "}
            {review.dropped.map((d) => `${d.count} ${known(DROP_REASONS, d.reason) ? DROP_REASON_LABELS[d.reason as DropReason] : d.reason}`).join("; ")}.
          </>
        ) : (
          "No claim was removed by verification."
        )}
      </li>
      <li data-testid="tide-model-review-facts" data-state={review.systemFacts}>
        {review.systemFacts === "sent"
          ? "System facts: the owner-declared .aigl/system.yaml of the base branch was sent (not verified by the scanner)."
          : review.systemFacts === "invalid"
            ? `System facts: .aigl/system.yaml could not be used${review.systemFactsNote ? ` (${review.systemFactsNote})` : ""}; obligations are conditioned instead.`
            : "System facts: none declared (no .aigl/system.yaml); obligations are conditioned instead."}
      </li>
      <li>
        {review.chunksSent.length} provision chunk(s) sent{review.chunksNotSent ? `; ${review.chunksNotSent} selected chunk(s) left out to stay within the provision budget` : ""}.
      </li>
    </ul>
  );
}

/** The review of one change, shown beside it. */
export function ChangeReview({ item, review, library, freshness = new Map() }: { item: ChangeReviewRow; review: ModelReviewRow; library: Map<string, VerificationStatus>; freshness?: Map<string, ChunkFreshness> }) {
  return (
    <div className="mt-2 max-w-3xl rounded border border-dashed border-accent bg-accent-soft/30 p-2 text-xs" data-testid="tide-change-review">
      <div className="flex flex-wrap items-baseline gap-2">
        <ModelReviewLabel review={review} />
        <span className="text-muted">· confidence {item.confidence}</span>
      </div>
      {item.evidence.length ? (
        <div className="mt-1">
          <span className="font-medium text-ink">In the diff (verified quotes):</span>
          <ul className="ml-4 list-disc">
            {item.evidence.map((e, i) => (
              <li key={i} data-testid="tide-change-review-evidence">
                <span className="font-mono">
                  {e.file}:{e.line}
                </span>{" "}
                <span className="text-muted">({e.side === "old" ? "removed or old" : "new"} side)</span>{" "}
                {e.withheld ? <span className="text-muted">quote withheld: prompt text is never copied</span> : <q className="font-mono">{e.quote}</q>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {item.abstainCode ? (
        <p className="mt-1" data-testid="tide-change-review-abstain" data-code={item.abstainCode}>
          <Pill tone="neutral">Abstained</Pill> {known(ABSTAIN_CODES, item.abstainCode) ? ABSTAIN_LABELS[item.abstainCode as AbstainCode] : item.abstainCode}
          {item.abstainNote ? ` — ${item.abstainNote}` : ""}
        </p>
      ) : null}
      <p className="mt-1 whitespace-pre-wrap text-ink">{item.explanation}</p>
      {item.obligations.length ? (
        <div className="mt-1">
          <span className="font-medium text-ink">{isGrounded(review) ? "Provisions (interpretation):" : "Likely AI Act provisions (interpretation):"}</span>
          <ul className="ml-4 list-disc">
            {item.obligations.map((o) => {
              const key = provisionKey(o);
              const st = library.get(key) ?? "UNVERIFIED";
              const atCheck = asVerificationStatus(o.status);
              const instrument = o.chunkId ? (corpusChunk(o.chunkId)?.instrument ?? o.sourceId ?? "") : CATALOGUE_INSTRUMENT;
              return (
                <li key={key} data-testid="tide-change-review-provision" data-chunk={o.chunkId ?? ""}>
                  {instrument} {o.provision} <Pill tone={STATUS_TONE[st]}>Library: {VERIFICATION_LABELS[st]}</Pill>
                  {atCheck !== st ? <span className="text-muted"> (status at check time: {VERIFICATION_LABELS[atCheck]})</span> : null}
                  {o.appliesIf && known(APPLIES_IF, o.appliesIf) ? <span className="text-muted"> · {APPLIES_IF_LABELS[o.appliesIf as AppliesIf]}</span> : null}
                  {o.chunkId && freshness.get(o.chunkId)?.note ? (
                    <div className="text-muted" data-testid="tide-change-review-provision-freshness">
                      <Pill tone="warn">Basis may have changed</Pill> {freshness.get(o.chunkId)!.note.replace(/^Basis may have changed: /, "")}
                    </div>
                  ) : null}
                  {o.chunkId && freshness.get(o.chunkId)?.relatedNote ? (
                    <div className="text-muted" data-testid="tide-change-review-provision-related">
                      <Pill tone="info">Related development</Pill> {freshness.get(o.chunkId)!.relatedNote}
                    </div>
                  ) : null}
                  {o.quote ? (
                    <blockquote className="my-0.5 border-l-2 border-accent pl-2 italic text-ink" data-testid="tide-change-review-provision-quote">
                      {o.quote}
                    </blockquote>
                  ) : null}
                  {o.why ? `${o.quote ? "" : " — "}${o.why}` : ""}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {item.controls.length ? (
        <div className="mt-1">
          <span className="font-medium text-ink">Controls:</span>
          <ul className="ml-4 list-disc">
            {item.controls.map((k, i) => (
              <li key={i}>
                {k.control}
                {k.suggestion ? ` — ${k.suggestion}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {item.remediation ? (
        <p className="mt-1">
          <span className="font-medium text-ink">Suggested fix:</span> {item.remediation}
        </p>
      ) : null}
      {item.acceptRationale ? (
        <p className="mt-1">
          <span className="font-medium text-ink">If you accept the risk:</span> {item.acceptRationale}
        </p>
      ) : null}
    </div>
  );
}
