import Link from "next/link";
import { resolveWorkspace, type Workspace } from "@/lib/db/workspace";

/** Shown on every page while a client matter is the active workspace. */
export async function ActiveMatterBanner() {
  const ws = await resolveWorkspace();
  if (ws.kind !== "matter") return null;
  return (
    <div className="notice-warn mb-4 flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="active-matter-banner">
      <span>
        Active matter: <strong>{ws.info.name}</strong> <span className="font-mono text-xs">({ws.key})</span> — confidential client records{ws.readOnly ? " · closed (read-only)" : ""}.
      </span>
      <Link className="link" href="/matters">Switch or manage matters</Link>
    </div>
  );
}

/** Names the workspace a Compliance Lab page is showing. */
export function WorkspaceTag({ ws }: { ws: Workspace }) {
  if (ws.kind === "tide")
    return (
      <span data-testid="workspace-tag">
        <Link className="link" href="/tide">TIDE</Link> workspace (your own repositories)
      </span>
    );
  return ws.kind === "matter" ? (
    <span data-testid="workspace-tag">
      Matter: {ws.info.name}
      {ws.readOnly ? " (closed, read-only)" : ""}
    </span>
  ) : (
    <span data-testid="workspace-tag">Study workspace (fictional teaching data)</span>
  );
}
