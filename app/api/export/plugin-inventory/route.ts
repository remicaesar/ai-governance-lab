import { resolveWorkspace } from "@/lib/db/workspace";
import { exportPluginInventory } from "@/lib/services/compliance";

/** The workspace's inventory in the ai-governance-legal ai-systems.yaml shape. ?ws=, optional ?org=. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  let ws;
  try {
    ws = await resolveWorkspace(url.searchParams.get("ws"));
  } catch {
    return new Response("Unknown workspace", { status: 404 });
  }
  const org = Number(url.searchParams.get("org")) || undefined;
  return new Response(exportPluginInventory(ws.db, org), {
    headers: { "Content-Type": "application/yaml; charset=utf-8", "Content-Disposition": `attachment; filename="ai-systems${ws.kind === "matter" ? `-${ws.key}` : ""}.yaml"` },
  });
}
