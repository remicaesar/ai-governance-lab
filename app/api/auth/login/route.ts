/**
 * Demo login (hosted mode only; 404 locally). A plain form POST from /login:
 * checks the password against AIGL_DEMO_PASSWORD_HASH, limits failed
 * attempts, and on success sets the signed session cookie and redirects to
 * where the user was going. Redirects are relative, so they stay on the
 * public https origin behind Railway's proxy.
 */
import { NextResponse, type NextRequest } from "next/server";
import { readHostedConfig, type HostedConfig } from "@/lib/hosted/config";
import { safeNextPath } from "@/lib/hosted/gate";
import { verifyPassword } from "@/lib/hosted/password";
import { LoginRateLimiter } from "@/lib/hosted/rate-limit";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/hosted/session";

const limiter = new LoginRateLimiter();

function seeOther(location: string, headers: Record<string, string> = {}): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store", ...headers } });
}

/** The client's address as Railway's edge reports it (X-Real-IP, else the first X-Forwarded-For entry). */
function clientKey(request: NextRequest): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || "unknown";
}

export async function POST(request: NextRequest) {
  let config: HostedConfig;
  try {
    config = readHostedConfig(process.env);
  } catch {
    return new NextResponse("Hosted mode is misconfigured; see the server log.", { status: 503 });
  }
  if (config.mode === "local") return new NextResponse("Not found", { status: 404 });

  const form = await request.formData().catch(() => null);
  const password = form?.get("password");
  const nextRaw = form?.get("next");
  const next = safeNextPath(typeof nextRaw === "string" ? nextRaw : null);
  const back = (error: string) => `/login?error=${error}&next=${encodeURIComponent(next)}`;

  const client = clientKey(request);
  // Recorded as a failure before the password check, so a burst of concurrent attempts cannot all get past the limit.
  const limit = limiter.attempt(client);
  if (!limit.allowed) return seeOther(back("rate"), { "Retry-After": String(limit.retryAfterS) });

  if (typeof password !== "string" || !(await verifyPassword(password, config.passwordHash))) return seeOther(back("invalid"));
  limiter.succeed(client);
  const res = seeOther(next);
  res.cookies.set(SESSION_COOKIE, signSession(config.sessionSecret), sessionCookieOptions);
  return res;
}
