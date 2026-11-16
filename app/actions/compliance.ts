"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { workspaceFromForm, wsHref } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { NA_SUFFIX, QUESTIONS } from "@/lib/assessment/classification";
import { errorMessage, str, type ActionResult } from "./util";

/**
 * Every action resolves its database from the form's hidden `ws` field (the
 * workspace the page was rendered for), never from the active-matter cookie.
 */

export async function createOrganizationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const org = c.createOrganization(ws.db, { name: str(fd, "name"), description: str(fd, "description"), jurisdiction: str(fd, "jurisdiction"), sector: str(fd, "sector"), orgType: str(fd, "orgType") as never });
    revalidatePath("/compliance");
    return { ok: true, message: `Organisation created (${c.ORG_TYPE_LABELS[org.orgType as c.OrgType]}).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateOrganizationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const changed = c.updateOrganization(ws.db, Number(str(fd, "id")), { name: str(fd, "name"), description: str(fd, "description"), jurisdiction: str(fd, "jurisdiction"), sector: str(fd, "sector"), orgType: str(fd, "orgType") as never });
    revalidatePath("/compliance", "layout");
    return { ok: true, message: changed ? "Organisation saved." : "No changes to save." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

const SYSTEM_FIELDS = [
  "organizationId", "name", "businessPurpose", "jurisdiction", "modelType", "provider", "intendedUsers", "dataCategories", "deploymentContext", "decisionRole",
  "humanOversight", "lifecycleStage", "responsibleOwner", "documentation", "euNexus", "euNexusBasis", "autonomyLevel", "toolsAndActions", "reversibility",
  "approvalGates", "killSwitch", "subProcessors", "dataRetention",
] as const;

export async function createSystemAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string;
  try {
    const ws = workspaceFromForm(fd);
    const input = Object.fromEntries(SYSTEM_FIELDS.map((f) => [f, str(fd, f)]));
    target = wsHref(`/compliance/systems/${c.createSystem(ws.db, input as never).id}`, ws.key);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/compliance");
  redirect(target);
}

export async function updateSystemAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const id = Number(str(fd, "id"));
    const input = Object.fromEntries(SYSTEM_FIELDS.map((f) => [f, str(fd, f)]));
    const changed = c.updateSystem(ws.db, id, input as never);
    revalidatePath(`/compliance/systems/${id}`);
    return { ok: true, message: changed ? "Inventory record saved." : "No changes to save." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addComponentAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    c.addComponent(ws.db, systemId, { name: str(fd, "name"), kind: str(fd, "kind") as never, supplier: str(fd, "supplier"), modelVersion: str(fd, "modelVersion"), description: str(fd, "description") });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Component added." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function deleteComponentAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    if (!c.deleteComponent(ws.db, systemId, Number(str(fd, "id")))) throw new Error("Unknown component; it may already have been removed.");
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Component removed." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addDependencyAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    c.addDependency(ws.db, systemId, Number(str(fd, "dependsOnSystemId")), str(fd, "nature"));
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Dependency recorded." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function deleteDependencyAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    if (!c.deleteDependency(ws.db, systemId, Number(str(fd, "id")))) throw new Error("Unknown dependency; it may already have been removed.");
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Dependency removed." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function saveClassificationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string;
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    if (!c.getSystem(ws.db, systemId)) throw new Error("Choose a registered system.");
    const answers: Record<string, string> = {};
    for (const q of QUESTIONS) {
      answers[q.id] = str(fd, q.id) || "unknown";
      const reason = str(fd, `${q.id}${NA_SUFFIX}`).trim().slice(0, 2000);
      if (answers[q.id] === "na" && reason) answers[`${q.id}${NA_SUFFIX}`] = reason;
    }
    c.saveClassification(ws.db, systemId, answers, str(fd, "analystNotes").slice(0, 10000));
    target = wsHref(`/compliance/systems/${systemId}?tab=classification`, ws.key);
    revalidatePath(`/compliance/systems/${systemId}`);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  redirect(target);
}

export async function saveImpactAssessmentAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    if (!c.getSystem(ws.db, systemId)) throw new Error("Unknown system.");
    const input: Record<string, string> = {};
    for (const [f] of c.IA_FIELDS) input[f] = str(fd, f).slice(0, 20000);
    c.saveImpactAssessment(ws.db, systemId, { ...input, reviewStatus: str(fd, "reviewStatus") || "draft", reviewer: str(fd, "reviewer").slice(0, 200) });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `Impact assessment saved at ${new Date().toLocaleTimeString()}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

const OBLIGATION_FIELDS = ["sourceId", "provision", "obligation", "actor", "applicabilityRationale", "requiredControls", "evidence", "controlOwner", "implementationStatus", "deadline", "verificationStatus", "openQuestion"] as const;
const CONTROL_FIELDS = ["obligationId", "description", "purpose", "owner", "testingMethod", "evidence", "reviewDate", "status"] as const;
const fields = (fd: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, str(fd, k)]));

export async function addObligationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    // In a matter, a source picked from the study library is copied into the matter file.
    const row = c.addObligation(ws.db, systemId, fields(fd, OBLIGATION_FIELDS) as never, { library: getDb() });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `Obligation added (basis recorded as ${row.verificationStatus}).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Saves every field of an obligation; the verification cap is applied again. */
export async function updateObligationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    const { row, changed } = c.updateObligation(ws.db, systemId, Number(str(fd, "id")), fields(fd, OBLIGATION_FIELDS) as never, { library: getDb() });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `${changed ? "Obligation saved" : "No changes to save"} (basis recorded as ${row.verificationStatus}).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateObligationStatusAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    const status = str(fd, "implementationStatus");
    if (!(c.IMPLEMENTATION_STATUSES as readonly string[]).includes(status)) throw new Error("Invalid implementation status.");
    const ob = c.getObligation(ws.db, systemId, Number(str(fd, "id")));
    if (!ob) throw new Error("Unknown obligation.");
    const changed = c.updateObligationStatus(ws.db, ob.id, status);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: changed ? `Status set to ${status}.` : `Status was already ${status}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addControlAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    c.addControl(ws.db, systemId, fields(fd, CONTROL_FIELDS) as never);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Control added." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Saves every field of a control: description, related obligation, purpose, owner, testing, evidence, review date and status. */
export async function updateControlAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    if (!["design", "implemented", "tested", "ineffective"].includes(str(fd, "status"))) throw new Error("Invalid status.");
    const changed = c.updateControl(ws.db, systemId, Number(str(fd, "id")), fields(fd, CONTROL_FIELDS) as never);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: changed ? "Control updated." : "No changes to save." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

const softEntity = (fd: FormData): c.SoftDeleteEntity => {
  const v = str(fd, "entity");
  if (!(c.SOFT_DELETE_ENTITIES as readonly string[]).includes(v)) throw new Error("Unknown kind of record.");
  return v as c.SoftDeleteEntity;
};

/**
 * Soft-deletes an organisation, system, obligation or control (form fields:
 * ws, entity, id, reason). Deleting a system from its own page redirects to
 * the Compliance Lab, where the Deleted records panel lists it.
 */
export async function deleteRecordAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let target: string | null = null;
  let message: string;
  try {
    const ws = workspaceFromForm(fd);
    const entity = softEntity(fd);
    const id = Number(str(fd, "id"));
    const hiddenSystems = entity === "organization" ? c.listSystems(ws.db, id).length : 0;
    c.softDeleteRecord(ws.db, entity, id, str(fd, "reason"));
    revalidatePath("/compliance", "layout");
    message = `${c.SOFT_DELETE_LABELS[entity]} deleted${hiddenSystems ? `; its ${hiddenSystems} system(s) are hidden with it` : ""}. Restore it from Deleted records on the Compliance Lab page.`;
    if (entity === "system") target = wsHref("/compliance", ws.key);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  if (target) redirect(target);
  return { ok: true, message };
}

export async function restoreRecordAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const entity = softEntity(fd);
    const id = Number(str(fd, "id"));
    c.restoreRecord(ws.db, entity, id);
    revalidatePath("/compliance", "layout");
    const hidden = !c.isRecordVisible(ws.db, entity, id);
    return { ok: true, message: `${c.SOFT_DELETE_LABELS[entity]} restored${hidden ? ", but it stays hidden until its organisation or system is restored too" : ""}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function importPluginInventoryAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a YAML file.");
    if (file.size > 500_000) throw new Error("File exceeds the 500 KB limit.");
    if (!/\.ya?ml$/i.test(file.name)) throw new Error("Only .yaml / .yml files are accepted.");
    const r = c.importPluginInventory(ws.db, await file.text(), Number(str(fd, "organizationId")), file.name.replace(/[^\w.-]/g, "_"));
    revalidatePath("/compliance");
    return {
      ok: true,
      message: `Imported ${r.created.length} system(s) into ${ws.kind === "matter" ? `matter "${ws.key}"` : "the study workspace"} with provenance${r.skipped.length ? `; skipped ${r.skipped.length} already imported (${r.skipped.join(", ")})` : ""}. Review each record; no classification was imported.`,
    };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
