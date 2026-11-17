import { getMatterStore } from "@/lib/db/workspace";
import { matterDownloadRefusal } from "@/lib/http/matter-download";

/** Downloads a consistent copy (SQLite online backup) of one matter's file — nothing else. Heightened confidentiality requires ?confirm=<slug>. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = getMatterStore();
  const refusal = matterDownloadRefusal(store, slug, new URL(req.url));
  if (refusal) return refusal;
  const bytes = await store.backupBytes(slug);
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/vnd.sqlite3", "Content-Disposition": `attachment; filename="matter-${slug}-${stamp}.sqlite"` },
  });
}
