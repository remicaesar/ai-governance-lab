/**
 * The access decision for one request in hosted demo mode, used by proxy.ts.
 * Pure, so every branch is unit-tested without a server.
 *
 * Local mode (AIGL_HOSTED unset): every request passes — no login, exactly as
 * before hosted mode existed. Hosted mode: a request with a valid session
 * passes; without one, a page request is redirected to /login and anything
 * else (a server action, any other non-GET request, an API route) is refused
 * with 401. Only PUBLIC_PATHS answer without a session (TIDE's two
 * key-authenticated endpoints among them). A hosted mode that is
 * switched on but misconfigured refuses everything with 503 (fails closed).
 */
import { readHostedConfig, type Env } from "./config";
import { verifySession } from "./session";

/**
 * Exact paths that answer without a session (never a prefix match). TIDE's
 * intake and checker download are called by a tracked repository's GitHub
 * Action, which has no session: each authenticates by that repository's own key
 * instead (lib/tide/intake.ts, lib/tide/checker.ts).
 */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set(["/login", "/api/auth/login", "/api/auth/logout", "/api/health", "/api/tide/intake", "/api/tide/checker"]);

export const DEFAULT_AFTER_LOGIN = "/dashboard";

export type GateInput = { method: string; pathname: string; search: string; isServerAction: boolean; sessionToken: string | undefined };
export type GateDecision = { action: "next" } | { action: "redirect"; location: string } | { action: "deny"; status: 401 | 503 };

export function gateRequest(req: GateInput, env: Env, now: number = Date.now()): GateDecision {
  let config;
  try {
    config = readHostedConfig(env);
  } catch {
    return { action: "deny", status: 503 };
  }
  if (config.mode === "local") return { action: "next" };
  if (PUBLIC_PATHS.has(req.pathname)) return { action: "next" };
  if (verifySession(req.sessionToken, config.sessionSecret, now)) return { action: "next" };
  const method = req.method.toUpperCase();
  const isPage = (method === "GET" || method === "HEAD") && !req.isServerAction && !req.pathname.startsWith("/api/");
  if (!isPage) return { action: "deny", status: 401 };
  return { action: "redirect", location: `/login?next=${encodeURIComponent(req.pathname + req.search)}` };
}

/** Where to go after logging in: a same-site path only, never the login page itself; anything else goes to the dashboard. */
export function safeNextPath(next: string | null | undefined): string {
  // Control characters are refused outright: browsers drop tab, CR and LF from URLs, so "/\t/x" would become "//x".
  if (!next || /[\u0000-\u001f\u007f\\]/.test(next) || !next.startsWith("/") || next.startsWith("//")) return DEFAULT_AFTER_LOGIN;
  const base = "http://same-site.invalid";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return DEFAULT_AFTER_LOGIN;
  }
  if (url.origin !== base) return DEFAULT_AFTER_LOGIN;
  // The parsed, re-serialised path (dot segments resolved), never the raw input.
  const path = url.pathname + url.search + url.hash;
  if (url.pathname === "/login" || url.pathname.startsWith("/api/auth/")) return DEFAULT_AFTER_LOGIN;
  return path;
}
