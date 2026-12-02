/**
 * Hosted demo mode (docs/DEPLOY_RAILWAY.md): off unless AIGL_HOSTED=1. These
 * tests pin the two promises that matter: with no hosted variables the app
 * behaves exactly as the local, login-free app it was; with them, nothing but
 * the login page, the login/logout endpoints and the health check answers a
 * request that has no valid session — pages are redirected to the login,
 * server actions and API routes are refused.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostedConfigError, readHostedConfig } from "@/lib/hosted/config";
import { gateRequest, PUBLIC_PATHS, safeNextPath } from "@/lib/hosted/gate";
import { hashPassword, verifyPassword } from "@/lib/hosted/password";
import { LoginRateLimiter } from "@/lib/hosted/rate-limit";
import { SESSION_COOKIE, SESSION_MAX_AGE_S, signSession, verifySession } from "@/lib/hosted/session";
import { config as proxyConfig, proxy } from "@/proxy";

const SECRET = "test-session-secret-0123456789-abcdefghijklmnop";
const PASSWORD = "correct horse battery staple";
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

let HASH = "";
beforeEach(async () => {
  HASH ||= await hashPassword(PASSWORD, { cost: 1024 });
});

const hostedEnv = () => ({ AIGL_HOSTED: "1", AIGL_DEMO_PASSWORD_HASH: HASH, AIGL_SESSION_SECRET: SECRET, AIGL_DATA_DIR: "/data" });

describe("hosted configuration", () => {
  it("is local, with nothing required, when AIGL_HOSTED is unset or empty", () => {
    for (const v of [undefined, ""]) expect(readHostedConfig({ AIGL_HOSTED: v })).toEqual({ mode: "local" });
  });

  it("accepts only 1 as hosted: any other AIGL_HOSTED value is a configuration error, and the gate fails closed on it", () => {
    for (const v of ["0", "true", "false", "yes", " 1", "TRUE"]) {
      expect(() => readHostedConfig({ ...hostedEnv(), AIGL_HOSTED: v })).toThrow(/AIGL_HOSTED must be 1/);
      expect(gateRequest({ method: "GET", pathname: "/login", search: "", isServerAction: false, sessionToken: undefined }, { ...hostedEnv(), AIGL_HOSTED: v }, NOW)).toEqual({ action: "deny", status: 503 });
    }
  });

  it("refuses hosted mode without the password hash, the session secret or the data directory, naming each", () => {
    expect(() => readHostedConfig({ AIGL_HOSTED: "1" })).toThrow(HostedConfigError);
    try {
      readHostedConfig({ AIGL_HOSTED: "1" });
    } catch (e) {
      expect((e as Error).message).toMatch(/AIGL_DEMO_PASSWORD_HASH/);
      expect((e as Error).message).toMatch(/AIGL_SESSION_SECRET/);
      expect((e as Error).message).toMatch(/AIGL_DATA_DIR/);
    }
  });

  it("refuses a short session secret, a hash that is not an scrypt hash, a relative data directory and an unknown AIGL_HOSTED value", () => {
    expect(() => readHostedConfig({ ...hostedEnv(), AIGL_SESSION_SECRET: "short" })).toThrow(/at least 32/);
    expect(() => readHostedConfig({ ...hostedEnv(), AIGL_DEMO_PASSWORD_HASH: "plaintext-password" })).toThrow(/npm run hosted:hash-password/);
    expect(() => readHostedConfig({ ...hostedEnv(), AIGL_DATA_DIR: "data" })).toThrow(/absolute/);
    expect(() => readHostedConfig({ ...hostedEnv(), AIGL_HOSTED: "yes" })).toThrow(/AIGL_HOSTED/);
  });

  it("accepts a complete hosted configuration", () => {
    expect(readHostedConfig(hostedEnv())).toEqual({ mode: "hosted", passwordHash: HASH, sessionSecret: SECRET, dataDir: "/data" });
  });

  it("the hosted start check exits non-zero and names the missing variables", () => {
    const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    const r = spawnSync(tsx, [path.join(process.cwd(), "scripts", "hosted-check.ts")], { env: { PATH: process.env.PATH, NODE_ENV: "test", AIGL_HOSTED: "1" }, encoding: "utf8" });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/AIGL_DEMO_PASSWORD_HASH/);
    expect(r.stderr).toMatch(/AIGL_SESSION_SECRET/);
  });

  it("the hosted start check refuses to run without AIGL_HOSTED=1", () => {
    const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    const r = spawnSync(tsx, [path.join(process.cwd(), "scripts", "hosted-check.ts")], { env: { PATH: process.env.PATH, NODE_ENV: "test" }, encoding: "utf8" });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/AIGL_HOSTED=1/);
  });
});

describe("password hash", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    expect(HASH).toMatch(/^scrypt:/);
    expect(HASH).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, HASH)).toBe(true);
    expect(await verifyPassword(PASSWORD + " ", HASH)).toBe(false);
    expect(await verifyPassword("", HASH)).toBe(false);
  });

  it("salts every hash and rejects a malformed one without throwing", async () => {
    expect(await hashPassword(PASSWORD, { cost: 1024 })).not.toBe(HASH);
    expect(await verifyPassword(PASSWORD, "scrypt:1024:8:1:AAAA")).toBe(false);
    expect(await verifyPassword(PASSWORD, "bcrypt$whatever")).toBe(false);
  });

  it("the hash script prints a hash of the password read from stdin", async () => {
    const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    const r = spawnSync(tsx, [path.join(process.cwd(), "scripts", "hosted-hash-password.ts")], { input: `${PASSWORD}\n`, env: { PATH: process.env.PATH, NODE_ENV: "test" }, encoding: "utf8" });
    expect(r.status).toBe(0);
    const printed = r.stdout.trim().split("\n").pop()!;
    expect(await verifyPassword(PASSWORD, printed)).toBe(true);
    expect(r.stdout).not.toContain(PASSWORD);
  });
});

describe("session token", () => {
  it("verifies a token it signed until it expires", () => {
    const token = signSession(SECRET, NOW);
    expect(verifySession(token, SECRET, NOW)).toBe(true);
    expect(verifySession(token, SECRET, NOW + (SESSION_MAX_AGE_S - 1) * 1000)).toBe(true);
    expect(verifySession(token, SECRET, NOW + (SESSION_MAX_AGE_S + 1) * 1000)).toBe(false);
  });

  it("rejects a token signed with another secret, a tampered expiry and garbage", () => {
    const token = signSession(SECRET, NOW);
    expect(verifySession(token, SECRET.replace("t", "T"), NOW)).toBe(false);
    const [v, exp, sig] = token.split(".");
    expect(verifySession(`${v}.${Number(exp) + 999_999}.${sig}`, SECRET, NOW)).toBe(false);
    for (const bad of ["", "x", "v1..", "v1.abc.def", undefined]) expect(verifySession(bad, SECRET, NOW)).toBe(false);
  });
});

describe("login rate limit", () => {
  it("blocks a client after five failures in fifteen minutes and lets it in again after the window", () => {
    const rl = new LoginRateLimiter();
    for (let i = 0; i < 5; i++) {
      expect(rl.check("1.2.3.4", NOW).allowed).toBe(true);
      rl.fail("1.2.3.4", NOW);
    }
    const blocked = rl.check("1.2.3.4", NOW + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterS).toBeGreaterThan(0);
    expect(rl.check("5.6.7.8", NOW + 1000).allowed).toBe(true);
    expect(rl.check("1.2.3.4", NOW + 15 * 60 * 1000 + 1).allowed).toBe(true);
  });

  it("caps failures across all clients, so rotating addresses does not give unlimited guesses", () => {
    const rl = new LoginRateLimiter({ perClient: 5, global: 20 });
    for (let i = 0; i < 20; i++) rl.fail(`10.0.0.${i}`, NOW);
    expect(rl.check("10.0.1.1", NOW).allowed).toBe(false);
  });

  it("a successful login clears that client's failures", () => {
    const rl = new LoginRateLimiter();
    for (let i = 0; i < 4; i++) rl.fail("1.2.3.4", NOW);
    rl.succeed("1.2.3.4");
    for (let i = 0; i < 4; i++) rl.fail("1.2.3.4", NOW);
    expect(rl.check("1.2.3.4", NOW).allowed).toBe(true);
  });
});

describe("request gate", () => {
  const req = (over: Partial<Parameters<typeof gateRequest>[0]> = {}) => ({ method: "GET", pathname: "/dashboard", search: "", isServerAction: false, sessionToken: undefined, ...over });

  it("lets every request through, with no login, in local mode", () => {
    for (const r of [req(), req({ method: "POST", isServerAction: true }), req({ pathname: "/api/export/backup" }), req({ pathname: "/login" })]) {
      expect(gateRequest(r, {}, NOW)).toEqual({ action: "next" });
    }
  });

  it("redirects an unauthenticated page request to the login, keeping where it was going", () => {
    expect(gateRequest(req({ pathname: "/library", search: "?q=gdpr" }), hostedEnv(), NOW)).toEqual({ action: "redirect", location: "/login?next=%2Flibrary%3Fq%3Dgdpr" });
  });

  it("refuses an unauthenticated server action, any other POST and an API route with 401", () => {
    expect(gateRequest(req({ method: "POST", isServerAction: true }), hostedEnv(), NOW)).toEqual({ action: "deny", status: 401 });
    expect(gateRequest(req({ method: "POST", pathname: "/compliance" }), hostedEnv(), NOW)).toEqual({ action: "deny", status: 401 });
    expect(gateRequest(req({ pathname: "/api/export/backup" }), hostedEnv(), NOW)).toEqual({ action: "deny", status: 401 });
  });

  it("keeps TIDE behind the same login: its dashboard and its repository pages and forms", () => {
    expect(gateRequest(req({ pathname: "/tide" }), hostedEnv(), NOW)).toEqual({ action: "redirect", location: "/login?next=%2Ftide" });
    expect(gateRequest(req({ pathname: "/compliance/repositories", search: "?ws=_tide" }), hostedEnv(), NOW)).toEqual({ action: "redirect", location: "/login?next=%2Fcompliance%2Frepositories%3Fws%3D_tide" });
    expect(gateRequest(req({ method: "POST", pathname: "/compliance/repositories", isServerAction: true }), hostedEnv(), NOW)).toEqual({ action: "deny", status: 401 });
    expect(gateRequest(req({ pathname: "/tide", sessionToken: signSession(SECRET, NOW) }), hostedEnv(), NOW)).toEqual({ action: "next" });
  });

  it("refuses a server action sent as GET-looking request with an action header", () => {
    expect(gateRequest(req({ isServerAction: true }), hostedEnv(), NOW)).toEqual({ action: "deny", status: 401 });
  });

  it("refuses an expired or forged session like a missing one", () => {
    const expired = signSession(SECRET, NOW - (SESSION_MAX_AGE_S + 10) * 1000);
    expect(gateRequest(req({ sessionToken: expired }), hostedEnv(), NOW).action).toBe("redirect");
    expect(gateRequest(req({ sessionToken: signSession("another-secret-that-is-long-enough-000", NOW) }), hostedEnv(), NOW).action).toBe("redirect");
  });

  it("lets a valid session through, pages, actions and API routes alike", () => {
    const sessionToken = signSession(SECRET, NOW);
    for (const r of [req({ sessionToken }), req({ method: "POST", isServerAction: true, sessionToken }), req({ pathname: "/api/export/backup", sessionToken })]) {
      expect(gateRequest(r, hostedEnv(), NOW)).toEqual({ action: "next" });
    }
  });

  it("leaves only the login page, the login and logout endpoints, the health check and TIDE's two key-authenticated endpoints public", () => {
    expect([...PUBLIC_PATHS].sort()).toEqual(["/api/auth/login", "/api/auth/logout", "/api/health", "/api/tide/checker", "/api/tide/intake", "/login"]);
    // TIDE: only the exact intake and checker paths; the dashboard and anything else under /api/tide stay behind the login.
    expect(gateRequest(req({ pathname: "/api/tide/intake", method: "POST" }), hostedEnv(), NOW)).toEqual({ action: "next" });
    expect(gateRequest(req({ pathname: "/api/tide/checker", method: "GET" }), hostedEnv(), NOW)).toEqual({ action: "next" });
    for (const pathname of ["/api/tide", "/api/tide/intake/x", "/api/tide/repos", "/api/tide/intake/../repos"]) expect(gateRequest(req({ pathname, method: "POST" }), hostedEnv(), NOW).action, pathname).toBe("deny");
    expect(gateRequest(req({ pathname: "/tide" }), hostedEnv(), NOW).action).toBe("redirect");
    expect(gateRequest(req({ pathname: "/tide", method: "POST", isServerAction: true }), hostedEnv(), NOW)).toEqual({ action: "deny", status: 401 });
    for (const pathname of PUBLIC_PATHS) expect(gateRequest(req({ pathname, method: pathname === "/login" ? "GET" : "POST" }), hostedEnv(), NOW)).toEqual({ action: "next" });
    // Not a prefix match: a path under or beside a public path is still gated.
    expect(gateRequest(req({ pathname: "/login/../dashboard" }), hostedEnv(), NOW).action).toBe("redirect");
    expect(gateRequest(req({ pathname: "/api/health/x" }), hostedEnv(), NOW).action).toBe("deny");
    expect(gateRequest(req({ pathname: "/loginx" }), hostedEnv(), NOW).action).toBe("redirect");
  });

  it("fails closed when hosted mode is on but misconfigured", () => {
    expect(gateRequest(req(), { AIGL_HOSTED: "1" }, NOW)).toEqual({ action: "deny", status: 503 });
    expect(gateRequest(req({ pathname: "/login" }), { AIGL_HOSTED: "1" }, NOW)).toEqual({ action: "deny", status: 503 });
  });

  it("only follows a same-site relative path after login", () => {
    expect(safeNextPath("/library?q=1")).toBe("/library?q=1");
    for (const bad of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/login"]) expect(safeNextPath(bad)).toBe("/dashboard");
    // Browsers drop tab, CR and LF from URLs, so these would become //evil.example after the redirect.
    for (const bad of ["/\t/evil.example", "/\n/evil.example", "/\r/evil.example", "/%09/evil.example".replace("%09", "\t"), "/\u0000x"]) expect(safeNextPath(bad)).toBe("/dashboard");
    expect(safeNextPath("/library/../login")).toBe("/dashboard");
  });
});

describe("proxy (the Next.js entry point)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const stubHosted = () => {
    for (const [k, v] of Object.entries(hostedEnv())) vi.stubEnv(k, v);
  };

  it("runs on every path except Next's static files and the favicon", () => {
    const matcher = (proxyConfig as { matcher: string[] }).matcher;
    expect(matcher).toHaveLength(1);
    const re = new RegExp(`^${matcher[0]}$`);
    for (const p of ["/", "/dashboard", "/api/export/backup", "/matters/x/files", "/login"]) expect(re.test(p)).toBe(true);
    for (const p of ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico"]) expect(re.test(p)).toBe(false);
  });

  it("in local mode passes a page and a server action through untouched", () => {
    vi.stubEnv("AIGL_HOSTED", "");
    const page = proxy(new NextRequest("http://127.0.0.1:3000/dashboard"));
    expect(page.headers.get("x-middleware-next")).toBe("1");
    const action = proxy(new NextRequest("http://127.0.0.1:3000/compliance", { method: "POST", headers: { "next-action": "abc123" } }));
    expect(action.headers.get("x-middleware-next")).toBe("1");
  });

  it("in hosted mode redirects a page and refuses a server action without a session", () => {
    stubHosted();
    const page = proxy(new NextRequest("https://demo.example/dashboard"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("https://demo.example/login?next=%2Fdashboard");
    const action = proxy(new NextRequest("https://demo.example/compliance", { method: "POST", headers: { "next-action": "abc123" } }));
    expect(action.status).toBe(401);
  });

  it("in hosted mode passes a request with a valid session cookie", () => {
    stubHosted();
    const token = signSession(SECRET, Date.now());
    const action = proxy(new NextRequest("https://demo.example/compliance", { method: "POST", headers: { "next-action": "abc123", cookie: `${SESSION_COOKIE}=${token}` } }));
    expect(action.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("login and logout endpoints", () => {
  afterEach(() => vi.unstubAllEnvs());
  const stubHosted = () => {
    for (const [k, v] of Object.entries(hostedEnv())) vi.stubEnv(k, v);
  };
  const loginRequest = (password: string, ip: string, next = "/library") => {
    const body = new URLSearchParams({ password, next });
    return new NextRequest("https://demo.example/api/auth/login", { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": `${ip}, 10.0.0.1` } });
  };

  it("sets a signed, HttpOnly, Secure, SameSite session cookie for the right password and goes where the user was going", async () => {
    stubHosted();
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(loginRequest(PASSWORD, "198.51.100.1"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/library");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Path=\//);
    const token = decodeURIComponent(cookie.split(";")[0].split("=").slice(1).join("="));
    expect(verifySession(token, SECRET, Date.now())).toBe(true);
  });

  it("sends a wrong password back to the login with an error and no cookie", async () => {
    stubHosted();
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(loginRequest("wrong", "198.51.100.2"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/login?error=invalid&next=%2Flibrary");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("refuses further attempts from a client after five failures, even with the right password", async () => {
    stubHosted();
    const { POST } = await import("@/app/api/auth/login/route");
    for (let i = 0; i < 5; i++) await POST(loginRequest("wrong", "198.51.100.3"));
    const res = await POST(loginRequest(PASSWORD, "198.51.100.3"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/error=rate/);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("counts concurrent attempts before the slow password check, so a burst cannot exceed the limit", async () => {
    stubHosted();
    const { POST } = await import("@/app/api/auth/login/route");
    const results = await Promise.all(Array.from({ length: 12 }, () => POST(loginRequest("wrong", "198.51.100.5"))));
    const rated = results.filter((r) => /error=rate/.test(r.headers.get("location") ?? "")).length;
    expect(rated).toBe(7);
  });

  it("is not available in local mode", async () => {
    vi.stubEnv("AIGL_HOSTED", "");
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(loginRequest(PASSWORD, "198.51.100.4"));
    expect(res.status).toBe(404);
  });

  it("logout clears the cookie and returns to the login", async () => {
    stubHosted();
    const { POST } = await import("@/app/api/auth/logout/route");
    const res = await POST();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/login");
    expect(res.headers.get("set-cookie")).toMatch(new RegExp(`^${SESSION_COOKIE}=;.*Max-Age=0`, "i"));
  });

  it("the health check answers without a session and says nothing about the data", async () => {
    stubHosted();
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
