import { resolveWorkspace } from "@/lib/db/workspace";
import { engagementReport } from "@/lib/reports/compliance-report";
import { getOrganization } from "@/lib/services/compliance";
import { safeFilename } from "@/lib/exports/markdown";
import { reportResponse } from "@/lib/http/report-response";

/** Engagement-level report for one organisation. ?ws= names the workspace; ?format=md|docx; ?changelog=1 adds the Change log annex. */
export async function GET(req: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  const doc = engagementReport(ws.db, Number(orgId), { changeLog: url.searchParams.get("changelog") === "1" });
  if (!doc) return new Response("Not found", { status: 404 });
  const name = getOrganization(ws.db, Number(orgId))!.name;
  return reportResponse(doc, url.searchParams.get("format"), `${ws.kind === "matter" ? `${ws.key}-` : ""}engagement-report-${safeFilename(name)}`);
}
