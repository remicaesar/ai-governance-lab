/**
 * TIDE 3: what a decision on a pull-request change can link to (docs/TIDE.md,
 * "Linking a control or evidence item"). Controls and evidence items belong to
 * an organisation and a system, which live in the study workspace or a client
 * matter, never in TIDE's file; so a decision refers to one by workspace key,
 * kind and id, and this module reads it from that workspace's own `db`, read
 * only. A soft-deleted control, or an evidence item whose system is
 * soft-deleted, is not a link target.
 */
import { and, asc, eq, isNull } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import type { LinkKind } from "@/lib/services/tide-tracking";

export type LinkTarget = { kind: LinkKind; id: number; label: string; /** The record's page, without the workspace parameter. */ path: string };

/** The most targets of each kind listed for one workspace. */
export const LINK_TARGETS_PER_KIND = 200;

const cut = (x: string, n = 120) => (x.length > n ? `${x.slice(0, n - 1)}…` : x);

function controls(db: DB, id?: number): LinkTarget[] {
  const where = id === undefined ? isNull(s.controls.deletedAt) : and(isNull(s.controls.deletedAt), eq(s.controls.id, id));
  return db
    .select({ id: s.controls.id, description: s.controls.description, organizationId: s.controls.organizationId, systemId: s.controls.systemId, system: s.aiSystems.name })
    .from(s.controls)
    .leftJoin(s.aiSystems, eq(s.aiSystems.id, s.controls.systemId))
    .where(where)
    .orderBy(asc(s.controls.id))
    .limit(LINK_TARGETS_PER_KIND)
    .all()
    .map((c) => ({
      kind: "control" as const,
      id: c.id,
      label: `Control #${c.id}: ${cut(c.description)}${c.system ? ` (${cut(c.system, 60)})` : " (organisation-level)"}`,
      path: c.systemId !== null ? `/compliance/systems/${c.systemId}` : `/compliance/orgs/${c.organizationId}`,
    }));
}

function evidence(db: DB, id?: number): LinkTarget[] {
  const where = id === undefined ? isNull(s.aiSystems.deletedAt) : and(isNull(s.aiSystems.deletedAt), eq(s.evidenceItems.id, id));
  return db
    .select({ id: s.evidenceItems.id, title: s.evidenceItems.title, systemId: s.evidenceItems.systemId, system: s.aiSystems.name })
    .from(s.evidenceItems)
    .innerJoin(s.aiSystems, eq(s.aiSystems.id, s.evidenceItems.systemId))
    .where(where)
    .orderBy(asc(s.evidenceItems.id))
    .limit(LINK_TARGETS_PER_KIND)
    .all()
    .map((e) => ({ kind: "evidence" as const, id: e.id, label: `Evidence #${e.id}: ${cut(e.title)} (${cut(e.system, 60)})`, path: `/compliance/systems/${e.systemId}` }));
}

/** The live controls and evidence items of one workspace, up to LINK_TARGETS_PER_KIND of each. */
export function linkTargets(db: DB): LinkTarget[] {
  return [...controls(db), ...evidence(db)];
}

/** One live control or evidence item of a workspace, or null. */
export function findLinkTarget(db: DB, kind: LinkKind, id: number): LinkTarget | null {
  return (kind === "control" ? controls(db, id) : evidence(db, id))[0] ?? null;
}
