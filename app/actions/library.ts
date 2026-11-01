"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { workspaceByKey } from "@/lib/db/workspace";
import { ensureSourceInWorkspace } from "@/lib/services/compliance";
import * as lib from "@/lib/services/library";
import { splitList } from "@/lib/validation/common";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { errorMessage, str, type ActionResult } from "./util";

export async function createSourceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let id: string;
  try {
    id = lib.createSource(getDb(), {
      id: str(fd, "id"),
      title: str(fd, "title"),
      authority: str(fd, "authority"),
      jurisdiction: str(fd, "jurisdiction") as never,
      sourceType: str(fd, "sourceType") as never,
      legalStatus: str(fd, "legalStatus") || "unknown",
      publicationDate: str(fd, "publicationDate"),
      effectiveDate: str(fd, "effectiveDate"),
      url: str(fd, "url"),
      subjects: splitList(str(fd, "subjects")),
      provisions: splitList(str(fd, "provisions")),
      notes: str(fd, "notes"),
      reviewIntervalMonths: Number(str(fd, "reviewIntervalMonths") || 6),
    });
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/library");
  redirect(`/library/${id}`);
}

export async function setVerificationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = str(fd, "id");
    lib.setVerification(getDb(), id, {
      verificationStatus: str(fd, "verificationStatus") as VerificationStatus,
      verificationNotes: str(fd, "verificationNotes"),
      verifiedBy: str(fd, "verifiedBy"),
    });
    revalidatePath(`/library/${id}`);
    revalidatePath("/library");
    return { ok: true, message: "Verification status updated." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateSourceNotesAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = str(fd, "id");
    lib.updateSourceNotes(getDb(), id, str(fd, "notes").slice(0, 20000));
    revalidatePath(`/library/${id}`);
    return { ok: true, message: "Notes saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/**
 * Annotations go to the study library, or — when the form names a matter in
 * `scope` — into that matter's own file (the source is copied there first), so
 * client-specific notes never appear in the study library.
 */
export async function addAnnotationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = str(fd, "sourceId");
    const scope = str(fd, "scope") || "study";
    const body = str(fd, "body").slice(0, 20000);
    if (!body.trim()) throw new Error("Annotation text is required.");
    if (scope === "study") {
      lib.addAnnotation(getDb(), id, str(fd, "locator").slice(0, 200), body);
    } else {
      const ws = workspaceByKey(scope);
      if (ws.readOnly) throw new Error(`Matter "${scope}" is closed.`);
      if (!ensureSourceInWorkspace(ws.db, id, getDb())) throw new Error("Unknown source.");
      lib.addAnnotation(ws.db, id, str(fd, "locator").slice(0, 200), body);
    }
    revalidatePath(`/library/${id}`);
    return { ok: true, message: scope === "study" ? "Annotation added to the study library." : `Annotation added to matter "${scope}" only.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addCitationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const sourceId = str(fd, "sourceId");
    lib.addCitation(getDb(), {
      sourceId,
      pinpoint: str(fd, "pinpoint").slice(0, 200),
      contextType: str(fd, "contextType") || "other",
      contextId: str(fd, "contextId").slice(0, 200) || "—",
      note: str(fd, "note").slice(0, 4000),
    });
    revalidatePath(`/library/${sourceId}`);
    return { ok: true, message: "Citation recorded." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function importSourcesAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a JSON file.");
    if (file.size > lib.MAX_IMPORT_BYTES) throw new Error("File exceeds the 1 MB limit.");
    if (!/\.json$/i.test(file.name)) throw new Error("Only .json files are accepted.");
    const text = await file.text();
    const r = lib.importSources(getDb(), text, file.name.replace(/[^\w.-]/g, "_"));
    revalidatePath("/library");
    return { ok: true, message: `Imported ${r.imported} record(s) as UNVERIFIED; skipped ${r.skipped} existing id(s).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
