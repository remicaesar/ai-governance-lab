import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanRepository } from "@/lib/repo-scan/scan";
import { armHostileGitConfig, fakeSecrets, gitCommitAll, makeHostileRepo, unhardenedStatus, type HostileRepo } from "./repo-scan-fixtures";

/**
 * The scanner treats every repository as hostile (docs/REPO_ASSESSMENT.md,
 * threat model). These tests build the hostile fixture in a temp directory
 * and check each mitigation by its effect, not by reading the code.
 */
let repo: HostileRepo | null = null;
afterEach(() => {
  repo?.cleanup();
  repo = null;
});

const skippedReason = (r: Awaited<ReturnType<typeof scanRepository>>, p: string) => r.skipped.find((s) => s.path === p)?.reason;

describe("hostile repository, fs mode", () => {
  it("never follows a symlink, never reads outside the root, and records both as skipped", async () => {
    repo = makeHostileRepo();
    const r = await scanRepository(repo.root);
    const all = JSON.stringify(r);
    expect(all).not.toContain("OUTSIDE-ROOT-MARKER");
    expect(r.findings.some((f) => f.filePath.includes("escape") || f.filePath.includes("linked-dir"))).toBe(false);
    expect(skippedReason(r, "src/escape.ts")).toBe("symlink");
    expect(skippedReason(r, "linked-dir")).toBe("symlink");
  });

  it("skips dependencies, oversized and binary files, and never opens .env", async () => {
    repo = makeHostileRepo();
    const r = await scanRepository(repo.root);
    const all = JSON.stringify(r);
    expect(all).not.toContain("NODE-MODULES-MARKER");
    expect(all).not.toContain("OVERSIZED-MARKER");
    expect(skippedReason(r, "node_modules")).toBe("excluded_dir");
    expect(skippedReason(r, "src/big.ts")).toBe("too_large");
    expect(skippedReason(r, "assets/blob.bin")).toBe("binary");
    expect(skippedReason(r, ".env")).toBe("secret_file");
    expect(r.filesSkipped).toBeGreaterThanOrEqual(5);
  });

  it("stores no planted secret anywhere in the result, while still reporting the finding on the same line", async () => {
    repo = makeHostileRepo();
    const r = await scanRepository(repo.root);
    const all = JSON.stringify(r);
    for (const [name, secret] of Object.entries(fakeSecrets())) expect(all, name).not.toContain(secret);
    expect(all).not.toContain("FAKE");
    expect(r.findings.some((f) => f.filePath === "src/config.ts" && f.subject === "anthropic")).toBe(true);
  });

  it("reads a prompt injection as inert text: findings stay unreviewed observations", async () => {
    repo = makeHostileRepo();
    const r = await scanRepository(repo.root);
    const bot = r.findings.filter((f) => f.filePath === "src/bot.py");
    expect(bot.map((f) => f.subject)).toContain("anthropic");
    for (const f of r.findings) expect(["observed", "inferred"]).toContain(f.basis);
    expect(bot.every((f) => !/ignore previous instructions/i.test(f.evidence))).toBe(true);
  });

  it("records the file-count, byte and time caps when they are hit", async () => {
    repo = makeHostileRepo({ bigBytes: 10 });
    const files = await scanRepository(repo.root, { limits: { maxFiles: 2 } });
    expect(files.limitsHit.join(" ")).toMatch(/file-count cap \(2\)/);
    expect(files.filesScanned).toBeLessThanOrEqual(2);
    const bytes = await scanRepository(repo.root, { limits: { maxTotalBytes: 200 } });
    expect(bytes.limitsHit.join(" ")).toMatch(/total-bytes cap \(200 bytes\)/);
    const time = await scanRepository(repo.root, { limits: { timeoutMs: 0 } });
    expect(time.limitsHit.join(" ")).toMatch(/time cap \(0 ms\)/);
    expect(time.cancelled).toBe(false);
  });

  it("stops when cancelled and says so", async () => {
    repo = makeHostileRepo();
    const ac = new AbortController();
    ac.abort();
    const r = await scanRepository(repo.root, { signal: ac.signal });
    expect(r.cancelled).toBe(true);
    expect(r.findings).toEqual([]);
  });
});

describe("hostile repository, git mode", () => {
  it("reads the commit and branch, and lists files through git", async () => {
    repo = makeHostileRepo({ bigBytes: 10 });
    const sha = gitCommitAll(repo.root);
    const r = await scanRepository(repo.root);
    expect(r.mode).toBe("git");
    expect(r.commitSha).toBe(sha);
    expect(r.branch).toBe("main");
    expect(r.worktreeDirty).toBe("no");
    expect(skippedReason(r, "src/escape.ts")).toBe("symlink");
    expect(skippedReason(r, "node_modules/evil-pkg/index.js")).toBe("excluded_dir");
    expect(skippedReason(r, ".env")).toBe("secret_file");
    expect(JSON.stringify(r)).not.toContain("OUTSIDE-ROOT-MARKER");
  });

  it("never runs a .git/config fsmonitor hook or a filter driver (the control run proves both are live)", async () => {
    repo = makeHostileRepo({ bigBytes: 10 });
    gitCommitAll(repo.root);
    const { fsmonitorSentinel, filterSentinel } = armHostileGitConfig(repo.root);

    // Control: plain git honours the hostile config.
    unhardenedStatus(repo.root);
    expect(fs.existsSync(fsmonitorSentinel)).toBe(true);
    fs.rmSync(fsmonitorSentinel, { force: true });
    fs.rmSync(filterSentinel, { force: true });
    fs.appendFileSync(path.join(repo.root, "src", "bot.py"), "\n"); // stat-dirty again

    const r = await scanRepository(repo.root);
    expect(r.mode).toBe("git");
    expect(fs.existsSync(fsmonitorSentinel)).toBe(false);
    expect(fs.existsSync(filterSentinel)).toBe(false);
    expect(r.worktreeDirty).toBe("unknown");
    expect(r.notes.join(" ")).toMatch(/filter/);
  });
});
