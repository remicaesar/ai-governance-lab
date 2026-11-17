import { resolveWorkspace } from "@/lib/db/workspace";
import { productResponse } from "@/lib/http/product-response";

/**
 * Every report product (lib/reports/catalogue.ts). ?ws= names the workspace
 * (study or a matter slug); ?subject= the system or organisation id;
 * ?format=md|docx|csv; ?version=n a stored version, else a working copy built
 * from the records as they stand; ?changelog=1 adds the Change log annex to
 * the per-system and engagement reports.
 */
export async function GET(req: Request, { params }: { params: Promise<{ product: string }> }) {
  const { product } = await params;
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  return productResponse(ws, product, url.searchParams);
}
