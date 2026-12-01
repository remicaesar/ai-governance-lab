import { Pill } from "@/components/ui/Badges";
import { repoFetchCommand, type ConnectionRow } from "@/lib/services/repo-assessment";

/**
 * Where a github connection's cached copy came from (M11.4a/b): the repository URL,
 * the default branch and commit the last `npm run repo:fetch` checked out, when
 * it ran, and the command that refreshes it. The app itself never fetches.
 */
export function GithubSource({ conn, wsKey }: { conn: ConnectionRow; wsKey: string }) {
  if (conn.kind !== "github") return null;
  return (
    <div className="mt-1 space-y-0.5 text-xs" data-testid={`github-source-${conn.id}`}>
      <div>
        <Pill tone="neutral">GitHub</Pill>{" "}
        <a className="link break-all" href={conn.sourceUrl} rel="noreferrer noopener" target="_blank">{conn.sourceUrl}</a>
      </div>
      <div className="text-muted">
        Branch <span className="font-mono">{conn.defaultBranch || "(detached)"}</span> · commit <span className="font-mono" title={conn.fetchedCommitSha ?? ""}>{conn.fetchedCommitSha ? conn.fetchedCommitSha.slice(0, 12) : "—"}</span>
        {conn.fetchedAt ? <> · fetched {conn.fetchedAt.slice(0, 16).replace("T", " ")} UTC</> : null}
      </div>
      <div className="text-muted">
        A cached copy; the app does not contact GitHub. To refresh it, run <code className="font-mono break-all">{repoFetchCommand(conn, wsKey)}</code>, then rescan.
      </div>
    </div>
  );
}
