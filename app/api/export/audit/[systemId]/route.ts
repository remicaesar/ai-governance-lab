import { resolveWorkspace } from "@/lib/db/workspace";
import { systemReport } from "@/lib/reports/compliance-report";
import { getSystem } from "@/lib/services/compliance";
import { safeFilename } from "@/lib/exports/markdown";
import { reportResponse } from "@/lib/http/report-response";

/** Full per-system report. ?ws= names the workspace (study or a matter slug); ?format=md|docx; ?changelog=1 adds the Change log annex. */
export async function GET(req: Request, { params }: { params: Promise<{ systemId: string }> }) {
  const { systemId } = await params;
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  const doc = systemReport(ws.db, Number(systemId), { changeLog: url.searchParams.get("changelog") === "1" });
  if (!doc) return new Response("Not found", { status: 404 });
  const name = getSystem(ws.db, Number(systemId))!.name;
  return reportResponse(doc, url.searchParams.get("format"), `${ws.kind === "matter" ? `${ws.key}-` : ""}draft-audit-${safeFilename(name)}`);
}
