"use server";

import { revalidatePath } from "next/cache";
import { getMatterStore, workspaceFromForm, type Workspace } from "@/lib/db/workspace";
import * as ev from "@/lib/services/evidence";
import * as ia from "@/lib/services/impact";
import * as rm from "@/lib/services/remediation";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * The impact assessment's risk register, the evidence register and the
 * remediation plan of a system (app/compliance/systems/[id]). Like every
 * Compliance Lab action, each resolves its database from the form's hidden
 * `ws` field, and a closed matter refuses writes.
 */

/** The matter's own files/ folder, or null in the study workspace (which has none). */
function filesDirFor(ws: Workspace): string | null {
  return ws.kind === "matter" ? getMatterStore().paths(ws.key).files : null;
}

function systemIdOf(fd: FormData): number {
  const id = Number(str(fd, "systemId"));
  if (!Number.isInteger(id) || id <= 0) throw new Error("The form did not say which system it belongs to; reload the page.");
  return id;
}

const fields = (fd: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, str(fd, k)]));
const done = (systemId: number, message: string): ActionResult => {
  revalidatePath(`/compliance/systems/${systemId}`);
  return { ok: true, message };
};

// ---------------------------------------------------------------- risk register

const RISK_FIELDS = ["category", "description", "affectedPersons", "likelihood", "severity", "residualLikelihood", "residualSeverity", "owner", "status"] as const;
const riskFields = (fd: FormData) => ({ ...fields(fd, RISK_FIELDS), controlIds: fd.getAll("controlIds").map(String) }) as ia.RiskInput;

export async function addRiskAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const row = ia.addRisk(ws.db, systemId, riskFields(fd));
    return done(systemId, `Risk added to the register${row.controlIds.length ? `, linked to ${row.controlIds.length} control(s)` : ""}.`);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateRiskAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const changed = ia.updateRisk(ws.db, systemId, Number(str(fd, "id")), riskFields(fd));
    return done(systemId, changed ? "Risk saved." : "No changes to save.");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function deleteRiskAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    if (!ia.deleteRisk(ws.db, systemId, Number(str(fd, "id")))) throw new Error("Unknown risk; it may already have been removed.");
    return done(systemId, "Risk removed from the register (the audit trail keeps it).");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function applyTemplateAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const r = ia.applyTemplate(ws.db, systemId, str(fd, "templateKey"));
    if (!r.added) return done(systemId, `Nothing added: every row of the "${r.label}" template is already in the register.`);
    return done(systemId, `Added ${r.added} draft risk row(s) from the "${r.label}" template, unscored${r.skipped ? ` (${r.skipped} already in the register)` : ""}. Review, rewrite and score each one.`);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

// ---------------------------------------------------------------- evidence register

const EVIDENCE_FIELDS = ["kind", "title", "filePath", "externalRef", "evidenceDate", "provider", "description"] as const;
const evidenceFields = (fd: FormData) => ({ ...fields(fd, EVIDENCE_FIELDS), controlIds: fd.getAll("controlIds").map(String) }) as ev.EvidenceInput;

/** Uploads one file into the matter's files/uploads/ folder (matters only; size and type limits in lib/services/evidence.ts). */
export async function uploadEvidenceFileAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const filesDir = filesDirFor(ws);
    if (!filesDir) throw new Error("Files can be uploaded only into a client matter (it has its own files folder).");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to upload.");
    if (file.size > ev.MAX_UPLOAD_BYTES) throw new Error(`The file exceeds the ${ev.MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`);
    const stored = ev.saveMatterUpload(filesDir, file.name, new Uint8Array(await file.arrayBuffer()));
    return done(systemId, `Uploaded as files/${stored}. Add it to the evidence register below.`);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addEvidenceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const row = ev.addEvidence(ws.db, systemId, evidenceFields(fd), { filesDir: filesDirFor(ws) });
    return done(systemId, `Evidence item added${row.controlIds.length ? `, supporting ${row.controlIds.length} control(s)` : " (not yet linked to a control)"}.`);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateEvidenceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const changed = ev.updateEvidence(ws.db, systemId, Number(str(fd, "id")), evidenceFields(fd), { filesDir: filesDirFor(ws) });
    return done(systemId, changed ? "Evidence item saved." : "No changes to save.");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function deleteEvidenceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    if (!ev.deleteEvidence(ws.db, systemId, Number(str(fd, "id")))) throw new Error("Unknown evidence item; it may already have been removed.");
    return done(systemId, "Evidence item removed from the register (any file stays in the files folder; the audit trail keeps the record).");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

// ---------------------------------------------------------------- remediation plan

const REMEDIATION_FIELDS = ["title", "description", "obligationId", "controlId", "riskId", "owner", "dueDate", "dueDateBasis", "priority", "status"] as const;

export async function addRemediationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    rm.addRemediation(ws.db, systemId, fields(fd, REMEDIATION_FIELDS) as rm.RemediationInput);
    return done(systemId, "Remediation action added.");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Creates an action from a gap-analysis finding (hidden fields gapKind, obligationId, controlId); the finding is looked up again on the server. */
export async function createRemediationFromGapAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const id = (k: string) => (str(fd, k) ? Number(str(fd, k)) : null);
    const row = rm.createRemediationFromGap(ws.db, systemId, { kind: str(fd, "gapKind"), obligationId: id("obligationId"), controlId: id("controlId") });
    return done(systemId, `Remediation action created (priority ${row.priority}); set its owner and due date in the Remediation plan.`);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateRemediationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    const changed = rm.updateRemediation(ws.db, systemId, Number(str(fd, "id")), fields(fd, REMEDIATION_FIELDS) as rm.RemediationInput);
    return done(systemId, changed ? "Remediation action saved." : "No changes to save.");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function deleteRemediationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = systemIdOf(fd);
    if (!rm.deleteRemediation(ws.db, systemId, Number(str(fd, "id")))) throw new Error("Unknown remediation action; it may already have been removed.");
    return done(systemId, "Remediation action removed (the audit trail keeps it).");
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
