"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import * as r from "@/lib/services/research";
import { errorMessage, str, type ActionResult } from "./util";

export async function createProjectAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let id: number;
  try {
    id = r.createProject(getDb(), { title: str(fd, "title").slice(0, 300), theme: str(fd, "theme").slice(0, 300) }).id;
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/research");
  redirect(`/research/${id}`);
}

const FIELDS = ["question", "scope", "hypotheses", "literatureReview", "argument", "methodology", "outline", "finalOutput"] as const;

export async function updateProjectAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "id"));
    const input: Record<string, string> = {};
    for (const f of FIELDS) if (fd.has(f)) input[f] = str(fd, f).slice(0, 100000);
    if (fd.has("stage")) input.stage = str(fd, "stage");
    r.updateProject(getDb(), id, input);
    revalidatePath(`/research/${id}`);
    return { ok: true, message: `Saved at ${new Date().toLocaleTimeString()}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function linkSourceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    r.linkSource(getDb(), id, str(fd, "sourceId"), str(fd, "role") || "primary", str(fd, "note").slice(0, 2000));
    revalidatePath(`/research/${id}`);
    return { ok: true, message: "Source linked." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function setSourceReviewAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    if (!r.setSourceReviewStatus(getDb(), id, str(fd, "sourceId"), str(fd, "reviewStatus"))) throw new Error("That source is not linked to this project.");
    revalidatePath(`/research/${id}`);
    return { ok: true, message: "Reading status saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addNoteAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    r.addNote(getDb(), id, str(fd, "body").slice(0, 20000));
    revalidatePath(`/research/${id}`);
    return { ok: true, message: "Note added." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function toggleMilestoneAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    const done = str(fd, "done") === "1";
    if (!r.toggleMilestone(getDb(), Number(str(fd, "milestoneId")), done)) throw new Error("Unknown milestone.");
    revalidatePath(`/research/${id}`);
    return { ok: true, message: done ? "Milestone done." : "Milestone reopened." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addMilestoneAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    r.addMilestone(getDb(), id, str(fd, "title").slice(0, 300), str(fd, "dueDate") || null);
    revalidatePath(`/research/${id}`);
    return { ok: true, message: "Milestone added." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function saveDraftAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    const v = r.saveDraft(getDb(), id, str(fd, "body").slice(0, 500000));
    revalidatePath(`/research/${id}`);
    return { ok: true, message: `Saved as draft v${v}.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addFeedbackAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const id = Number(str(fd, "projectId"));
    const dv = str(fd, "draftVersion");
    r.addFeedback(getDb(), id, str(fd, "reviewer").slice(0, 200), str(fd, "body").slice(0, 20000), dv ? Number(dv) : null);
    revalidatePath(`/research/${id}`);
    return { ok: true, message: "Feedback recorded." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
