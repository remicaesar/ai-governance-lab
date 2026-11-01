import { getDb } from "@/lib/db";
import { buildSanitizedExport } from "@/lib/services/artifacts";

export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const out = buildSanitizedExport(getDb(), key);
  if (!out) return new Response("Unknown export", { status: 404 });
  return new Response(JSON.stringify(out, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="aigl-${key}.json"` },
  });
}
