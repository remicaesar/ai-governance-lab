"use server";

import path from "node:path";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { STUDY_KEY, WS_COOKIE, getMatterStore, workspaceByKey } from "@/lib/db/workspace";
import { assertSlug } from "@/lib/services/matters";
import { TIDE_KEY } from "@/lib/services/tide";
import { createMatterFromIntake, type IntakeInput } from "@/lib/services/intake";
import { errorMessage, str, type ActionResult } from "./util";

async function setActive(key: string) {
  (await cookies()).set(WS_COOKIE, key, { path: "/", sameSite: "lax", httpOnly: true });
}

/** Makes a matter (or the study workspace) the active workspace for the Compliance Lab. */
export async function switchWorkspaceAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const key = str(fd, "ws") || STUDY_KEY;
    if (key === TIDE_KEY) throw new Error("TIDE is not a matter; open it from TIDE in the navigation.");
    workspaceByKey(key); // throws for an unknown matter
    await setActive(key);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect("/compliance");
}

const YNU = ["establishedInEu", "euUsers", "usUsers"] as const;
const SYS_FIELDS = ["name", "purpose", "builtBy", "foundationModel", "offeredUnderOwnName", "users", "personalData", "chatbot", "generatesContent", "decisions", "takesActions", "actions", "payments"] as const;

/** Reads the intake form (systems are numbered sys-0-*, sys-1-*, …; rows without a name are ignored). */
function intakeFromForm(fd: FormData): IntakeInput {
  const systems: Record<string, string>[] = [];
  for (let i = 0; i < 20; i++) {
    const name = str(fd, `sys-${i}-name`).trim();
    if (!name) continue;
    systems.push(Object.fromEntries(SYS_FIELDS.map((f) => [f, str(fd, `sys-${i}-${f}`)])));
  }
  return {
    matter: {
      slug: str(fd, "slug"),
      name: str(fd, "matterName"),
      clientName: str(fd, "clientName"),
      description: str(fd, "matterDescription"),
      confidentiality: (str(fd, "confidentiality") || "standard") as "standard" | "heightened",
      pluginMatterSlug: str(fd, "pluginMatterSlug"),
      preparedBy: str(fd, "preparedBy"),
    },
    organization: { name: str(fd, "orgName"), orgType: str(fd, "orgType") as never, jurisdiction: str(fd, "orgJurisdiction"), sector: str(fd, "orgSector"), description: str(fd, "orgDescription") },
    markets: Object.fromEntries(YNU.map((k) => [k, str(fd, k)])) as never,
    systems: systems as never,
  };
}

export async function createMatterAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let slug: string;
  try {
    slug = createMatterFromIntake(getMatterStore(), intakeFromForm(fd)).slug;
    await setActive(slug);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/compliance?ws=${slug}`);
}

export async function setMatterStatusAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const slug = assertSlug(str(fd, "slug"));
    const status = str(fd, "status") === "closed" ? "closed" : "open";
    getMatterStore().setStatus(slug, status);
    revalidatePath("/", "layout");
    return { ok: true, message: status === "closed" ? `Matter "${slug}" closed (read-only).` : `Matter "${slug}" reopened.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function updateMatterAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const slug = assertSlug(str(fd, "slug"));
    getMatterStore().update(slug, {
      name: str(fd, "name"),
      clientName: str(fd, "clientName"),
      description: str(fd, "description"),
      confidentiality: (str(fd, "confidentiality") || "standard") as "standard" | "heightened",
      pluginMatterSlug: str(fd, "pluginMatterSlug"),
      preparedBy: str(fd, "preparedBy"),
    });
    revalidatePath("/", "layout");
    return { ok: true, message: "Matter details saved." };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

/** Writes a consistent copy of one matter file to the data directory's backups/matters/. */
export async function backupMatterAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const slug = assertSlug(str(fd, "slug"));
    const dest = path.join(resolveDataLocation().backupsDir, "matters", `${slug}-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
    await getMatterStore().backup(slug, dest);
    return { ok: true, message: `Backup written: ${displayPath(dest)}` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

export async function deleteMatterAction(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const slug = assertSlug(str(fd, "slug"));
    getMatterStore().delete(slug, str(fd, "confirm").trim());
    const jar = await cookies();
    if (jar.get(WS_COOKIE)?.value === slug) jar.delete(WS_COOKIE);
    revalidatePath("/", "layout");
    return { ok: true, message: `Matter "${slug}" and its files were deleted.` };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}
