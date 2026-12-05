import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { SNIPPET_MAX, redact, snippet } from "@/lib/repo-scan/redact";
import { detectApprovalCalls, scanRepository } from "@/lib/repo-scan/scan";
import { resolveRoot, isSecretFile, isExcludedPath } from "@/lib/repo-scan/walk";
import { scanResultSchema } from "@/lib/repo-scan/types";
import { expectLinearTime, LINEAR_TIME_TEST_TIMEOUT_MS } from "./linear-time";
import { fakeSecrets, gitCommitAll } from "./repo-scan-fixtures";

vi.mock("node:child_process", async (importOriginal) => {
  const a = await importOriginal<typeof import("node:child_process")>();
  return { ...a, execFile: vi.fn(a.execFile), spawn: vi.fn(a.spawn), exec: vi.fn(a.exec), fork: vi.fn(a.fork), execSync: vi.fn(a.execSync), execFileSync: vi.fn(a.execFileSync), spawnSync: vi.fn(a.spawnSync) };
});

export const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");

describe("redaction", () => {
  it("replaces every planted token shape with [REDACTED]", () => {
    for (const secret of Object.values(fakeSecrets())) {
      const out = redact(`const value = "${secret}";`);
      expect(out, secret).not.toContain(secret);
      expect(out).toContain("[REDACTED]");
    }
  });

  it("keeps the name of a key=value secret but not its value", () => {
    expect(redact("db_password = hunter2hunter2")).toBe("db_password = [REDACTED]");
    expect(redact('apiToken: "abcd1234efgh5678"')).toBe('apiToken: "[REDACTED]"');
  });

  it("leaves ordinary code alone", () => {
    const line = 'import Anthropic from "@anthropic-ai/sdk"; const MODEL = "claude-sonnet-4-5";';
    expect(redact(line)).toBe(line);
  });

  it("caps a snippet at 200 characters after redacting, and strips control characters", () => {
    const s = snippet(`${"a".repeat(150)} sk-ant-api03-${"Z".repeat(60)} ${"b".repeat(300)}\u0007`);
    expect(s.length).toBeLessThanOrEqual(SNIPPET_MAX);
    expect(s).not.toMatch(/ZZZZ/);
    expect(s).not.toMatch(/\u0007/);
  });
});

describe("path rules", () => {
  it("treats .env files, keys and credential files as secret, but not .env.example", () => {
    for (const p of [".env", "config/.env.production", "certs/server.pem", "id_rsa", "deploy/id_ed25519", "gcp/credentials.json", "service-account-prod.json", "keys/app.key", "store.p12"]) expect(isSecretFile(p), p).toBe(true);
    for (const p of [".env.example", ".env.sample", "src/env.ts", "README.md", "keyboard.ts"]) expect(isSecretFile(p), p).toBe(false);
  });

  it("excludes dependency and build directories at any depth", () => {
    for (const p of ["node_modules/x/index.js", "packages/a/node_modules/y.js", ".venv/lib/x.py", "dist/a.js", "build/a.js", ".next/server.js", "vendor/a.go", ".git/config"]) expect(isExcludedPath(p), p).toBe(true);
    expect(isExcludedPath("src/build-tools.ts")).toBe(false);
  });

  it("accepts only an absolute path to an existing directory, and honours an allowlist", async () => {
    await expect(resolveRoot("relative/path")).rejects.toThrow(/absolute/);
    await expect(resolveRoot(path.join(ACME, "does-not-exist"))).rejects.toThrow(/does not exist/);
    await expect(resolveRoot(path.join(ACME, "package.json"))).rejects.toThrow(/not a directory/);
    expect(await resolveRoot(ACME)).toBe(fs.realpathSync(ACME));
    await expect(resolveRoot(ACME, ["/nowhere-allowed"])).rejects.toThrow(/AIGL_REPO_ROOTS/);
    expect(await resolveRoot(ACME, [path.dirname(ACME)])).toBe(fs.realpathSync(ACME));
  });
});

describe("scanning the fictional acme-support-agent fixture (fs mode)", () => {
  it("returns a valid result with at least one finding in every category the fixture contains", async () => {
    const r = await scanRepository(ACME);
    expect(() => scanResultSchema.parse(r)).not.toThrow();
    expect(r.mode).toBe("fs");
    expect(r.commitSha).toBeNull();
    expect(r.cancelled).toBe(false);
    const cats = new Set(r.findings.map((f) => f.category));
    for (const c of ["provider", "framework", "agent", "tool", "mcp", "vector_store", "oversight", "data", "decision", "logging", "deployment"]) expect(cats.has(c as never), c).toBe(true);
    const subjects = new Set(r.findings.map((f) => f.subject));
    for (const s of ["anthropic", "openai", "langchain", "tool:issue_refund", "tool:send_email", "approval-gate:approveRefund", "pgvector", "personal-data:email", "action:payment", "mcp-server:helpdesk", "model:claude-sonnet-4-5"]) expect(subjects.has(s), s).toBe(true);
  });

  it("records each call site of an approval gate defined in the same scan (EMI-99), not its definition or import", async () => {
    const r = await scanRepository(ACME);
    const calls = r.findings.filter((f) => f.subject === "approval-call:approveRefund");
    expect(calls).toEqual([expect.objectContaining({ detectorId: "oversight.approval-call", category: "oversight", filePath: "src/agent.ts", lineStart: 38, basis: "inferred" })]);
  });

  it("does not record approval-gate calls in test or spec files (EMI-99: a test calling the gate must not mask a bypass)", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-gate-tests-"));
    try {
      fs.cpSync(ACME, root, { recursive: true });
      const call = 'import { approveRefund } from "../src/oversight/approval";\nawait approveRefund("o1", 60);\n';
      for (const p of ["tests/approval.ts", "test/approval.ts", "src/__tests__/approval.ts", "src/approval.test.ts", "src/approval.spec.ts"]) {
        fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
        fs.writeFileSync(path.join(root, p), call);
      }
      const r = await scanRepository(root);
      expect(r.findings.filter((f) => f.subject === "approval-call:approveRefund").map((f) => f.filePath)).toEqual(["src/agent.ts"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("records every approval-gate call on a line, and a definition line that calls another gate", () => {
    const gates = ["approveRefund", "escalateTicket", "requireApproval"].map((n) => ({ detectorId: "oversight.approval", subject: `approval-gate:${n}` }));
    const lines = ["if (!(await escalateTicket(t)) || !(await approveRefund(o, a))) continue;", "function approveRefund(x) { return requireApproval(x) }"];
    const { calls } = detectApprovalCalls(gates, [{ path: "src/agent.ts", lines }]);
    expect(calls.map((c) => [c.lineStart, c.subject]).sort()).toEqual([
      [1, "approval-call:approveRefund"],
      [1, "approval-call:escalateTicket"],
      [2, "approval-call:requireApproval"],
    ]);
  });

  it("records every approval-gate call site in a file, beyond the per-file detector cap", () => {
    const gates = ["approveRefund", "requireApproval"].map((n) => ({ detectorId: "oversight.approval", subject: `approval-gate:${n}` }));
    const lines = [...Array.from({ length: 30 }, (_, i) => `await requireApproval(step${i});`), "await approveRefund(orderId, amount);"];
    const { calls } = detectApprovalCalls(gates, [{ path: "src/workflow.ts", lines }]);
    expect(calls.filter((c) => c.subject === "approval-call:requireApproval")).toHaveLength(30);
    expect(calls.filter((c) => c.subject === "approval-call:approveRefund").map((c) => c.lineStart)).toEqual([31]);
  });

  it("records in limitsHit when there are more approval-gate names than it looks for calls of", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-gate-names-"));
    try {
      for (let i = 0; i < 105; i++) fs.writeFileSync(path.join(root, `gate${i}.ts`), `export function approveStep${String(i).padStart(3, "0")}() {}\n`);
      const r = await scanRepository(root);
      expect(r.limitsHit.some((l) => /approval-gate names/.test(l) && /\b5\b/.test(l))).toBe(true);
      const few = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-gate-names-few-"));
      try {
        fs.writeFileSync(path.join(few, "gates.ts"), "export function approveStep() {}\n");
        expect((await scanRepository(few)).limitsHit.some((l) => /approval-gate names/.test(l))).toBe(false);
      } finally {
        fs.rmSync(few, { recursive: true, force: true });
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("points every finding at a real line of a real file, with that line's text as evidence", async () => {
    const r = await scanRepository(ACME);
    expect(r.findings.length).toBeGreaterThan(10);
    for (const f of r.findings) {
      expect(f.filePath.startsWith("/")).toBe(false);
      const lines = fs.readFileSync(path.join(ACME, f.filePath), "utf8").split(/\r?\n/);
      expect(f.lineStart).toBeGreaterThanOrEqual(1);
      expect(f.lineEnd).toBeGreaterThanOrEqual(f.lineStart);
      expect(f.lineEnd).toBeLessThanOrEqual(lines.length);
      // A gate-path finding (M11a) points at the tool's handler, a data-flow or model-call logging finding (M11b) at the model call; their evidence is what the call graph found, not the line.
      if (f.detectorId === "oversight.gate-path" || f.detectorId === "data.provider-flow" || f.detectorId === "logging.model-call") expect(f.evidence).toMatch(/^\[(?:call graph|count heuristic)\] /);
      else if (f.detectorId !== "env.example" && !f.subject.startsWith("ci:") && f.detectorId !== "deploy.ci-env") expect(snippet(lines[f.lineStart - 1])).toBe(f.evidence);
    }
  });

  it("is deterministic: two scans of the same tree give the same findings in the same order", async () => {
    const a = await scanRepository(ACME);
    const b = await scanRepository(ACME);
    expect(b.findings).toEqual(a.findings);
  });
});

describe("hardening (security review)", () => {
  it("bounds the regex work per line: a 1 MB single-line file with no keyword scans quickly", async () => {
    const { detectFile } = await import("@/lib/repo-scan/scan");
    // Scaling, not a wall-clock bound (see tests/unit/linear-time.ts): 1 MB against 100 KB of one line.
    expectLinearTime((text) => detectFile("src/huge.ts", text), (f) => `if (x > ${"A".repeat(Math.round(1_000_000 * f))}) {}`);
  }, LINEAR_TIME_TEST_TIMEOUT_MS);

  it("resolves git to an absolute path from absolute PATH entries only", async () => {
    const { resolveGitBinary } = await import("@/lib/repo-scan/git");
    const bin = resolveGitBinary({ PATH: `.${path.delimiter}relative/bin${path.delimiter}${process.env.PATH}` });
    expect(path.isAbsolute(bin)).toBe(true);
    expect(fs.existsSync(bin)).toBe(true);
    expect(() => resolveGitBinary({ PATH: `.${path.delimiter}relative/bin` })).toThrow(/git/);
  });

  it("refuses a path with a control character", async () => {
    const { checkPath } = await import("@/lib/repo-scan/walk");
    expect(await checkPath(fs.realpathSync(ACME), "src/a\nb.ts")).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("scanner boundary (docs/ARCHITECTURE.md)", () => {
  afterEach(() => vi.restoreAllMocks());

  /** Runs `scan` with every outbound socket and fetch refused, and reports the processes it started. */
  async function watched<T>(scan: () => Promise<T>) {
    const cp = await import("node:child_process");
    for (const m of [cp.execFile, cp.spawn, cp.exec, cp.fork, cp.execSync, cp.execFileSync, cp.spawnSync] as unknown as Mock[]) m.mockClear();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network refused in test"));
    const connectSpy = vi.spyOn(net.Socket.prototype, "connect").mockImplementation(() => {
      throw new Error("network refused in test");
    });
    const result = await scan();
    const others = [cp.spawn, cp.exec, cp.fork, cp.execSync, cp.execFileSync, cp.spawnSync].flatMap((m) => (m as unknown as Mock).mock.calls);
    return { result, execFileCalls: (cp.execFile as unknown as Mock).mock.calls, others, fetchCalls: fetchSpy.mock.calls, connectCalls: connectSpy.mock.calls };
  }

  it("starts no process and opens no connection in file-system mode", async () => {
    const w = await watched(() => scanRepository(ACME));
    expect(w.result.mode).toBe("fs");
    expect(w.result.findings.length).toBeGreaterThan(0);
    expect(w.execFileCalls).toEqual([]);
    expect(w.others).toEqual([]);
    expect(w.fetchCalls).toEqual([]);
    expect(w.connectCalls).toEqual([]);
  });

  it("in git mode runs only the git binary, hardened, with a fixed read-only command, and opens no connection", async () => {
    const { GIT_COMMANDS, GIT_HARDENING } = await import("@/lib/repo-scan/git");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-boundary-"));
    try {
      fs.cpSync(ACME, root, { recursive: true });
      gitCommitAll(root);
      const w = await watched(() => scanRepository(root));
      expect(w.result.mode).toBe("git");
      expect(w.execFileCalls.length).toBeGreaterThan(0);
      const allowed = Object.values(GIT_COMMANDS).map((c) => JSON.stringify(c));
      for (const [bin, args] of w.execFileCalls as [string, string[]][]) {
        expect(path.isAbsolute(bin) && path.basename(bin).startsWith("git"), bin).toBe(true);
        expect(args.slice(0, 2)).toEqual(["-C", fs.realpathSync(root)]);
        expect(args.slice(2, 2 + GIT_HARDENING.length)).toEqual([...GIT_HARDENING]);
        expect(allowed).toContain(JSON.stringify(args.slice(2 + GIT_HARDENING.length)));
      }
      expect(w.others).toEqual([]);
      expect(w.fetchCalls).toEqual([]);
      expect(w.connectCalls).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("runs git with read-only local commands only, never one that reaches a remote", async () => {
    const { GIT_COMMANDS, GIT_HARDENING } = await import("@/lib/repo-scan/git");
    expect(Object.values(GIT_COMMANDS).map((c) => c[0]).sort()).toEqual(["config", "ls-files", "rev-parse", "rev-parse", "status"]);
    expect(JSON.stringify(GIT_COMMANDS)).not.toMatch(/fetch|clone|pull|push|remote|submodule update|lfs/);
    expect(GIT_HARDENING).toEqual(expect.arrayContaining(["core.fsmonitor=false", "core.hooksPath=/dev/null", "protocol.allow=never"]));
  });
});
