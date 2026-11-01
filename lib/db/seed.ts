/**
 * Reference-data seed. Inserts records that are missing; never overwrites a
 * record that already exists (the user may have edited it). Seeds no learning
 * progress, no quiz attempts and no written work: progress is only ever
 * created by the user's own actions.
 */
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { z } from "zod";
import * as schema from "./schema";
import sourcesFile from "@/data/seed/sources.json";
import developmentsFile from "@/data/seed/developments.json";
import comparisonFile from "@/data/jurisdictions/comparison.json";
import fintechCase from "@/data/case-studies/fintech-credit-scoring/case.json";
import { sourcesFileSchema } from "@/lib/validation/sources";
import { COMPARISON_DIMENSIONS, DEVELOPMENT_EVENT_TYPES, NATURES, VERIFICATION_STATUSES } from "@/lib/models/taxonomy";

type Db = BetterSQLite3Database<typeof schema>;

export const SEED_VERSION = "1";

const developmentsSchema = z.object({
  developments: z.array(
    z.object({
      key: z.string(),
      jurisdiction: z.string(),
      title: z.string(),
      eventType: z.enum(DEVELOPMENT_EVENT_TYPES),
      eventDate: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/),
      instrumentStatus: z.string(),
      sourceId: z.string(),
      verificationStatus: z.enum(VERIFICATION_STATUSES),
    }),
  ),
});

const comparisonSchema = z.object({
  asOf: z.string(),
  entries: z.array(
    z.object({
      id: z.string(),
      jurisdiction: z.string(),
      dimension: z.enum(COMPARISON_DIMENSIONS),
      summary: z.string(),
      nature: z.enum(NATURES),
      sourceIds: z.array(z.string()),
      verificationStatus: z.enum(VERIFICATION_STATUSES),
    }),
  ),
});

export function seedReferenceData(db: Db): void {
  const sources = sourcesFileSchema.parse(sourcesFile).sources;
  const developments = developmentsSchema.parse(developmentsFile).developments;
  const comparison = comparisonSchema.parse(comparisonFile);
  const sourceIds = new Set(sources.map((s) => s.id));
  const run = (sourcesFile as { verificationRun?: { verifier?: string; date?: string } }).verificationRun;

  db.transaction((tx) => {
    for (const s of sources) {
      tx.insert(schema.sources)
        .values({
          ...s,
          lastVerifiedDate: s.verificationStatus === "UNVERIFIED" ? null : (run?.date ?? null),
          verifiedBy: s.verificationStatus === "UNVERIFIED" ? null : (run?.verifier ?? null),
          origin: "seed",
          provenance: "data/seed/sources.json",
        })
        .onConflictDoNothing()
        .run();
    }

    for (const e of comparison.entries) {
      const unknown = e.sourceIds.filter((id) => !sourceIds.has(id));
      if (unknown.length) throw new Error(`comparison entry ${e.id} references unknown sources: ${unknown.join(", ")}`);
      tx.insert(schema.comparisonEntries)
        .values({ ...e, asOf: comparison.asOf, origin: "seed" })
        .onConflictDoNothing()
        .run();
    }

    for (const d of developments) {
      if (!sourceIds.has(d.sourceId)) throw new Error(`development ${d.key} references unknown source ${d.sourceId}`);
      const exists = tx
        .select({ id: schema.regulatoryDevelopments.id })
        .from(schema.regulatoryDevelopments)
        .where(eq(schema.regulatoryDevelopments.seedKey, d.key))
        .get();
      if (exists) continue;
      tx.insert(schema.regulatoryDevelopments)
        .values({
          jurisdiction: d.jurisdiction,
          title: d.title,
          eventType: d.eventType,
          eventDate: d.eventDate,
          instrumentStatus: d.instrumentStatus,
          sourceId: d.sourceId,
          verificationStatus: d.verificationStatus,
          origin: "seed",
          seedKey: d.key,
        })
        .run();
    }

    seedFintechCase(tx as unknown as Db, sourceIds);

    tx.insert(schema.meta)
      .values({ key: "seed_version", value: SEED_VERSION })
      .onConflictDoUpdate({ target: schema.meta.key, set: { value: SEED_VERSION } })
      .run();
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
