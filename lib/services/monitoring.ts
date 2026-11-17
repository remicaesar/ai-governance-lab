/**
 * Discovery queue: candidates found by `npm run sources:discover` on official
 * endpoints (lib/monitoring), waiting for a person to accept or dismiss them.
 *
 * Nothing in this module fetches anything, and nothing here creates a
 * regulatory development on its own: a development is created only when a
 * person accepts a candidate, and it is created UNVERIFIED. Dismissing a
 * candidate records a reason. The adapters themselves run only in the CLI.
 */
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { ADAPTERS } from "@/lib/monitoring/adapters";
import { ACT_CELEX } from "@/lib/monitoring/adapters/eu-cellar";
import type { AdapterId, CandidateStatus, MonitoringCandidate, WatchedAct } from "@/lib/monitoring/types";
import { DEVELOPMENT_EVENT_TYPES } from "@/lib/models/taxonomy";
import { partialDate } from "@/lib/validation/common";

export type { MonitoringCandidate } from "@/lib/monitoring/types";
export type CandidateRow = typeof s.developmentCandidates.$inferSelect;

/** What the Policy Observatory shows about each adapter (it never polls from the server). */
export const ADAPTER_INFO = ADAPTERS.map((a) => ({ id: a.id, label: a.label, jurisdiction: a.jurisdiction, endpoint: a.endpoint, scope: a.scope }));

// ---------------------------------------------------------------- watch list

/** EU acts in the library with a CELEX recipe (watched for amendments and new consolidated versions), and every CELEX number already in the library. */
export function celexWatchList(db: DB): { watched: WatchedAct[]; knownCelex: Set<string> } {
  const rows = db
    .select({ id: s.sources.id, title: s.sources.title, recipe: s.sources.fetchRecipe, target: s.sources.fetchTarget, publicationDate: s.sources.publicationDate })
    .from(s.sources)
    .orderBy(s.sources.id)
    .all();
  const knownCelex = new Set<string>();
  const watched: WatchedAct[] = [];
  for (const r of rows) {
    if (r.recipe !== "celex" || !r.target) continue;
    knownCelex.add(r.target);
    if (ACT_CELEX.test(r.target) && !watched.some((w) => w.celex === r.target)) watched.push({ sourceId: r.id, celex: r.target, title: r.title, publicationDate: r.publicationDate });
  }
  return { watched, knownCelex };
}

// ---------------------------------------------------------------- last run per adapter

const lastRunKey = (id: AdapterId) => `discovery_last_run:${id}`;

/**
 * The date up to which the adapter has read its window completely: today after a full read,
 * the read-through date after a read cap, unchanged after a failed or blocked request (null: never run).
 */
export function lastDiscoveryRun(db: DB, id: AdapterId): string | null {
  return db.select().from(s.meta).where(eq(s.meta.key, lastRunKey(id))).get()?.value ?? null;
}

/** Records the date up to which the adapter has read its window completely (see lastDiscoveryRun). */
export function setLastDiscoveryRun(db: DB, id: AdapterId, isoDate: string) {
  db.insert(s.meta)
    .values({ key: lastRunKey(id), value: isoDate })
    .onConflictDoUpdate({ target: s.meta.key, set: { value: isoDate } })
    .run();
}

// ---------------------------------------------------------------- queue

/** Adds candidates not seen before; a candidate already queued (in any status) is left as it is. */
export function queueCandidates(db: DB, candidates: MonitoringCandidate[], runId: string): { queued: CandidateRow[]; alreadyKnown: number } {
  const queued: CandidateRow[] = [];
  let alreadyKnown = 0;
  db.transaction((tx) => {
    for (const c of candidates) {
      const related = c.relatedSourceId && tx.select({ id: s.sources.id }).from(s.sources).where(eq(s.sources.id, c.relatedSourceId)).get() ? c.relatedSourceId : null;
      const row = tx
        .insert(s.developmentCandidates)
        .values({ ...c, relatedSourceId: related, runId })
        .onConflictDoNothing({ target: s.developmentCandidates.candidateKey })
        .returning()
        .get();
      if (row) queued.push(row);
      else alreadyKnown++;
    }
  });
  return { queued, alreadyKnown };
}

export function listCandidates(db: DB, f: { status?: CandidateStatus } = {}): CandidateRow[] {
  const q = db.select().from(s.developmentCandidates);
  return (f.status ? q.where(eq(s.developmentCandidates.status, f.status)) : q).orderBy(desc(s.developmentCandidates.eventDate), desc(s.developmentCandidates.id)).all();
}

export function getCandidate(db: DB, id: number): CandidateRow | null {
  return db.select().from(s.developmentCandidates).where(eq(s.developmentCandidates.id, id)).get() ?? null;
}

/** Open "newer version" candidates per library record (the newer_version_available warning). */
export function openNewerVersions(db: DB, sourceId?: string): Map<string, CandidateRow[]> {
  const cond = and(eq(s.developmentCandidates.status, "open"), eq(s.developmentCandidates.kind, "newer_version"));
  const rows = db
    .select()
    .from(s.developmentCandidates)
    .where(sourceId ? and(cond, eq(s.developmentCandidates.relatedSourceId, sourceId)) : cond)
    .all();
  const out = new Map<string, CandidateRow[]>();
  for (const r of rows) if (r.relatedSourceId) out.set(r.relatedSourceId, [...(out.get(r.relatedSourceId) ?? []), r]);
  return out;
}

const person = z.string().trim().min(2, "Record who decided (at least 2 characters).").max(200);

export const acceptCandidateSchema = z.object({
  title: z.string().trim().min(3).max(300),
  eventType: z.enum(DEVELOPMENT_EVENT_TYPES),
  eventDate: partialDate,
  instrumentStatus: z.string().trim().max(300).default(""),
  summary: z.string().trim().max(4000).default(""),
  /** A library record to link; "" links the development to the candidate's official URL only. */
  sourceId: z
    .string()
    .trim()
    .max(120)
    .default("")
    .transform((v) => v || null),
  decidedBy: person,
});
export type AcceptCandidateInput = z.input<typeof acceptCandidateSchema>;

export const dismissCandidateSchema = z.object({
  reason: z.string().trim().min(5, "Give a reason for dismissing it (at least 5 characters).").max(2000),
  decidedBy: person,
});
export type DismissCandidateInput = z.input<typeof dismissCandidateSchema>;

function openCandidate(db: DB, id: number): CandidateRow {
  const c = getCandidate(db, id);
  if (!c) throw new Error("Unknown candidate.");
  if (c.status !== "open") throw new Error(`That candidate was already ${c.status}.`);
  return c;
}

/**
 * Accepts a candidate: creates a regulatory development, always UNVERIFIED,
 * with origin "monitor", the candidate's official URL and (optionally) a
 * library source, and marks the candidate accepted. The development's source
 * must still be verified before the development is relied on.
 */
export function acceptCandidate(db: DB, id: number, input: AcceptCandidateInput, now = new Date()) {
  const v = acceptCandidateSchema.parse(input);
  return db.transaction((tx) => {
    const t = tx as unknown as DB;
    const c = openCandidate(t, id);
    if (v.sourceId && !t.select({ id: s.sources.id }).from(s.sources).where(eq(s.sources.id, v.sourceId)).get()) throw new Error("Unknown library source.");
    const dev = t
      .insert(s.regulatoryDevelopments)
      .values({
        jurisdiction: c.jurisdiction,
        title: v.title,
        eventType: v.eventType,
        eventDate: v.eventDate,
        instrumentStatus: v.instrumentStatus,
        summary: v.summary,
        sourceId: v.sourceId,
        url: c.url,
        verificationStatus: "UNVERIFIED",
        origin: "monitor",
        impactNotes: "",
        stakeholders: "",
      })
      .returning()
      .get();
    const candidate = t
      .update(s.developmentCandidates)
      .set({ status: "accepted", developmentId: dev.id, resolvedBy: v.decidedBy, resolvedAt: now.toISOString(), resolution: `Accepted as development #${dev.id} (UNVERIFIED).` })
      .where(eq(s.developmentCandidates.id, id))
      .returning()
      .get();
    return { development: dev, candidate };
  });
}

/** Dismisses a candidate with a reason; nothing else changes. */
export function dismissCandidate(db: DB, id: number, input: DismissCandidateInput, now = new Date()): CandidateRow {
  const v = dismissCandidateSchema.parse(input);
  openCandidate(db, id);
  return db
    .update(s.developmentCandidates)
    .set({ status: "dismissed", resolution: v.reason, resolvedBy: v.decidedBy, resolvedAt: now.toISOString() })
    .where(eq(s.developmentCandidates.id, id))
    .returning()
    .get();
}
