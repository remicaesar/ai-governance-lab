import { resolveWorkspace } from "@/lib/db/workspace";
import { productResponse } from "@/lib/http/product-response";

/** Engagement report for one organisation: the "engagement-report" product of app/api/export/report/[product]. ?ws=, ?format=md|docx, ?changelog=1. */
export async function GET(req: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  url.searchParams.set("subject", orgId);
  return productResponse(ws, "engagement-report", url.searchParams);
}
