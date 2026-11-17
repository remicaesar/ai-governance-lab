import { getMatterStore } from "@/lib/db/workspace";
import { matterDownloadRefusal } from "@/lib/http/matter-download";

/** JSON export of every table in one matter's file. Heightened confidentiality requires ?confirm=<slug>. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = getMatterStore();
  const refusal = matterDownloadRefusal(store, slug, new URL(req.url));
  if (refusal) return refusal;
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(store.exportJson(slug), null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="matter-${slug}-${stamp}.json"` },
  });
}
