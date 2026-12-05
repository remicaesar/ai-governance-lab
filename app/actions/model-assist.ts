"use server";

import { revalidatePath } from "next/cache";
import { workspaceFromForm } from "@/lib/db/workspace";
import * as ai from "@/lib/services/assessment-import";
import * as ma from "@/lib/services/model-assist";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * A person's decision on a model suggestion (M11.5). These actions never call
 * a model (only `npm run assist` does); they copy an accepted suggestion's text,
 * marked as model-generated, into a review note or inventory field (replacing
 * existing inventory text only when the form says mode=replace), or record a
 * dismissal, in the workspace the form was rendered for. The import reads
 * a report file `npm run assess` wrote (M10) and stores its agent content as
 * pending suggestions; it calls nothing either.
 */

const suggestionId = (fd: FormData) => {
  const n = Number(str(fd, "suggestionId"));
  if (!Number.isInteger(n) || n <= 0) throw new Error("The form is missing a record id; reload the page and try again.");
  return n;
};

export async function acceptModelSuggestionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const s = ma.acceptSuggestion(ws.db, suggestionId(fd), { replace: str(fd, "mode") === "replace" });
    revalidatePath(`/compliance/repositories/scans/${s.scanId}`);
    return { ok: true, message: s.kind === "label" ? `S${s.id} accepted (${s.appliedTo}). Run a new scan to apply it.` : `S${s.id} accepted (${s.appliedTo}), marked as model-generated. Review it there.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function dismissModelSuggestionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const s = ma.dismissSuggestion(ws.db, suggestionId(fd));
    revalidatePath(`/compliance/repositories/scans/${s.scanId}`);
    return { ok: true, message: `S${s.id} ${s.kind === "label" ? "rejected: no scan will use it" : "dismissed"}. Nothing else changed.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function importAssessmentAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const scanId = Number(str(fd, "scanId"));
    if (!Number.isInteger(scanId) || scanId <= 0) throw new Error("The form is missing the scan id; reload the page and try again.");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose the report file npm run assess wrote (scan-<id>-<run>.json).");
    if (file.size > ai.MAX_ASSESSMENT_BYTES) throw new Error(`The file exceeds the ${ai.MAX_ASSESSMENT_BYTES / 1_000_000} MB limit.`);
    if (!/\.json$/i.test(file.name)) throw new Error("Only a .json report is accepted.");
    const r = ai.importAssessment(ws.db, scanId, await file.text());
    revalidatePath(`/compliance/repositories/scans/${scanId}`);
    return { ok: true, message: [`Imported ${r.suggestions} suggestion(s) as run #${r.run.id}. Each is model-generated and changes nothing until you accept it.`, ...r.notes].join(" ") };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
