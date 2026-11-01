import { getDb } from "@/lib/db";
import { fullBackup } from "@/lib/services/reports";

export async function GET() {
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(fullBackup(getDb()), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="aigl-backup-${stamp}.json"` },
  });
}
