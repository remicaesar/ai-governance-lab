import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import * as tide from "@/lib/services/tide";
import { handleIntake, type IntakeRequest } from "@/lib/tide/intake";
import { handleCheckerDownload, recordCheckerBuild, storedCheckerBuild } from "@/lib/tide/checker";
import { hashRepositoryKey, parseRepositoryKey, REPOSITORY_KEY_RE } from "@/lib/tide/key";
import { TideRateLimiter } from "@/lib/tide/rate-limit";
import { INTAKE_SCHEMA_ID, MAX_INTAKE_BYTES } from "@/lib/tide/schema";

/**
 * TIDE 2 (EMI-101): connecting a repository issues a per-repository key, shown
 * once and stored only as a hash; the intake endpoint receives the GitHub
 * Action's summary authenticated by that key alone, refuses a bad or revoked
 * key (401), an oversized body (413), a malformed body (400) and a burst
 * (429), and stores a good submission once per (repository, pull request,
 * head commit).
 */
let base: string;
let db: DB;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-tide-intake-"));
  db = openDatabase(path.join(base, "tide", "tide.sqlite"), { seed: false });
});
afterEach(() => {
  db.$client.close();
  fs.rmSync(base, { recursive: true, force: true });
});

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const SHA_C = "c".repeat(40);

const change = (over: Partial<tide.ChangeInput> = {}): tide.ChangeInput => ({
  kind: "added",
  significance: "high",
  rule: "provider-new",
  reason: "a new model provider",
  category: "provider",
  subject: "mistral",
  filePath: "src/fallback.ts",
  lineStart: 1,
  lineEnd: 1,
  evidence: 'import { Mistral } from "@mistralai/mistralai";',
  detectorId: "providers",
  changes: [],
  ...over,
});

const checkRun = (over: Partial<tide.CheckRunInput> = {}): tide.CheckRunInput => ({
  event: "pull_request",
  pullRequest: { number: 7, title: "Add a fallback model", author: "owner", url: "https://github.com/owner/acme/pull/7", baseRef: "main", headRef: "fallback", state: "open" },
  headSha: SHA_B,
  baseSha: SHA_A,
  failOn: "high",
  exitCode: 1,
  scannerVersion: "m11.6a",
  counts: { added: 1, removed: 0, changed: 0, unchanged: 10, high: 1, medium: 0, low: 0 },
  limitsHit: [],
  warnings: [],
  error: "",
  changes: [change()],
  ranAt: "2026-12-02T10:00:00.000Z",
  runUrl: "https://github.com/owner/acme/actions/runs/1",
  ...over,
});

/** An intake body; links point into `repository` unless `over` says otherwise. */
const body = (over: Partial<tide.CheckRunInput> = {}, repository = "owner/acme") => {
  const run = checkRun(over);
  const relink = (url: string) => url.replace("github.com/owner/acme/", `github.com/${repository}/`);
  return { schema: INTAKE_SCHEMA_ID, repository, checkRun: { ...run, runUrl: relink(run.runUrl!), pullRequest: run.pullRequest ? { ...run.pullRequest, url: relink(run.pullRequest.url!) } : null } };
};

function stream(text: string, chunk = 64 * 1024): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new ReadableStream({
    pull(c) {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.subarray(at, at + chunk));
      at += chunk;
    },
  });
}

const request = (key: string | null, payload: unknown, opts: { contentType?: string | null; contentLength?: boolean; client?: string } = {}): IntakeRequest => {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return {
    client: opts.client ?? "192.0.2.1",
    authorization: key === null ? null : `Bearer ${key}`,
    contentType: opts.contentType === undefined ? "application/json" : opts.contentType,
    contentLength: opts.contentLength === false ? null : String(Buffer.byteLength(text)),
    body: stream(text),
  };
};

const limiter = () => new TideRateLimiter({ perKey: 1000, global: 1000, failuresPerClient: 1000, failuresGlobal: 1000 });

describe("the repository key", () => {
  it("is issued once at connect, random and high-entropy, and stored only as its hash", () => {
    const { repo, key } = tide.connectRepository(db, { fullName: "owner/acme", defaultBranch: "main" });
    expect(key).toMatch(REPOSITORY_KEY_RE);
    expect(parseRepositoryKey(key)).toEqual({ repoId: repo.id });
    const stored = tide.getTrackedRepository(db, repo.id)!;
    expect(stored.keyHash).toBe(hashRepositoryKey(key));
    const secret = REPOSITORY_KEY_RE.exec(key)![2];
    expect(stored.keyHash).not.toContain(secret);
    expect(stored.keyIssuedAt).not.toBeNull();
    expect(stored.defaultBranch).toBe("main");
    const other = tide.connectRepository(db, { fullName: "owner/other" }).key;
    expect(other).not.toBe(key);
    // 32 random bytes, base64url.
    expect(Buffer.from(secret, "base64url")).toHaveLength(32);

    // Never in the database, the audit trail or the backup in plain form.
    const dump = JSON.stringify({ backup: fullBackup(db), audit: listAudit(db), rows: db.select().from(s.tideRepos).all() });
    expect(dump).not.toContain(key);
    expect(dump).not.toContain(other);
    expect(JSON.stringify(listAudit(db))).not.toContain(stored.keyHash);
    // The audit trail ends with the key issued, as the stored row has it.
    const last = listAudit(db).filter((a) => a.entity === "tide_repo" && a.entityId === repo.id).at(-1)!;
    expect(last.action).toBe("update");
    expect(last.after).toMatchObject({ hasKey: true, keyIssuedAt: stored.keyIssuedAt });
  });

  it("authenticates only the current key of a tracked repository", () => {
    const { repo, key } = tide.connectRepository(db, { fullName: "owner/acme" });
    expect(tide.authenticateRepositoryKey(db, key)?.id).toBe(repo.id);
    const tampered = key.slice(0, -1) + (key.endsWith("A") ? "B" : "A");
    expect(tide.authenticateRepositoryKey(db, tampered)).toBeNull();
    expect(tide.authenticateRepositoryKey(db, key.replace(`tide_${repo.id}_`, `tide_${repo.id + 1}_`))).toBeNull();
    expect(tide.authenticateRepositoryKey(db, "")).toBeNull();
    expect(tide.authenticateRepositoryKey(db, "not a key")).toBeNull();

    const rotated = tide.rotateRepositoryKey(db, repo.id);
    expect(rotated).not.toBe(key);
    expect(tide.authenticateRepositoryKey(db, key)).toBeNull();
    expect(tide.authenticateRepositoryKey(db, rotated)?.id).toBe(repo.id);
    expect(listAudit(db).filter((r) => r.entity === "tide_repo").map((r) => r.action)).toEqual(["create", "update", "update"]);
    expect(JSON.stringify(listAudit(db))).not.toContain(rotated);

    // Untracking revokes the key.
    tide.untrackRepository(db, repo.id);
    expect(tide.authenticateRepositoryKey(db, rotated)).toBeNull();
    expect(db.select().from(s.tideRepos).all()[0].keyHash).toBe("");
    expect(() => tide.rotateRepositoryKey(db, repo.id)).toThrow(/Unknown tracked repository/);
  });

  it("a repository tracked before TIDE 2 has no key until one is issued", () => {
    const repo = tide.trackRepository(db, { fullName: "owner/acme" });
    expect(repo.keyHash).toBe("");
    const key = tide.rotateRepositoryKey(db, repo.id);
    expect(tide.authenticateRepositoryKey(db, key)?.id).toBe(repo.id);
  });
});

describe("receiving a check run", () => {
  it("is idempotent per (repository, pull request, head commit), and still updates the pull request's state", () => {
    const { repo } = tide.connectRepository(db, { fullName: "owner/acme" });
    const first = tide.receiveCheckRun(db, repo.id, checkRun());
    expect(first.duplicate).toBe(false);
    const again = tide.receiveCheckRun(db, repo.id, checkRun({ ranAt: "2026-12-02T10:05:00.000Z" }));
    expect(again).toMatchObject({ duplicate: true, run: { id: first.run.id } });
    expect(tide.listCheckRuns(db, repo.id)).toHaveLength(1);
    expect(db.select().from(s.tideChanges).all()).toHaveLength(1);

    const merged = tide.receiveCheckRun(db, repo.id, checkRun({ pullRequest: { ...checkRun().pullRequest!, state: "merged" } }));
    expect(merged.duplicate).toBe(true);
    expect(tide.listPullRequests(db, repo.id)[0].state).toBe("merged");

    // A new head commit is a new run; the same head on another pull request is too.
    expect(tide.receiveCheckRun(db, repo.id, checkRun({ headSha: SHA_C })).duplicate).toBe(false);
    expect(tide.receiveCheckRun(db, repo.id, checkRun({ pullRequest: { ...checkRun().pullRequest!, number: 8, url: "https://github.com/owner/acme/pull/8" } })).duplicate).toBe(false);
    expect(tide.listCheckRuns(db, repo.id)).toHaveLength(3);
  });

  it("replaces nothing but stores a completed run after an errored one for the same head commit", () => {
    const { repo } = tide.connectRepository(db, { fullName: "owner/acme" });
    const errored = tide.receiveCheckRun(db, repo.id, checkRun({ exitCode: 2, counts: null, changes: [], error: "git could not read the base" }));
    expect(errored.duplicate).toBe(false);
    expect(tide.receiveCheckRun(db, repo.id, checkRun({ exitCode: 2, counts: null, changes: [], error: "again" })).duplicate).toBe(true);
    const completed = tide.receiveCheckRun(db, repo.id, checkRun());
    expect(completed.duplicate).toBe(false);
    // Once completed, a later error for the same head is a duplicate of the completed run.
    expect(tide.receiveCheckRun(db, repo.id, checkRun({ exitCode: 2, counts: null, changes: [], error: "late" }))).toMatchObject({ duplicate: true, run: { id: completed.run.id } });
    expect(tide.listCheckRuns(db, repo.id).map((r) => r.outcome).sort()).toEqual(["error", "failed"]);
  });
});

describe("the intake endpoint (handleIntake)", () => {
  it("stores a good submission and the dashboard shows it", async () => {
    const { repo, key } = tide.connectRepository(db, { fullName: "owner/acme" });
    expect(tide.tideDashboard(db).repos[0]).toMatchObject({ trackedRepoId: repo.id, latestCheck: null, awaitingFirstCheck: true });
    const res = await handleIntake(db, request(key, body()), limiter());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, checkRunId: expect.any(Number), duplicate: false });
    const d = tide.tideDashboard(db);
    expect(d.repos[0]).toMatchObject({ awaitingFirstCheck: false, openPullRequests: 1, latestCheck: { outcome: "failed", high: 1, pullRequest: { number: 7 } }, openHigh: { total: 1, fromPullRequests: 1 } });
    expect(d.feed.high.items[0]).toMatchObject({ subject: "mistral", source: { kind: "check" } });
  });

  it("stores the M3 categories, the old ones and a category it does not know as sent (intake stays aigl-tide-intake/1)", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const cats = ["provider", "framework", "biometric", "prompt", "infrastructure", "documentation"];
    const changes = cats.map((category, i) => change({ significance: "low", rule: "other", category, subject: `s${i}`, evidence: i === 3 ? 'prompt sha256:0123456789abcdef (120 chars) SYSTEM_PROMPT: "You are W…"' : "x" }));
    const res = await handleIntake(db, request(key, body({ changes, exitCode: 0, counts: { added: cats.length, removed: 0, changed: 0, unchanged: 0, high: 0, medium: 0, low: cats.length } })), limiter());
    expect(res.status).toBe(200);
    expect(db.select().from(s.tideChanges).all().map((c) => c.category).sort()).toEqual([...cats].sort());
  });

  it("answers a duplicate submission with the stored run and stores nothing new", async () => {
    const { repo, key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const a = await handleIntake(db, request(key, body()), limiter());
    const b = await handleIntake(db, request(key, body()), limiter());
    expect(b).toMatchObject({ status: 200, body: { ok: true, duplicate: true, checkRunId: (a.body as { checkRunId: number }).checkRunId } });
    expect(tide.listCheckRuns(db, repo.id)).toHaveLength(1);
  });

  it("refuses a missing, malformed, wrong or unknown key with 401 and stores nothing", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    for (const k of [null, "", "nonsense", key.slice(0, -2) + "zz", key.replace(/^tide_\d+_/, "tide_999_")]) {
      const res = await handleIntake(db, request(k, body()), limiter());
      expect(res.status, String(k)).toBe(401);
      expect(res.headers?.["WWW-Authenticate"]).toBe("Bearer");
      expect(res.body).toEqual({ ok: false, error: expect.any(String) });
    }
    const basic = await handleIntake(db, { ...request(key, body()), authorization: `Basic ${key}` }, limiter());
    expect(basic.status).toBe(401);
    expect(db.select().from(s.tideCheckRuns).all()).toEqual([]);
  });

  it("refuses a revoked key (untracked repository) and a rotated-out key with 401", async () => {
    const a = tide.connectRepository(db, { fullName: "owner/acme" });
    tide.untrackRepository(db, a.repo.id);
    expect((await handleIntake(db, request(a.key, body()), limiter())).status).toBe(401);
    const b = tide.connectRepository(db, { fullName: "owner/beta" });
    tide.rotateRepositoryKey(db, b.repo.id);
    expect((await handleIntake(db, request(b.key, body({}, "owner/beta")), limiter())).status).toBe(401);
    expect(db.select().from(s.tideCheckRuns).all()).toEqual([]);
  });

  it("refuses an oversized body with 413, whether or not it declares its length", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const big = JSON.stringify({ ...body(), padding: "x".repeat(MAX_INTAKE_BYTES) });
    const declared = await handleIntake(db, request(key, big), limiter());
    expect(declared.status).toBe(413);
    const chunked = await handleIntake(db, request(key, big, { contentLength: false }), limiter());
    expect(chunked.status).toBe(413);
    // A body that lies about its length is still cut off at the cap.
    const lying = await handleIntake(db, { ...request(key, big), contentLength: "100" }, limiter());
    expect(lying.status).toBe(413);
    expect(db.select().from(s.tideCheckRuns).all()).toEqual([]);
  });

  it("refuses a malformed body with 400: not JSON, the wrong shape, an unknown field, or a contradictory run", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const cases: [string, unknown][] = [
      ["not JSON", "{not json"],
      ["empty", ""],
      ["wrong schema id", { ...body(), schema: "something-else/9" }],
      ["no check run", { schema: INTAKE_SCHEMA_ID, repository: "owner/acme" }],
      ["unknown field", { ...body(), extra: 1 }],
      ["bad sha", body({ headSha: "zz" })],
      ["non-github link", body({ runUrl: "https://evil.example/runs/1" })],
    ];
    for (const [label, payload] of cases) {
      const res = await handleIntake(db, request(key, payload), limiter());
      expect(res.status, label).toBe(400);
      expect(res.body, label).toEqual({ ok: false, error: expect.any(String) });
    }
    const contradictory = await handleIntake(db, request(key, body({ exitCode: 0 })), limiter());
    expect(contradictory.status).toBe(422);
    expect(db.select().from(s.tideCheckRuns).all()).toEqual([]);
  });

  it("refuses a body that is not JSON by content type with 415", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    expect((await handleIntake(db, request(key, body(), { contentType: "text/plain" }), limiter())).status).toBe(415);
    expect((await handleIntake(db, request(key, body(), { contentType: null }), limiter())).status).toBe(415);
    expect((await handleIntake(db, request(key, body(), { contentType: "application/json; charset=utf-8" }), limiter())).status).toBe(200);
  });

  it("refuses a summary for another repository than the key's, or links into another repository, with 409", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    expect((await handleIntake(db, request(key, body({}, "owner/other")), limiter())).status).toBe(409);
    expect((await handleIntake(db, request(key, body({ runUrl: "https://github.com/owner/other/actions/runs/1" })), limiter())).status).toBe(409);
    const pr = { ...checkRun().pullRequest!, url: "https://github.com/owner/other/pull/7" };
    expect((await handleIntake(db, request(key, body({ pullRequest: pr })), limiter())).status).toBe(409);
    // GitHub names are case-insensitive.
    expect((await handleIntake(db, request(key, body({}, "Owner/ACME")), limiter())).status).toBe(200);
  });

  it("limits authenticated requests per key and overall with 429 and Retry-After", async () => {
    const a = tide.connectRepository(db, { fullName: "owner/acme" });
    const b = tide.connectRepository(db, { fullName: "owner/beta" });
    // Only authenticated requests count toward the key's and the overall budget.
    const lim = new TideRateLimiter({ perKey: 2, global: 3, windowMs: 60_000 });
    const t = 1_000_000;
    expect((await handleIntake(db, request(a.key, body()), lim, t)).status).toBe(200);
    expect((await handleIntake(db, request(a.key, body()), lim, t)).status).toBe(200);
    const perKey = await handleIntake(db, request(a.key, body()), lim, t);
    expect(perKey.status).toBe(429);
    expect(Number(perKey.headers?.["Retry-After"])).toBeGreaterThan(0);
    // Another key still has room per key, until the overall limit (the refused request above did not count).
    expect((await handleIntake(db, request(b.key, body({}, "owner/beta")), lim, t)).status).toBe(200);
    expect((await handleIntake(db, request(b.key, body({}, "owner/beta")), lim, t)).status).toBe(429);
    // The window passes.
    expect((await handleIntake(db, request(a.key, body()), lim, t + 60_001)).status).toBe(200);
  });

  it("limits failed authentication per client and overall, without using up a valid key's budget", async () => {
    const a = tide.connectRepository(db, { fullName: "owner/acme" });
    const lim = new TideRateLimiter({ perKey: 5, global: 5, failuresPerClient: 3, failuresGlobal: 6, windowMs: 60_000 });
    const t = 2_000_000;
    // A flood of bad keys from one address: 401, then 429 once its failures run out.
    for (let i = 0; i < 3; i++) expect((await handleIntake(db, request("nonsense", body(), { client: "198.51.100.9" }), lim, t)).status).toBe(401);
    const blocked = await handleIntake(db, request(a.key.slice(0, -1) + "x", body(), { client: "198.51.100.9" }), lim, t);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers?.["Retry-After"])).toBeGreaterThan(0);
    // Rotating addresses hits the overall failure cap.
    for (let i = 0; i < 3; i++) expect((await handleIntake(db, request(null, body(), { client: `203.0.113.${i}` }), lim, t)).status).toBe(401);
    expect((await handleIntake(db, request(null, body(), { client: "203.0.113.99" }), lim, t)).status).toBe(429);
    // The repository's own Action still gets through, from any address, even the flooding one.
    expect((await handleIntake(db, request(a.key, body(), { client: "198.51.100.9" }), lim, t)).status).toBe(200);
    expect((await handleIntake(db, request(a.key, body(), { client: "192.0.2.50" }), lim, t)).status).toBe(200);
  });
});

describe("the checker download (handleCheckerDownload)", () => {
  it("retains exact builds across deployments and database reopen, even without a current bundle", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const file = path.join(base, "current.mjs");
    const oldBytes = Buffer.from("console.log('old build');\n");
    fs.writeFileSync(file, oldBytes);
    const oldSha = createHash("sha256").update(oldBytes).digest("hex");
    expect(recordCheckerBuild(db, file)?.sha256).toBe(oldSha);
    recordCheckerBuild(db, file); // Recording twice keeps one immutable entry.
    expect(db.select().from(s.tideCheckerBuilds).all()).toHaveLength(1);
    fs.writeFileSync(file, "console.log('new build with different bytes');\n");
    const current = recordCheckerBuild(db, file)!;
    expect(current.sha256).not.toBe(oldSha);
    db.$client.close();
    db = openDatabase(path.join(base, "tide", "tide.sqlite"), { seed: false });
    expect(storedCheckerBuild(db, oldSha)?.bytes).toEqual(oldBytes);
    const download = (sha?: string) => handleCheckerDownload(db, `Bearer ${key}`, "192.0.2.1", limiter(), { file, sha });
    expect((await download()).bytes).toEqual(current.bytes);
    expect((await download(current.sha256)).bytes).toEqual(current.bytes);
    fs.unlinkSync(file);
    const old = await download(oldSha);
    expect(old.status).toBe(200);
    expect(old.bytes).toEqual(oldBytes);
    expect(old.headers["X-Checker-SHA256"]).toBe(oldSha);
    expect((await download()).status).toBe(503);
  });

  it("skips SQLite writes and blob re-reads when the current build is already archived", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const file = path.join(base, "current.mjs");
    fs.writeFileSync(file, "console.log('archived build');\n");
    const current = recordCheckerBuild(db, file)!;
    db.$client.pragma("query_only = ON");
    try {
      expect(recordCheckerBuild(db, file)).toBe(current);
      const bySha = await handleCheckerDownload(db, `Bearer ${key}`, "192.0.2.1", limiter(), { file, sha: current.sha256 });
      expect(bySha.status).toBe(200);
      expect(bySha.bytes).toBe(current.bytes);
      const latest = await handleCheckerDownload(db, `Bearer ${key}`, "192.0.2.1", limiter(), { file });
      expect(latest.status).toBe(200);
      expect(latest.bytes).toBe(current.bytes);
    } finally {
      db.$client.pragma("query_only = OFF");
    }
  });

  it("refuses unknown and malformed hashes without substituting a build, and authenticates first", async () => {
    const { key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const file = path.join(base, "current.mjs");
    fs.writeFileSync(file, "console.log('current');\n");
    const download = (sha: string, auth: string | null = `Bearer ${key}`) => handleCheckerDownload(db, auth, "192.0.2.1", limiter(), { file, sha });
    const unknown = await download("0".repeat(64));
    expect(unknown).toMatchObject({ status: 404, error: expect.stringMatching(/Copy the current workflow.*\/tide/) });
    expect(unknown.bytes).toBeUndefined();
    for (const sha of ["", "../checker", "A".repeat(64)]) expect((await download(sha)).status).toBe(400);
    for (const sha of ["invalid", "0".repeat(64), recordCheckerBuild(db, file)!.sha256]) {
      expect((await download(sha, null)).status).toBe(401);
      expect((await download(sha, "Bearer nonsense")).status).toBe(401);
    }
  });

  it("serves the built checker with its SHA-256 to a valid key only", async () => {
    const { repo, key } = tide.connectRepository(db, { fullName: "owner/acme" });
    const file = path.join(base, "aigl-tide-check.mjs");
    fs.writeFileSync(file, "console.log('checker');\n");
    const ok = await handleCheckerDownload(db, `Bearer ${key}`, "192.0.2.1", limiter(), { file });
    expect(ok.status).toBe(200);
    expect(ok.bytes?.toString()).toBe("console.log('checker');\n");
    expect(ok.headers["X-Checker-SHA256"]).toMatch(/^[0-9a-f]{64}$/);
    expect((await handleCheckerDownload(db, "Bearer nonsense", "192.0.2.1", limiter(), { file })).status).toBe(401);
    expect((await handleCheckerDownload(db, null, "192.0.2.1", limiter(), { file })).status).toBe(401);
    expect((await handleCheckerDownload(db, `Bearer ${key}`, "192.0.2.1", limiter(), { file: path.join(base, "missing.mjs") })).status).toBe(503);
    tide.untrackRepository(db, repo.id);
    expect((await handleCheckerDownload(db, `Bearer ${key}`, "192.0.2.1", limiter(), { file })).status).toBe(401);
  });
});
