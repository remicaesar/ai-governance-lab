/**
 * Next.js Proxy (the file convention formerly called Middleware). In local
 * mode it lets every request through untouched. In hosted demo mode
 * (AIGL_HOSTED=1, docs/DEPLOY_RAILWAY.md) it requires the demo session on
 * every page, route handler and server action — server actions are POSTs to
 * page paths, so they pass through here too — and redirects or refuses
 * requests without it. The decision itself is lib/hosted/gate.ts.
 *
 * Runs in the Node.js runtime (the Proxy default in Next.js 16), so the
 * session check can use node:crypto.
 */
import { NextResponse, type NextRequest } from "next/server";
import { isHostedMode } from "@/lib/hosted/config";
import { gateRequest } from "@/lib/hosted/gate";
import { SESSION_COOKIE } from "@/lib/hosted/session";

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const decision = gateRequest(
    { method: request.method, pathname, search, isServerAction: request.headers.has("next-action"), sessionToken: request.cookies.get(SESSION_COOKIE)?.value },
    process.env,
  );
  if (decision.action === "next") {
    const res = NextResponse.next();
    // The demo is not for search engines.
    if (isHostedMode()) res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  if (decision.action === "redirect") {
    const res = NextResponse.redirect(new URL(decision.location, request.url));
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
  const body = decision.status === 503 ? "Hosted mode is misconfigured; see the server log." : "Not logged in. Log in at /login.";
  return new NextResponse(body, { status: decision.status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

export const config = {
  // Every path except Next's own static files and the favicon (no user data).
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
