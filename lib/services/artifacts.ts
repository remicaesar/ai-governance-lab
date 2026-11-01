import { desc, eq } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import structure from "@/data/frameworks/eu-ai-act-structure.json";
import { listComparisonEntries, listDevelopments } from "./policy";
import { getWeeks } from "@/lib/content/curriculum";

/** Local interactive tools (run inside this app and save to its database). */
export const LOCAL_TOOLS = [
  { key: "ai-act-explorer", title: "EU AI Act Explorer", href: "/tools/ai-act-explorer", description: "Browse chapters and articles of the AI Act with 2026 amendment flags, application dates and your own notes per article." },
  { key: "risk-wizard", title: "AI Risk Assessment Wizard", href: "/compliance/wizard", description: "Step-by-step AI Act screening for a registered system; saves the answers and the screening indication." },
  { key: "comparison-matrix", title: "Jurisdiction Comparison Matrix", href: "/policy/matrix", description: "EU / UK / US / Türkiye across ten dimensions (enforcement and penalties combined), each cell sourced and labelled law, proposal, guidance or interpretation." },
  { key: "regulatory-timeline", title: "Regulatory Timeline", href: "/policy/timeline", description: "Dated developments by jurisdiction, distinguishing adoption, entry into force and application." },
  { key: "progress-visualization", title: "Learning Progress Visualization", href: "/progress", description: "Week completion, assessed versus self-reported competency and revision areas." },
] as const;

/**
 * Sanitized exports for building standalone, publishable artifacts. Only
 * public reference data — never progress, notes, written work, journal or
 * compliance records — is included.
 */
export const SANITIZED_EXPORTS = {
  "ai-act-structure": {
    title: "EU AI Act structure (headings + amendment flags)",
    build: () => structure,
  },
  "comparison-matrix": {
    title: "Jurisdiction comparison matrix (seeded and user entries)",
    build: (db: DB) =>
      listComparisonEntries(db).map(({ id, jurisdiction, dimension, summary, nature, sourceIds, asOf, verificationStatus }) => ({
        id,
        jurisdiction,
        dimension,
        summary,
        nature,
        sourceIds,
        asOf,
        verificationStatus,
      })),
  },
  "regulatory-timeline": {
    title: "Regulatory timeline (developments with sources)",
    build: (db: DB) =>
      listDevelopments(db).map(({ jurisdiction, title, eventType, eventDate, instrumentStatus, sourceId, url, verificationStatus }) => ({
        jurisdiction,
        title,
        eventType,
        eventDate,
        instrumentStatus,
        sourceId,
        url,
        verificationStatus,
      })),
  },
  "curriculum-outline": {
    title: "Eight-week curriculum outline (no progress data)",
    build: () => getWeeks().map(({ number, title, objectives, topics, deliverable }) => ({ number, title, objectives, topics, deliverable })),
  },
} as const;
export type SanitizedExportKey = keyof typeof SANITIZED_EXPORTS;

export function buildSanitizedExport(db: DB, key: string) {
  if (!(key in SANITIZED_EXPORTS)) return null;
  const def = SANITIZED_EXPORTS[key as SanitizedExportKey];
  return {
    format: `ai-governance-lab/${key}@1`,
    title: def.title,
    exportedAt: new Date().toISOString(),
    notice: "Public reference data only. Verification statuses are as recorded in the local library on the export date; re-check before publishing.",
    data: def.build(db),
  };
}

export function listSpecs(db: DB) {
  return db.select().from(s.artifactSpecs).orderBy(desc(s.artifactSpecs.id)).all();
}

export function createSpec(db: DB, input: { title: string; toolKey: string; description: string; dataExportKey: string | null; containsPersonalData: boolean }) {
  if (!input.title.trim()) throw new Error("Title is required.");
  if (input.dataExportKey && !(input.dataExportKey in SANITIZED_EXPORTS)) throw new Error("Unknown export.");
  return db.insert(s.artifactSpecs).values(input).returning().get();
}

/** Records a publication URL the user obtained themselves. The app never publishes anything. */
export function recordPublication(db: DB, id: number, url: string) {
  const trimmed = url.trim();
  if (!/^https:\/\/claude\.ai\//.test(trimmed)) throw new Error("Expected a claude.ai artifact URL (https://claude.ai/...).");
  const spec = db.select().from(s.artifactSpecs).where(eq(s.artifactSpecs.id, id)).get();
  if (!spec) throw new Error("Unknown specification.");
  if (spec.containsPersonalData) throw new Error("This specification is marked as containing personal data; it must not be published.");
  db.update(s.artifactSpecs).set({ publicationUrl: trimmed, status: "published_manually", updatedAt: new Date().toISOString() }).where(eq(s.artifactSpecs.id, id)).run();
}

export function listArticleNotes(db: DB, articleRef?: string) {
  const q = db.select().from(s.actArticleNotes);
  return (articleRef ? q.where(eq(s.actArticleNotes.articleRef, articleRef)) : q).orderBy(desc(s.actArticleNotes.id)).all();
}

export function addArticleNote(db: DB, articleRef: string, body: string) {
  if (!/^\d{1,3}[a-z]?$/.test(articleRef)) throw new Error("Invalid article reference.");
  if (!body.trim()) throw new Error("Note is empty.");
  db.insert(s.actArticleNotes).values({ articleRef, body }).run();
}
