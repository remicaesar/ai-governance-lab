import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDb, getTideDb, type DB } from "./index";
import { resolveMattersDir } from "./open";
import { getMatterInfo, MatterStore, type MatterInfo } from "@/lib/services/matters";
import { TIDE_KEY } from "@/lib/services/tide";
export { wsHref } from "@/lib/workspace-href";

/**
 * A workspace is the database the Compliance Lab reads and writes: the study
 * database (fictional teaching material), one client matter's own file, or
 * TIDE's file (the owner's own repositories, docs/TIDE.md; key "_tide", never
 * remembered by the active-matter cookie, so it is reached only by its links).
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
  | { kind: "matter"; key: string; db: DB; label: string; info: MatterInfo; readOnly: boolean }
  | { kind: "tide"; key: typeof TIDE_KEY; db: DB; label: string; info: null; readOnly: false };

const globalForStore = globalThis as unknown as { __aiglMatters?: MatterStore };

export function getMatterStore(): MatterStore {
  if (!globalForStore.__aiglMatters) globalForStore.__aiglMatters = new MatterStore(resolveMattersDir());
  return globalForStore.__aiglMatters;
}

export function studyWorkspace(): Workspace {
  return { kind: "study", key: STUDY_KEY, db: getDb(), label: "Study workspace (fictional teaching data)", info: null, readOnly: false };
}

export function tideWorkspace(): Workspace {
  return { kind: "tide", key: TIDE_KEY, db: getTideDb(), label: "TIDE (your own repositories)", info: null, readOnly: false };
}

/** Throws for an unknown key; never falls back silently. */
export function workspaceByKey(key: string): Workspace {
  if (key === STUDY_KEY) return studyWorkspace();
  if (key === TIDE_KEY) return tideWorkspace();
  const store = getMatterStore();
  const db = store.db(key);
  const info = getMatterInfo(db)!;
  return { kind: "matter", key, db, label: `Matter: ${info.name}`, info, readOnly: info.status === "closed" };
}

/** For pages and route handlers: explicit ?ws=, else the cookie, else study. An unknown key falls back to study. */
export async function resolveWorkspace(override?: string | string[] | null): Promise<Workspace> {
  const explicit = Array.isArray(override) ? override[0] : override;
  const remembered = (await cookies()).get(WS_COOKIE)?.value;
  // The cookie remembers a matter (or study) only; TIDE is opened by its links (?ws=_tide).
  const key = explicit || (remembered === TIDE_KEY ? undefined : remembered) || STUDY_KEY;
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
