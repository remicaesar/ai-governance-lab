import type { MatterStore } from "@/lib/services/matters";
import { MATTER_SLUG_RE, getMatterInfo } from "@/lib/services/matters";

/**
 * The checks before a whole matter file (or its JSON export) is downloaded:
 * the matter must exist, and a matter under heightened confidentiality must be
 * confirmed by retyping its slug (?confirm=<slug>). Returns the refusal, or
 * null when the download may go ahead.
 */
export function matterDownloadRefusal(store: MatterStore, slug: string, url: URL): Response | null {
  if (!MATTER_SLUG_RE.test(slug) || !store.exists(slug)) return new Response("Not found", { status: 404 });
  const info = getMatterInfo(store.db(slug));
  if (info?.confidentiality === "heightened" && url.searchParams.get("confirm") !== slug)
    return new Response(`Matter "${slug}" is under heightened confidentiality: retype its slug on the Matters page to download its file.`, { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return null;
}
