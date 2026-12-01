"use server";

import { revalidatePath } from "next/cache";
import { workspaceFromForm } from "@/lib/db/workspace";
import * as ma from "@/lib/services/model-assist";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * A person's decision on a model suggestion (M11.5). These actions never call
 * a model (only `npm run assist` does); they copy an accepted suggestion's text
 * into a user-owned field, or record a dismissal, in the workspace the form
 * was rendered for.
 */

const suggestionId = (fd: FormData) => {
  const n = Number(str(fd, "suggestionId"));
  if (!Number.isInteger(n) || n <= 0) throw new Error("The form is missing a record id; reload the page and try again.");
  return n;
};

export async function acceptModelSuggestionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const s = ma.acceptSuggestion(ws.db, suggestionId(fd));
    revalidatePath(`/compliance/repositories/scans/${s.scanId}`);
    return { ok: true, message: `S${s.id} accepted: copied into the ${s.appliedTo} as your text. Review it there.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function dismissModelSuggestionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const s = ma.dismissSuggestion(ws.db, suggestionId(fd));
    revalidatePath(`/compliance/repositories/scans/${s.scanId}`);
    return { ok: true, message: `S${s.id} dismissed. Nothing else changed.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
