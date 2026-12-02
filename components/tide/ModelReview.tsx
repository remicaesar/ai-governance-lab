import { asVerificationStatus, VERIFICATION_LABELS, type VerificationStatus } from "@/lib/models/taxonomy";
import type { ChangeReviewRow, ModelReviewRow } from "@/lib/services/tide-review";
import { CATALOGUE_INSTRUMENT } from "@/lib/tide/provision-catalogue";
import { Pill } from "@/components/ui/Badges";

/**
 * TIDE 5: Claude's review on a pull request's page (docs/TIDE.md). Always
 * labelled model-generated with its model and time, and set apart from the
 * scanner's findings and the owner's decisions by a dashed accent border. It
 * is advisory: nothing here feeds TIDE's status or a decision. A cited
 * provision's status is the Library's now (libraryProvisionStatuses), with the
 * status stored at check time shown only when it differs. Model text is
 * rendered as text (React escapes it).
 */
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
          <p className="mt-2 text-xs text-muted">
            Made in the GitHub Action from this pull request&apos;s diff (secret-like values redacted) and the check&apos;s findings. Interpretation only: not legal advice, not a compliance determination, and no law or source is verified by it. Provisions are those the lab records, each with its current status in the Library. It never changes the check&apos;s result, TIDE&apos;s status or a decision.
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

/** The review of one change, shown beside it. */
export function ChangeReview({ item, review, library }: { item: ChangeReviewRow; review: ModelReviewRow; library: Map<string, VerificationStatus> }) {
  return (
    <div className="mt-2 max-w-3xl rounded border border-dashed border-accent bg-accent-soft/30 p-2 text-xs" data-testid="tide-change-review">
      <div className="flex flex-wrap items-baseline gap-2">
        <ModelReviewLabel review={review} />
        <span className="text-muted">· confidence {item.confidence}</span>
      </div>
      <p className="mt-1 whitespace-pre-wrap text-ink">{item.explanation}</p>
      {item.obligations.length ? (
        <div className="mt-1">
          <span className="font-medium text-ink">Likely AI Act provisions (interpretation):</span>
          <ul className="ml-4 list-disc">
            {item.obligations.map((o) => {
              const st = library.get(o.provision) ?? "UNVERIFIED";
              const atCheck = asVerificationStatus(o.status);
              return (
                <li key={o.provision} data-testid="tide-change-review-provision">
                  {CATALOGUE_INSTRUMENT} {o.provision} <Pill tone={STATUS_TONE[st]}>Library: {VERIFICATION_LABELS[st]}</Pill>
                  {atCheck !== st ? <span className="text-muted"> (status at check time: {VERIFICATION_LABELS[atCheck]})</span> : null}
                  {o.why ? ` — ${o.why}` : ""}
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
