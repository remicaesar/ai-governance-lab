"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { workspaceFromForm, wsHref } from "@/lib/db/workspace";
import * as ra from "@/lib/services/repo-assessment";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * Repository assessment (docs/REPO_ASSESSMENT.md). Every action resolves its
 * database from the form's hidden `ws` field, so a scan of a client's
 * repository is written only into that matter's file; a closed matter refuses
 * every write (workspaceFromForm).
 */

const PAGE = "/compliance/repositories";
const id = (fd: FormData, key: string) => {
  const n = Number(str(fd, key));
  if (!Number.isInteger(n) || n <= 0) throw new Error("The form is missing a record id; reload the page and try again.");
  return n;
};

export async function addRepoConnectionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const org = str(fd, "organizationId");
    const conn = await ra.addConnection(ws.db, { label: str(fd, "label"), localPath: str(fd, "localPath"), organizationId: org ? Number(org) : null });
    revalidatePath(PAGE);
    return { ok: true, message: `Repository connected: ${conn.label} (${conn.localPath}). Nothing has been read yet; run a scan.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function removeRepoConnectionAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const r = await ra.removeConnectionAndCache(ws.db, id(fd, "connectionId"));
    if (!r.removed) throw new Error("Unknown repository connection; it may already have been removed.");
    revalidatePath(PAGE);
    return { ok: true, message: `Repository connection removed${r.cacheDeleted ? " and its cached GitHub copy deleted" : ""}. Its scans and findings are kept for the record.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Runs the scanner (capped at 60 s) and opens the scan; a failed scan stays on the page with its error. */
export async function runRepoScanAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string;
  try {
    const ws = workspaceFromForm(fd);
    const scan = await ra.runScan(ws.db, id(fd, "connectionId"));
    revalidatePath(PAGE);
    if (scan.status !== "completed") return { ok: false, message: `Scan #${scan.id} ${ra.SCAN_STATUS_LABELS[scan.status]?.toLowerCase() ?? scan.status}: ${scan.error || "no detail recorded"}` };
    target = wsHref(`${PAGE}/scans/${scan.id}`, ws.key);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  redirect(target);
}

export async function reviewRepoFindingAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const f = ra.reviewFinding(ws.db, id(fd, "findingId"), { decision: str(fd, "decision") as ra.ReviewDecision, note: str(fd, "note") });
    revalidatePath(`${PAGE}/scans/${f.scanId}`);
    return { ok: true, message: `F${f.id} ${f.subject}: ${ra.FINDING_STATUS_LABELS[f.status].toLowerCase()}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

const SYSTEM_FIELDS = [
  "organizationId", "name", "businessPurpose", "jurisdiction", "modelType", "provider", "intendedUsers", "dataCategories", "deploymentContext", "decisionRole",
  "humanOversight", "lifecycleStage", "responsibleOwner", "documentation", "euNexus", "euNexusBasis", "autonomyLevel", "toolsAndActions", "reversibility",
  "approvalGates", "killSwitch", "subProcessors", "dataRetention",
] as const;

/** Creates the inventory record from the reviewed candidate and opens the screening wizard on it. */
export async function confirmRepoCandidateAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string;
  try {
    const ws = workspaceFromForm(fd);
    const input = Object.fromEntries(SYSTEM_FIELDS.filter((f) => fd.has(f)).map((f) => [f, str(fd, f)]));
    const { systemId } = ra.confirmCandidate(ws.db, id(fd, "scanId"), input as never);
    revalidatePath("/compliance");
    target = wsHref(`/compliance/wizard?system=${systemId}`, ws.key);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  redirect(target);
}

/**
 * Records a confirmed oversight, logging or retention finding as technical
 * evidence for the control the person picked, or for a new control they
 * describe (created through addControl), and opens the system's evidence
 * register. Nothing is recorded without this explicit submit.
 */
export async function recordRepoEvidenceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string;
  try {
    const ws = workspaceFromForm(fd);
    const systemId = id(fd, "systemId");
    const control = str(fd, "controlId");
    const description = str(fd, "newControlDescription");
    ra.recordFindingAsEvidence(ws.db, id(fd, "findingId"), {
      systemId,
      controlId: control ? Number(control) : null,
      newControl: description ? { description, status: (str(fd, "newControlStatus") || "design") as "design" } : null,
    });
    revalidatePath(`/compliance/systems/${systemId}`);
    revalidatePath(PAGE, "layout");
    target = wsHref(`/compliance/systems/${systemId}?tab=evidence`, ws.key);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  redirect(target);
}
