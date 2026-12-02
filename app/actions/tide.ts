"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTideDb } from "@/lib/db";
import * as tide from "@/lib/services/tide";
import * as tt from "@/lib/services/tide-tracking";
import { linkedLabel, workspaceLinkResolver } from "@/lib/tide/link-resolver";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * TIDE 2's connect flow (docs/TIDE.md), always in TIDE's own file. Connecting
 * and rotating return the repository's intake key in the result, once: the
 * dashboard shows it to the owner and nothing keeps it (only its hash is
 * stored). Untracking revokes the key. TIDE 3 adds the decision on a pull
 * request's change. Behind the hosted login like every other action (proxy.ts).
 */
export type TideKeyResult = ActionResult & { key?: string; fullName?: string };

const PAGE = "/tide";
const repoId = (fd: FormData) => {
  const n = Number(str(fd, "repoId"));
  if (!Number.isInteger(n) || n <= 0) throw new Error("The form is missing the repository; reload the page and try again.");
  return n;
};

export async function connectTideRepoAction(_prev: TideKeyResult | null, fd: FormData): Promise<TideKeyResult> {
  try {
    const { repo, key } = tide.connectRepository(getTideDb(), { fullName: str(fd, "fullName"), defaultBranch: str(fd, "defaultBranch"), label: str(fd, "label") });
    revalidatePath(PAGE);
    return { ok: true, message: `Tracking ${repo.fullName}. Copy its key now: TIDE keeps only a hash and cannot show it again.`, key, fullName: repo.fullName };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function rotateTideKeyAction(_prev: TideKeyResult | null, fd: FormData): Promise<TideKeyResult> {
  try {
    const db = getTideDb();
    const id = repoId(fd);
    const key = tide.rotateRepositoryKey(db, id);
    const repo = tide.getTrackedRepository(db, id)!;
    revalidatePath(PAGE);
    return { ok: true, message: `New key for ${repo.fullName}; the previous key no longer works. Replace the TIDE_KEY secret in the repository now.`, key, fullName: repo.fullName };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Untracks and revokes the key, then reloads the dashboard with a notice (the repository's row, and this form with it, is gone). */
export async function untrackTideRepoAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let fullName: string;
  try {
    if (str(fd, "confirm") !== "yes") throw new Error("Tick the box to confirm: the repository's key stops working at once.");
    const db = getTideDb();
    const id = repoId(fd);
    const repo = tide.getTrackedRepository(db, id);
    if (!repo || !tide.untrackRepository(db, id)) throw new Error("Unknown tracked repository; it may already have been removed.");
    fullName = repo.fullName;
    revalidatePath(PAGE);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  redirect(`${PAGE}?untracked=${encodeURIComponent(fullName)}`);
}

/** "<workspace>|<control|evidence>|<id>" from the decision form's link select, or null for no link. */
function linkRef(raw: string): tt.LinkRef | null {
  if (!raw) return null;
  const [workspace, kind, id] = raw.split("|");
  const n = Number(id);
  if (!workspace || !(tt.LINK_KINDS as readonly string[]).includes(kind) || !Number.isInteger(n) || n <= 0) throw new Error("The link is not a control or evidence item; reload the page and choose again.");
  return { workspace, kind: kind as tt.LinkKind, id: n };
}

/** TIDE 3: accept the risk of a pull request's change (a reason is required) or request a fix, optionally linked to a control or evidence item. Audited in TIDE's file. */
export async function decideTideChangeAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const changeId = Number(str(fd, "changeId"));
    if (!Number.isInteger(changeId) || changeId <= 0) throw new Error("The form is missing the change; reload the page and try again.");
    const decision = str(fd, "decision");
    if (!(tt.DECISIONS as readonly string[]).includes(decision)) throw new Error("Choose: accept the risk, or request a fix.");
    const link = linkRef(str(fd, "link"));
    const d = tt.decideChange(getTideDb(), changeId, { decision: decision as tt.Decision, reason: str(fd, "reason"), expiresAt: str(fd, "expiresAt").trim() || null, link }, { resolveLink: workspaceLinkResolver });
    revalidatePath(PAGE, "layout");
    const until = d.expiresAt ? ` until ${d.expiresAt}` : "";
    const label = link ? linkedLabel(link) : null;
    return { ok: true, message: `${tt.DECISION_LABELS[d.decision as tt.Decision]}${until}${label ? `, linked to ${label}` : ""}. Recorded in TIDE's audit trail.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
