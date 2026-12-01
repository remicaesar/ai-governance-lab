import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { openDatabase, type DB } from "@/lib/db/open";
import { checkReadOnlyAccess, GITHUB_API, isPublicRepository, type GithubFetch } from "@/lib/repo-fetch/github-api";
import { fetchGithubRepository, parseGithubUrl } from "@/lib/repo-fetch/github";
import { assertTokenShape, KEYCHAIN_ACCOUNT, KEYCHAIN_SERVICE, keychainStore, redactToken, type SecurityRunner, type TokenStore } from "@/lib/repo-fetch/token";
import { listAudit } from "@/lib/services/audit";
import { fullBackup } from "@/lib/services/backup";
import { MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";
import { main } from "@/scripts/repo-fetch";
import { main as tokenMain } from "@/scripts/repo-token";

/**
 * M11.4b: private GitHub repositories with a read-only token kept in the macOS
 * keychain. The keychain and the GitHub API are stubbed; nothing here
 * contacts github.com. The token below is fictional and planted so that every
 * place it could leak to can be searched for it.
 */
const FINE = "github_pat_11FICTIONAL0Abc_dEfGhIjKlMnOpQrStUvWxYz0123456789aBcDeFgHiJkLmNoPqRsTuVwXyZ01234";
const CLASSIC = "ghp_FICTIONAL0123456789abcdefghijABCDEFGH";
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-private-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();

function bareRemote(): string {
  const work = path.join(dir, "work");
  fs.cpSync(ACME, work, { recursive: true });
  git(work, "init", "-q", "-b", "main");
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "v1");
  const bare = path.join(dir, "remote.git");
  git(dir, "clone", "-q", "--bare", work, bare);
  return bare;
}
const localTransport = (bare: string) => ({ url: `file://${bare}`, allowProtocols: ["file"] as const });

/** Every file under `root` (following nothing), as bytes, searched for `needle`. */
function filesContaining(root: string, needle: string): string[] {
  const hits: string[] = [];
  const stack = [root];
  while (stack.length) {
    const d = stack.pop()!;
    if (!fs.existsSync(d)) continue;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile() && fs.readFileSync(p).includes(Buffer.from(needle))) hits.push(p);
    }
  }
  return hits;
}

type Call = { url: string; method: string; auth: string | null };
/**
 * A stub of api.github.com. `repo` is what an authenticated GET of the
 * repository returns; anonymous requests see `anonymous`.
 */
function githubStub(opts: { anonymous?: number; repoStatus?: number; permissions?: Record<string, boolean>; refsProbe?: number; refsProbeHeaders?: Record<string, string> }) {
  const calls: Call[] = [];
  const f: GithubFetch = async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const auth = headers.get("authorization");
    const method = init?.method ?? "GET";
    calls.push({ url, method, auth });
    if (/\/git\/refs$/.test(url) && method === "POST") return new Response(JSON.stringify({ message: "probe" }), { status: opts.refsProbe ?? 403, headers: opts.refsProbeHeaders });
    if (/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+$/.test(url)) {
      if (!auth) {
        const status = opts.anonymous ?? 404;
        return new Response(JSON.stringify(status === 200 ? { private: false, default_branch: "main" } : { message: "Not Found" }), { status });
      }
      const status = opts.repoStatus ?? 200;
      return new Response(JSON.stringify(status === 200 ? { private: true, default_branch: "main", permissions: opts.permissions ?? { admin: false, maintain: false, push: false, triage: false, pull: true } } : { message: "Not Found" }), { status });
    }
    return new Response("unexpected", { status: 500 });
  };
  return { f, calls };
}

function memoryStore(initial: string | null = null): TokenStore & { value: string | null; reads: number } {
  const s = {
    value: initial,
    reads: 0,
    where: "a test store",
    async get() {
      s.reads++;
      return s.value;
    },
    async set(t: string) {
      s.value = t;
    },
    async clear() {
      const had = s.value !== null;
      s.value = null;
      return had;
    },
  };
  return s;
}

const capture = () => {
  const lines: string[] = [];
  return { lines, text: () => lines.join("\n"), io: { out: (x: string) => lines.push(x), err: (x: string) => lines.push(x) } };
};

describe("token shape and redaction", () => {
  it("accepts fine-grained personal access tokens only; a classic token is refused with the fine-grained instruction", () => {
    expect(() => assertTokenShape(FINE)).not.toThrow();
    expect(() => assertTokenShape(CLASSIC)).toThrow(/classic[\s\S]*repo scope[\s\S]*fine-grained token \(github_pat_…\) with Contents: Read-only/);
    for (const bad of ["", "hunter2", `${FINE} `, `${FINE}\n`, "gho_FICTIONAL0123456789abcdefghijABCDEFGH", "ghs_FICTIONAL0123456789abcdefghijABCDEFGH", 'github_pat_a"; rm -rf /'])
      expect(() => assertTokenShape(bad), JSON.stringify(bad)).toThrow(/personal access token/);
  });

  it("the refusal message never repeats what was given", () => {
    try {
      assertTokenShape("ghx_not-a-token-but-secret-anyway");
      expect.unreachable();
    } catch (e) {
      expect(String(e)).not.toContain("not-a-token-but-secret-anyway");
    }
  });

  it("redactToken hides the token and its Basic-auth encoding", () => {
    const basic = Buffer.from(`x-access-token:${FINE}`).toString("base64");
    expect(redactToken(`fatal: ${FINE} and ${basic}`, FINE)).toBe("fatal: [REDACTED] and [REDACTED]");
  });
});

describe("keychain store (macOS security CLI)", () => {
  function fakeSecurity(found: string | null = FINE) {
    const calls: { args: string[]; stdin: string }[] = [];
    const run: SecurityRunner = async (args, stdin = "") => {
      calls.push({ args, stdin });
      if (args[0] === "find-generic-password") return found === null ? { code: 44, stdout: "", stderr: "not found" } : { code: 0, stdout: `${found}\n`, stderr: "" };
      if (args[0] === "delete-generic-password") return found === null ? { code: 44, stdout: "", stderr: "" } : { code: 0, stdout: "", stderr: "" };
      return { code: 0, stdout: "", stderr: "" };
    };
    return { run, calls };
  }

  it("stores the token through stdin (security -i), never in argv", async () => {
    const sec = fakeSecurity();
    await keychainStore({ platform: "darwin", run: sec.run }).set(FINE);
    expect(sec.calls).toHaveLength(2);
    expect(sec.calls[0].args).toEqual(["-i"]);
    // security -i exits 0 even when its command failed, so the item is read back.
    expect(sec.calls[1].args).toEqual(["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"]);
    expect(sec.calls.flatMap((c) => c.args).join(" ")).not.toContain(FINE);
    expect(sec.calls[0].stdin).toContain(`add-generic-password -U -s ${KEYCHAIN_SERVICE} -a ${KEYCHAIN_ACCOUNT} -w ${FINE}`);
  });

  it("reports a failed store when the item cannot be read back", async () => {
    await expect(keychainStore({ platform: "darwin", run: fakeSecurity(null).run }).set(FINE)).rejects.toThrow(/could not be read back/);
  });

  it("reads and clears under the fixed service name; a missing item is null / false", async () => {
    const sec = fakeSecurity();
    const store = keychainStore({ platform: "darwin", run: sec.run });
    expect(await store.get()).toBe(FINE);
    expect(sec.calls[0].args).toEqual(["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"]);
    expect(await store.clear()).toBe(true);
    const none = keychainStore({ platform: "darwin", run: fakeSecurity(null).run });
    expect(await none.get()).toBeNull();
    expect(await none.clear()).toBe(false);
  });

  it("refuses a malformed stored value rather than handing it to git", async () => {
    await expect(keychainStore({ platform: "darwin", run: fakeSecurity("garbage").run }).get()).rejects.toThrow(/personal access token/);
  });

  it("refuses a classic token found in the keychain, without repeating it", async () => {
    const err = await keychainStore({ platform: "darwin", run: fakeSecurity(CLASSIC).run })
      .get()
      .then(
        () => null,
        (e: Error) => e.message,
      );
    expect(err).toMatch(/classic[\s\S]*fine-grained/);
    expect(err).not.toContain(CLASSIC);
  });

  it("refuses on a system other than macOS, offering no other token source", async () => {
    const store = keychainStore({ platform: "linux", run: fakeSecurity().run });
    await expect(store.get()).rejects.toThrow(/only in the macOS keychain[\s\S]*cannot be fetched here/);
    await expect(store.set(FINE)).rejects.toThrow(/macOS keychain/);
  });
});

describe("read-only check against the GitHub API (stubbed)", () => {
  const target = parseGithubUrl("https://github.com/acme-fictional/private-agent");

  it("an anonymous repository request tells public from not-public", async () => {
    expect(await isPublicRepository(target, githubStub({ anonymous: 200 }).f)).toBe(true);
    const s = githubStub({ anonymous: 404 });
    expect(await isPublicRepository(target, s.f)).toBe(false);
    expect(s.calls).toEqual([{ url: `${GITHUB_API}/repos/acme-fictional/private-agent`, method: "GET", auth: null }]);
  });

  /** Real fetch against a local server standing in for api.github.com, which answers every repository request with `status` and a Location elsewhere. */
  async function redirectingApi(status: number) {
    const hits: { path: string; auth: string | undefined }[] = [];
    const server = http.createServer((req, res) => {
      hits.push({ path: req.url ?? "", auth: req.headers.authorization });
      if (req.url?.startsWith("/repos/")) {
        res.writeHead(status, { Location: "/elsewhere" });
        res.end();
      } else {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ private: false, permissions: { push: false } }));
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const f: GithubFetch = (input, init) => fetch(input.replace(GITHUB_API, base), init);
    return { f, hits, close: () => new Promise<void>((done) => server.close(() => done())) };
  }

  it.each([301, 302, 307, 308])("a %i from the API (renamed or moved repository) is reported as such and never followed, with or without a token", async (status) => {
    const api = await redirectingApi(status);
    try {
      await expect(isPublicRepository(target, api.f)).rejects.toThrow(/renamed or moved[\s\S]*new URL/);
      const err = await checkReadOnlyAccess(target, FINE, api.f).then(
        () => null,
        (e: Error) => e.message,
      );
      expect(err).toMatch(/renamed or moved[\s\S]*new URL/);
      expect(err).not.toContain(FINE);
      expect(api.hits.map((h) => h.path)).toEqual(["/repos/acme-fictional/private-agent", "/repos/acme-fictional/private-agent"]);
    } finally {
      await api.close();
    }
  });

  it("refuses a classic token before any request", async () => {
    const s = githubStub({});
    await expect(checkReadOnlyAccess(target, CLASSIC, s.f)).rejects.toThrow(/classic[\s\S]*fine-grained/);
    expect(s.calls).toEqual([]);
  });

  it("accepts a fine-grained token the repository reports as unable to push", async () => {
    const s = githubStub({ permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } });
    await expect(checkReadOnlyAccess(target, FINE, s.f)).resolves.toBeUndefined();
    expect(s.calls.every((c) => c.url.startsWith(`${GITHUB_API}/`))).toBe(true);
    expect(s.calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it("when the user could push, probes with a write that cannot succeed: 422 (authorised) refuses", async () => {
    const s = githubStub({ permissions: { admin: true, maintain: true, push: true, triage: true, pull: true }, refsProbe: 422 });
    await expect(checkReadOnlyAccess(target, FINE, s.f)).rejects.toThrow(/write access/);
    const probe = s.calls.find((c) => c.method === "POST")!;
    expect(probe.url).toBe(`${GITHUB_API}/repos/acme-fictional/private-agent/git/refs`);
  });

  it("when the user could push, a 403 to the probe shows the token itself cannot write contents", async () => {
    const s = githubStub({ permissions: { admin: true, maintain: true, push: true, triage: true, pull: true }, refsProbe: 403 });
    await expect(checkReadOnlyAccess(target, FINE, s.f)).resolves.toBeUndefined();
  });

  it("an unexpected probe answer is a refusal, not a pass", async () => {
    await expect(checkReadOnlyAccess(target, FINE, githubStub({ permissions: { push: true }, refsProbe: 500 }).f)).rejects.toThrow(/could not confirm/);
  });

  it.each<Record<string, string>>([{ "retry-after": "60" }, { "x-ratelimit-remaining": "0" }])("a rate-limited 403 to the probe (%o) is a refusal, not a pass", async (headers) => {
    const s = githubStub({ permissions: { push: true }, refsProbe: 403, refsProbeHeaders: headers });
    await expect(checkReadOnlyAccess(target, FINE, s.f)).rejects.toThrow(/could not confirm[\s\S]*rate-limited; try again later/);
  });

  it("a token that cannot see the repository is refused with a clear message", async () => {
    await expect(checkReadOnlyAccess(target, FINE, githubStub({ repoStatus: 404 }).f)).rejects.toThrow(/cannot see .*acme-fictional\/private-agent/);
  });
});

describe("cloning with the token", () => {
  it("the git process gets the token only through GIT_CONFIG_* in its environment, never in argv", async () => {
    const record = path.join(dir, "record");
    fs.mkdirSync(record);
    const stub = path.join(dir, "git-stub.sh");
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s\\0' "$@" > '${record}/argv'\n/usr/bin/env -0 > '${record}/env'\nexit 1\n`, { mode: 0o755 });
    const previous = process.env.AIGL_GIT;
    process.env.AIGL_GIT = stub;
    try {
      await expect(fetchGithubRepository(parseGithubUrl("https://github.com/acme/agent"), { cacheDir: path.join(dir, "cache"), token: FINE })).rejects.toThrow(/git clone failed/);
    } finally {
      if (previous === undefined) delete process.env.AIGL_GIT;
      else process.env.AIGL_GIT = previous;
    }
    const basic = Buffer.from(`x-access-token:${FINE}`).toString("base64");
    const argv = fs.readFileSync(path.join(record, "argv"), "utf8").split("\0").filter(Boolean);
    expect(argv).toContain("clone");
    expect(argv).toContain("https://github.com/acme/agent.git");
    expect(argv.join("\n")).not.toContain(FINE);
    expect(argv.join("\n")).not.toContain(basic);
    const env = fs.readFileSync(path.join(record, "env"), "utf8").split("\0").filter(Boolean);
    const carrying = env.filter((e) => e.includes(FINE) || e.includes(basic));
    expect(carrying).toEqual([`GIT_CONFIG_VALUE_0=Authorization: Basic ${basic}`]);
    expect(env).toContain("GIT_CONFIG_COUNT=1");
    expect(env).toContain("GIT_CONFIG_KEY_0=http.https://github.com/.extraHeader");
  });

  it("sends it as an Authorization header scoped to the clone URL, and keeps it out of the error text", async () => {
    const seen: (string | undefined)[] = [];
    const server = http.createServer((req, res) => {
      seen.push(req.headers.authorization);
      res.statusCode = 404;
      res.end("no");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as AddressInfo).port;
    try {
      const target = parseGithubUrl("https://github.com/acme/agent");
      const err = await fetchGithubRepository(target, { cacheDir: path.join(dir, "cache"), transport: { url: `http://127.0.0.1:${port}/acme/agent.git`, allowProtocols: ["http"] }, token: FINE }).then(
        () => null,
        (e: Error) => e.message,
      );
      expect(err).toMatch(/git clone failed/);
      expect(err).not.toContain(FINE);
      expect(seen[0]).toBe(`Basic ${Buffer.from(`x-access-token:${FINE}`).toString("base64")}`);
    } finally {
      server.close();
    }
    expect(fs.readdirSync(path.join(dir, "cache"))).toEqual([]);
  });

  it("leaves no credential anywhere in the cached copy (.git/config included)", async () => {
    const bare = bareRemote();
    const r = await fetchGithubRepository(parseGithubUrl("https://github.com/acme/agent"), { cacheDir: path.join(dir, "cache"), transport: localTransport(bare), token: FINE });
    expect(filesContaining(r.localPath, FINE)).toEqual([]);
    expect(filesContaining(r.localPath, Buffer.from(`x-access-token:${FINE}`).toString("base64"))).toEqual([]);
    const config = fs.readFileSync(path.join(r.localPath, ".git", "config"), "utf8");
    expect(config).not.toMatch(/extraheader|x-access-token|Authorization/i);
    expect(git(r.localPath, "config", "--get", "remote.origin.url").trim()).toBe("https://github.com/acme/agent.git");
  });
});

describe("npm run repo:fetch with a private repository", () => {
  function setup(matter = false) {
    const data = path.join(dir, "data");
    const env: Record<string, string> = { AIGL_DATA_DIR: data, AIGL_MATTERS_DIR: path.join(data, "matters") };
    if (matter) {
      const store = new MatterStore(env.AIGL_MATTERS_DIR);
      store.create({ slug: "acme-2026", name: "Acme (fictional)", clientName: "Acme Ltd (fictional)" });
      store.closeAll();
    }
    return { data, env, bare: bareRemote() };
  }

  it("a public repository is fetched anonymously: the token store is never read", async () => {
    const { env, bare } = setup();
    const store = memoryStore(FINE);
    const gh = githubStub({ anonymous: 200 });
    const r = capture();
    expect(await main(["https://github.com/acme/agent"], r.io, { env, transport: localTransport(bare), github: gh.f, tokenStore: store }), r.text()).toBe(0);
    expect(store.reads).toBe(0);
    expect(gh.calls).toEqual([{ url: `${GITHUB_API}/repos/acme/agent`, method: "GET", auth: null }]);
    expect(r.text()).toMatch(/public repository, fetched anonymously/);
  });

  it("a private repository without a stored token fails clearly, before cloning", async () => {
    const { data, env, bare } = setup();
    const r = capture();
    expect(await main(["https://github.com/acme/agent"], r.io, { env, transport: localTransport(bare), github: githubStub({}).f, tokenStore: memoryStore(null) })).toBe(1);
    expect(r.text()).toMatch(/npm run repo:token -- set/);
    expect(r.text()).not.toMatch(/Fetching/);
    expect(fs.readdirSync(path.join(data, "repo-cache"))).toEqual([]);
  });

  it("a write-capable token is refused before cloning, and nothing is recorded", async () => {
    const { data, env, bare } = setup();
    const r = capture();
    const gh = githubStub({ permissions: { admin: false, maintain: false, push: true, triage: true, pull: true }, refsProbe: 422 });
    expect(await main(["https://github.com/acme/agent"], r.io, { env, transport: localTransport(bare), github: gh.f, tokenStore: memoryStore(FINE) })).toBe(1);
    expect(r.text()).toMatch(/write access/);
    expect(r.text()).not.toContain(FINE);
    expect(fs.readdirSync(path.join(data, "repo-cache"))).toEqual([]);
    const db = openDatabase(resolveDataLocation({ env }).dbPath);
    try {
      expect(ra.listConnections(db)).toEqual([]);
    } finally {
      db.$client.close();
    }
  });

  it("off macOS a private repository is refused clearly before cloning, even with a token in the environment; a public one still fetches", async () => {
    const { data, env, bare } = setup();
    const linux = keychainStore({ platform: "linux", run: async () => ({ code: 0, stdout: `${FINE}\n`, stderr: "" }) });
    const withVar = { ...env, AIGL_GITHUB_TOKEN: FINE };
    const a = capture();
    expect(await main(["https://github.com/acme/agent"], a.io, { env: withVar, transport: localTransport(bare), github: githubStub({}).f, tokenStore: linux })).toBe(1);
    expect(a.text()).toMatch(/only in the macOS keychain[\s\S]*cannot be fetched here/);
    expect(a.text()).not.toMatch(/Fetching/);
    expect(fs.readdirSync(path.join(data, "repo-cache"))).toEqual([]);
    expect(await main(["https://github.com/acme/agent", "--token-from-env"], capture().io, { env: withVar, transport: localTransport(bare), github: githubStub({}).f, tokenStore: linux })).toBe(2);
    const b = capture();
    expect(await main(["https://github.com/acme/agent"], b.io, { env, transport: localTransport(bare), github: githubStub({ anonymous: 200 }).f, tokenStore: linux }), b.text()).toBe(0);
  });

  it.each([false, true])("fetches, records and scans a private repository; the token reaches no row, audit entry, backup, export, output or cached file (matter: %s)", async (matter) => {
    const { data, env, bare } = setup(matter);
    const gh = githubStub({});
    const r = capture();
    const args = ["https://github.com/acme-fictional/private-agent", ...(matter ? ["--matter", "acme-2026"] : [])];
    expect(await main(args, r.io, { env, transport: localTransport(bare), github: gh.f, tokenStore: memoryStore(FINE) }), r.text()).toBe(0);
    expect(r.text()).toMatch(/Private repository: the stored fine-grained token cannot write the contents of acme-fictional\/private-agent \(GitHub offers no way to check its other permissions\)/);
    expect(r.text()).not.toContain(FINE);
    expect(gh.calls.some((c) => c.auth)).toBe(true);
    // The token went only to api.github.com.
    expect(gh.calls.filter((c) => c.auth).every((c) => c.url.startsWith(`${GITHUB_API}/`) && c.auth === `Bearer ${FINE}`)).toBe(true);

    const store = new MatterStore(env.AIGL_MATTERS_DIR);
    const db: DB = matter ? store.db("acme-2026") : openDatabase(resolveDataLocation({ env }).dbPath);
    try {
      const [conn] = ra.listConnections(db);
      expect(conn).toMatchObject({ kind: "github", sourceUrl: "https://github.com/acme-fictional/private-agent" });
      const scan = await ra.runScan(db, conn.id);
      expect(scan.status).toBe("completed");
      expect(JSON.stringify(listAudit(db))).not.toContain(FINE);
      expect(JSON.stringify(fullBackup(db))).not.toContain(FINE);
      if (matter) expect(JSON.stringify(store.exportJson("acme-2026"))).not.toContain(FINE);
    } finally {
      if (matter) store.closeAll();
      else db.$client.close();
    }
    // Every byte under the data directory: databases (and any WAL), the cached copy, backups.
    expect(filesContaining(data, FINE)).toEqual([]);
  });
});

describe("removing a github connection deletes its cached copy in one step", () => {
  async function registered() {
    const data = path.join(dir, "data");
    const env = { AIGL_DATA_DIR: data };
    const bare = bareRemote();
    expect(await main(["https://github.com/acme/agent"], capture().io, { env, transport: localTransport(bare), github: githubStub({ anonymous: 200 }).f })).toBe(0);
    const db = openDatabase(resolveDataLocation({ env }).dbPath);
    const [conn] = ra.listConnections(db);
    return { data, db, conn, copy: path.join(data, "repo-cache", "acme__agent") };
  }

  it("deletes only the cached copy inside the workspace's repo-cache and keeps the scans", async () => {
    const { data, db, conn, copy } = await registered();
    try {
      const sibling = path.join(data, "repo-cache", "other__repo");
      fs.mkdirSync(sibling);
      fs.writeFileSync(path.join(sibling, "keep.txt"), "keep");
      const scan = await ra.runScan(db, conn.id);
      expect(await ra.removeConnectionAndCache(db, conn.id)).toEqual({ removed: true, cacheDeleted: true });
      expect(fs.existsSync(copy)).toBe(false);
      expect(fs.readFileSync(path.join(sibling, "keep.txt"), "utf8")).toBe("keep");
      expect(ra.listConnections(db)).toEqual([]);
      expect(ra.getScan(db, scan.id)).not.toBeNull();
    } finally {
      db.$client.close();
    }
  });

  it("refuses when the stored path points outside repo-cache, deleting nothing", async () => {
    const { data, db, conn, copy } = await registered();
    try {
      const outside = path.join(data, "precious");
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, "keep.txt"), "keep");
      db.$client.prepare("UPDATE repo_connections SET local_path = ? WHERE id = ?").run("precious", conn.id);
      await expect(ra.removeConnectionAndCache(db, conn.id)).rejects.toThrow(/outside .*repo-cache/);
      db.$client.prepare("UPDATE repo_connections SET local_path = ? WHERE id = ?").run("repo-cache/../precious", conn.id);
      await expect(ra.removeConnectionAndCache(db, conn.id)).rejects.toThrow(/outside .*repo-cache/);
      expect(fs.existsSync(path.join(outside, "keep.txt"))).toBe(true);
      expect(fs.existsSync(copy)).toBe(true);
      expect(ra.listConnections(db)).toHaveLength(1);
    } finally {
      db.$client.close();
    }
  });

  it("refuses a cached copy that is a symlink to elsewhere, deleting nothing", async () => {
    const { data, db, conn, copy } = await registered();
    try {
      const outside = path.join(dir, "elsewhere");
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, "keep.txt"), "keep");
      fs.rmSync(copy, { recursive: true });
      fs.symlinkSync(outside, copy);
      await expect(ra.removeConnectionAndCache(db, conn.id)).rejects.toThrow(/symlink|outside/);
      expect(fs.existsSync(path.join(outside, "keep.txt"))).toBe(true);
      expect(ra.listConnections(db)).toHaveLength(1);
      void data;
    } finally {
      db.$client.close();
    }
  });

  it("a cached copy already gone still removes the connection", async () => {
    const { db, conn, copy } = await registered();
    try {
      fs.rmSync(copy, { recursive: true });
      expect(await ra.removeConnectionAndCache(db, conn.id)).toEqual({ removed: true, cacheDeleted: false });
    } finally {
      db.$client.close();
    }
  });

  it("a local connection's folder is never deleted", async () => {
    const data = path.join(dir, "data");
    const repo = path.join(dir, "local-repo");
    fs.cpSync(ACME, repo, { recursive: true });
    const db = openDatabase(resolveDataLocation({ env: { AIGL_DATA_DIR: data } }).dbPath);
    try {
      const conn = await ra.addConnection(db, { localPath: repo, label: "local" });
      expect(await ra.removeConnectionAndCache(db, conn.id)).toEqual({ removed: true, cacheDeleted: false });
      expect(fs.existsSync(path.join(repo, "src", "agent.ts"))).toBe(true);
    } finally {
      db.$client.close();
    }
  });
});

describe("npm run repo:token", () => {
  const deps = (store: TokenStore, secret = FINE) => ({ store, platform: "darwin" as NodeJS.Platform, readSecret: async () => secret });

  it("set reads the token from stdin (never argv), stores it and never prints it", async () => {
    const store = memoryStore(null);
    const r = capture();
    expect(await tokenMain(["set"], r.io, deps(store)), r.text()).toBe(0);
    expect(store.value).toBe(FINE);
    expect(r.text()).not.toContain(FINE);
    expect(r.text()).toMatch(/only Contents: Read-only and Metadata: Read-only[\s\S]*no way to verify its other permissions/);
    expect(await tokenMain(["set", FINE], capture().io, deps(memoryStore(null)))).toBe(2);
  });

  it("set refuses a classic token, explaining that a fine-grained read-only token is needed, and stores nothing", async () => {
    const store = memoryStore(null);
    const r = capture();
    expect(await tokenMain(["set"], r.io, deps(store, CLASSIC))).toBe(1);
    expect(store.value).toBeNull();
    expect(r.text()).toMatch(/classic[\s\S]*fine-grained token \(github_pat_…\) with Contents: Read-only/);
    expect(r.text()).not.toContain(CLASSIC);
  });

  it("status refuses a classic token found in the store, without printing it", async () => {
    const r = capture();
    expect(await tokenMain(["status"], r.io, deps(memoryStore(CLASSIC)))).toBe(1);
    expect(r.text()).toMatch(/classic[\s\S]*fine-grained/);
    expect(r.text()).not.toContain(CLASSIC);
  });

  it("status shows only presence and kind, without contacting GitHub; clear removes it", async () => {
    const store = memoryStore(FINE);
    const r = capture();
    const realFetch = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = (async () => {
      requests++;
      throw new Error("no network in this test");
    }) as typeof fetch;
    try {
      expect(await tokenMain(["status"], r.io, deps(store))).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(requests).toBe(0);
    expect(r.text()).toMatch(/A fine-grained token is stored/);
    expect(r.text()).not.toContain(FINE);
    expect(r.text()).not.toContain(FINE.slice(-6));
    expect(await tokenMain(["clear"], capture().io, deps(store))).toBe(0);
    expect(store.value).toBeNull();
    const s = capture();
    expect(await tokenMain(["status"], s.io, deps(store))).toBe(0);
    expect(s.text()).toMatch(/No token is stored/);
  });

  it("refuses on a system other than macOS", async () => {
    const r = capture();
    expect(await tokenMain(["status"], r.io, { ...deps(memoryStore(null)), platform: "linux" })).toBe(1);
    expect(r.text()).toMatch(/macOS/);
  });

  it("usage errors exit 2", async () => {
    expect(await tokenMain([], capture().io, deps(memoryStore(null)))).toBe(2);
    expect(await tokenMain(["rotate"], capture().io, deps(memoryStore(null)))).toBe(2);
  });
});
