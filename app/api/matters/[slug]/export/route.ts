import { getMatterStore } from "@/lib/db/workspace";
import { MATTER_SLUG_RE } from "@/lib/services/matters";

/** JSON export of every table in one matter's file. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = getMatterStore();
  if (!MATTER_SLUG_RE.test(slug) || !store.exists(slug)) return new Response("Not found", { status: 404 });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(store.exportJson(slug), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="matter-${slug}-${stamp}.json"` },
  });
}
