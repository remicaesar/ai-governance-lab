import { getDb } from "@/lib/db";
import { journalMarkdown } from "@/lib/services/reports";

export async function GET() {
  return new Response(journalMarkdown(getDb()), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": 'attachment; filename="learning-journal.md"' },
  });
}
