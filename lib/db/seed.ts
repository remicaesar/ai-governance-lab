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
import { applyReferenceSeed, loadReferenceSeed, type ReferenceSeed } from "@/lib/services/reference-data";

type Db = BetterSQLite3Database<typeof schema>;

export function seedReferenceData(db: Db, seed: ReferenceSeed = loadReferenceSeed()): void {
  const sourceIds = new Set(seed.sources.map((s) => s.id));
  db.transaction((tx) => {
    applyReferenceSeed(tx as unknown as DB, seed);
    seedFintechCase(tx as unknown as Db, sourceIds);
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

  const obligationIds = new Map<string, number>();
  for (const o of fintechCase.obligations) {
    if (!sourceIds.has(o.sourceId)) throw new Error(`obligation ${o.key} references unknown source ${o.sourceId}`);
    const { key, deadline, ...rest } = o;
    const row = db
      .insert(schema.obligations)
      .values({ ...rest, systemId: system.id, deadline: deadline || null })
      .returning({ id: schema.obligations.id })
      .get();
    obligationIds.set(key, row.id);
  }

  for (const c of fintechCase.controls) {
    const { obligationKey, ...rest } = c;
    db.insert(schema.controls)
      .values({ ...rest, systemId: system.id, obligationId: obligationIds.get(obligationKey) ?? null })
      .run();
  }
}
