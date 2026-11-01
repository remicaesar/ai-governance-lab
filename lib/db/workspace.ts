import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDb, type DB } from "./index";
import { resolveMattersDir } from "./open";
import { getMatterInfo, MatterStore, type MatterInfo } from "@/lib/services/matters";
export { wsHref } from "@/lib/workspace-href";

/**
 * A workspace is the database the Compliance Lab reads and writes: the study
 * database (fictional teaching material) or one client matter's own file.
 *
 * Pages resolve the workspace from an explicit `ws` query parameter, else the
 * active-matter cookie, else the study database. Server actions never use the
 * cookie: every compliance form carries the workspace key it was rendered for,
 * so a stale tab cannot write into a different matter than the one it shows.
 */
export const WS_COOKIE = "aigl-workspace";
export const STUDY_KEY = "study";

export type Workspace =
  | { kind: "study"; key: typeof STUDY_KEY; db: DB; label: string; info: null; readOnly: false }
  | { kind: "matter"; key: string; db: DB; label: string; info: MatterInfo; readOnly: boolean };

const globalForStore = globalThis as unknown as { __aiglMatters?: MatterStore };

export function getMatterStore(): MatterStore {
  if (!globalForStore.__aiglMatters) globalForStore.__aiglMatters = new MatterStore(resolveMattersDir());
  return globalForStore.__aiglMatters;
}

export function studyWorkspace(): Workspace {
  return { kind: "study", key: STUDY_KEY, db: getDb(), label: "Study workspace (fictional teaching data)", info: null, readOnly: false };
}

/** Throws for an unknown key; never falls back silently. */
export function workspaceByKey(key: string): Workspace {
  if (key === STUDY_KEY) return studyWorkspace();
  const store = getMatterStore();
  const db = store.db(key);
  const info = getMatterInfo(db)!;
  return { kind: "matter", key, db, label: `Matter: ${info.name}`, info, readOnly: info.status === "closed" };
}

/** For pages and route handlers: explicit ?ws=, else the cookie, else study. An unknown key falls back to study. */
export async function resolveWorkspace(override?: string | string[] | null): Promise<Workspace> {
  const explicit = Array.isArray(override) ? override[0] : override;
  const key = explicit || (await cookies()).get(WS_COOKIE)?.value || STUDY_KEY;
  try {
    return workspaceByKey(key);
  } catch {
    if (explicit) throw new Error(`Unknown workspace "${explicit}".`);
    return studyWorkspace();
  }
}

/** For pages: like resolveWorkspace, but an unknown explicit ?ws= (e.g. a deleted matter) is a 404. */
export async function pageWorkspace(override?: string | string[] | null): Promise<Workspace> {
  try {
    return await resolveWorkspace(override);
  } catch {
    notFound();
  }
}

/** For server actions: the form must name its workspace; closed matters refuse writes. */
export function workspaceFromForm(fd: FormData): Workspace {
  const key = fd.get("ws");
  if (typeof key !== "string" || !key) throw new Error("The form did not say which workspace it belongs to; reload the page and try again.");
  const ws = workspaceByKey(key);
  if (ws.readOnly) throw new Error(`Matter "${ws.key}" is closed. Reopen it on the Matters page to make changes.`);
  return ws;
}
