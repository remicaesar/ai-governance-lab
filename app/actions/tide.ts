"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTideDb } from "@/lib/db";
import * as tide from "@/lib/services/tide";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * TIDE 2's connect flow (docs/TIDE.md), always in TIDE's own file. Connecting
 * and rotating return the repository's intake key in the result, once: the
 * dashboard shows it to the owner and nothing keeps it (only its hash is
 * stored). Untracking revokes the key. Behind the hosted login like every
 * other action (proxy.ts).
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
