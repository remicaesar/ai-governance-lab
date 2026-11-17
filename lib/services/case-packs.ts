/**
 * Seeds the case packs (lib/content/cases.ts) into the study database.
 *
 * Idempotent by the organisation's `exampleKey` (the pack id), and revisioned
 * like the reference data: every pack has a `rev`, every record the `sinceRev`
 * that introduced it, and the study database stores, per pack, the revision
 * applied and the row id each record key was seeded as (meta key
 * `case_pack:<id>`). On start:
 *
 * - a pack whose organisation is absent is seeded in full;
 * - a pack whose stored revision is older than the pack's gets the records
 *   introduced since, linked to the records already seeded (by key) and
 *   recorded in the audit trail with the actor "case pack <id> rev <n>";
 * - records already seeded are never changed or re-created. Unlike library
 *   sources, case records are exercise material the learner is meant to edit,
 *   delete and complete, so a newer revision adds to them and never overwrites
 *   them; a record the learner deleted stays deleted.
 *
 * A pack seeded before revisions were tracked (the original Quillmere case)
 * counts as revision 1: its records are matched to the existing rows by name,
 * provision or description so later records can link to them.
 *
 * Obligations go through the verification cap: VERIFIED only where the cited
 * provision is VERIFIED in this database's library, otherwise UNVERIFIED.
 * Matter files are never seeded.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { listCases, type CasePack, type CaseStudy } from "@/lib/content/cases";
import { provisionBasis } from "@/lib/services/provisions";

type State = { rev: number; ids: Record<string, number> };
export type CasePackResult = { id: string; action: "seeded" | "updated" | "unchanged"; added: number };

const metaKey = (id: string) => `case_pack:${id}`;

/** A copy of `obj` without `keys` (the pack-only fields that are not columns). */
function omit<T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Omit<T, K> {
  const out = { ...obj };
  for (const k of keys) delete out[k];
  return out;
}

export function casePackState(db: DB, id: string): State | null {
  const row = db.select().from(s.meta).where(eq(s.meta.key, metaKey(id))).get();
  if (!row) return null;
  const v = JSON.parse(row.value) as Partial<State>;
  return { rev: Number(v.rev) || 0, ids: v.ids ?? {} };
}

function saveState(db: DB, id: string, state: State) {
  const value = JSON.stringify(state);
  db.insert(s.meta).values({ key: metaKey(id), value }).onConflictDoUpdate({ target: s.meta.key, set: { value } }).run();
}

function findOrg(db: DB, exampleKey: string) {
  return db.select().from(s.organizations).where(eq(s.organizations.exampleKey, exampleKey)).get() ?? null;
}

/** Seeds every case pack; runs in the caller's transaction. */
export function seedCasePacks(db: DB, cases: CaseStudy[] = listCases()): CasePackResult[] {
  return cases.map((c) => seedCasePack(db, c.id, c.pack));
}

export function seedCasePack(db: DB, id: string, pack: CasePack): CasePackResult {
  const org = findOrg(db, id);
  let state = casePackState(db, id);
  if (!org) {
    // Seeded once and its organisation since removed from the database: respect that.
    if (state) return { id, action: "unchanged", added: 0 };
    const orgId = db
      .insert(s.organizations)
      .values({ ...pack.organization, orgType: "fictional", exampleKey: id })
      .returning({ id: s.organizations.id })
      .get().id;
    state = { rev: pack.rev, ids: {} };
    const added = insertRecords(db, id, pack, orgId, state, () => true, null);
    saveState(db, id, state);
    return { id, action: "seeded", added };
  }
  if (!state) state = { rev: 1, ids: matchLegacyRecords(db, pack, org.id) };
  if (state.rev >= pack.rev) {
    saveState(db, id, state);
    return { id, action: "unchanged", added: 0 };
  }
  const from = state.rev;
  state.rev = pack.rev;
  const added = insertRecords(db, id, pack, org.id, state, (r) => r.sinceRev > from, `case pack ${id} rev ${pack.rev}`);
  saveState(db, id, state);
  return { id, action: "updated", added };
}

/** Inserts the selected records not seeded yet, records their ids in `state`, and returns how many rows were added. */
function insertRecords(db: DB, id: string, pack: CasePack, orgId: number, state: State, want: (r: { sinceRev: number }) => boolean, auditActor: string | null): number {
  let added = 0;
  const provenance = `data/case-studies/${id}/case.json`;
  const take = (prefix: string, r: { key: string; sinceRev: number }) => want(r) && state.ids[`${prefix}:${r.key}`] === undefined;
  const audit = (entity: string, entityId: number, after: object) => {
    if (auditActor) db.insert(s.auditLog).values({ entity, entityId, action: "create", before: null, after: after as Record<string, unknown>, actor: auditActor }).run();
  };
  const idOf = (prefix: string, key: string | undefined) => (key === undefined ? undefined : state.ids[`${prefix}:${key}`]);
  const firstSystem = pack.systems[0].key;
  const exists = (table: typeof s.controls | typeof s.aiSystems | typeof s.obligations, rowId: number | undefined) =>
    rowId !== undefined && db.select({ id: table.id }).from(table).where(eq(table.id, rowId)).get() !== undefined;

  for (const sys of pack.systems) {
    if (!take("system", sys)) continue;
    const { key, components, impactAssessment } = sys;
    const fields = omit(sys, ["key", "sinceRev", "components", "impactAssessment"]);
    const row = db.insert(s.aiSystems).values({ ...fields, organizationId: orgId, origin: "seed", provenance }).returning().get();
    state.ids[`system:${key}`] = row.id;
    audit("system", row.id, row);
    added++;
    for (const comp of components) {
      const c = db.insert(s.systemComponents).values({ ...comp, systemId: row.id }).returning().get();
      audit("component", c.id, c);
    }
    if (impactAssessment) {
      const ia = db
        .insert(s.impactAssessments)
        .values({ ...impactAssessment, systemId: row.id, origin: "seed", provenance: "Partially pre-filled exercise; complete the remaining fields yourself." })
        .returning()
        .get();
      audit("impact_assessment", ia.id, ia);
    }
  }

  for (const o of pack.obligations) {
    if (!take("obligation", o)) continue;
    const systemId = o.scope === "organization" ? null : idOf("system", o.system ?? firstSystem);
    if (systemId === undefined || (systemId !== null && !exists(s.aiSystems, systemId))) continue;
    if (!db.select({ id: s.sources.id }).from(s.sources).where(eq(s.sources.id, o.sourceId)).get()) throw new Error(`Case ${id}: obligation ${o.key} references unknown source ${o.sourceId}`);
    // The verification cap, as for obligations recorded in the app.
    const verificationStatus = o.verificationStatus === "VERIFIED" && provisionBasis(db, o.sourceId, o.provision).status !== "VERIFIED" ? "UNVERIFIED" : o.verificationStatus;
    const { key, deadline, deadlineKey } = o;
    const fields = omit(o, ["key", "sinceRev", "scope", "system", "deadline", "deadlineKey"]);
    const row = db
      .insert(s.obligations)
      .values({ ...fields, verificationStatus, organizationId: orgId, systemId, deadline: deadline || null, deadlineKey: deadlineKey ?? null })
      .returning()
      .get();
    state.ids[`obligation:${key}`] = row.id;
    audit("obligation", row.id, row);
    added++;
  }

  for (const c of pack.controls) {
    if (!take("control", c)) continue;
    const systemId = c.scope === "organization" ? null : idOf("system", c.system ?? firstSystem);
    if (systemId === undefined || (systemId !== null && !exists(s.aiSystems, systemId))) continue;
    const { key, obligationKeys, reviewDate } = c;
    const fields = omit(c, ["key", "sinceRev", "scope", "system", "obligationKeys", "reviewDate"]);
    const row = db
      .insert(s.controls)
      .values({ ...fields, organizationId: orgId, systemId, reviewDate: reviewDate || null })
      .returning()
      .get();
    state.ids[`control:${key}`] = row.id;
    const obligationIds = obligationKeys.map((k) => idOf("obligation", k)).filter((x) => exists(s.obligations, x)) as number[];
    for (const obligationId of obligationIds) db.insert(s.controlObligations).values({ controlId: row.id, obligationId }).run();
    audit("control", row.id, { ...row, obligationIds });
    added++;
  }

  const controlIds = (keys: string[]) => keys.map((k) => idOf("control", k)).filter((x) => exists(s.controls, x)) as number[];

  for (const r of pack.risks) {
    if (!take("risk", r)) continue;
    const systemId = idOf("system", r.system);
    if (systemId === undefined) continue;
    const ia = db.select({ id: s.impactAssessments.id }).from(s.impactAssessments).where(eq(s.impactAssessments.systemId, systemId)).get();
    if (!ia) continue;
    const { key, controlKeys } = r;
    const fields = omit(r, ["key", "sinceRev", "system", "controlKeys"]);
    const row = db.insert(s.iaRisks).values({ ...fields, impactAssessmentId: ia.id, origin: "seed" }).returning().get();
    state.ids[`risk:${key}`] = row.id;
    const linked = controlIds(controlKeys);
    for (const controlId of linked) db.insert(s.iaRiskControls).values({ riskId: row.id, controlId }).run();
    audit("risk", row.id, { ...row, systemId, controlIds: linked });
    added++;
  }

  for (const e of pack.evidence) {
    if (!take("evidence", e)) continue;
    const systemId = idOf("system", e.system);
    if (systemId === undefined || !exists(s.aiSystems, systemId)) continue;
    const { key, controlKeys, externalRef, evidenceDate } = e;
    const fields = omit(e, ["key", "sinceRev", "system", "controlKeys", "externalRef", "evidenceDate"]);
    const row = db
      .insert(s.evidenceItems)
      .values({ ...fields, systemId, locationType: "external", location: externalRef, evidenceDate: evidenceDate || null })
      .returning()
      .get();
    state.ids[`evidence:${key}`] = row.id;
    const linked = controlIds(controlKeys);
    for (const controlId of linked) db.insert(s.evidenceControls).values({ evidenceId: row.id, controlId }).run();
    audit("evidence", row.id, { ...row, controlIds: linked });
    added++;
  }
  return added;
}

/**
 * For a pack seeded before revisions were tracked: the ids of its revision-1
 * records still recognisable in the database (deleted ones included).
 */
function matchLegacyRecords(db: DB, pack: CasePack, orgId: number): Record<string, number> {
  const ids: Record<string, number> = {};
  const systems = db.select().from(s.aiSystems).where(eq(s.aiSystems.organizationId, orgId)).orderBy(s.aiSystems.id).all();
  for (const sys of pack.systems.filter((x) => x.sinceRev === 1)) {
    const row = systems.find((r) => r.name === sys.name);
    if (row) ids[`system:${sys.key}`] = row.id;
  }
  const firstSystem = pack.systems[0].key;
  for (const o of pack.obligations.filter((x) => x.sinceRev === 1)) {
    const systemId = o.scope === "organization" ? null : ids[`system:${o.system ?? firstSystem}`];
    if (systemId === undefined) continue;
    const row = db
      .select({ id: s.obligations.id })
      .from(s.obligations)
      .where(and(eq(s.obligations.organizationId, orgId), eq(s.obligations.provision, o.provision), systemId === null ? isNull(s.obligations.systemId) : eq(s.obligations.systemId, systemId)))
      .orderBy(s.obligations.id)
      .get();
    if (row) ids[`obligation:${o.key}`] = row.id;
  }
  for (const c of pack.controls.filter((x) => x.sinceRev === 1)) {
    const systemId = c.scope === "organization" ? null : ids[`system:${c.system ?? firstSystem}`];
    if (systemId === undefined) continue;
    const row = db
      .select({ id: s.controls.id })
      .from(s.controls)
      .where(and(eq(s.controls.organizationId, orgId), eq(s.controls.description, c.description), systemId === null ? isNull(s.controls.systemId) : eq(s.controls.systemId, systemId)))
      .orderBy(s.controls.id)
      .get();
    if (row) ids[`control:${c.key}`] = row.id;
  }
  return ids;
}

/** The seeded row id of a pack record, for links from the case page (undefined when it was not seeded here). */
export function casePackRecordId(db: DB, caseId: string, kind: "system" | "obligation" | "control" | "risk" | "evidence", key: string): number | undefined {
  return casePackState(db, caseId)?.ids[`${kind}:${key}`];
}

/**
 * The live records a case's pages link to: its organisation and, by pack key,
 * the systems seeded for it that still exist (deleted ones are left out).
 */
export function caseRecords(db: DB, caseId: string): { organizationId: number | null; systems: Map<string, { id: number; name: string }> } {
  const org = db.select().from(s.organizations).where(and(eq(s.organizations.exampleKey, caseId), isNull(s.organizations.deletedAt))).get();
  const systems = new Map<string, { id: number; name: string }>();
  if (!org) return { organizationId: null, systems };
  const ids = casePackState(db, caseId)?.ids ?? {};
  for (const [k, id] of Object.entries(ids)) {
    if (!k.startsWith("system:")) continue;
    const row = db.select().from(s.aiSystems).where(and(eq(s.aiSystems.id, id), eq(s.aiSystems.organizationId, org.id), isNull(s.aiSystems.deletedAt))).get();
    if (row) systems.set(k.slice("system:".length), { id: row.id, name: row.name });
  }
  return { organizationId: org.id, systems };
}
