import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { openDatabase, type DB } from "@/lib/db/open";
import { fetchGithubRepository, parseGithubUrl, type FetchTransport } from "@/lib/repo-fetch/github";
import { listAudit } from "@/lib/services/audit";
import { MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";
import { relocateData } from "@/lib/services/relocate";
import { main, parseArgs } from "@/scripts/repo-fetch";

// All repositories and owners below are fictional.
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-fetch-"));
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

/** A bare repository holding a commit of the acme fixture on `branch`, standing in for github.com. */
function bareRemote(branch = "trunk"): { bare: string; work: string } {
  const work = path.join(dir, "work");
  fs.cpSync(ACME, work, { recursive: true });
  git(work, "init", "-q", "-b", branch);
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "v1");
  const bare = path.join(dir, "remote.git");
  git(dir, "clone", "-q", "--bare", work, bare);
  return { bare, work };
}

/** Commits everything in `work` and pushes `branch` (and any tags) to `bare`. */
function pushAll(work: string, bare: string, branch: string, message: string) {
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", message);
  git(work, "push", "-q", "--tags", bare, branch);
}

/**
 * The test seam: the production CLI always clones the parsed https URL with
 * only https allowed. Tests cannot reach github.com, and file:// is refused by
 * the hardening, so they name a local bare repository and allow `file` for
 * that one call. The refusal test below proves the default refuses it.
 */
const connAudit = (db: DB, id: number) => listAudit(db).filter((a) => a.entity === "repo_connection" && a.entityId === id);

const localTransport = (bare: string): FetchTransport => ({ url: `file://${bare}`, allowProtocols: ["file"] });
/** A stub of the GitHub API reporting every repository as public, so the CLI clones anonymously without contacting github.com. */
const publicGithub = async () => new Response(JSON.stringify({ private: false }), { status: 200 });

describe("parseGithubUrl (strict)", () => {
  it("accepts https://github.com/<owner>/<repo> with or without .git", () => {
    expect(parseGithubUrl("https://github.com/acme-fictional/support-agent")).toEqual({
      owner: "acme-fictional",
      repo: "support-agent",
      url: "https://github.com/acme-fictional/support-agent",
      cloneUrl: "https://github.com/acme-fictional/support-agent.git",
      cacheName: "acme-fictional__support-agent",
    });
    expect(parseGithubUrl("https://github.com/Acme/Support.Agent_2.git")).toMatchObject({ owner: "Acme", repo: "Support.Agent_2", cacheName: "acme__support.agent_2" });
    expect(parseGithubUrl("  https://github.com/a/.github  ")).toMatchObject({ repo: ".github" });
  });

  it.each([
    ["http (not https)", "http://github.com/acme/agent"],
    ["ssh", "git@github.com:acme/agent.git"],
    ["ssh URL", "ssh://git@github.com/acme/agent.git"],
    ["git protocol", "git://github.com/acme/agent.git"],
    ["file URL", "file:///tmp/agent"],
    ["a local path", "/tmp/agent"],
    ["another host", "https://gitlab.com/acme/agent"],
    ["a lookalike host", "https://github.com.evil.example/acme/agent"],
    ["a subdomain", "https://api.github.com/acme/agent"],
    ["upper-case host", "https://GitHub.com/acme/agent"],
    ["credentials", "https://user:token@github.com/acme/agent"],
    ["a user name", "https://token@github.com/acme/agent"],
    ["a port", "https://github.com:443/acme/agent"],
    ["a query", "https://github.com/acme/agent?tab=readme"],
    ["a fragment", "https://github.com/acme/agent#readme"],
    ["a deeper path", "https://github.com/acme/agent/tree/main"],
    ["a trailing slash", "https://github.com/acme/agent/"],
    ["only an owner", "https://github.com/acme"],
    ["a dot-dot repo", "https://github.com/acme/.."],
    ["a dot repo", "https://github.com/acme/."],
    ["an owner starting with a hyphen", "https://github.com/-acme/agent"],
    ["an encoded character", "https://github.com/acme/ag%2Fent"],
    ["a space", "https://github.com/acme/ag ent"],
    ["a control character", "https://github.com/acme/agent\n"],
    ["empty", ""],
    ["an option", "--upload-pack=touch"],
  ])("refuses %s", (_label, input) => {
    expect(() => parseGithubUrl(input)).toThrow(/https:\/\/github\.com\/<owner>\/<repo>/);
  });
});

describe("fetchGithubRepository", () => {
  it("refuses a file:// remote under the default hardening (so tests need the seam)", async () => {
    const { bare } = bareRemote();
    const target = parseGithubUrl("https://github.com/acme-fictional/support-agent");
    await expect(fetchGithubRepository(target, { cacheDir: path.join(dir, "cache"), transport: { url: `file://${bare}` } })).rejects.toThrow(/git clone failed/);
    expect(fs.readdirSync(path.join(dir, "cache"))).toEqual([]);
  });

  it("clones shallow into <cache>/<owner>__<repo> and reports the default branch and commit", async () => {
    const { bare, work } = bareRemote("trunk");
    git(work, "commit", "-q", "--allow-empty", "-m", "v2");
    git(work, "push", "-q", bare, "trunk");
    const head = git(work, "rev-parse", "HEAD").trim();
    const cacheDir = path.join(dir, "cache");
    const r = await fetchGithubRepository(parseGithubUrl("https://github.com/Acme-Fictional/Support-Agent"), { cacheDir, transport: localTransport(bare) });
    expect(r.localPath).toBe(fs.realpathSync(path.join(cacheDir, "acme-fictional__support-agent")));
    expect(r.defaultBranch).toBe("trunk");
    expect(r.commitSha).toBe(head);
    expect(fs.existsSync(path.join(r.localPath, "src", "agent.ts"))).toBe(true);
    // Shallow: only the tip commit.
    expect(git(r.localPath, "rev-list", "--count", "HEAD").trim()).toBe("1");
    // No temporary folders left behind.
    expect(fs.readdirSync(cacheDir)).toEqual(["acme-fictional__support-agent"]);
  });

  it("re-fetch replaces the cache with the remote's current tip (local changes do not survive)", async () => {
    const { bare, work } = bareRemote("main");
    const cacheDir = path.join(dir, "cache");
    const target = parseGithubUrl("https://github.com/acme/agent");
    const first = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    fs.writeFileSync(path.join(first.localPath, "planted.txt"), "local change");
    fs.writeFileSync(path.join(work, "NEW.md"), "new");
    git(work, "add", "-A");
    git(work, "commit", "-q", "-m", "v2");
    git(work, "push", "-q", bare, "main");
    const second = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    expect(second.localPath).toBe(first.localPath);
    expect(second.commitSha).toBe(git(work, "rev-parse", "HEAD").trim());
    expect(second.commitSha).not.toBe(first.commitSha);
    expect(fs.existsSync(path.join(second.localPath, "NEW.md"))).toBe(true);
    expect(fs.existsSync(path.join(second.localPath, "planted.txt"))).toBe(false);
    expect(fs.readdirSync(cacheDir)).toEqual(["acme__agent"]);
  });

  it("aborts over the size cap, removes the partial clone and keeps the previous cache", async () => {
    const { bare } = bareRemote();
    const cacheDir = path.join(dir, "cache");
    const target = parseGithubUrl("https://github.com/acme/agent");
    const first = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    await expect(fetchGithubRepository(target, { cacheDir, transport: localTransport(bare), maxBytes: 1024 })).rejects.toThrow(/size limit/);
    expect(fs.readdirSync(cacheDir)).toEqual(["acme__agent"]);
    expect(fs.existsSync(path.join(first.localPath, "src", "agent.ts"))).toBe(true);
  });

  it("checks out no tags, no submodules and symlinks only as plain files", async () => {
    const { bare, work } = bareRemote("main");
    const subWork = path.join(dir, "sub-work");
    fs.mkdirSync(subWork);
    fs.writeFileSync(path.join(subWork, "SUB.md"), "submodule");
    git(subWork, "init", "-q", "-b", "main");
    pushAll(subWork, subWork, "main", "sub");
    git(work, "-c", "protocol.file.allow=always", "submodule", "add", "-q", subWork, "vendor/sub");
    fs.symlinkSync("src/agent.ts", path.join(work, "agent-link"));
    pushAll(work, bare, "main", "v2");
    git(work, "tag", "v2.0.0");
    git(work, "push", "-q", "--tags", bare);
    // The remote really has all three (so the assertions below are not vacuous).
    expect(git(bare, "tag", "-l").trim()).toBe("v2.0.0");
    expect(git(bare, "ls-tree", "HEAD", "agent-link").split(/\s+/)[0]).toBe("120000");
    expect(git(bare, "ls-tree", "HEAD", "vendor/sub").split(/\s+/)[0]).toBe("160000");

    const r = await fetchGithubRepository(parseGithubUrl("https://github.com/acme/agent"), { cacheDir: path.join(dir, "cache"), transport: localTransport(bare) });
    expect(git(r.localPath, "tag", "-l").trim()).toBe("");
    const link = fs.lstatSync(path.join(r.localPath, "agent-link"));
    expect(link.isSymbolicLink()).toBe(false);
    expect(fs.readFileSync(path.join(r.localPath, "agent-link"), "utf8")).toBe("src/agent.ts");
    expect(fs.existsSync(path.join(r.localPath, ".git", "modules"))).toBe(false);
    expect(fs.readdirSync(path.join(r.localPath, "vendor", "sub"))).toEqual([]);
  });

  describe("with a hook template and a smudge filter in the user's own git configuration", () => {
    const saved = { HOME: process.env.HOME, GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL };
    afterEach(() => {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });

    it("runs neither (a plain clone with the same configuration runs both)", async () => {
      const { bare, work } = bareRemote("main");
      fs.writeFileSync(path.join(work, ".gitattributes"), "*.txt filter=sentinel\n");
      fs.writeFileSync(path.join(work, "notes.txt"), "notes\n");
      pushAll(work, bare, "main", "attributes");
      const home = path.join(dir, "home");
      const hookRan = path.join(dir, "hook-ran");
      const smudgeRan = path.join(dir, "smudge-ran");
      fs.mkdirSync(path.join(home, "template", "hooks"), { recursive: true });
      fs.writeFileSync(path.join(home, "template", "hooks", "post-checkout"), `#!/bin/sh\ntouch '${hookRan}'\n`, { mode: 0o755 });
      fs.writeFileSync(path.join(home, ".gitconfig"), `[init]\n\ttemplateDir = ${path.join(home, "template")}\n[filter "sentinel"]\n\tsmudge = "touch '${smudgeRan}'; cat"\n`);
      process.env.HOME = home;
      delete process.env.GIT_CONFIG_GLOBAL;

      execFileSync("git", ["clone", "-q", bare, path.join(dir, "control")], { env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" }, stdio: "ignore" });
      expect(fs.existsSync(hookRan)).toBe(true);
      expect(fs.existsSync(smudgeRan)).toBe(true);
      fs.rmSync(hookRan);
      fs.rmSync(smudgeRan);

      const r = await fetchGithubRepository(parseGithubUrl("https://github.com/acme/agent"), { cacheDir: path.join(dir, "cache"), transport: localTransport(bare) });
      expect(fs.readFileSync(path.join(r.localPath, "notes.txt"), "utf8")).toBe("notes\n");
      expect(fs.existsSync(hookRan)).toBe(false);
      expect(fs.existsSync(smudgeRan)).toBe(false);
      expect(fs.readdirSync(path.join(r.localPath, ".git", "hooks")).filter((f) => !f.endsWith(".sample"))).toEqual([]);
    });
  });
});

describe("registering a github connection", () => {
  const opened: DB[] = [];
  afterEach(() => {
    for (const db of opened.splice(0)) db.$client.close();
  });
  /** A study database in its own folder; its repo-cache/ is the workspace's cache. */
  const workspace = () => {
    const root = path.join(dir, "ws");
    const db = openDatabase(path.join(root, "aigl.sqlite"));
    opened.push(db);
    return { db, cacheDir: path.join(root, "repo-cache") };
  };

  it("creates a github connection with URL, branch, commit and fetch date, and updates it on re-fetch", async () => {
    const { db, cacheDir } = workspace();
    const { bare, work } = bareRemote("main");
    const target = parseGithubUrl("https://github.com/acme/agent");
    const f1 = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    const c1 = await ra.registerGithubConnection(db, { target, fetched: f1, fetchedAt: "2026-12-01T10:00:00.000Z" });
    expect(c1).toMatchObject({ kind: "github", label: "acme/agent", localPath: path.join("repo-cache", "acme__agent"), sourceUrl: "https://github.com/acme/agent", defaultBranch: "main", fetchedCommitSha: f1.commitSha, fetchedAt: "2026-12-01T10:00:00.000Z" });
    expect(ra.connectionPath(db, c1)).toBe(f1.localPath);

    git(work, "commit", "-q", "--allow-empty", "-m", "v2");
    git(work, "push", "-q", bare, "main");
    const f2 = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    const c2 = await ra.registerGithubConnection(db, { target: parseGithubUrl("https://github.com/ACME/Agent.git"), fetched: f2, fetchedAt: "2026-12-02T10:00:00.000Z" });
    expect(c2.id).toBe(c1.id);
    expect(c2).toMatchObject({ fetchedCommitSha: f2.commitSha, fetchedAt: "2026-12-02T10:00:00.000Z" });
    expect(ra.listConnections(db)).toHaveLength(1);
    expect(connAudit(db, c1.id).map((a) => a.action)).toEqual(["create", "update"]);

    // Scanning works exactly as for a local repository.
    const scan = await ra.runScan(db, c1.id);
    expect(scan).toMatchObject({ status: "completed", mode: "git", commitSha: f2.commitSha, branch: "main" });
    expect(ra.listFindings(db, scan.id).length).toBeGreaterThan(0);
  });

  it("scans a fetched repository containing a symlink as clean (no uncommitted changes)", async () => {
    const { db, cacheDir } = workspace();
    const { bare, work } = bareRemote("main");
    fs.symlinkSync("src/agent.ts", path.join(work, "agent-link"));
    pushAll(work, bare, "main", "link");
    const target = parseGithubUrl("https://github.com/acme/agent");
    const fetched = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    const conn = await ra.registerGithubConnection(db, { target, fetched });
    const scan = await ra.runScan(db, conn.id);
    expect(scan).toMatchObject({ status: "completed", mode: "git", commitSha: fetched.commitSha, worktreeDirty: "no" });
  });

  it("refuses a cached copy outside the workspace folder", async () => {
    const { db } = workspace();
    const { bare } = bareRemote();
    const target = parseGithubUrl("https://github.com/acme/agent");
    const fetched = await fetchGithubRepository(target, { cacheDir: path.join(dir, "elsewhere-cache"), transport: localTransport(bare) });
    await expect(ra.registerGithubConnection(db, { target, fetched })).rejects.toThrow(/inside the workspace folder/);
    expect(ra.listConnections(db)).toEqual([]);
  });

  it("never stores credentials: the connection, audit and cache config name only the repository URL", async () => {
    const { db, cacheDir } = workspace();
    const { bare } = bareRemote();
    const target = parseGithubUrl("https://github.com/acme/agent");
    const fetched = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    const conn = await ra.registerGithubConnection(db, { target, fetched });
    const dump = JSON.stringify([conn, connAudit(db, conn.id)]);
    expect(dump).not.toMatch(/token|password|@github\.com|file:\/\//i);
    // The cache's origin is rewritten to the public URL, not the transport used.
    expect(git(fetched.localPath, "config", "--get", "remote.origin.url").trim()).toBe("https://github.com/acme/agent.git");
  });

  it("honours AIGL_REPO_ROOTS like a local connection", async () => {
    const { db, cacheDir } = workspace();
    const { bare } = bareRemote();
    const target = parseGithubUrl("https://github.com/acme/agent");
    const fetched = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    await expect(ra.registerGithubConnection(db, { target, fetched }, { allowedRoots: [path.join(dir, "elsewhere")] })).rejects.toThrow(/AIGL_REPO_ROOTS/);
  });

  it("does not replace a local connection to the same folder", async () => {
    const { db, cacheDir } = workspace();
    const { bare } = bareRemote();
    const target = parseGithubUrl("https://github.com/acme/agent");
    const fetched = await fetchGithubRepository(target, { cacheDir, transport: localTransport(bare) });
    await ra.addConnection(db, { localPath: fetched.localPath, label: "by hand" });
    await expect(ra.registerGithubConnection(db, { target, fetched })).rejects.toThrow(/already connected/);
  });
});

describe("npm run repo:fetch", () => {
  it("parses arguments", () => {
    expect(parseArgs(["https://github.com/acme/agent"])).toEqual({ url: "https://github.com/acme/agent", matter: null, maxMb: 200, tokenFromEnv: false });
    expect(parseArgs(["https://github.com/acme/agent", "--matter", "acme-2026", "--max-mb", "50"])).toEqual({ url: "https://github.com/acme/agent", matter: "acme-2026", maxMb: 50, tokenFromEnv: false });
    expect(parseArgs(["https://github.com/a/b", "--label", "Agent"])).toMatch(/Unknown option --label/);
    expect(parseArgs([])).toMatch(/URL is required/);
    expect(parseArgs(["https://github.com/a/b", "https://github.com/c/d"])).toMatch(/Only one/);
    expect(parseArgs(["https://github.com/a/b", "--max-mb", "0"])).toMatch(/--max-mb/);
    expect(parseArgs(["https://github.com/a/b", "--token", "x"])).toMatch(/Unknown option/);
  });

  it("refuses a non-GitHub URL before running git, with exit code 2", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await main(["git@github.com:acme/agent.git"], { out: (s) => out.push(s), err: (s) => err.push(s) }, { env: { AIGL_DATA_DIR: path.join(dir, "data") } });
    expect(code).toBe(2);
    expect(err.join("\n")).toMatch(/https:\/\/github\.com\/<owner>\/<repo>/);
    expect(fs.existsSync(path.join(dir, "data", "repo-cache"))).toBe(false);
  });

  const capture = () => {
    const lines: string[] = [];
    return { lines, io: { out: (s: string) => lines.push(s), err: (s: string) => lines.push(s) } };
  };

  it("keeps a separate cache per workspace: a matter's copy lives in the matter's folder and another workspace's fetch never changes it", async () => {
    const { bare, work } = bareRemote("main");
    const data = path.join(dir, "data");
    const mattersDir = path.join(data, "matters");
    const env = { AIGL_DATA_DIR: data, AIGL_MATTERS_DIR: mattersDir };
    const store = new MatterStore(mattersDir);
    store.create({ slug: "acme-2026", name: "Acme (fictional)", clientName: "Acme Ltd (fictional)" });
    store.closeAll();

    const a = capture();
    expect(await main(["https://github.com/acme/agent", "--matter", "acme-2026"], a.io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    expect(a.lines.join("\n")).toMatch(/Registered as github connection #1 in matter acme-2026/);
    const matterCopy = path.join(mattersDir, "acme-2026", "repo-cache", "acme__agent");
    expect(fs.existsSync(path.join(matterCopy, "src", "agent.ts"))).toBe(true);
    expect(fs.existsSync(path.join(data, "repo-cache"))).toBe(false);
    const matterSha = git(matterCopy, "rev-parse", "HEAD").trim();

    git(work, "commit", "-q", "--allow-empty", "-m", "v2");
    git(work, "push", "-q", bare, "main");
    const b = capture();
    expect(await main(["https://github.com/acme/agent"], b.io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    expect(b.lines.join("\n")).toMatch(/in the study database/);
    const studyCopy = path.join(data, "repo-cache", "acme__agent");
    expect(git(studyCopy, "rev-parse", "HEAD").trim()).toBe(git(work, "rev-parse", "HEAD").trim());
    expect(git(matterCopy, "rev-parse", "HEAD").trim()).toBe(matterSha);
    expect(matterSha).not.toBe(git(work, "rev-parse", "HEAD").trim());

    const store2 = new MatterStore(mattersDir);
    const studyDb = openDatabase(resolveDataLocation({ env }).dbPath);
    try {
      const [matterConn] = ra.listConnections(store2.db("acme-2026"));
      expect(matterConn).toMatchObject({ kind: "github", sourceUrl: "https://github.com/acme/agent", fetchedCommitSha: matterSha });
      expect(ra.connectionPath(store2.db("acme-2026"), matterConn)).toBe(fs.realpathSync(matterCopy));
      const [studyConn] = ra.listConnections(studyDb);
      expect(ra.connectionPath(studyDb, studyConn)).toBe(fs.realpathSync(studyCopy));
      store2.delete("acme-2026", "acme-2026");
    } finally {
      store2.closeAll();
      studyDb.$client.close();
    }
    expect(fs.existsSync(matterCopy)).toBe(false);
    expect(fs.existsSync(path.join(studyCopy, "src", "agent.ts"))).toBe(true);
  });

  it("refuses a cache outside AIGL_REPO_ROOTS before cloning, leaving the cached copy as it was", async () => {
    const { bare, work } = bareRemote("main");
    const data = path.join(dir, "data");
    expect(await main(["https://github.com/acme/agent"], capture().io, { env: { AIGL_DATA_DIR: data }, transport: localTransport(bare), github: publicGithub })).toBe(0);
    const copy = path.join(data, "repo-cache", "acme__agent");
    const before = git(copy, "rev-parse", "HEAD").trim();
    git(work, "commit", "-q", "--allow-empty", "-m", "v2");
    git(work, "push", "-q", bare, "main");

    const r = capture();
    const code = await main(["https://github.com/acme/agent"], r.io, { env: { AIGL_DATA_DIR: data, AIGL_REPO_ROOTS: path.join(dir, "elsewhere") }, transport: localTransport(bare), github: publicGithub });
    expect(code).toBe(1);
    expect(r.lines.join("\n")).toMatch(/AIGL_REPO_ROOTS/);
    expect(r.lines.join("\n")).not.toMatch(/Fetching/);
    expect(git(copy, "rev-parse", "HEAD").trim()).toBe(before);
    expect(fs.readdirSync(path.join(data, "repo-cache"))).toEqual(["acme__agent"]);
  });

  it("refuses before cloning when another connection uses the cache folder, leaving that folder as it was", async () => {
    const { bare } = bareRemote("main");
    const data = path.join(dir, "data");
    const env = { AIGL_DATA_DIR: data };
    const folder = path.join(data, "repo-cache", "acme__agent");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "mine.txt"), "by hand");
    const db = openDatabase(resolveDataLocation({ env }).dbPath);
    try {
      await ra.addConnection(db, { localPath: folder, label: "by hand" });
    } finally {
      db.$client.close();
    }

    const r = capture();
    expect(await main(["https://github.com/acme/agent"], r.io, { env, transport: localTransport(bare), github: publicGithub })).toBe(1);
    expect(r.lines.join("\n")).toMatch(/already connected as "by hand"/);
    expect(fs.readdirSync(folder)).toEqual(["mine.txt"]);
  });

  it("moves with the matter: after npm run data:relocate a scan reads the relocated copy, not the old folder", async () => {
    const { bare, work } = bareRemote("main");
    const from = path.join(dir, "repo", "data", "local");
    const to = path.join(dir, "app-data");
    const env = { AIGL_DB_PATH: path.join(from, "aigl.sqlite"), AIGL_MATTERS_DIR: path.join(from, "matters") };
    openDatabase(env.AIGL_DB_PATH).$client.close();
    const store = new MatterStore(env.AIGL_MATTERS_DIR);
    store.create({ slug: "acme-2026", name: "Acme (fictional)", clientName: "Acme Ltd (fictional)" });
    store.closeAll();
    expect(await main(["https://github.com/acme/agent", "--matter", "acme-2026"], capture().io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    const sha = git(work, "rev-parse", "HEAD").trim();

    const r = await relocateData({ fromDbPath: env.AIGL_DB_PATH, fromMattersDir: env.AIGL_MATTERS_DIR, toDir: to });
    expect(r.ok).toBe(true);
    expect(r.copied.find((c) => c.slug === "acme-2026")).toMatchObject({ cachedRepos: 1 });
    fs.rmSync(path.join(from, "matters", "acme-2026", "repo-cache"), { recursive: true, force: true });

    const moved = new MatterStore(path.join(to, "matters"));
    try {
      const db = moved.db("acme-2026");
      const [conn] = ra.listConnections(db);
      expect(ra.connectionPath(db, conn)).toBe(path.join(fs.realpathSync(path.join(to, "matters", "acme-2026")), "repo-cache", "acme__agent"));
      const scan = await ra.runScan(db, conn.id);
      expect(scan).toMatchObject({ status: "completed", mode: "git", commitSha: sha });
    } finally {
      moved.closeAll();
    }
  });

  it("refuses an unknown matter before fetching", async () => {
    const data = path.join(dir, "data");
    const err: string[] = [];
    const code = await main(["https://github.com/acme/agent", "--matter", "nope"], { out: () => {}, err: (s) => err.push(s) }, { env: { AIGL_DATA_DIR: data } });
    expect(code).toBe(2);
    expect(err.join("\n")).toMatch(/No matter "nope"/);
    expect(fs.existsSync(path.join(data, "repo-cache"))).toBe(false);
  });
});
