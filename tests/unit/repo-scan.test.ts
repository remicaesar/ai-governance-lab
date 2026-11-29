import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SNIPPET_MAX, redact, snippet } from "@/lib/repo-scan/redact";
import { scanRepository } from "@/lib/repo-scan/scan";
import { resolveRoot, isSecretFile, isExcludedPath } from "@/lib/repo-scan/walk";
import { scanResultSchema } from "@/lib/repo-scan/types";
import { fakeSecrets } from "./repo-scan-fixtures";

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

  it("points every finding at a real line of a real file, with that line's text as evidence", async () => {
    const r = await scanRepository(ACME);
    expect(r.findings.length).toBeGreaterThan(10);
    for (const f of r.findings) {
      expect(f.filePath.startsWith("/")).toBe(false);
      const lines = fs.readFileSync(path.join(ACME, f.filePath), "utf8").split(/\r?\n/);
      expect(f.lineStart).toBeGreaterThanOrEqual(1);
      expect(f.lineEnd).toBeGreaterThanOrEqual(f.lineStart);
      expect(f.lineEnd).toBeLessThanOrEqual(lines.length);
      if (f.detectorId !== "env.example" && !f.subject.startsWith("ci:") && f.detectorId !== "deploy.ci-env") expect(snippet(lines[f.lineStart - 1])).toBe(f.evidence);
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
    const t0 = Date.now();
    detectFile("src/huge.ts", `if (x > ${"A".repeat(1_000_000)}) {}`);
    expect(Date.now() - t0).toBeLessThan(2000);
  });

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
  const dir = path.join(process.cwd(), "lib", "repo-scan");
  const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));

  it("imports no database, Next.js, service or network module, and makes no request", () => {
    for (const f of files(dir)) {
      const src = fs.readFileSync(f, "utf8");
      const rel = path.relative(process.cwd(), f);
      expect(src, rel).not.toMatch(/from\s+["'](?:@\/lib\/db|@\/lib\/services|next\/|next["']|node:https?|node:net|node:dgram|node:tls|undici)/);
      expect(src, rel).not.toMatch(/\bfetch\s*\(/);
      if (!rel.endsWith("git.ts")) expect(src, rel).not.toMatch(/child_process/);
    }
  });

  it("runs git with read-only local commands only, never one that reaches a remote", async () => {
    const { GIT_COMMANDS, GIT_HARDENING } = await import("@/lib/repo-scan/git");
    expect(Object.values(GIT_COMMANDS).map((c) => c[0]).sort()).toEqual(["config", "ls-files", "rev-parse", "rev-parse", "status"]);
    expect(JSON.stringify(GIT_COMMANDS)).not.toMatch(/fetch|clone|pull|push|remote|submodule update|lfs/);
    expect(GIT_HARDENING).toEqual(expect.arrayContaining(["core.fsmonitor=false", "core.hooksPath=/dev/null", "protocol.allow=never"]));
  });
});
