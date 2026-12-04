import Link from "next/link";
import { notFound } from "next/navigation";
import { studyWorkspace, tideWorkspace, wsHref } from "@/lib/db/workspace";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { CONTEXT_LABELS, FINDING_CONTEXTS, type FindingContext } from "@/lib/repo-scan/context";
import { CHANGE_FIELD_LABELS, CHANGE_KIND_LABELS, SIGNIFICANCE_LABELS, SIGNIFICANCES, type ChangeField, type ChangeKind, type Significance } from "@/lib/repo-scan/diff";
import { categoryLabel } from "@/lib/repo-scan/types";
import * as tide from "@/lib/services/tide";
import { CHANGE_STATE_LABELS, DECISION_LABELS, LINK_KIND_LABELS, PR_STATUS_LABELS, pullRequestDetail, todayUtc, type ChangeState, type Decision, type DecidedChange, type LinkKind, type PullRequestStatus } from "@/lib/services/tide-tracking";
import { findLinked, linkWorkspaces } from "@/lib/tide/link-resolver";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { DecisionForm, type LinkOption } from "@/components/tide/DecisionForm";
import { ChangeReview, ModelReviewSummary } from "@/components/tide/ModelReview";
import { libraryChunkFreshness, libraryProvisionStatuses, type RunReview } from "@/lib/services/tide-review";
import type { ChunkFreshness } from "@/lib/corpus/freshness";

export const metadata = { title: "Pull request — TIDE" };

/**
 * TIDE 3: one pull request (docs/TIDE.md, "Tracking pull requests"): TIDE's
 * status, the latest check's changes grouped by significance, each with its
 * file and lines, its decision and a form to accept the risk or request a fix
 * (linked to a control or evidence item by reference), and every check of the
 * pull request by head commit. An earlier check (?run=) is shown read only.
 * TIDE 5: when the Action sent Claude's review, it is shown beside each
 * change, labelled model-generated and set apart; it decides nothing. Each
 * provision it cites is shown with its current status in the study
 * database's Library, read only.
 * Repository-derived text is rendered as text (React escapes it).
 */
const SIG_TONE: Record<Significance, "bad" | "warn" | "neutral"> = { high: "bad", medium: "warn", low: "neutral" };
const KIND_TONE = { added: "info", removed: "bad", changed: "warn" } as const;
const STATUS_TONE: Record<PullRequestStatus, "ok" | "bad" | "warn" | "neutral"> = { pass: "ok", fail: "bad", error: "warn", pending: "neutral" };
const STATE_TONE: Record<ChangeState, "ok" | "bad" | "warn" | "info" | "neutral"> = { undecided: "bad", accepted: "ok", fix_requested: "info", needs_review: "warn", expired: "warn" };
const RUN_TONE: Record<string, "ok" | "bad" | "warn"> = { passed: "ok", failed: "bad", error: "warn" };
const when = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
const short = (sha: string | null) => (sha ? sha.slice(0, 12) : "no commit");
const lines = (a: number, b: number) => (a === b ? `line ${a}` : `lines ${a}–${b}`);

function LinkedRecord({ d }: { d: NonNullable<DecidedChange["decision"]> }) {
  if (!d.linkKind || d.linkId === null) return null;
  // Read only: the record and its text stay in their own workspace; TIDE keeps the reference and reads the label there when this copy has it.
  const kind = d.linkKind as LinkKind;
  const live = findLinked({ workspace: d.linkWorkspace, kind, id: d.linkId });
  return (
    <div className="mt-0.5 text-xs" data-testid="tide-decision-link">
      Linked:{" "}
      {live ? (
        <Link className="link" href={wsHref(live.target.path, d.linkWorkspace)}>
          {live.ws.label} · {live.target.label}
        </Link>
      ) : (
        <span>
          <span className="font-mono">{d.linkWorkspace}</span> · {LINK_KIND_LABELS[kind] ?? d.linkKind} #{d.linkId} <span className="text-muted">(not available on this copy)</span>
        </span>
      )}
    </div>
  );
}

const isContext = (x: string): x is FindingContext => (FINDING_CONTEXTS as readonly string[]).includes(x);

function ChangeItem({ x, decide, links, today, review, library, freshness }: { x: DecidedChange; decide: boolean; links: LinkOption[]; today: string; review: RunReview | null; library: Map<string, VerificationStatus>; freshness: Map<string, ChunkFreshness> }) {
  const c = x.change;
  const d = x.decision;
  const current = d ? { decision: d.decision, reason: d.reason, expiresAt: d.expiresAt && d.expiresAt >= today ? d.expiresAt : null, link: d.linkKind && d.linkId !== null ? `${d.linkWorkspace}|${d.linkKind}|${d.linkId}` : "" } : null;
  return (
    <li className="py-3 text-[13px]" data-testid="tide-change" data-subject={c.subject} data-state={x.state} data-context={c.context}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <Pill tone={KIND_TONE[c.kind as keyof typeof KIND_TONE] ?? "neutral"}>{CHANGE_KIND_LABELS[c.kind as ChangeKind] ?? c.kind}</Pill>
        <span className="font-mono text-ink">{c.subject}</span>
        <span className="text-xs text-muted" title={c.category}>({categoryLabel(c.category)})</span>
        {/* M1: a test, fixture or documentation change is never above low; say why. A change from a checker built before M1 has no context. */}
        {isContext(c.context) && c.context !== "production" ? (
          <span data-testid="tide-change-context">
            <Pill tone="neutral">{CONTEXT_LABELS[c.context]} context</Pill>
          </span>
        ) : null}
        {/* Only high changes decide TIDE's status, so an undecided medium or low change is not shown as alarming. */}
        <Pill tone={x.state === "undecided" && c.significance !== "high" ? "neutral" : STATE_TONE[x.state]}>{CHANGE_STATE_LABELS[x.state]}</Pill>
      </div>
      <div className="mt-0.5 text-xs text-muted">
        <span className="font-mono" data-testid="tide-change-location">
          {c.filePath}:{c.lineStart}
          {c.lineEnd !== c.lineStart ? `–${c.lineEnd}` : ""}
        </span>{" "}
        ({lines(c.lineStart, c.lineEnd)}){c.reason ? ` · ${c.reason}` : ""}
        {c.changedFields.length ? ` · ${c.changedFields.map((f) => CHANGE_FIELD_LABELS[f as ChangeField] ?? f).join(", ")}` : ""}
      </div>
      {c.evidence ? <pre className="mt-1 max-w-3xl overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 p-1.5 font-mono text-xs">{c.evidence}</pre> : null}
      {review && review.byChange.get(c.id) ? <ChangeReview item={review.byChange.get(c.id)!} review={review.review} library={library} freshness={freshness} /> : null}
      {d ? (
        <div className="mt-1 text-xs" data-testid="tide-decision">
          <span className="font-medium text-ink">{DECISION_LABELS[d.decision as Decision] ?? d.decision}</span>
          {d.expiresAt ? ` until ${d.expiresAt}` : ""} · decided {when(d.decidedAt)}
          {d.carriedFromId !== null ? " · carried from an earlier check" : ""}
          {d.reason ? <div className="mt-0.5 whitespace-pre-wrap text-ink">“{d.reason}”</div> : null}
          <LinkedRecord d={d} />
        </div>
      ) : null}
      {decide ? (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-accent">{d ? "Change the decision" : "Decide"}</summary>
          <DecisionForm changeId={c.id} subject={c.subject} current={current} links={links} />
        </details>
      ) : null}
    </li>
  );
}

export default async function TidePullRequestPage({ params, searchParams }: { params: Promise<{ id: string; number: string }>; searchParams: Promise<{ run?: string }> }) {
  const [{ id, number }, sp] = await Promise.all([params, searchParams]);
  const db = tideWorkspace().db;
  const repoId = Number(id);
  const repo = Number.isInteger(repoId) && repoId > 0 ? tide.getTrackedRepository(db, repoId) : null;
  const n = Number(number);
  if (!repo || !Number.isInteger(n) || n <= 0) notFound();
  const runId = sp.run !== undefined ? Number(sp.run) : undefined;
  if (runId !== undefined && (!Number.isInteger(runId) || runId <= 0)) notFound();
  const today = todayUtc();
  const d = pullRequestDetail(db, repo.id, n, { runId, today });
  if (!d) notFound();
  const base = `/tide/repos/${repo.id}/pulls/${d.pr.number}`;
  const decide = d.isLatest && d.pr.state === "open";
  const links: LinkOption[] = decide ? linkWorkspaces().map((w) => ({ workspace: w.key, workspaceLabel: w.label, targets: w.targets.map((t) => ({ value: `${w.key}|${t.kind}|${t.id}`, label: t.label })) })) : [];
  const library = d.review ? libraryProvisionStatuses(studyWorkspace().db, d.review) : new Map<string, VerificationStatus>();
  const freshness = d.review ? libraryChunkFreshness(studyWorkspace().db, d.review) : new Map<string, ChunkFreshness>();
  const total = SIGNIFICANCES.reduce((t, sig) => t + d.groups[sig].length, 0);

  return (
    <div>
      <PageHeader
        title={`#${d.pr.number} ${d.pr.title || "(untitled)"}`}
        eyebrow={
          <>
            <Link className="link" href="/tide">
              TIDE
            </Link>{" "}
            ·{" "}
            <Link className="link" href={`/tide/repos/${repo.id}`}>
              {repo.label}
            </Link>{" "}
            · pull request · <WorkspaceTag ws={tideWorkspace()} />
          </>
        }
        subtitle={
          <>
            {d.pr.author ? `${d.pr.author} · ` : ""}
            <span className="font-mono">
              {d.pr.headRef || "?"} → {d.pr.baseRef || "?"}
            </span>{" "}
            · {d.pr.state}
            {d.pr.url ? (
              <>
                {" "}
                ·{" "}
                <a className="link" href={d.pr.url} rel="noreferrer noopener" target="_blank">
                  on GitHub
                </a>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm" data-testid="tide-pr-summary">
        <Pill tone={STATUS_TONE[d.status.status]}>{PR_STATUS_LABELS[d.status.status]}</Pill>
        <span className={`num ${d.status.openHigh ? "text-bad" : "text-ink"}`} data-testid="tide-pr-open-high">
          {d.status.openHigh} open high
        </span>
        <span className="num text-ink" data-testid="tide-pr-needs-decision">
          {d.status.needsDecision} need a decision
        </span>
      </div>
      <p className="mb-6 max-w-3xl text-xs text-muted">
        TIDE&apos;s status: fail while a high-significance change of the latest check has no accepted risk (a fix request deals with a change but leaves it open; an acceptance that has expired, or was carried onto a change that has since changed, does not count). It is TIDE&apos;s record only: the check on GitHub fails on any high change whatever is decided here, and TIDE never writes to GitHub.
      </p>

      {d.latestRun && d.run && d.latestRun.id !== d.run.id && d.latestRun.outcome === "error" && d.isLatest ? (
        <p className="mb-4 max-w-3xl text-sm text-warn" data-testid="tide-latest-errored">
          The latest check (<span className="font-mono">{short(d.latestRun.headSha)}</span>, {when(d.latestRun.ranAt)}) errored{d.latestRun.error ? `: ${d.latestRun.error}` : ""}. Shown: the latest check that completed.
        </p>
      ) : null}

      <Section title={d.isLatest ? "Changes in the latest check" : "Changes in an earlier check"}>
        {d.run ? (
          <p className="mb-3 text-xs text-muted" data-testid="tide-shown-run">
            Check #{d.run.id}: <span className="font-mono">{d.run.baseSha ? `${short(d.run.baseSha)} → ` : ""}{short(d.run.headSha)}</span> · {when(d.run.ranAt)} · <Pill tone={RUN_TONE[d.run.outcome] ?? "neutral"}>{d.run.outcome}</Pill>
            {d.run.runUrl ? (
              <>
                {" "}
                ·{" "}
                <a className="link" href={d.run.runUrl} rel="noreferrer noopener" target="_blank">
                  Action run
                </a>
              </>
            ) : null}
            {!d.isLatest ? (
              <>
                {" "}
                · read only:{" "}
                <Link className="link" href={base}>
                  back to the latest check
                </Link>
              </>
            ) : null}
            {d.isLatest && d.pr.state !== "open" ? " · the pull request is no longer open: decisions are kept for the record and cannot be changed." : ""}
          </p>
        ) : (
          <p className="text-sm text-muted">{d.status.status === "error" ? "Every check of this pull request errored; nothing to decide yet." : "No check reported yet."}</p>
        )}
        {d.run && d.run.outcome !== "error" ? (
          <p className="mb-3 text-xs" data-testid="tide-pr-aibom">
            <a className="link" href={`/api/tide/repos/${repo.id}/pulls/${d.pr.number}/aibom${d.isLatest ? "" : `?run=${d.run.id}`}`} download>
              Download the unreviewed AI-BOM of this check
            </a>{" "}
            <span className="text-muted">(CycloneDX 1.6 JSON): the components this check reports as added or changed, unreviewed; the rest of the repository is not in it.</span>
          </p>
        ) : null}
        {d.run && total === 0 ? <p className="text-sm text-muted">This check found no governance-relevant change.</p> : null}
        {d.review ? <ModelReviewSummary review={d.review.review} /> : null}
        {d.run && d.run.limitsHit.length ? <p className="mb-2 text-xs text-warn">Limits hit: {d.run.limitsHit.join("; ")}</p> : null}
        {d.run && d.run.warnings.length ? <p className="mb-2 text-xs text-muted">Warnings: {d.run.warnings.join("; ")}</p> : null}
        {d.run
          ? SIGNIFICANCES.map((sig) => {
              const g = d.groups[sig];
              if (!g.length) return null;
              return (
                <div key={sig} className="mb-6" data-testid={`tide-pr-${sig}`}>
                  <h3 className="h3 mb-1">
                    <Pill tone={SIG_TONE[sig]}>{SIGNIFICANCE_LABELS[sig]}</Pill> <span className="num">{g.length}</span>
                  </h3>
                  <ul className="divide-y divide-rule">
                    {g.map((x) => (
                      <ChangeItem key={x.change.id} x={x} decide={decide} links={links} today={today} review={d.review} library={library} freshness={freshness} />
                    ))}
                  </ul>
                </div>
              );
            })
          : null}
        {d.run && d.run.low > d.groups.low.length ? (
          <p className="text-xs text-muted">
            {d.run.low - d.groups.low.length} more low-significance change(s) were counted but not listed by the Action (it lists at most 200).
          </p>
        ) : null}
      </Section>

      <Section title="Checks by head commit">
        {d.history.length ? (
          <ul className="max-w-3xl divide-y divide-rule text-sm" data-testid="tide-pr-history">
            {d.history.map((h) => (
              <li key={h.headSha} className="py-2">
                <div className="font-mono text-xs text-ink">{short(h.headSha)}</div>
                <ul className="mt-1 space-y-1">
                  {h.runs.map((r) => (
                    <li key={r.id} className="text-xs" data-testid="tide-pr-run">
                      <Pill tone={RUN_TONE[r.outcome] ?? "neutral"}>{r.outcome}</Pill> {when(r.ranAt)} · {r.high} high · {r.medium} medium · {r.low} low
                      {r.error ? ` · ${r.error}` : ""} ·{" "}
                      {r.id === d.run?.id ? (
                        <span className="text-muted">shown</span>
                      ) : r.outcome === "error" ? (
                        <span className="text-muted">nothing to show</span>
                      ) : (
                        <Link className="link" href={`${base}?run=${r.id}`}>
                          show check #{r.id}
                        </Link>
                      )}
                      {r.runUrl ? (
                        <>
                          {" "}
                          ·{" "}
                          <a className="link" href={r.runUrl} rel="noreferrer noopener" target="_blank">
                            Action run
                          </a>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No check reported yet.</p>
        )}
      </Section>
    </div>
  );
}
