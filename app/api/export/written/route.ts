import { getDb } from "@/lib/db";
import { listRevisions, listWrittenWork } from "@/lib/services/progress";
import { getSourcesByIds } from "@/lib/services/library";
import { workContext } from "@/lib/services/work-context";
import { writtenWorkToMarkdown } from "@/lib/exports/markdown";

export async function GET() {
  const db = getDb();
  const parts = listWrittenWork(db).map((w) => {
    const ctx = workContext(w);
    return writtenWorkToMarkdown({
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
      sources: [...getSourcesByIds(db, ctx.sourceIds).values()],
    });
  });
  return new Response(parts.join("\n\n---\n\n") || "# Written work\n\n_None saved._\n", {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": 'attachment; filename="written-work.md"' },
  });
}
