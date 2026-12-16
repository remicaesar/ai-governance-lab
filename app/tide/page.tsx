import Link from "next/link";
import { headers } from "next/headers";
import { GlassLinkButton } from "@/components/ui/GlassLinks";
import { tideWorkspace, wsHref } from "@/lib/db/workspace";
import { SIGNIFICANCE_LABELS, SIGNIFICANCES, CHANGE_KIND_LABELS, type Significance } from "@/lib/repo-scan/diff";
import { categoryLabel } from "@/lib/repo-scan/types";
import * as ra from "@/lib/services/repo-assessment";
import { CHECK_OUTCOME_LABELS, FULL_NAME_RE, FEED_COMPARISONS_PER_REPO, FEED_ITEMS_PER_GROUP, FEED_RUNS_PER_REPO, TIDE_KEY, tideDashboard, type AwaitingDecision, type DashboardRepo, type FeedItem } from "@/lib/services/tide";
import { CHANGE_STATE_LABELS } from "@/lib/services/tide-tracking";
import { isHostedMode } from "@/lib/hosted/config";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ChangeBars } from "@/components/visualizations/ChangeBars";
import { ClaudeReviewNote, ConnectRepoForm, RotateKeyForm, UntrackForm, WorkflowFile, type SetupInfo } from "@/components/tide/TideForms";
import { readChecker } from "@/lib/tide/checker";
import { renderWorkflow, WORKFLOW_PATH } from "@/lib/tide/workflow";
import { CONNECT_REPOSITORY_ANCHOR, tideHeaderAction } from "@/lib/tide/nav";

export const metadata = { title: "TIDE" };

/**
 * TIDE (docs/TIDE.md): the PR governance dashboard. Repositories in TIDE's own
 * workspace file with their latest scan and check, open high-significance
 * changes and the recent changes by significance, built from the existing
 * repository scans and comparisons and from the checks the tracked
 * repositories' GitHub Action reports (TIDE 2). Connecting a repository issues
 * its key (shown once) and the workflow file; rotating and untracking are the
 * only writes here. Links lead to the existing repository views in the TIDE
 * workspace (?ws=_tide) and to each tracked repository's pull requests, where
 * the owner decides on their changes (TIDE 3); the high changes of open pull
 * requests still needing a decision are listed here.
 */
const SIG_TONE: Record<Significance, "bad" | "warn" | "neutral"> = { high: "bad", medium: "warn", low: "neutral" };
const KIND_TONE = { added: "info", removed: "bad", changed: "warn" } as const;
const SCAN_TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { completed: "ok", running: "warn", failed: "bad", cancelled: "neutral" };
const CHECK_TONE: Record<string, "ok" | "bad" | "warn"> = { passed: "ok", failed: "bad", error: "warn" };
const when = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
const short = (sha: string | null) => (sha ? sha.slice(0, 12) : "no commit");
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const href = (h: string) => wsHref(h, TIDE_KEY);
const repoHref = (r: DashboardRepo) => (r.connectionId !== null ? href(`/compliance/repositories/connections/${r.connectionId}`) : undefined);
const prsHref = (repoId: number) => `/tide/repos/${repoId}`;
const prHref = (repoId: number, n: number) => `/tide/repos/${repoId}/pulls/${n}`;

function HowConnectingWorks({ hosted }: { hosted: boolean }) {
  return (
    <div className="card max-w-3xl space-y-3 text-sm" data-testid="tide-connect-help">
      <p>TIDE tracks your own GitHub repositories through a GitHub Action you add to each one:</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          On every pull request the Action runs <code className="font-mono text-xs">repo:check</code> against the pull request&apos;s merge base, with the same deterministic scanner and significance rules as this app (it downloads that checker from TIDE, pinned by its SHA-256).
        </li>
        <li>It posts the result as a comment on the pull request, updating its own earlier comment.</li>
        <li>
          It sends TIDE <strong>only the summary</strong> — the counts, the high, medium and low changes with redacted snippets of at most 200 characters, the head and base commits and the links — with that repository&apos;s own key. No source files.
        </li>
      </ol>
      <p>TIDE never pulls code, and this server makes no outbound requests. Its intake only receives. Connect a repository above to get its key and workflow; its pull requests and their checks then appear here, each with its own page where you accept a change&apos;s risk or request a fix.</p>
      <p className="text-muted">
        You can also <Link className="link" href={href("/compliance/repositories")}>connect a folder in TIDE&apos;s own workspace</Link> and scan it: its scans and comparisons show here.
        {hosted ? " On the hosted demo, only folders on the data volume can be connected." : ""} TIDE keeps its records in its own file, apart from the study workspace and every client matter.
      </p>
    </div>
  );
}

/** The TIDE_URL secret to suggest: this page's own origin as the browser reached it. GitHub can reach only a public https address. */
async function setupInfo(): Promise<SetupInfo> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "127.0.0.1:3000").split(",")[0].trim();
  const local = /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(host);
  const proto = (h.get("x-forwarded-proto") ?? (local ? "http" : "https")).split(",")[0].trim();
  const checker = readChecker();
  return { tideUrl: `${proto}://${host}`, tideUrlReachable: !local && proto === "https", workflow: checker ? renderWorkflow({ checkerSha256: checker.sha256 }) : null, workflowPath: WORKFLOW_PATH };
}

function LatestScan({ r }: { r: DashboardRepo }) {
  const sc = r.latestScan;
  if (!sc) return <span className="text-xs text-muted">{r.connectionId !== null ? "Not scanned yet" : "—"}</span>;
  return (
    <div className="text-xs">
      <Pill tone={SCAN_TONE[sc.status] ?? "neutral"}>{ra.SCAN_STATUS_LABELS[sc.status] ?? sc.status}</Pill>{" "}
      <Link className="link" href={href(`/compliance/repositories/scans/${sc.id}`)}>scan #{sc.id}</Link>
      <div className="mt-0.5 text-muted">
        <span className="font-mono">{short(sc.commitSha)}</span> · {when(sc.at)} · {plural(sc.findings, "finding")}
      </div>
      {sc.error ? <div className="mt-0.5 text-bad">{sc.error}</div> : null}
    </div>
  );
}

function LatestCheck({ r }: { r: DashboardRepo }) {
  const ch = r.latestCheck;
  if (!ch)
    return r.awaitingFirstCheck ? (
      <span className="text-xs text-muted" data-testid="tide-awaiting">
        Waiting for the first check: add the workflow and the two secrets, then open or update a pull request
      </span>
    ) : (
      <span className="text-xs text-muted">Only tracked repositories report checks</span>
    );
  return (
    <div className="text-xs">
      <Pill tone={CHECK_TONE[ch.outcome] ?? "neutral"}>{CHECK_OUTCOME_LABELS[ch.outcome] ?? ch.outcome}</Pill>{" "}
      {ch.pullRequest ? (
        ch.pullRequest.url ? (
          <a className="link" href={ch.pullRequest.url} rel="noreferrer noopener" target="_blank">
            PR #{ch.pullRequest.number}
          </a>
        ) : (
          <span>PR #{ch.pullRequest.number}</span>
        )
      ) : (
        <span>check #{ch.id}</span>
      )}
      <div className="mt-0.5 text-muted">
        <span className="font-mono">{ch.baseSha ? `${short(ch.baseSha)} → ` : ""}{short(ch.headSha)}</span> · {when(ch.at)} · {ch.high} high · {ch.medium} medium · {ch.low} low
      </div>
    </div>
  );
}

function FeedEntry({ i }: { i: FeedItem }) {
  return (
    <li className="py-2 text-[13px]" data-testid="tide-feed-item" data-significance={i.significance} data-subject={i.subject}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <Pill tone={KIND_TONE[i.kind]}>{CHANGE_KIND_LABELS[i.kind]}</Pill>
        <span className="font-mono text-ink">{i.subject}</span>
        <span className="text-xs text-muted" title={i.category}>({categoryLabel(i.category)})</span>
        <span className="text-xs text-muted">in {i.repoLabel}</span>
      </div>
      <div className="mt-0.5 text-xs text-muted">
        <span className="font-mono">{i.filePath}</span>
        {i.reason ? ` · ${i.reason}` : ""} · {when(i.at)} ·{" "}
        {i.source.kind === "scan" ? (
          <Link className="link" href={href(`/compliance/repositories/scans/${i.source.headScanId}/diff?base=${i.source.baseScanId}`)}>
            scan #{i.source.baseScanId} → #{i.source.headScanId}
          </Link>
        ) : i.source.pullRequest ? (
          <>
            <Link className="link" href={prHref(i.source.trackedRepoId, i.source.pullRequest.number)}>
              PR #{i.source.pullRequest.number}
            </Link>
            {i.source.pullRequest.url ? (
              <>
                {" "}
                (
                <a className="link" href={i.source.pullRequest.url} rel="noreferrer noopener" target="_blank">
                  GitHub
                </a>
                )
              </>
            ) : null}
          </>
        ) : (
          <span>check #{i.source.checkRunId}</span>
        )}
      </div>
    </li>
  );
}

function AwaitingDecisions({ items }: { items: AwaitingDecision[] }) {
  return (
    <Section title="Open high changes needing a decision">
      <p className="mb-3 max-w-3xl text-xs text-muted">
        High-significance changes in the latest check of each open pull request that have no decision yet, changed since they were decided, or whose accepted risk has expired. Open a pull request to accept the risk (with a reason) or request a fix.
      </p>
      {items.length ? (
        <div className="panel max-w-4xl">
          <ul className="divide-y divide-rule" data-testid="tide-awaiting-decision">
            {items.map((x) => (
              <li key={x.changeId} className="py-2 text-[13px]" data-testid="tide-awaiting-item" data-subject={x.subject}>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <Pill tone={KIND_TONE[x.kind as keyof typeof KIND_TONE] ?? "neutral"}>{CHANGE_KIND_LABELS[x.kind as keyof typeof KIND_TONE] ?? x.kind}</Pill>
                  <span className="font-mono text-ink">{x.subject}</span>
                  <Pill tone={x.state === "undecided" ? "bad" : "warn"}>{CHANGE_STATE_LABELS[x.state]}</Pill>
                  <span className="text-xs text-muted">in {x.repoLabel}</span>
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  <span className="font-mono">
                    {x.filePath}:{x.lineStart}
                  </span>
                  {x.reason ? ` · ${x.reason}` : ""} ·{" "}
                  <Link className="link" href={prHref(x.repoId, x.prNumber)}>
                    PR #{x.prNumber} {x.prTitle}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-xl bg-surface px-4 py-3 text-sm text-muted dark:border dark:border-line" data-testid="tide-awaiting-none">
          None: every high change of an open pull request has a decision.
        </p>
      )}
    </Section>
  );
}

function TrackedRepositories({ repos, setup }: { repos: DashboardRepo[]; setup: SetupInfo }) {
  const tracked = repos.filter((r) => r.trackedRepoId !== null && r.tracked).sort((a, b) => a.fullName.localeCompare(b.fullName));
  if (!tracked.length) return null;
  return (
    <Section title="Tracked repositories">
      <ul className="panel max-w-4xl divide-y divide-rule" data-testid="tide-tracked">
        {tracked.map((r) => (
          <li key={r.key} className="space-y-2 py-3" data-testid={`tide-tracked-${r.trackedRepoId}`}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
              <span className="font-mono font-medium text-ink">{r.fullName}</span>
              {r.tracked!.defaultBranch ? <span className="text-xs text-muted">default branch {r.tracked!.defaultBranch}</span> : null}
              <span className="text-xs text-muted">{r.tracked!.keyIssuedAt ? `key issued ${when(r.tracked!.keyIssuedAt)}` : "no key issued: rotate to issue one"}</span>
              {r.awaitingFirstCheck ? <Pill tone="neutral">waiting for first check</Pill> : null}
            </div>
            <div className="flex flex-wrap items-start gap-4">
              <RotateKeyForm repoId={r.trackedRepoId!} fullName={r.fullName} setup={setup} />
              <UntrackForm repoId={r.trackedRepoId!} fullName={r.fullName} />
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted">Workflow file and secrets</summary>
              <div className="mt-2 space-y-2">
                <p className="text-xs text-muted">
                  Repository secrets: <code className="font-mono">TIDE_URL</code> = <code className="font-mono">{setup.tideUrl}</code>, <code className="font-mono">TIDE_KEY</code> = this repository&apos;s key (shown once; rotate to get a new one).
                </p>
                <ClaudeReviewNote />
                <WorkflowFile setup={setup} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export default async function TidePage({ searchParams }: { searchParams: Promise<{ untracked?: string | string[] }> }) {
  const untrackedRaw = (await searchParams).untracked;
  const untracked = typeof untrackedRaw === "string" && FULL_NAME_RE.test(untrackedRaw) ? untrackedRaw : null;
  const ws = tideWorkspace();
  const d = tideDashboard(ws.db);
  const hosted = isHostedMode();
  const anyChange = SIGNIFICANCES.some((sig) => d.feed[sig].total > 0);
  const setup = await setupInfo();
  const headerAction = tideHeaderAction(hosted);

  return (
    <div>
      <PageHeader
        title="TIDE"
        eyebrow={
          <>
            PR governance dashboard · <WorkspaceTag ws={ws} />
          </>
        }
        subtitle={
          <>
            Your own repositories: the latest scan and check of each, the high-significance changes nobody has dealt with yet, and the recent changes grouped by governance significance (the same rules as the scan comparisons). A change is a static signal for review, not a compliance determination.
            {hosted ? " On this hosted copy TIDE holds data from your own repositories only; client matters stay on your Mac." : ""}
          </>
        }
        actions={
          <GlassLinkButton href={headerAction.href} testId="tide-header-action">
            {headerAction.label}
          </GlassLinkButton>
        }
      />

      {untracked ? (
        <p role="status" className="mb-4 max-w-3xl text-sm text-ok" data-testid="tide-untracked">
          Stopped tracking {untracked} and revoked its key. Its pull requests and checks are kept for the record; remove the workflow and the two secrets from the repository.
        </p>
      ) : null}

      <Section title="Connect a repository" id={CONNECT_REPOSITORY_ANCHOR}>
        <p className="mb-3 max-w-3xl text-sm text-muted">
          Track one of your GitHub repositories: TIDE issues its key (shown once, stored only as a hash) and the workflow file to add. The Action then reports every pull request&apos;s check here.
        </p>
        <ConnectRepoForm setup={setup} />
      </Section>

      {d.repos.length === 0 ? (
        <Section title="No repository connected yet">
          <HowConnectingWorks hosted={hosted} />
        </Section>
      ) : (
        <>
          <p className="mb-6 text-sm" data-testid="tide-totals">
            <span className="num text-ink">{d.totals.repos === 1 ? "1 repository" : `${d.totals.repos} repositories`}</span> ·{" "}
            <span className={`num ${d.totals.openHigh ? "text-bad" : "text-ink"}`}>{d.totals.openHigh} open high</span> ·{" "}
            <span className="num text-ink">{plural(d.totals.openPullRequests, "open pull request")}</span> ·{" "}
            <span className={`num ${d.totals.awaitingDecision ? "text-bad" : "text-ink"}`}>{d.totals.awaitingDecision} need a decision</span>
          </p>

          <Section title="Repositories">
            <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
              <table className="table min-w-[44rem]" data-testid="tide-repos">
                <thead>
                  <tr>
                    <th>Repository</th>
                    <th>Latest scan</th>
                    <th>Latest check</th>
                    <th>Open high</th>
                    <th>Open PRs</th>
                  </tr>
                </thead>
                <tbody>
                  {d.repos.map((r) => (
                    <tr key={r.key} data-testid={`tide-repo-${r.key}`}>
                      <td className="text-sm">
                        {repoHref(r) ? (
                          <Link className="link font-medium" href={repoHref(r)!}>
                            {r.label}
                          </Link>
                        ) : (
                          <span className="font-medium">{r.label}</span>
                        )}
                        {r.fullName && r.fullName !== r.label ? <div className="font-mono text-xs text-muted">{r.fullName}</div> : null}
                        {r.trackedRepoId !== null ? (
                          <div className="text-xs">
                            <Link className="link" href={prsHref(r.trackedRepoId)}>
                              Pull requests
                            </Link>
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <LatestScan r={r} />
                      </td>
                      <td>
                        <LatestCheck r={r} />
                      </td>
                      <td data-testid="tide-open-high">
                        <span className={`num text-[15px] ${r.openHigh.total ? "text-bad" : "text-ink"}`}>{r.openHigh.total}</span>
                        {r.openHigh.total ? (
                          <div className="text-xs text-muted">
                            {r.openHigh.fromScans} from scans · {r.openHigh.fromPullRequests} from open PRs
                          </div>
                        ) : null}
                      </td>
                      <td className="num text-sm">
                        {r.openPullRequests === null ? (
                          <span className="text-xs text-muted">—</span>
                        ) : (
                          <Link className="link" href={prsHref(r.trackedRepoId!)}>
                            {r.openPullRequests}
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">
              Open high: from scans, the high-significance changes between a repository&apos;s two latest completed scans, unless a person has confirmed or rejected the newer finding (a removed approval gate or kill switch stays open until a later scan); from pull requests, the high changes in each open pull request&apos;s latest check that did not error, except those whose risk you accepted (a fix request leaves a change open).
            </p>
          </Section>

          <AwaitingDecisions items={d.awaitingDecision} />

          <Section title="Recent changes by significance">
            <p className="mb-3 text-xs text-muted">
              From the last {FEED_COMPARISONS_PER_REPO} scan comparisons and the last {FEED_RUNS_PER_REPO} checks of each repository, newest first; at most {FEED_ITEMS_PER_GROUP} are listed per group.
            </p>
            {anyChange ? (
              <div className="mb-6 max-w-3xl">
                <ChangeBars testId="tide-change-bars" rows={d.repos.map((r) => ({ key: r.key, label: r.label, href: repoHref(r), ...r.recent }))} />
              </div>
            ) : (
              <p className="mb-6 text-sm text-muted">No changes yet: a repository needs two completed scans (or a reported check) before there is anything to compare.</p>
            )}
            {SIGNIFICANCES.map((sig) => {
              const g = d.feed[sig];
              return (
                <div key={sig} className="panel mb-4" data-testid={`tide-feed-${sig}`}>
                  <h3 className="h3 mb-2">
                    <Pill tone={SIG_TONE[sig]}>{SIGNIFICANCE_LABELS[sig]}</Pill> <span className="num">{g.total}</span>
                    {g.total > g.items.length ? <span className="text-xs font-normal text-muted"> (latest {g.items.length} shown)</span> : null}
                  </h3>
                  {g.items.length ? (
                    <ul className="divide-y divide-rule">
                      {g.items.map((i, n) => (
                        <FeedEntry key={`${i.repoKey}-${n}`} i={i} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">None.</p>
                  )}
                </div>
              );
            })}
          </Section>

          <TrackedRepositories repos={d.repos} setup={setup} />

          <Section title="How tracking works">
            <HowConnectingWorks hosted={hosted} />
          </Section>
        </>
      )}
    </div>
  );
}
