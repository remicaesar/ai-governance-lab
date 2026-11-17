import Link from "next/link";
import { CHECK_OUTCOME_LABELS, WARNING_LABELS, type CheckOutcome, type Warning } from "@/lib/sources/freshness";
import { REVIEW_KIND_LABELS, type ReviewItemRow, type ReviewKind } from "@/lib/services/source-checks";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Pill } from "@/components/ui/Badges";
import { resolveReviewItemAction } from "@/app/actions/library";
import type { FreshnessState } from "@/lib/services/overview";
import type { Tone } from "@/components/visualizations/StackedBar";

export const FRESHNESS_TONES: Record<FreshnessState, Tone> = { failing: "bad", changed: "warn", overdue: "hue", other: "hatch", verified: "grey", unverified: "track" };

const OUTCOME_TONE: Record<CheckOutcome, "ok" | "neutral" | "warn" | "bad" | "info"> = { ok: "ok", unchanged: "ok", changed: "warn", blocked: "bad", failed: "bad" };

export function OutcomeBadge({ outcome }: { outcome: string }) {
  const o = outcome as CheckOutcome;
  return <Pill tone={OUTCOME_TONE[o] ?? "neutral"}>{CHECK_OUTCOME_LABELS[o] ?? outcome}</Pill>;
}

const URGENT = new Set(["check_failing", "requires_update", "changed_since_verified"]);

/** Warning lines, the warning's name in its status colour and the explanation in grey; `compact` shows the first two and a count. */
export function WarningList({ warnings, compact = false }: { warnings: Warning[]; compact?: boolean }) {
  if (!warnings.length) return null;
  const shown = compact ? warnings.slice(0, 2) : warnings;
  return (
    <ul className={`text-xs ${compact ? "mt-1 space-y-0.5" : "space-y-1.5"}`} data-testid="source-warnings">
      {shown.map((w) => (
        <li key={w.kind} data-kind={w.kind} className={compact ? "line-clamp-2" : ""}>
          <span className={`font-medium ${URGENT.has(w.kind) ? "text-bad" : "text-warn"}`}>{WARNING_LABELS[w.kind]}:</span> <span className="text-muted">{w.message}</span>
        </li>
      ))}
      {compact && warnings.length > shown.length ? <li className="text-muted">+{warnings.length - shown.length} more</li> : null}
    </ul>
  );
}

/** Review items with a resolve form on each open one. */
export function ReviewItems({ items, titles, showSource = false, readOnly = false }: { items: ReviewItemRow[]; titles?: Map<string, string>; showSource?: boolean; readOnly?: boolean }) {
  if (!items.length) return <p className="text-sm text-muted">No review items.</p>;
  return (
    <ol className="space-y-3" data-testid="review-items">
      {items.map((i) => (
        <li key={i.id} className="card text-sm" data-testid={`review-item-${i.id}`}>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={i.status === "open" ? (i.kind === "check_failing" ? "bad" : "warn") : "neutral"}>{REVIEW_KIND_LABELS[i.kind as ReviewKind] ?? i.kind}</Pill>
            <span className="text-xs text-muted">
              #{i.id} · raised {i.createdAt.slice(0, 16).replace("T", " ")}
              {i.status === "resolved" ? ` · resolved ${i.resolvedAt?.slice(0, 10) ?? ""} by ${i.resolvedBy ?? "—"}` : " · open"}
            </span>
            {showSource ? (
              <Link className="link text-xs" href={`/library/${i.sourceId}`}>
                {titles?.get(i.sourceId) ?? i.sourceId}
              </Link>
            ) : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-xs">{i.summary}</p>
          {i.status === "resolved" ? <p className="mt-1 text-xs">Resolution: {i.resolution}</p> : null}
          {i.status === "open" && !readOnly ? (
            <ActionForm action={resolveReviewItemAction} className="mt-2 grid gap-2 sm:grid-cols-[1fr_12rem_auto]">
              <input type="hidden" name="id" value={i.id} />
              <label className="sr-only" htmlFor={`reason-${i.id}`}>
                Reason for resolving
              </label>
              <input id={`reason-${i.id}`} name="reason" className="input" placeholder="Reason (e.g. cosmetic page change; re-verified Art. 113 on …)" aria-label="Reason for resolving" />
              <label className="sr-only" htmlFor={`by-${i.id}`}>
                Resolved by
              </label>
              <input id={`by-${i.id}`} name="resolvedBy" className="input" placeholder="Your name" aria-label="Resolved by" />
              <SubmitButton primary={false}>Resolve</SubmitButton>
            </ActionForm>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
