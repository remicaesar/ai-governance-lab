import { getDb } from "@/lib/db";
import { exportSources } from "@/lib/services/library";

export async function GET() {
  return new Response(JSON.stringify(exportSources(getDb()), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="aigl-sources.json"' },
  });
}
