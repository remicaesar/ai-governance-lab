import { desc, eq, and } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { RESEARCH_STAGES, type ResearchStage } from "@/lib/models/taxonomy";

export const RESEARCH_THEMES = [
  "Risk-Based AI Regulation and Regulatory Effectiveness",
  "AI Governance and Competition Law in Foundation Model Markets",
  "Regulatory Approaches to Autonomous AI Agents",
  "The Relationship Between Technical AI Assurance and Legal Compliance",
  "Algorithmic Accountability in Financial Services",
  "Data Concentration, Compute Concentration, and AI Market Power",
  "Comparative AI Governance in the EU, US, UK, and Türkiye",
  "The Limits of Voluntary AI Governance Frameworks",
] as const;

/** Guidance shown at each stage of the template (question -> ... -> final output). */
export const STAGE_GUIDANCE: Record<ResearchStage, { field: keyof typeof s.researchProjects.$inferSelect | null; prompt: string }> = {
  question: { field: "question", prompt: "State one research question in a single sentence. Say why it matters and to whom. Avoid questions whose answer is a lookup." },
  scope: { field: "scope", prompt: "Fix jurisdictions, time period (state the date your law is current to), instruments and actors in scope — and what is deliberately out of scope." },
  sources: { field: null, prompt: "Link primary sources from the library. Every source you rely on must be a library record; unverified records are flagged until you verify them." },
  literature_review: { field: "literatureReview", prompt: "Map existing scholarship you have actually read: positions, disagreements, gaps. Record each work in the library first; do not cite what you have not read." },
  argument: { field: "argument", prompt: "State your thesis and the two strongest objections to it." },
  methodology: { field: "methodology", prompt: "Doctrinal, comparative, empirical, economic or mixed? Justify the method and state its limits." },
  outline: { field: "outline", prompt: "Section-by-section outline with the claim each section establishes and its sources." },
  draft: { field: null, prompt: "Write drafts as numbered versions. Each saved draft is kept." },
  review: { field: null, prompt: "Record reviewer feedback (yours or a named reviewer's) against a draft version, then revise." },
  final: { field: "finalOutput", prompt: "Final text or abstract of the output. Export to Markdown for the portfolio." },
};

export function listProjects(db: DB) {
  return db.select().from(s.researchProjects).orderBy(desc(s.researchProjects.updatedAt)).all();
}

export function getProject(db: DB, id: number) {
  return db.select().from(s.researchProjects).where(eq(s.researchProjects.id, id)).get() ?? null;
}

export function createProject(db: DB, input: { title: string; theme: string }) {
  if (!input.title.trim()) throw new Error("A title is required.");
  const p = db.insert(s.researchProjects).values({ title: input.title.trim(), theme: input.theme }).returning().get();
  const defaults = ["Question and scope agreed", "Primary sources linked and verified", "Literature review complete", "Outline complete", "First full draft", "Reviewed and revised", "Final output exported"];
  for (const title of defaults) db.insert(s.researchMilestones).values({ projectId: p.id, title }).run();
  return p;
}

const TEXT_FIELDS = ["question", "scope", "hypotheses", "literatureReview", "argument", "methodology", "outline", "finalOutput"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export function updateProject(db: DB, id: number, input: Partial<Record<TextField, string>> & { stage?: string; title?: string }) {
  const set: Record<string, string> = { updatedAt: new Date().toISOString() };
  for (const f of TEXT_FIELDS) if (typeof input[f] === "string") set[f] = input[f]!;
  if (input.stage) {
    if (!(RESEARCH_STAGES as readonly string[]).includes(input.stage)) throw new Error("Invalid stage.");
    set.stage = input.stage;
  }
  if (input.title?.trim()) set.title = input.title.trim();
  db.update(s.researchProjects).set(set).where(eq(s.researchProjects.id, id)).run();
}

export function projectSources(db: DB, projectId: number) {
  return db
    .select({ link: s.researchProjectSources, source: s.sources })
    .from(s.researchProjectSources)
    .innerJoin(s.sources, eq(s.sources.id, s.researchProjectSources.sourceId))
    .where(eq(s.researchProjectSources.projectId, projectId))
    .all();
}

export function linkSource(db: DB, projectId: number, sourceId: string, role: string, note: string) {
  if (!db.select().from(s.sources).where(eq(s.sources.id, sourceId)).get()) throw new Error("Unknown source id.");
  db.insert(s.researchProjectSources).values({ projectId, sourceId, role, note }).onConflictDoNothing().run();
}

/** Returns the number of rows updated (0 when the source is not linked to the project). */
export function setSourceReviewStatus(db: DB, projectId: number, sourceId: string, reviewStatus: string): number {
  if (!["to_read", "read", "annotated"].includes(reviewStatus)) throw new Error("Invalid status.");
  return db.update(s.researchProjectSources)
    .set({ reviewStatus })
    .where(and(eq(s.researchProjectSources.projectId, projectId), eq(s.researchProjectSources.sourceId, sourceId)))
    .run().changes;
}

export function listNotes(db: DB, projectId: number) {
  return db.select().from(s.researchNotes).where(eq(s.researchNotes.projectId, projectId)).orderBy(desc(s.researchNotes.id)).all();
}
export function addNote(db: DB, projectId: number, body: string) {
  if (!body.trim()) throw new Error("Note is empty.");
  db.insert(s.researchNotes).values({ projectId, body }).run();
}

export function listMilestones(db: DB, projectId: number) {
  return db.select().from(s.researchMilestones).where(eq(s.researchMilestones.projectId, projectId)).orderBy(s.researchMilestones.id).all();
}
/** Returns the number of rows updated (0 for an unknown milestone). */
export function toggleMilestone(db: DB, id: number, done: boolean): number {
  return db.update(s.researchMilestones).set({ completedAt: done ? new Date().toISOString() : null }).where(eq(s.researchMilestones.id, id)).run().changes;
}
export function addMilestone(db: DB, projectId: number, title: string, dueDate: string | null) {
  if (!title.trim()) throw new Error("Milestone title is required.");
  db.insert(s.researchMilestones).values({ projectId, title, dueDate }).run();
}

export function listDrafts(db: DB, projectId: number) {
  return db.select().from(s.researchDrafts).where(eq(s.researchDrafts.projectId, projectId)).orderBy(desc(s.researchDrafts.version)).all();
}
export function saveDraft(db: DB, projectId: number, body: string) {
  if (!body.trim()) throw new Error("Draft is empty.");
  const latest = listDrafts(db, projectId)[0];
  const version = (latest?.version ?? 0) + 1;
  db.insert(s.researchDrafts).values({ projectId, version, body }).run();
  return version;
}

export function listFeedback(db: DB, projectId: number) {
  return db.select().from(s.researchFeedback).where(eq(s.researchFeedback.projectId, projectId)).orderBy(desc(s.researchFeedback.id)).all();
}
export function addFeedback(db: DB, projectId: number, reviewer: string, body: string, draftVersion: number | null) {
  if (!reviewer.trim() || !body.trim()) throw new Error("Reviewer and feedback are required.");
  db.insert(s.researchFeedback).values({ projectId, reviewer, body, draftVersion }).run();
}
