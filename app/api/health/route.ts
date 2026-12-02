/** Liveness check for the hosting platform (Railway's healthcheck path). Public in hosted mode; reveals nothing about the data. */
export function GET() {
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
