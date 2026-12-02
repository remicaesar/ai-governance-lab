/**
 * The demo session: a cookie holding `v1.<expiry ms>.<HMAC-SHA256>` signed
 * with AIGL_SESSION_SECRET. Stateless — nothing is stored server-side — so a
 * logout clears the browser's cookie, and changing the secret ends every
 * session at once.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "aigl_session";
/** Seven days: long enough to study from a phone through a week of the intensive. */
export const SESSION_MAX_AGE_S = 7 * 24 * 60 * 60;
const VERSION = "v1";

function mac(secret: string, payload: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

export function signSession(secret: string, now: number = Date.now()): string {
  const payload = `${VERSION}.${now + SESSION_MAX_AGE_S * 1000}`;
  return `${payload}.${mac(secret, payload).toString("base64url")}`;
}

export function verifySession(token: string | undefined | null, secret: string, now: number = Date.now()): boolean {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION || !/^\d{1,16}$/.test(parts[1]) || !/^[A-Za-z0-9_-]+$/.test(parts[2])) return false;
  const expected = mac(secret, `${parts[0]}.${parts[1]}`);
  const given = Buffer.from(parts[2], "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  return Number(parts[1]) > now;
}

/** Attributes for the session cookie: HttpOnly, Secure, SameSite=Lax, whole site. */
export const sessionCookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/", maxAge: SESSION_MAX_AGE_S };
