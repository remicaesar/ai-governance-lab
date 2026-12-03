import { resolveWorkspace } from "@/lib/db/workspace";
import { aibomResponse } from "@/lib/http/aibom-response";
import { filenameScope } from "@/lib/http/product-response";
import { AIBOM_INCLUDES, type AibomInclude } from "@/lib/repo-scan/aibom";
import { scanAibom } from "@/lib/services/aibom";

/**
 * A repository scan's AI-BOM, CycloneDX 1.6 JSON (M5, docs/AIBOM.md). ?ws=
 * names the workspace (study, a matter slug, or _tide for TIDE's own
 * scans); ?include=confirmed (default) or unrejected. Read only.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  const include = url.searchParams.get("include") ?? "confirmed";
  if (!(AIBOM_INCLUDES as readonly string[]).includes(include)) return new Response(`include must be one of ${AIBOM_INCLUDES.join(", ")}.`, { status: 400 });
  const scanId = Number(id);
  if (!Number.isInteger(scanId) || scanId <= 0) return new Response("No such scan.", { status: 404 });
  const scope = filenameScope(ws);
  return aibomResponse(scanAibom(ws.db, scanId, include as AibomInclude, { filenamePrefix: scope.matterSlug ? `${scope.matterSlug}-` : "", heightened: scope.heightened }));
}
