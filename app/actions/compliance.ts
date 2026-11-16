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
    c.updateSystem(ws.db, id, input as never);
    revalidatePath(`/compliance/systems/${id}`);
    return { ok: true, message: "Inventory record saved." };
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

export async function addObligationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    const keys = ["sourceId", "provision", "obligation", "actor", "applicabilityRationale", "requiredControls", "evidence", "controlOwner", "implementationStatus", "deadline", "verificationStatus", "openQuestion"];
    // In a matter, a source picked from the study library is copied into the matter file.
    const row = c.addObligation(ws.db, systemId, Object.fromEntries(keys.map((k) => [k, str(fd, k)])) as never, { library: getDb() });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `Obligation added (basis recorded as ${row.verificationStatus}).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateObligationStatusAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    const status = str(fd, "implementationStatus");
    if (!["not_started", "in_progress", "implemented", "not_applicable", "unclear"].includes(status)) throw new Error("Invalid implementation status.");
    const ob = c.listObligations(ws.db, systemId).find((o) => o.id === Number(str(fd, "id")));
    if (!ob) throw new Error("Unknown obligation.");
    c.updateObligationStatus(ws.db, ob.id, status);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `Status set to ${status}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addControlAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    const keys = ["obligationId", "description", "purpose", "owner", "testingMethod", "evidence", "reviewDate", "status"];
    c.addControl(ws.db, systemId, Object.fromEntries(keys.map((k) => [k, str(fd, k)])) as never);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Control added." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateControlAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ws = workspaceFromForm(fd);
    const systemId = Number(str(fd, "systemId"));
    const status = str(fd, "status");
    if (!["design", "implemented", "tested", "ineffective"].includes(status)) throw new Error("Invalid status.");
    const ctl = c.listControls(ws.db, systemId).find((x) => x.id === Number(str(fd, "id")));
    if (!ctl) throw new Error("Unknown control.");
    c.updateControl(ws.db, ctl.id, { status, evidence: str(fd, "evidence").slice(0, 4000), testingMethod: str(fd, "testingMethod").slice(0, 2000) });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Control updated." };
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
