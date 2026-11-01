import { getMatterStore } from "@/lib/db/workspace";
import { MATTER_SLUG_RE } from "@/lib/services/matters";

/** Downloads a consistent copy (SQLite online backup) of one matter's file — nothing else. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = getMatterStore();
  if (!MATTER_SLUG_RE.test(slug) || !store.exists(slug)) return new Response("Not found", { status: 404 });
  const bytes = await store.backupBytes(slug);
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/vnd.sqlite3", "Content-Disposition": `attachment; filename="matter-${slug}-${stamp}.sqlite"` },
  });
}
