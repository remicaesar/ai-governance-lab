"use server";

import { revalidatePath } from "next/cache";
import { workspaceFromForm } from "@/lib/db/workspace";
import { getProduct } from "@/lib/reports/catalogue";
import * as ri from "@/lib/services/report-issues";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * Review and issue of report products (app/compliance/reports). Like every
 * Compliance Lab action, each resolves its database from the form's hidden
 * `ws` field, and a closed matter refuses writes.
 */

function issueIdOf(fd: FormData): number {
  const id = Number(str(fd, "id"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("The form did not say which version it belongs to; reload the page.");
  return id;
}

const title = (product: string) => getProduct(product)?.title ?? product;

export async function prepareDraftAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const row = ri.prepareDraft(ws.db, { product: str(fd, "product") as ri.DraftInput["product"], subjectId: str(fd, "subjectId"), preparedBy: str(fd, "preparedBy"), notes: str(fd, "notes") });
    revalidatePath("/compliance/reports");
    return { ok: true, message: `${title(row.product)} v${row.version} prepared as a draft. It needs a named reviewer before it can be issued.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function reviewVersionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const row = ri.markReviewed(ws.db, issueIdOf(fd), { reviewedBy: str(fd, "reviewedBy"), reviewedOn: str(fd, "reviewedOn"), notes: str(fd, "notes") });
    revalidatePath("/compliance/reports");
    return { ok: true, message: `v${row.version} marked reviewed by ${row.reviewedBy} (a record of review, not a legal approval).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function issueVersionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const row = ri.issueVersion(ws.db, issueIdOf(fd));
    revalidatePath("/compliance/reports");
    return { ok: true, message: `v${row.version} issued on ${row.issuedOn}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
