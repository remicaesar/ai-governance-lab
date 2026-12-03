import { AIBOM_MEDIA_TYPE } from "@/lib/repo-scan/aibom";
import type { AibomResult } from "@/lib/services/aibom";

/** An AI-BOM result as a download (attachment, never cached), or its plain-text refusal. */
export function aibomResponse(r: AibomResult): Response {
  if (!r.ok) return new Response(r.message, { status: r.status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  return new Response(r.download.text, {
    headers: { "Content-Type": AIBOM_MEDIA_TYPE, "Content-Disposition": `attachment; filename="${r.download.filename}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
