import Link from "next/link";
import { notFound } from "next/navigation";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import * as ra from "@/lib/services/repo-assessment";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { ReassessmentPanel } from "@/components/compliance/RepoChanges";
import { GithubSource } from "@/components/compliance/GithubSource";
import { runRepoScanAction } from "@/app/actions/repo-assessment";

export const metadata = { title: "Repository — Compliance Lab" };

const SCAN_TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { completed: "ok", running: "warn", failed: "bad", cancelled: "neutral" };

/**
 * Repository assessment (M11.2): one connection's scan history. Rescan it,
 * compare each completed scan with the previous one, and see any
 * reassessment proposal for a system confirmed from its scans.
 */
export default async function ConnectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await pageWorkspace(sp.ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const conn = ra.getConnection(db, Number(id), { includeRemoved: true });
  if (!conn) notFound();
  const scans = ra.listScans(db, conn.id);
  const systems = ra.systemsForConnection(db, conn.id);
  const linkedScan = new Map(systems.map((x) => [x.scanId, x]));
  const reassessments = [...new Set(systems.map((x) => x.systemId))].map((sid) => ra.reassessmentForSystem(db, sid)).filter((r): r is ra.Reassessment => r !== null);

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <Link href={href("/compliance/repositories")} className="link">Repositories</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title={conn.label}
        subtitle={`${ra.connectionPath(db, conn)}${conn.removedAt ? " (connection removed; history kept)" : ""}`}
        actions={
          !ws.readOnly && !conn.removedAt ? (
            <ActionForm action={runRepoScanAction}>
              <input type="hidden" name="ws" value={ws.key} />
              <input type="hidden" name="connectionId" value={conn.id} />
              <SubmitButton pendingLabel="Scanning…" data-testid="rescan">{scans.length ? "Rescan" : "Scan now"}</SubmitButton>
            </ActionForm>
          ) : null
        }
      />

      {conn.kind === "github" ? (
        <div className="card mb-4">
          <GithubSource conn={conn} wsKey={ws.key} />
        </div>
      ) : null}

      {reassessments.map((r) => (
        <ReassessmentPanel key={r.systemId} r={r} href={href} readOnly={ws.readOnly} />
      ))}

      <Section title={`Scan history (${scans.length})`}>
        <p className="mb-2 text-sm text-muted">
          A rescan reads the repository again and compares it with the previous completed scan. A review is carried forward only to an unchanged finding (labelled with the scan it came from); added and changed findings start unreviewed. Findings a later scan no longer sees, or sees changed, are shown as stale in the earlier scan; nothing confirmed is overwritten.
        </p>
        {scans.length ? (
          <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="scan-history">
            <thead>
              <tr>
                <th>Scan</th>
                <th>Status</th>
                <th>Commit</th>
                <th>Findings</th>
                <th>Compared with previous</th>
              </tr>
            </thead>
            <tbody>
              {scans.map((sc) => {
                const prev = sc.status === "completed" ? ra.previousCompletedScan(db, sc.id) : null;
                const diff = prev ? ra.compareScans(db, prev.id, sc.id) : null;
                const findings = ra.listFindings(db, sc.id);
                const carried = findings.filter((f) => f.carriedFromFindingId !== null).length;
                const link = linkedScan.get(sc.id);
                return (
                  <tr key={sc.id} data-testid={`history-${sc.id}`}>
                    <td className="text-sm">
                      <Link className="link" href={href(`/compliance/repositories/scans/${sc.id}`)}>#{sc.id}</Link> <span className="text-xs text-muted">{sc.startedAt.slice(0, 16).replace("T", " ")} UTC</span>
                      {link ? (
                        <div className="text-xs">
                          confirmed into <Link className="link" href={href(`/compliance/systems/${link.systemId}`)}>{link.name}</Link>
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <Pill tone={SCAN_TONE[sc.status] ?? "neutral"}>{ra.SCAN_STATUS_LABELS[sc.status] ?? sc.status}</Pill>
                      {sc.error ? <div className="mt-1 text-xs text-bad">{sc.error}</div> : null}
                    </td>
                    <td className="font-mono text-xs">{sc.commitSha ? sc.commitSha.slice(0, 12) : sc.mode === "fs" ? "no commit" : "—"}</td>
                    <td className="text-xs">
                      {findings.length}
                      {carried ? ` (${carried} reviews carried)` : ""}
                    </td>
                    <td className="text-xs">
                      {diff ? (
                        <>
                          <Link className="link" href={href(`/compliance/repositories/scans/${sc.id}/diff`)} data-testid={`compare-${sc.id}`}>Compare with previous (#{diff.base.id})</Link>
                          <div>
                            {diff.counts.added} added · {diff.counts.removed} removed · {diff.counts.changed} changed
                            {diff.counts.high ? <> · <Pill tone="bad">{diff.counts.high} high</Pill></> : null}
                            {diff.counts.medium ? <> · <Pill tone="warn">{diff.counts.medium} medium</Pill></> : null}
                          </div>
                        </>
                      ) : (
                        <span className="text-muted">{sc.status === "completed" ? "first completed scan" : "—"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        ) : (
          <p className="text-sm text-muted">Not scanned yet.</p>
        )}
      </Section>
    </div>
  );
}
