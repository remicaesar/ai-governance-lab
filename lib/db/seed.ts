/**
 * Reference-data seed for the study database. Inserts missing records and
 * applies newer revisions of reference records nobody edited locally; a
 * locally edited record is never overwritten (the newer version is offered
 * for review instead). See lib/services/reference-data.ts. Seeds no learning
 * progress, no quiz attempts and no written work: progress is only ever
 * created by the user's own actions.
 */
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import type { DB } from "./open";
import fintechCase from "@/data/case-studies/fintech-credit-scoring/case.json";
import sourceChecksFile from "@/data/seed/source-checks.json";
import { applyReferenceSeed, loadReferenceSeed, type ReferenceSeed } from "@/lib/services/reference-data";
import { importSourceChecks } from "@/lib/services/source-checks";

type Db = BetterSQLite3Database<typeof schema>;

/**
 * `checks` is data/seed/source-checks.json: the newest check of each reference
 * source from the agent runs, imported when newer than this database's own
 * checks (never over them).
 */
export function seedReferenceData(db: Db, seed: ReferenceSeed = loadReferenceSeed(), checks: unknown = sourceChecksFile): void {
  const sourceIds = new Set(seed.sources.map((s) => s.id));
  db.transaction((tx) => {
    applyReferenceSeed(tx as unknown as DB, seed);
    seedFintechCase(tx as unknown as Db, sourceIds);
    importSourceChecks(tx as unknown as DB, checks);
  });
}

function seedFintechCase(db: Db, sourceIds: Set<string>): void {
  const existing = db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.exampleKey, fintechCase.exampleKey))
    .get();
  if (existing) return;

  const org = db
    .insert(schema.organizations)
    .values({ ...fintechCase.organization, orgType: "fictional", exampleKey: fintechCase.exampleKey })
    .returning({ id: schema.organizations.id })
    .get();

  const system = db
    .insert(schema.aiSystems)
    .values({
      ...fintechCase.system,
      organizationId: org.id,
      origin: "seed",
      provenance: "data/case-studies/fintech-credit-scoring/case.json",
    })
    .returning({ id: schema.aiSystems.id })
    .get();

  db.insert(schema.impactAssessments)
    .values({
      systemId: system.id,
      ...fintechCase.impactAssessment,
      origin: "seed",
      provenance: "Partially pre-filled exercise; complete the remaining fields yourself.",
    })
    .run();

  // An obligation with "scope": "organization" is recorded once for the organisation and applies to all its systems.
  const obligationIds = new Map<string, number>();
  for (const o of fintechCase.obligations) {
    if (!sourceIds.has(o.sourceId)) throw new Error(`obligation ${o.key} references unknown source ${o.sourceId}`);
    const { key, deadline, scope, ...rest } = o as typeof o & { scope?: string };
    const row = db
      .insert(schema.obligations)
      .values({ ...rest, organizationId: org.id, systemId: scope === "organization" ? null : system.id, deadline: deadline || null })
      .returning({ id: schema.obligations.id })
      .get();
    obligationIds.set(key, row.id);
  }

  for (const c of fintechCase.controls) {
    const { obligationKeys, ...rest } = c;
    const control = db
      .insert(schema.controls)
      .values({ ...rest, organizationId: org.id, systemId: system.id })
      .returning({ id: schema.controls.id })
      .get();
    for (const k of obligationKeys) {
      const obligationId = obligationIds.get(k);
      if (obligationId === undefined) throw new Error(`control "${c.description}" references unknown obligation ${k}`);
      db.insert(schema.controlObligations).values({ controlId: control.id, obligationId }).run();
    }
  }
}
