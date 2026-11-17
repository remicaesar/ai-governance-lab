import { resolveWorkspace } from "@/lib/db/workspace";
import { productResponse } from "@/lib/http/product-response";

/** Full per-system report: the "system-report" product of app/api/export/report/[product]. ?ws=, ?format=md|docx, ?changelog=1. */
export async function GET(req: Request, { params }: { params: Promise<{ systemId: string }> }) {
  const { systemId } = await params;
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  url.searchParams.set("subject", systemId);
  return productResponse(ws, "system-report", url.searchParams);
}
