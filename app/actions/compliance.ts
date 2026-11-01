"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import * as c from "@/lib/services/compliance";
import { QUESTIONS } from "@/lib/assessment/classification";
import { errorMessage, str, type ActionResult } from "./util";

export async function createOrganizationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    c.createOrganization(getDb(), { name: str(fd, "name").slice(0, 200), description: str(fd, "description").slice(0, 4000), jurisdiction: str(fd, "jurisdiction").slice(0, 100) || "EU", sector: str(fd, "sector").slice(0, 200) });
    revalidatePath("/compliance");
    return { ok: true, message: "Organisation created." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

const SYSTEM_FIELDS = ["organizationId", "name", "businessPurpose", "jurisdiction", "modelType", "provider", "intendedUsers", "dataCategories", "deploymentContext", "decisionRole", "humanOversight", "lifecycleStage", "responsibleOwner", "documentation"] as const;

export async function createSystemAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let id: number;
  try {
    const input = Object.fromEntries(SYSTEM_FIELDS.map((f) => [f, str(fd, f)]));
    id = c.createSystem(getDb(), input as never).id;
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/compliance");
  redirect(`/compliance/systems/${id}`);
}

export async function updateSystemAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "id"));
    const input = Object.fromEntries(SYSTEM_FIELDS.map((f) => [f, str(fd, f)]));
    c.updateSystem(getDb(), id, input as never);
    revalidatePath(`/compliance/systems/${id}`);
    return { ok: true, message: "Inventory record saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function saveClassificationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let systemId: number;
  try {
    systemId = Number(str(fd, "systemId"));
    if (!c.getSystem(getDb(), systemId)) throw new Error("Choose a registered system.");
    const answers: Record<string, string> = {};
    for (const q of QUESTIONS) answers[q.id] = str(fd, q.id) || "unknown";
    c.saveClassification(getDb(), systemId, answers, str(fd, "analystNotes").slice(0, 10000));
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath(`/compliance/systems/${systemId}`);
  redirect(`/compliance/systems/${systemId}?tab=classification`);
}

export async function saveImpactAssessmentAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const systemId = Number(str(fd, "systemId"));
    const input: Record<string, string> = {};
    for (const [f] of c.IA_FIELDS) input[f] = str(fd, f).slice(0, 20000);
    c.saveImpactAssessment(getDb(), systemId, { ...input, reviewStatus: str(fd, "reviewStatus") || "draft", reviewer: str(fd, "reviewer").slice(0, 200) });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `Impact assessment saved at ${new Date().toLocaleTimeString()}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addObligationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const systemId = Number(str(fd, "systemId"));
    const keys = ["sourceId", "provision", "obligation", "actor", "applicabilityRationale", "requiredControls", "evidence", "controlOwner", "implementationStatus", "deadline", "verificationStatus", "openQuestion"];
    const row = c.addObligation(getDb(), systemId, Object.fromEntries(keys.map((k) => [k, str(fd, k)])) as never);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: `Obligation added (basis recorded as ${row.verificationStatus}).` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateObligationStatusAction(fd: FormData) {
  const systemId = Number(str(fd, "systemId"));
  const status = str(fd, "implementationStatus");
  if (!["not_started", "in_progress", "implemented", "not_applicable", "unclear"].includes(status)) return;
  c.updateObligationStatus(getDb(), Number(str(fd, "id")), status);
  revalidatePath(`/compliance/systems/${systemId}`);
}

export async function addControlAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const systemId = Number(str(fd, "systemId"));
    const keys = ["obligationId", "description", "purpose", "owner", "testingMethod", "evidence", "reviewDate", "status"];
    c.addControl(getDb(), systemId, Object.fromEntries(keys.map((k) => [k, str(fd, k)])) as never);
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Control added." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateControlAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const systemId = Number(str(fd, "systemId"));
    const status = str(fd, "status");
    if (!["design", "implemented", "tested", "ineffective"].includes(status)) throw new Error("Invalid status.");
    c.updateControl(getDb(), Number(str(fd, "id")), { status, evidence: str(fd, "evidence").slice(0, 4000), testingMethod: str(fd, "testingMethod").slice(0, 2000) });
    revalidatePath(`/compliance/systems/${systemId}`);
    return { ok: true, message: "Control updated." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function importPluginInventoryAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a YAML file.");
    if (file.size > 500_000) throw new Error("File exceeds the 500 KB limit.");
    if (!/\.ya?ml$/i.test(file.name)) throw new Error("Only .yaml / .yml files are accepted.");
    const r = c.importPluginInventory(getDb(), await file.text(), Number(str(fd, "organizationId")), file.name.replace(/[^\w.-]/g, "_"));
    revalidatePath("/compliance");
    return { ok: true, message: `Imported ${r.created.length} system(s) with provenance${r.skipped.length ? `; skipped ${r.skipped.length} already imported (${r.skipped.join(", ")})` : ""}. Review each record; no classification was imported.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
