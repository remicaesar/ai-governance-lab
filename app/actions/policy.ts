"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import * as p from "@/lib/services/policy";
import { errorMessage, str, type ActionResult } from "./util";

export async function addDevelopmentAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    p.addDevelopment(getDb(), {
      jurisdiction: str(fd, "jurisdiction"),
      title: str(fd, "title"),
      eventType: str(fd, "eventType") as never,
      eventDate: str(fd, "eventDate"),
      instrumentStatus: str(fd, "instrumentStatus"),
      summary: str(fd, "summary"),
      sourceId: str(fd, "sourceId"),
      url: str(fd, "url"),
      stakeholders: str(fd, "stakeholders"),
      impactNotes: str(fd, "impactNotes"),
    });
    revalidatePath("/policy");
    revalidatePath("/policy/timeline");
    return { ok: true, message: "Development recorded as UNVERIFIED (manual entry)." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function addComparisonAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    p.addComparisonEntry(getDb(), {
      jurisdiction: str(fd, "jurisdiction"),
      dimension: str(fd, "dimension") as never,
      summary: str(fd, "summary"),
      nature: str(fd, "nature") as never,
      sourceIds: fd.getAll("sourceIds").filter((v): v is string => typeof v === "string" && v !== ""),
    });
    revalidatePath("/policy/matrix");
    return { ok: true, message: "Comparison entry added as UNVERIFIED." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
