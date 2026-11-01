import { getDb } from "@/lib/db";
import { getWrittenWork, listRevisions } from "@/lib/services/progress";
import { getSourcesByIds } from "@/lib/services/library";
import { workContext } from "@/lib/services/work-context";
import { safeFilename, writtenWorkToMarkdown } from "@/lib/exports/markdown";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const w = getWrittenWork(db, Number(id));
  if (!w) return new Response("Not found", { status: 404 });
  const ctx = workContext(w);
  const sources = [...getSourcesByIds(db, ctx.sourceIds).values()];
  const md = writtenWorkToMarkdown({
    title: w.title,
    kind: w.kind,
    contextLabel: ctx.label,
    prompt: ctx.prompt,
    body: w.body,
    wordCount: w.wordCount,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
    revisions: listRevisions(db, w.id).length,
    rubric: ctx.rubric,
    rubricSelfScores: w.rubricSelfScores,
    feedback: w.feedback,
    feedbackSource: w.feedbackSource,
    sources,
  });
  return new Response(md, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFilename(w.title)}.md"`,
    },
  });
}
