import Link from "next/link";
import { tideWorkspace, wsHref } from "@/lib/db/workspace";
import { SIGNIFICANCE_LABELS, SIGNIFICANCES, CHANGE_KIND_LABELS, type Significance } from "@/lib/repo-scan/diff";
import * as ra from "@/lib/services/repo-assessment";
import { CHECK_OUTCOME_LABELS, FEED_COMPARISONS_PER_REPO, FEED_ITEMS_PER_GROUP, FEED_RUNS_PER_REPO, TIDE_KEY, tideDashboard, type DashboardRepo, type FeedItem } from "@/lib/services/tide";
import { isHostedMode } from "@/lib/hosted/config";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ChangeBars } from "@/components/visualizations/ChangeBars";

export const metadata = { title: "TIDE" };

/**
 * TIDE 1 (docs/TIDE.md): the PR governance dashboard. Repositories in TIDE's own
 * workspace file with their latest scan and check, open high-significance
 * changes and the recent changes by significance, built from the existing
 * repository scans and comparisons. Reads only; links lead to the existing
 * repository views in the TIDE workspace (?ws=_tide).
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

function HowConnectingWorks({ hosted }: { hosted: boolean }) {
  return (
    <div className="card max-w-3xl space-y-3 text-sm" data-testid="tide-connect-help">
      <p>
        TIDE will track your own GitHub repositories through a GitHub Action you add to each one (<strong>TIDE 2</strong>):
      </p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          On every pull request the Action runs <code className="font-mono text-xs">npm run repo:check</code> against the pull request&apos;s base commit, with the same deterministic scanner and significance rules as this app.
        </li>
        <li>It posts the result as a comment on the pull request.</li>
        <li>
          It sends TIDE <strong>only the summary</strong> — the counts, the high, medium and low changes with redacted snippets of at most 200 characters, and the head and base commits — with that repository&apos;s own key.
        </li>
      </ol>
      <p>TIDE never pulls code, and this server makes no outbound requests. Pull requests and their checks then appear here (per-PR tracking and decisions come in TIDE 3).</p>
      <p className="text-muted">
        Until then, <Link className="link" href={href("/compliance/repositories")}>connect a folder in TIDE&apos;s own workspace</Link> and scan it: its scans and comparisons show here.
        {hosted ? " On the hosted demo, only folders on the data volume can be connected." : ""} TIDE keeps its records in its own file, apart from the study workspace and every client matter.
      </p>
    </div>
  );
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
  if (!ch) return <span className="text-xs text-muted">{r.trackedRepoId === null ? "Arrives with the GitHub Action (TIDE 2)" : "No check reported yet"}</span>;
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
        <span className="text-xs text-muted">({i.category})</span>
        <span className="text-xs text-muted">in {i.repoLabel}</span>
      </div>
      <div className="mt-0.5 text-xs text-muted">
        <span className="font-mono">{i.filePath}</span>
        {i.reason ? ` · ${i.reason}` : ""} · {when(i.at)} ·{" "}
        {i.source.kind === "scan" ? (
          <Link className="link" href={href(`/compliance/repositories/scans/${i.source.headScanId}/diff?base=${i.source.baseScanId}`)}>
            scan #{i.source.baseScanId} → #{i.source.headScanId}
          </Link>
        ) : i.source.pullRequest?.url ? (
          <a className="link" href={i.source.pullRequest.url} rel="noreferrer noopener" target="_blank">
            PR #{i.source.pullRequest.number}
          </a>
        ) : (
          <span>check #{i.source.checkRunId}</span>
        )}
      </div>
    </li>
  );
}

export default function TidePage() {
  const ws = tideWorkspace();
  const d = tideDashboard(ws.db);
  const hosted = isHostedMode();
  const anyChange = SIGNIFICANCES.some((sig) => d.feed[sig].total > 0);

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
          <Link className="btn" href={href("/compliance/repositories")}>
            Repositories in TIDE
          </Link>
        }
      />

      {d.repos.length === 0 ? (
        <Section title="No repository connected yet">
          <HowConnectingWorks hosted={hosted} />
        </Section>
      ) : (
        <>
          <p className="mb-6 text-sm" data-testid="tide-totals">
            <span className="num text-ink">{d.totals.repos === 1 ? "1 repository" : `${d.totals.repos} repositories`}</span> ·{" "}
            <span className={`num ${d.totals.openHigh ? "text-bad" : "text-ink"}`}>{d.totals.openHigh} open high</span> ·{" "}
            <span className="num text-ink">{plural(d.totals.openPullRequests, "open pull request")}</span>
          </p>

          <Section title="Repositories">
            <div className="overflow-x-auto">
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
                      <td className="num text-sm">{r.openPullRequests ?? <span className="text-xs text-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">
              Open high: from scans, the high-significance changes between a repository&apos;s two latest completed scans, unless a person has confirmed or rejected the newer finding (a removed approval gate or kill switch stays open until a later scan); from pull requests, the high changes in each open pull request&apos;s latest check that did not error.
            </p>
          </Section>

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
                <div key={sig} className="mb-6" data-testid={`tide-feed-${sig}`}>
                  <h3 className="h3 mb-1">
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

          <Section title="How connecting will work">
            <HowConnectingWorks hosted={hosted} />
          </Section>
        </>
      )}
    </div>
  );
}
