import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { openDatabase } from "@/lib/db/open";
import type { FetchTransport } from "@/lib/repo-fetch/github";
import { listAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { MatterStore } from "@/lib/services/matters";
import * as ra from "@/lib/services/repo-assessment";
import { formatRescanMarkdown, formatRescanText, rescanAll, rescanJson } from "@/lib/services/repo-rescan";
import { main as fetchMain } from "@/scripts/repo-fetch";
import { main, parseArgs } from "@/scripts/repo-rescan-all";
import { fakeSecrets } from "./repo-scan-fixtures";
import { memoryDb } from "./helpers";

/**
 * M11.6 scheduled scans: `npm run repo:rescan-all` rescans every repository
 * connection of a workspace and summarises the governance-significant changes
 * since each connection's previous scan. The fixture is the fictional
 * acme-support-agent repository committed in a temp directory, then changed in
 * a second commit (a new model provider, the approval gate removed). GitHub is
 * a local bare repository behind the repo:fetch test seams; nothing here
 * touches the network.
 */
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();

let dir: string;
beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "aigl-rescan-all-")));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** The acme fixture committed once at `<dir>/<name>`. */
function acmeRepo(name = "acme"): string {
  const root = path.join(dir, name);
  fs.cpSync(ACME, root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v1");
  return root;
}

/** Commit 2: a Mistral fallback (new provider, high) and the approval gate deleted (high). */
function governanceChange(root: string) {
  fs.writeFileSync(path.join(root, "src", "fallback.ts"), 'import { Mistral } from "@mistralai/mistralai";\nexport const fallback = new Mistral();\n');
  fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "v2");
}

const capture = () => {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s) } };
};

/** Any call to this GitHub API stub fails the test: proves a command made no request. */
const noNetwork = async (): Promise<Response> => {
  throw new Error("network used");
};
const publicGithub = async () => new Response(JSON.stringify({ private: false }), { status: 200 });

describe("rescanAll (service)", () => {
  it("rescans every local connection, records each scan and its diff against the previous scan, and lists the governance-significant changes", async () => {
    const db = memoryDb();
    const a = acmeRepo("a");
    const b = acmeRepo("b");
    const connA = await ra.addConnection(db, { label: "acme-a", localPath: a });
    const connB = await ra.addConnection(db, { label: "acme-b", localPath: b });

    const first = await rescanAll(db);
    expect(first.results.map((r) => [r.connection.id, r.outcome])).toEqual([
      [connA.id, "scanned"],
      [connB.id, "scanned"],
    ]);
    for (const r of first.results) {
      expect(r.scan).toMatchObject({ status: "completed", mode: "git" });
      expect(r.diff).toBeNull(); // nothing to compare the first scan with
    }
    expect(formatRescanText(first)).toMatch(/first scan of this repository/i);

    governanceChange(a);
    const second = await rescanAll(db);
    const [ra2, rb2] = second.results;
    expect(ra2.scan!.id).not.toBe(first.results[0].scan!.id);
    expect(ra.listScans(db, connA.id)).toHaveLength(2);
    // The diff is the M11.2 comparison with the previous completed scan.
    expect(ra2.diff!.base.id).toBe(first.results[0].scan!.id);
    expect(ra2.diff!.head.id).toBe(ra2.scan!.id);
    const subjects = ra2.significant.map((e) => [(e.after ?? e.before)!.subject, e.kind, e.significance]);
    expect(subjects).toEqual(expect.arrayContaining([["approval-gate:approveRefund", "removed", "high"], ["mistral", "added", "high"]]));
    expect(ra2.significant.every((e) => e.significance === "high" || e.significance === "medium")).toBe(true);
    // An unchanged repository is rescanned too, and reports no change.
    expect(rb2.outcome).toBe("scanned");
    expect(rb2.diff!.counts).toMatchObject({ added: 0, removed: 0, changed: 0 });
    expect(rb2.significant).toEqual([]);
    expect(second.totals).toMatchObject({ connections: 2, scanned: 2, skipped: 0, failed: 0, high: ra2.diff!.counts.high, medium: ra2.diff!.counts.medium });

    const text = formatRescanText(second);
    expect(text).toMatch(/acme-a/);
    expect(text).toMatch(/HIGH.*approval-gate:approveRefund/);
    expect(text).toMatch(/acme-b[\s\S]*no governance-significant change/i);
    const md = formatRescanMarkdown(second);
    expect(md).toMatch(/^<!-- aigl-repo-rescan -->/);
    expect(md).toMatch(/approval-gate:approveRefund/);
    expect(md).toMatch(/not a compliance determination/);
    const json = rescanJson(second);
    expect(json.tool).toBe("aigl-repo-rescan");
    expect(json.results[0].changes.map((x: { subject: string }) => x.subject)).toEqual(expect.arrayContaining(["approval-gate:approveRefund", "mistral"]));
  });

  it("skips GitHub cached copies unless asked, never rescans a removed connection, and records a failed scan without stopping the others", async () => {
    const db = memoryDb();
    const gone = acmeRepo("gone");
    const ok = acmeRepo("ok");
    const connGone = await ra.addConnection(db, { label: "gone", localPath: gone });
    const connOk = await ra.addConnection(db, { label: "ok", localPath: ok });
    const removed = await ra.addConnection(db, { label: "removed", localPath: acmeRepo("removed") });
    ra.removeConnection(db, removed.id);
    fs.rmSync(gone, { recursive: true, force: true });

    const s = await rescanAll(db, { github: () => "not asked" });
    expect(s.results.map((r) => r.connection.id)).toEqual([connGone.id, connOk.id]);
    expect(s.results[0]).toMatchObject({ outcome: "failed" });
    expect(s.results[0].scan).toMatchObject({ status: "failed" });
    expect(s.results[1]).toMatchObject({ outcome: "scanned" });
    expect(ra.listScans(db, removed.id)).toEqual([]);
    expect(s.totals).toMatchObject({ connections: 2, scanned: 1, failed: 1 });
    expect(formatRescanText(s)).toMatch(/gone[\s\S]*failed/i);
  });

  it("points at an open reassessment proposal for an inventory record confirmed from the repository and leaves the record unchanged", async () => {
    const db = memoryDb();
    const root = acmeRepo();
    const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
    const conn = await ra.addConnection(db, { label: "acme", localPath: root, organizationId: org.id });
    const scan1 = await ra.runScan(db, conn.id);
    for (const f of ra.listFindings(db, scan1.id)) ra.reviewFinding(db, f.id, { decision: "confirmed", note: "checked" });
    const { systemId } = ra.confirmCandidate(db, scan1.id, {
      organizationId: org.id,
      name: "Acme support agent",
      businessPurpose: "Answers customer support tickets (fictional).",
      jurisdiction: "UK",
      ...Object.fromEntries(Object.entries(ra.candidateFor(db, scan1.id).fields).map(([k, v]) => [k, v!.value])),
    });
    const before = c.getSystem(db, systemId);
    governanceChange(root);

    const s = await rescanAll(db);
    const r = s.results[0];
    expect(r.reassessments.map((x) => x.systemId)).toEqual([systemId]);
    expect(formatRescanText(s)).toMatch(/Acme support agent/);
    expect(formatRescanText(s)).toMatch(/reassess/i);
    expect(c.getSystem(db, systemId)).toEqual(before);
    expect(listAudit(db).filter((a) => a.entity === "system" && a.action !== "create")).toEqual([]);
  });

  it("redacts secrets and strips control characters from repository-derived text in every output", async () => {
    const db = memoryDb();
    const root = acmeRepo();
    const secrets = fakeSecrets();
    await ra.addConnection(db, { label: "acme\u001b[31m", localPath: root });
    await rescanAll(db);
    fs.writeFileSync(path.join(root, "src", "leak.ts"), `import OpenAI from "openai";\nconst key = "${secrets.openai}";\nexport const c = new OpenAI({ apiKey: key });\n`);
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "leak");
    const s = await rescanAll(db);
    for (const out of [formatRescanText(s), formatRescanMarkdown(s), JSON.stringify(rescanJson(s))]) {
      expect(out).not.toContain(secrets.openai);
      expect(out).not.toContain("\u001b");
    }
  });
});

describe("npm run repo:rescan-all (command)", () => {
  it("parses its options and refuses unknown ones", () => {
    expect(parseArgs([])).toEqual({ matter: null, fetch: false, maxMb: null, markdown: null, json: false });
    expect(parseArgs(["--matter", "acme-2026", "--fetch", "--max-mb", "500", "--markdown", "out.md", "--json"])).toEqual({ matter: "acme-2026", fetch: true, maxMb: 500, markdown: "out.md", json: true });
    expect(parseArgs(["--fetch", "--max-mb", "0"])).toMatch(/--max-mb must be a whole number/);
    expect(parseArgs(["--fetch", "--max-mb", "1.5"])).toMatch(/--max-mb must be a whole number/);
    expect(parseArgs(["--max-mb", "500"])).toMatch(/--max-mb.*--fetch/);
    expect(parseArgs(["--matter"])).toMatch(/needs a value/);
    expect(parseArgs(["--nope"])).toMatch(/Unknown option/);
    expect(parseArgs(["somewhere"])).toMatch(/takes no positional/);
  });

  it("rescans the study database's local connections, skips GitHub copies without --fetch (no network), writes the Markdown summary and exits 0", async () => {
    const data = path.join(dir, "data");
    const env = { AIGL_DATA_DIR: data };
    const root = acmeRepo();
    const { bare } = bareRemote();
    // Register a github connection the way repo:fetch does.
    expect(await fetchMain(["https://github.com/acme/agent"], capture().io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    const db = openDatabase(resolveDataLocation({ env }).dbPath);
    const local = await ra.addConnection(db, { label: "acme-local", localPath: root });
    const [gh] = ra.listConnections(db).filter((x) => x.kind === "github");
    db.$client.close();

    const md = path.join(dir, "summary.md");
    const r = capture();
    const code = await main(["--markdown", md], r.io, { env, github: noNetwork, transport: localTransport(path.join(dir, "missing.git")) });
    expect(r.err).toEqual([]);
    expect(code).toBe(0);
    const text = r.out.join("\n");
    expect(text).toMatch(/acme-local/);
    expect(text).toMatch(/acme\/agent[\s\S]*skipped[\s\S]*--fetch/i);
    expect(fs.readFileSync(md, "utf8")).toMatch(/^<!-- aigl-repo-rescan -->/);

    const db2 = openDatabase(resolveDataLocation({ env }).dbPath);
    try {
      expect(ra.listScans(db2, local.id)).toHaveLength(1);
      expect(ra.listScans(db2, gh.id)).toEqual([]);
    } finally {
      db2.$client.close();
    }
  });

  it("with --fetch refreshes each GitHub copy through repo:fetch first, then rescans it and reports the changes", async () => {
    const data = path.join(dir, "data");
    const env = { AIGL_DATA_DIR: data };
    const { bare, work } = bareRemote();
    expect(await fetchMain(["https://github.com/acme/agent"], capture().io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    expect(await main(["--fetch"], capture().io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);

    governanceChange(work);
    git(work, "push", "-q", bare, "main");
    const r = capture();
    expect(await main(["--fetch", "--json"], r.io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    const json = JSON.parse(r.out.join("\n"));
    expect(json.results).toHaveLength(1);
    expect(json.results[0]).toMatchObject({ label: "acme/agent", kind: "github", outcome: "scanned" });
    expect(json.results[0].changes.map((x: { subject: string }) => x.subject)).toEqual(expect.arrayContaining(["approval-gate:approveRefund", "mistral"]));
  });

  it("with --fetch skips a GitHub copy whose fetch failed and exits 1", async () => {
    const data = path.join(dir, "data");
    const env = { AIGL_DATA_DIR: data };
    const { bare } = bareRemote();
    expect(await fetchMain(["https://github.com/acme/agent"], capture().io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    const r = capture();
    const code = await main(["--fetch"], r.io, { env, transport: localTransport(path.join(dir, "missing.git")), github: publicGithub });
    expect(code).toBe(1);
    expect(r.out.join("\n")).toMatch(/acme\/agent[\s\S]*fetch failed/i);
    const db = openDatabase(resolveDataLocation({ env }).dbPath);
    try {
      expect(ra.listScans(db, ra.listConnections(db)[0].id)).toEqual([]);
    } finally {
      db.$client.close();
    }
  });

  it("with --fetch --max-mb applies that size cap to every GitHub refresh, as repo:fetch --max-mb does by hand", async () => {
    const data = path.join(dir, "data");
    const env = { AIGL_DATA_DIR: data };
    const { bare, work } = bareRemote();
    fs.writeFileSync(path.join(work, "blob.bin"), crypto.randomBytes(3 * 1024 * 1024));
    git(work, "add", "-A");
    git(work, "commit", "-q", "-m", "3 MB of incompressible data");
    git(work, "push", "-q", bare, "main");
    expect(await fetchMain(["https://github.com/acme/agent", "--max-mb", "10"], capture().io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);

    const capped = capture();
    expect(await main(["--fetch", "--max-mb", "1"], capped.io, { env, transport: localTransport(bare), github: publicGithub })).toBe(1);
    expect(capped.out.join("\n")).toMatch(/acme\/agent[\s\S]*fetch failed[\s\S]*size limit of 1 MB/i);

    const raised = capture();
    expect(await main(["--fetch", "--max-mb", "10"], raised.io, { env, transport: localTransport(bare), github: publicGithub })).toBe(0);
    expect(raised.out.join("\n")).toMatch(/Fetched https:\/\/github.com\/acme\/agent/);
  });

  it("rescans one matter's connections with --matter and refuses an unknown or closed matter", async () => {
    const data = path.join(dir, "data");
    const mattersDir = path.join(data, "matters");
    const env = { AIGL_DATA_DIR: data, AIGL_MATTERS_DIR: mattersDir };
    const store = new MatterStore(mattersDir);
    store.create({ slug: "acme-2026", name: "Acme (fictional)", clientName: "Acme Ltd (fictional)" });
    store.create({ slug: "old-2025", name: "Old (fictional)", clientName: "Old Ltd (fictional)" });
    const conn = await ra.addConnection(store.db("acme-2026"), { label: "acme-matter", localPath: acmeRepo() });
    store.setStatus("old-2025", "closed");
    store.closeAll();

    const r = capture();
    expect(await main(["--matter", "acme-2026"], r.io, { env, github: noNetwork })).toBe(0);
    expect(r.out.join("\n")).toMatch(/matter acme-2026[\s\S]*acme-matter/);
    const store2 = new MatterStore(mattersDir);
    try {
      expect(ra.listScans(store2.db("acme-2026"), conn.id)).toHaveLength(1);
    } finally {
      store2.closeAll();
    }
    const study = openDatabase(resolveDataLocation({ env }).dbPath);
    expect(ra.listConnections(study)).toEqual([]);
    study.$client.close();

    const u = capture();
    expect(await main(["--matter", "nope"], u.io, { env })).toBe(2);
    expect(u.err.join("\n")).toMatch(/No matter "nope"/);
    const cl = capture();
    expect(await main(["--matter", "old-2025"], cl.io, { env })).toBe(2);
    expect(cl.err.join("\n")).toMatch(/closed/);
  });
});

/** A bare repository holding a commit of the acme fixture on `main`, standing in for github.com. */
function bareRemote(): { bare: string; work: string } {
  const work = path.join(dir, "work");
  fs.cpSync(ACME, work, { recursive: true });
  git(work, "init", "-q", "-b", "main");
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "v1");
  const bare = path.join(dir, "remote.git");
  git(dir, "clone", "-q", "--bare", work, bare);
  return { bare, work };
}

const localTransport = (bare: string): FetchTransport => ({ url: `file://${bare}`, allowProtocols: ["file"] });
