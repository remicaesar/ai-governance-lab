/**
 * TIDE 2's intake (docs/TIDE.md): receives one check run's summary from a
 * tracked repository's GitHub Action. Outside the hosted login (lib/hosted/gate.ts
 * PUBLIC_PATHS) and authenticated by that repository's key alone; the logic,
 * its limits and every refusal are in lib/tide/intake.ts. Only receives: this
 * route makes no outbound request.
 */
import type { NextRequest } from "next/server";
import { getTideDb } from "@/lib/db";
import { handleIntake } from "@/lib/tide/intake";
import { clientAddress, tideRateLimiter } from "@/lib/tide/rate-limit";

export async function POST(request: NextRequest) {
  const res = await handleIntake(
    getTideDb(),
    { client: clientAddress(request.headers), authorization: request.headers.get("authorization"), contentType: request.headers.get("content-type"), contentLength: request.headers.get("content-length"), body: request.body },
    tideRateLimiter(),
  );
  return Response.json(res.body, { status: res.status, headers: { "Cache-Control": "no-store", ...res.headers } });
}
