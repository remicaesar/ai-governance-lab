import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withTempData } from "./actions/harness";

vi.mock("server-only", () => ({}));

import { getTideDb } from "@/lib/db";
import { tideCheckerBuilds } from "@/lib/db/schema";
import { hashPassword } from "@/lib/hosted/password";
import * as tide from "@/lib/services/tide";
import { INTAKE_SCHEMA_ID, MAX_INTAKE_BYTES } from "@/lib/tide/schema";
import { proxy } from "@/proxy";

/**
 * The intake and checker routes as Next.js runs them, in hosted mode: the
 * proxy lets them through without a session (the Action has none), and the
 * route itself refuses anything without the repository's key. Every other
 * request still needs the login. TIDE's file is under a temporary directory.
 */
const temp = withTempData();
afterEach(() => vi.unstubAllEnvs());

async function stubHosted() {
  vi.stubEnv("AIGL_HOSTED", "1");
  vi.stubEnv("AIGL_DEMO_PASSWORD_HASH", await hashPassword("pw", { cost: 1024 }));
  vi.stubEnv("AIGL_SESSION_SECRET", "test-session-secret-0123456789-abcdefghijklmnop");
  vi.stubEnv("AIGL_DATA_DIR", temp.dir());
}

const summary = {
  schema: INTAKE_SCHEMA_ID,
  repository: "owner/route-test",
  checkRun: {
    event: "pull_request",
    pullRequest: { number: 3, title: "Route test", author: "owner", url: "https://github.com/owner/route-test/pull/3", baseRef: "main", headRef: "t", state: "open" },
    headSha: "d".repeat(40),
    baseSha: "e".repeat(40),
    failOn: "high",
    exitCode: 0,
    scannerVersion: "m11.6a",
    counts: { added: 0, removed: 0, changed: 0, unchanged: 4, high: 0, medium: 0, low: 0 },
    changes: [],
    ranAt: "2026-12-02T12:00:00.000Z",
    runUrl: "https://github.com/owner/route-test/actions/runs/9",
  },
};

const post = (key: string | null, body: string, headers: Record<string, string> = {}) =>
  new NextRequest("https://demo.example/api/tide/intake", { method: "POST", body, headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers } });

describe("POST /api/tide/intake in hosted mode", () => {
  it("passes the login gate without a session, while the dashboard and its actions stay gated", async () => {
    await stubHosted();
    expect(proxy(post(null, "{}")).headers.get("x-middleware-next")).toBe("1");
    expect(proxy(new NextRequest("https://demo.example/api/tide/checker")).headers.get("x-middleware-next")).toBe("1");
    expect(proxy(new NextRequest("https://demo.example/tide")).status).toBe(307);
    expect(proxy(new NextRequest("https://demo.example/tide", { method: "POST", headers: { "next-action": "x" } })).status).toBe(401);
  });

  it("refuses a missing or bad key with 401, an oversized body with 413, a malformed one with 400, and stores a good one", async () => {
    await stubHosted();
    const { POST } = await import("@/app/api/tide/intake/route");
    const { repo, key } = tide.connectRepository(getTideDb(), { fullName: "owner/route-test" });
    const good = JSON.stringify(summary);

    const none = await POST(post(null, good));
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe("Bearer");
    expect(await none.json()).toEqual({ ok: false, error: expect.stringMatching(/repository key/) });
    expect((await POST(post("tide_1_" + "A".repeat(43), good))).status).toBe(401);
    expect((await POST(post(key, "x".repeat(MAX_INTAKE_BYTES + 1)))).status).toBe(413);
    expect((await POST(post(key, "{broken"))).status).toBe(400);
    expect(tide.listCheckRuns(getTideDb(), repo.id)).toEqual([]);

    const ok = await POST(post(key, good));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const answer = await ok.json();
    expect(answer).toEqual({ ok: true, checkRunId: expect.any(Number), duplicate: false });
    expect(await (await POST(post(key, good))).json()).toEqual({ ...answer, duplicate: true });
    expect(tide.tideDashboard(getTideDb()).repos[0]).toMatchObject({ awaitingFirstCheck: false, latestCheck: { outcome: "passed", pullRequest: { number: 3 } } });

    tide.untrackRepository(getTideDb(), repo.id);
    expect((await POST(post(key, good))).status).toBe(401);
  });

  it("GET /api/tide/checker refuses a request without a valid key", async () => {
    await stubHosted();
    const { GET } = await import("@/app/api/tide/checker/route");
    const res = await GET(new NextRequest("https://demo.example/api/tide/checker"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: expect.any(String) });
  });

  it("GET /api/tide/checker serves the requested archived hash and reports an unknown one", async () => {
    await stubHosted();
    const { GET } = await import("@/app/api/tide/checker/route");
    const { key } = tide.connectRepository(getTideDb(), { fullName: "owner/checker-route" });
    const bytes = Buffer.from("// archived checker route fixture\n");
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    getTideDb().insert(tideCheckerBuilds).values({ sha256, bytes }).run();
    const request = (sha: string, authorized = true) => new NextRequest(`https://demo.example/api/tide/checker?sha=${sha}`, {
      headers: authorized ? { authorization: `Bearer ${key}` } : {},
    });
    const ok = await GET(request(sha256));
    expect(ok.status).toBe(200);
    expect(Buffer.from(await ok.arrayBuffer())).toEqual(bytes);
    expect(ok.headers.get("x-checker-sha256")).toBe(sha256);
    expect((await GET(request(sha256, false))).status).toBe(401);
    const unknown = await GET(request("0".repeat(64)));
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ ok: false, error: expect.stringMatching(/Copy the current workflow/) });
    expect((await GET(request("invalid"))).status).toBe(400);
  });
});
