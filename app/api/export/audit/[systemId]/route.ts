import { getDb } from "@/lib/db";
import { auditMarkdown } from "@/lib/services/reports";
import { getSystem } from "@/lib/services/compliance";
import { safeFilename } from "@/lib/exports/markdown";

export async function GET(_req: Request, { params }: { params: Promise<{ systemId: string }> }) {
  const { systemId } = await params;
  const db = getDb();
  const md = auditMarkdown(db, Number(systemId));
  if (!md) return new Response("Not found", { status: 404 });
  const name = getSystem(db, Number(systemId))!.name;
  return new Response(md, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="draft-audit-${safeFilename(name)}.md"` },
  });
}
