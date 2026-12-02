import "server-only";
import { getMatterStore, studyWorkspace, workspaceByKey, type Workspace } from "@/lib/db/workspace";
import { TIDE_KEY } from "@/lib/services/tide";
import type { LinkRef, LinkResolver } from "@/lib/services/tide-tracking";
import { findLinkTarget, linkTargets, type LinkTarget } from "@/lib/tide/links";

/**
 * The app's side of TIDE 3's links (lib/tide/links.ts): which workspaces a
 * decision can link into (the study workspace and every client matter on this
 * copy; never TIDE's own file, which holds no controls), and the resolver that
 * checks a reference in the named workspace's own file. Reads only.
 */
function workspace(key: string): Workspace | null {
  if (key === TIDE_KEY) return null;
  try {
    return workspaceByKey(key);
  } catch {
    return null;
  }
}

/** A live record behind a reference, with its workspace, or null (unknown workspace or record, or a workspace not on this copy). */
export function findLinked(ref: LinkRef): { ws: Workspace; target: LinkTarget } | null {
  const ws = workspace(ref.workspace);
  const target = ws ? findLinkTarget(ws.db, ref.kind, ref.id) : null;
  return ws && target ? { ws, target } : null;
}

/** Checks a reference for decideChange; what it finds is never stored in TIDE's file. */
export const workspaceLinkResolver: LinkResolver = (ref) => findLinked(ref) !== null;

/** The workspace and record a reference names, read from that workspace's file, or null when this copy does not have it. */
export function linkedLabel(ref: LinkRef): string | null {
  const found = findLinked(ref);
  return found ? `${found.ws.label} · ${found.target.label}` : null;
}

export type LinkWorkspace = { key: string; label: string; targets: LinkTarget[] };

/** The workspaces a decision can link into, each with its live controls and evidence items; those without any are left out. */
export function linkWorkspaces(): LinkWorkspace[] {
  const keys = [studyWorkspace().key, ...getMatterStore().list().map((m) => m.slug)];
  return keys
    .map((k) => workspace(k))
    .filter((ws): ws is Workspace => ws !== null)
    .map((ws) => ({ key: ws.key, label: ws.label, targets: linkTargets(ws.db) }))
    .filter((w) => w.targets.length > 0);
}
