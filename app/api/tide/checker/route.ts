/**
 * The checker the tracked repositories' GitHub Action runs (docs/TIDE.md, "How
 * the Action gets the checker"): the bundle `npm run tide:checker` builds, or
 * an archived build requested by `?sha=<sha256>`, served to a request with a
 * valid repository key. Outside the hosted login, like the intake; same limits.
 * Serving it makes no outbound request.
 */
import type { NextRequest } from "next/server";
import { getTideDb } from "@/lib/db";
import { handleCheckerDownload } from "@/lib/tide/checker";
import { clientAddress, tideRateLimiter } from "@/lib/tide/rate-limit";

export async function GET(request: NextRequest) {
  const res = await handleCheckerDownload(getTideDb(), request.headers.get("authorization"), clientAddress(request.headers), tideRateLimiter(), { sha: request.nextUrl.searchParams.get("sha") });
  if (res.bytes) return new Response(new Uint8Array(res.bytes), { status: res.status, headers: res.headers });
  return Response.json({ ok: false, error: res.error }, { status: res.status, headers: res.headers });
}
