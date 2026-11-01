import { getDb } from "@/lib/db";
import * as r from "@/lib/services/research";
import { researchProjectToMarkdown, safeFilename } from "@/lib/exports/markdown";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const p = r.getProject(db, Number(id));
  if (!p) return new Response("Not found", { status: 404 });
  const md = researchProjectToMarkdown({
    project: p,
    sources: r.projectSources(db, p.id).map(({ link, source }) => ({ ...source, role: link.role, reviewStatus: link.reviewStatus })),
    milestones: r.listMilestones(db, p.id),
    latestDraft: r.listDrafts(db, p.id)[0] ?? null,
    feedback: r.listFeedback(db, p.id),
  });
  return new Response(md, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${safeFilename(p.title)}.md"` },
  });
}
