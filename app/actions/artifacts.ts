"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import * as a from "@/lib/services/artifacts";
import { errorMessage, str, type ActionResult } from "./util";

export async function createSpecAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    a.createSpec(getDb(), {
      title: str(fd, "title").slice(0, 200),
      toolKey: str(fd, "toolKey").slice(0, 100),
      description: str(fd, "description").slice(0, 10000),
      dataExportKey: str(fd, "dataExportKey") || null,
      containsPersonalData: str(fd, "containsPersonalData") === "1",
    });
    revalidatePath("/artifacts");
    return { ok: true, message: "Specification stored." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function recordPublicationAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    a.recordPublication(getDb(), Number(str(fd, "id")), str(fd, "url"));
    revalidatePath("/artifacts");
    return { ok: true, message: "Publication URL recorded." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addArticleNoteAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    a.addArticleNote(getDb(), str(fd, "articleRef"), str(fd, "body").slice(0, 20000));
    revalidatePath("/tools/ai-act-explorer");
    return { ok: true, message: "Note saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
