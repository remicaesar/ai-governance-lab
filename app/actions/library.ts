"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { workspaceByKey, workspaceFromForm } from "@/lib/db/workspace";
import { ensureSourceInWorkspace } from "@/lib/services/compliance";
import * as lib from "@/lib/services/library";
import { decideReferenceUpdate } from "@/lib/services/reference-data";
import { recordManualCheck, resolveReviewItem } from "@/lib/services/source-checks";
import { splitList } from "@/lib/validation/common";
import { VERIFICATION_LABELS, type VerificationStatus } from "@/lib/models/taxonomy";
import { errorMessage, str, type ActionResult } from "./util";

export async function createSourceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let id: string;
  try {
    id = lib.createSource(getDb(), {
      id: str(fd, "id"),
      title: str(fd, "title"),
      authority: str(fd, "authority"),
      jurisdiction: str(fd, "jurisdiction") as never,
      subJurisdiction: str(fd, "subJurisdiction"),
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

/**
 * Records a verification decision for the whole record or for named
 * provisions, and appends it to the record's verification history.
 */
export async function recordVerificationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = str(fd, "id");
    const status = str(fd, "verificationStatus") as VerificationStatus;
    const scope = str(fd, "scope") === "provisions" ? "provisions" : "source";
    const r = lib.recordVerification(getDb(), id, {
      verificationStatus: status,
      verificationNotes: str(fd, "verificationNotes"),
      verifiedBy: str(fd, "verifiedBy"),
      scope,
      provisions: str(fd, "provisions"),
      method: (str(fd, "method") || "manual") as never,
    });
    revalidatePath(`/library/${id}`);
    revalidatePath("/library");
    const label = VERIFICATION_LABELS[status] ?? status;
    const provisions = r.provisions.length ? ` Provisions recorded as ${label.toLowerCase()}: ${r.provisions.join(", ")}.` : "";
    return { ok: true, message: scope === "source" ? `Record status set to ${label} and added to the history.${provisions}` : `Provision check added to the history; the record's own status is unchanged.${provisions}` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Edits descriptive metadata; the change is recorded in the record's history and the verification status is untouched. */
export async function updateSourceMetadataAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = str(fd, "id");
    const changes = lib.updateSourceMetadata(getDb(), id, {
      title: str(fd, "title"),
      authority: str(fd, "authority"),
      jurisdiction: str(fd, "jurisdiction") as never,
      subJurisdiction: str(fd, "subJurisdiction"),
      sourceType: str(fd, "sourceType") as never,
      legalStatus: str(fd, "legalStatus"),
      publicationDate: str(fd, "publicationDate"),
      effectiveDate: str(fd, "effectiveDate"),
      url: str(fd, "url"),
      subjects: splitList(str(fd, "subjects")),
      provisions: splitList(str(fd, "provisions"), /;|\n/),
      reviewIntervalMonths: str(fd, "reviewIntervalMonths") || "6",
      ...(fd.has("fetchRecipe") ? { fetchRecipe: str(fd, "fetchRecipe") as never, fetchTarget: str(fd, "fetchTarget"), licenceClass: (str(fd, "licenceClass") || "metadata-only") as never } : {}),
    });
    revalidatePath(`/library/${id}`);
    revalidatePath("/library");
    return { ok: true, message: changes.length ? `Saved ${changes.length} change(s): ${changes.map((c) => c.field).join(", ")}. Verification status unchanged.` : "No changes to save." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/**
 * Records a check made by hand (the way a manual source is kept fresh). It is
 * added to the record's check history; a "changed" finding opens a review
 * item. The verification status is not changed.
 */
export async function recordManualCheckAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = str(fd, "sourceId");
    const r = recordManualCheck(getDb(), id, { outcome: str(fd, "outcome") as never, note: str(fd, "note"), checkedBy: str(fd, "checkedBy") });
    revalidatePath(`/library/${id}`);
    revalidatePath("/library");
    revalidatePath("/library/review");
    return { ok: true, message: `Manual check recorded (${r.check.outcome}).${r.item ? " A review item was opened." : ""} Verification status unchanged.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Resolves a review-queue item with a reason; the source's status is not changed. */
export async function resolveReviewItemAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "id"));
    if (!Number.isInteger(id) || id < 1) throw new Error("Unknown review item.");
    const item = resolveReviewItem(getDb(), id, { reason: str(fd, "reason"), resolvedBy: str(fd, "resolvedBy") });
    revalidatePath("/library/review");
    revalidatePath(`/library/${item.sourceId}`);
    revalidatePath("/library");
    revalidatePath("/dashboard");
    return { ok: true, message: "Review item resolved and the reason recorded. The source's verification status is unchanged; record a verification if the text needs re-checking." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Accepts a newer reference version over a locally edited record. */
export async function decideReferenceUpdateAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const entity = str(fd, "entity");
    if (entity !== "source" && entity !== "development" && entity !== "comparison") throw new Error("Unknown kind of reference record.");
    const key = str(fd, "key");
    const changes = decideReferenceUpdate(getDb(), entity, key);
    revalidatePath("/library");
    revalidatePath("/library/updates");
    if (entity === "source") revalidatePath(`/library/${key}`);
    return { ok: true, message: `Reference version applied (${changes.length} change(s)) and recorded in the history.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Brings a matter's copy of a library source up to date with the study library, recording the change in the matter. */
export async function refreshSnapshotAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    if (ws.kind !== "matter") throw new Error("Only a client matter holds snapshots of library sources.");
    const id = str(fd, "sourceId");
    const changes = lib.refreshSnapshot(ws.db, getDb(), id, ws.info.preparedBy || "owner");
    revalidatePath(`/library/${id}`);
    revalidatePath("/compliance/systems/[id]", "page");
    return { ok: true, message: changes.length ? `Matter copy refreshed (${changes.length} change(s)); recorded in the matter's history.` : "The matter's copy already matches the study library." };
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
