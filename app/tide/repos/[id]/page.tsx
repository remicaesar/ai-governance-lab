import Link from "next/link";
import { notFound } from "next/navigation";
import { tideWorkspace } from "@/lib/db/workspace";
import * as tide from "@/lib/services/tide";
import { listPullRequestSummaries, PR_STATUS_LABELS, type PullRequestStatus } from "@/lib/services/tide-tracking";
import { tideRepositoryScan } from "@/lib/services/aibom";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";

export const metadata = { title: "Pull requests — TIDE" };

/**
 * TIDE 3: a tracked repository's pull requests (docs/TIDE.md, "Tracking pull
 * requests"): each with TIDE's status (fail while a high change of its latest
 * check has no accepted risk), its open high changes, those still needing a
 * decision, and its last update. Reads only; each links to its page.
 */
const STATUS_TONE: Record<PullRequestStatus, "ok" | "bad" | "warn" | "neutral"> = { pass: "ok", fail: "bad", error: "warn", pending: "neutral" };
const STATE_TONE: Record<string, "info" | "neutral" | "ok"> = { open: "info", closed: "neutral", merged: "ok" };
const when = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

export default async function TideRepoPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const db = tideWorkspace().db;
  const repo = Number.isInteger(id) && id > 0 ? tide.getTrackedRepository(db, id) : null;
  if (!repo) notFound();
  const prs = listPullRequestSummaries(db, repo.id);
  const open = prs.filter((p) => p.state === "open");
  const scan = tideRepositoryScan(db, repo.id);

  return (
    <div>
      <PageHeader
        title={repo.label}
        eyebrow={
          <>
            <Link className="link" href="/tide">
              TIDE
            </Link>{" "}
            · pull requests · <WorkspaceTag ws={tideWorkspace()} />
          </>
        }
        subtitle={
          <>
            <span className="font-mono">{repo.fullName}</span>
            {repo.defaultBranch ? ` · default branch ${repo.defaultBranch}` : ""}. A pull request fails in TIDE while a high-significance change of its latest check has no accepted risk; it passes otherwise. TIDE&apos;s status is its own record: it does not change the check on GitHub.
          </>
        }
      />

      <p className="mb-6 text-sm" data-testid="tide-pr-totals">
        <span className="num text-ink">{prs.length === 1 ? "1 pull request" : `${prs.length} pull requests`}</span> · <span className="num text-ink">{open.length} open</span> ·{" "}
        <span className={`num ${open.some((p) => p.openHigh) ? "text-bad" : "text-ink"}`}>{open.reduce((t, p) => t + p.openHigh, 0)} open high in open pull requests</span>
      </p>

      <p className="mb-6 max-w-3xl text-sm" data-testid="tide-repo-aibom">
        {scan ? (
          <>
            AI-BOM (CycloneDX 1.6 JSON) of the latest scan, <Link className="link" href={`/compliance/repositories/scans/${scan.id}?ws=_tide`}>#{scan.id}</Link>
            {scan.commitSha ? <> at <span className="font-mono">{scan.commitSha.slice(0, 12)}</span></> : null}:{" "}
            <a className="link" href={`/api/export/aibom/scan/${scan.id}?ws=_tide&include=confirmed`} download data-testid="tide-repo-aibom-confirmed">
              confirmed findings
            </a>{" "}
            ·{" "}
            <a className="link" href={`/api/export/aibom/scan/${scan.id}?ws=_tide&include=unrejected`} download data-testid="tide-repo-aibom-unrejected">
              all findings not rejected
            </a>
            . Static evidence of presence, not a complete inventory.
          </>
        ) : (
          <span className="text-muted">No AI-BOM for the whole repository: it has no linked repository connection with a completed scan. Each pull request&apos;s page offers an AI-BOM of what it adds or changes.</span>
        )}
      </p>

      <Section title="Pull requests">
        {prs.length === 0 ? (
          <p className="max-w-3xl text-sm text-muted" data-testid="tide-no-prs">
            No pull request reported yet. Once the workflow and the two secrets are in the repository, the Action reports each pull request&apos;s check here (see the TIDE dashboard).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table min-w-[48rem]" data-testid="tide-prs">
              <thead>
                <tr>
                  <th>Pull request</th>
                  <th>State</th>
                  <th>Status</th>
                  <th>Open high</th>
                  <th>Needs decision</th>
                  <th>Latest check</th>
                  <th>Last update</th>
                </tr>
              </thead>
              <tbody>
                {prs.map((p) => (
                  <tr key={p.id} data-testid={`tide-pr-${p.number}`}>
                    <td className="text-sm">
                      <Link className="link font-medium" href={`/tide/repos/${repo.id}/pulls/${p.number}`}>
                        #{p.number} {p.title || "(untitled)"}
                      </Link>
                      <div className="text-xs text-muted">
                        {p.author ? `${p.author} · ` : ""}
                        <span className="font-mono">
                          {p.headRef || "?"} → {p.baseRef || "?"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <Pill tone={STATE_TONE[p.state] ?? "neutral"}>{p.state}</Pill>
                    </td>
                    <td data-testid="tide-pr-status">
                      <Pill tone={STATUS_TONE[p.status]}>{PR_STATUS_LABELS[p.status]}</Pill>
                    </td>
                    <td className={`num text-sm ${p.openHigh ? "text-bad" : ""}`} data-testid="tide-pr-open-high">
                      {p.openHigh}
                    </td>
                    <td className="num text-sm" data-testid="tide-pr-needs-decision">
                      {p.needsDecision}
                    </td>
                    <td className="text-xs">
                      {p.latestRun ? (
                        <>
                          <span className="font-mono">{p.latestRun.headSha.slice(0, 12)}</span> · {p.latestRun.outcome} · {p.latestRun.high} high · {p.latestRun.medium} medium · {p.latestRun.low} low
                          {p.runs > 1 ? <div className="text-muted">{p.runs} checks</div> : null}
                        </>
                      ) : (
                        <span className="text-muted">No check yet</span>
                      )}
                    </td>
                    <td className="text-xs text-muted">{when(p.lastUpdate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
