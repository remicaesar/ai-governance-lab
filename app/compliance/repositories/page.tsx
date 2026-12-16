import Link from "next/link";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import { listOrganizations } from "@/lib/services/compliance";
import * as ra from "@/lib/services/repo-assessment";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { GithubSource } from "@/components/compliance/GithubSource";
import { addRepoConnectionAction, removeRepoConnectionAction, runRepoScanAction } from "@/app/actions/repo-assessment";
import { isHostedMode } from "@/lib/hosted/config";
import { CONNECT_REPOSITORY_HREF } from "@/lib/tide/nav";

export const metadata = { title: "Repositories — Compliance Lab" };

const SCAN_TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { completed: "ok", running: "warn", failed: "bad", cancelled: "neutral" };

/**
 * Repository assessment, step 1: connect a local repository and scan it. The
 * scan reads files as text with fixed rules; it runs nothing from the
 * repository and sends nothing anywhere (docs/REPO_ASSESSMENT.md).
 */
export default async function RepositoriesPage({ searchParams }: { searchParams: Promise<{ ws?: string }> }) {
  const ws = await pageWorkspace((await searchParams).ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const orgs = listOrganizations(db);
  const connections = ra.listConnections(db);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const hosted = isHostedMode();

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title="Repository assessment"
        subtitle="Connect a local repository (or fetch a GitHub repository from the command line), scan it, review each finding, and confirm what the code shows into the AI inventory. The scanner reads files as text with fixed rules: it never runs the repository's code, installs its packages or calls a model, skips secret files and keeps only redacted snippets of at most 200 characters. A finding is evidence that code can do something, not that an AI system is deployed; legal facts come from you and the client, never from the code."
      />

      <Section title="Connected repositories">
        {connections.length === 0 ? <p className="text-sm text-muted">No repository connected in this workspace yet.</p> : null}
        <div className="space-y-4">
          {connections.map((conn) => {
            const scans = ra.listScans(db, conn.id);
            const systems = ra.systemsForConnection(db, conn.id);
            return (
              <div key={conn.id} className="card" data-testid={`repo-${conn.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">
                      <Link className="link" href={href(`/compliance/repositories/connections/${conn.id}`)} data-testid={`connection-${conn.id}`}>{conn.label}</Link>
                    </div>
                    <div className="break-all font-mono text-xs text-muted">{ra.connectionPath(db, conn)}</div>
                    <GithubSource conn={conn} wsKey={ws.key} />
                    <div className="mt-1 text-xs text-muted">
                      {conn.organizationId ? `Organisation: ${orgName.get(conn.organizationId) ?? `#${conn.organizationId}`}` : "No organisation chosen yet (you choose one when confirming)."}
                    </div>
                  </div>
                  {!ws.readOnly ? (
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionForm action={runRepoScanAction}>
                        <input type="hidden" name="ws" value={ws.key} />
                        <input type="hidden" name="connectionId" value={conn.id} />
                        <SubmitButton pendingLabel="Scanning…" data-testid={`scan-${conn.id}`}>{scans.length ? "Rescan" : "Scan now"}</SubmitButton>
                      </ActionForm>
                      <ActionForm action={removeRepoConnectionAction}>
                        <input type="hidden" name="ws" value={ws.key} />
                        <input type="hidden" name="connectionId" value={conn.id} />
                        <SubmitButton primary={false} pendingLabel="Removing…" data-testid={`remove-${conn.id}`} title={conn.kind === "github" ? "Removes the connection and deletes its cached copy; scans and findings are kept" : "Removes the connection; the folder and the scans are kept"}>
                          {conn.kind === "github" ? "Remove and delete cached copy" : "Remove"}
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  ) : null}
                </div>
                {systems.length ? (
                  <p className="mt-3 text-sm">
                    In the inventory:{" "}
                    {systems.map((x, i) => (
                      <span key={x.systemId}>
                        {i ? ", " : ""}
                        <Link className="link" href={href(`/compliance/systems/${x.systemId}`)}>{x.name}</Link> (from scan #{x.scanId})
                      </span>
                    ))}
                  </p>
                ) : null}
                {scans.length > 1 ? (
                  <p className="mt-3 text-sm">
                    <Link className="link" href={href(`/compliance/repositories/connections/${conn.id}`)}>Scan history and comparisons</Link>
                  </p>
                ) : null}
                {scans.length ? (
                  <div className="mt-3 overflow-x-auto">
                  <table className="table" data-testid={`scans-${conn.id}`}>
                    <thead>
                      <tr>
                        <th>Scan</th>
                        <th>Status</th>
                        <th>Commit</th>
                        <th>Files</th>
                        <th>Findings</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scans.map((sc) => (
                        <tr key={sc.id}>
                          <td className="text-sm">
                            <Link className="link" href={href(`/compliance/repositories/scans/${sc.id}`)}>#{sc.id}</Link> <span className="text-xs text-muted">{sc.startedAt.slice(0, 16).replace("T", " ")} UTC</span>
                          </td>
                          <td>
                            <Pill tone={SCAN_TONE[sc.status] ?? "neutral"}>{ra.SCAN_STATUS_LABELS[sc.status] ?? sc.status}</Pill>
                            {sc.error ? <div className="mt-1 text-xs text-bad">{sc.error}</div> : null}
                          </td>
                          <td className="font-mono text-xs">{sc.commitSha ? sc.commitSha.slice(0, 12) : sc.mode === "fs" ? "no commit (file-system scan)" : "—"}</td>
                          <td className="text-xs">{sc.filesScanned} read · {sc.filesSkipped} skipped</td>
                          <td className="text-xs">{ra.listFindings(db, sc.id).length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-muted">Not scanned yet.</p>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {ws.readOnly ? (
        <p className="text-sm">This matter is closed; reopen it on the <Link className="link" href="/matters">Matters</Link> page to connect or scan repositories.</p>
      ) : (
        <Section title="Connect a local repository">
          {hosted ? (
            <p className="mb-3 max-w-3xl rounded border border-rule bg-surface-2 p-3 text-sm" data-testid="hosted-github-note">
              Tracking a GitHub repository (owner/repo) is done through <strong>TIDE → Connect a repository</strong>:{" "}
              <Link className="link" href={CONNECT_REPOSITORY_HREF}>
                connect it in TIDE
              </Link>
              . This form connects only a folder already on this server&apos;s data volume, given as an absolute path.
            </p>
          ) : null}
          <ActionForm action={addRepoConnectionAction} className="card max-w-3xl space-y-3">
            <input type="hidden" name="ws" value={ws.key} />
            <div>
              <label className="label" htmlFor="localPath">Absolute path to the repository</label>
              <input id="localPath" name="localPath" className="input font-mono" placeholder="/Users/you/code/project" required />
              <p className="mt-1 text-xs text-muted">A directory on this machine. Git repositories are read through git (commit and branch recorded); other directories are walked. {hosted ? "In the hosted demo, connections are limited to the data directory unless AIGL_REPO_ROOTS says otherwise." : "Set AIGL_REPO_ROOTS to restrict which directories may be connected."}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="label">Label</label>
                <input id="label" name="label" className="input" placeholder="defaults to the directory name" />
              </div>
              <div>
                <label className="label" htmlFor="organizationId">Organisation (optional)</label>
                <select id="organizationId" name="organizationId" className="input" defaultValue="">
                  <option value="">Choose later</option>
                  {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </div>
            </div>
            <SubmitButton>Connect repository</SubmitButton>
          </ActionForm>
        </Section>
      )}

      <Section title="Fetch a GitHub repository">
        {ws.kind === "tide" ? (
          <div className="card max-w-3xl space-y-2 text-sm" data-testid="github-fetch-help">
            <p>
              GitHub repositories reach TIDE through a GitHub Action in each repository you track, which checks every pull request and sends TIDE only the summary; TIDE never pulls code. Connect a GitHub repository with <Link className="link" href={CONNECT_REPOSITORY_HREF}>TIDE → Connect a repository</Link>; here you can connect a local folder instead.
            </p>
          </div>
        ) : (
        <div className="card max-w-3xl space-y-2 text-sm" data-testid="github-fetch-help">
          <p>
            The app never contacts GitHub. Fetch from a terminal in the AI Governance Lab folder; the command clones the repository read-only and shallow (one commit of the default branch, no hooks, tags or submodules) into this workspace&apos;s own <code className="font-mono">repo-cache</code> folder ({ws.kind === "matter" ? "inside the matter's folder" : "in the data directory"}) and adds it here as a GitHub connection. Scan it like any other repository; run the command again to refresh the copy.
          </p>
          <pre className="overflow-x-auto rounded bg-surface-2 p-2 font-mono text-xs">npm run repo:fetch -- https://github.com/&lt;owner&gt;/&lt;repo&gt;{ws.kind === "matter" ? ` --matter ${ws.key}` : ""}</pre>
          <p className="text-xs text-muted">
            A public repository needs no token. For a private one, first store a read-only GitHub token (fine-grained only, with only Contents: Read-only and Metadata: Read-only; classic tokens are refused) in the macOS keychain with <code className="font-mono">npm run repo:token -- set</code>; the fetch refuses a token that can write repository contents (GitHub offers no way to verify its other permissions), and the token is never stored in the database, a report or an export. Only https://github.com/&lt;owner&gt;/&lt;repo&gt; URLs are accepted, and a 200 MB size limit applies (change it with --max-mb). Removing a GitHub connection deletes its cached copy.
          </p>
        </div>
        )}
      </Section>
    </div>
  );
}
