import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { main } from "@/scripts/repo-check";
import { fakeSecrets } from "./repo-scan-fixtures";

/**
 * M11.6a `npm run repo:check`: the deterministic scanner from the command line,
 * compared with a base commit checked out into a temporary worktree. Fixtures
 * are the fictional acme-support-agent repository committed in a temp
 * directory (base), then changed in a second commit (head). Nothing here
 * touches a database or the network.
 */
vi.mock("node:child_process", async (importOriginal) => {
  const a = await importOriginal<typeof import("node:child_process")>();
  return { ...a, execFile: vi.fn(a.execFile) };
});

const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();

let tmp: string;
let root: string;
let baseSha: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-repo-check-"));
  root = path.join(tmp, "acme");
  fs.cpSync(ACME, root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "base");
  baseSha = git(root, "rev-parse", "HEAD").trim();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function commit(change: () => void, message = "head") {
  change();
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", message);
}

async function run(...argv: string[]) {
  let out = "";
  let err = "";
  const code = await main(argv, { out: (s) => (out += `${s}\n`), err: (s) => (err += `${s}\n`) });
  return { code, out, err };
}

const removeApprovalGate = () => fs.rmSync(path.join(root, "src", "oversight", "approval.ts"));

describe("repo:check exit codes", () => {
  it("exits 1 when an approval gate is removed since the base commit, and names the rule", async () => {
    commit(removeApprovalGate);
    const r = await run(root, "--base", baseSha);
    expect(r.code).toBe(1);
    expect(r.out).toContain("oversight-removed");
    expect(r.out).toContain("approval-gate:approveRefund");
    expect(r.out).toContain("src/oversight/approval.ts");
    expect(r.out).toMatch(/High\s*:?\s*[1-9]/i);
  });

  it("exits 0 when nothing governance-significant changed (a README edit)", async () => {
    commit(() => fs.appendFileSync(path.join(root, "README.md"), "\nMore prose.\n"));
    const r = await run(root, "--base", baseSha);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/no high-significance change/i);
  });

  it("exits 0 for an unchanged repository compared with its own HEAD", async () => {
    const r = await run(root, "--base", "HEAD");
    expect(r.code).toBe(0);
  });

  it("exits 2 for a path that does not exist, a bad base, a missing path and an unknown flag", async () => {
    expect((await run(path.join(tmp, "nope"))).code).toBe(2);
    const badBase = await run(root, "--base", "0000000000000000000000000000000000000000");
    expect(badBase.code).toBe(2);
    expect(badBase.err).toMatch(/base/i);
    expect((await run(root, "--base", "--json")).code).toBe(2);
    expect((await run(root, "--base", "-c core.pager=evil")).code).toBe(2);
    expect((await run()).code).toBe(2);
    expect((await run(root, "--frobnicate")).code).toBe(2);
    expect((await run(root, "--fail-on", "critical")).code).toBe(2);
  });

  it("exits 2 when --base is given for a directory that is not a git repository", async () => {
    const plain = path.join(tmp, "plain");
    fs.cpSync(ACME, plain, { recursive: true });
    const r = await run(plain, "--base", "HEAD");
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/git/i);
  });

  it("--fail-on medium fails on a medium change that the default threshold lets through", async () => {
    commit(() => {
      const agent = path.join(root, "src", "agent.ts");
      fs.writeFileSync(agent, fs.readFileSync(agent, "utf8").replace("claude-sonnet-4-5", "claude-opus-4-1"));
    });
    const dflt = await run(root, "--base", baseSha);
    expect(dflt.out).toContain("model-changed");
    expect(dflt.code).toBe(0);
    expect((await run(root, "--base", baseSha, "--fail-on", "medium")).code).toBe(1);
  });

  it("without --base reports the scan only and exits 0", async () => {
    const r = await run(root);
    expect(r.code).toBe(0);
    expect(r.out).toContain("approval-gate:approveRefund");
    expect(r.out).toContain(baseSha.slice(0, 12));
  });
});

describe("repo:check outputs", () => {
  it("writes a Markdown summary a CI job could post, and posts nothing itself", async () => {
    commit(removeApprovalGate);
    const md = path.join(tmp, "out", "summary.md");
    const r = await run(root, "--base", baseSha, "--markdown", md);
    expect(r.code).toBe(1);
    const text = fs.readFileSync(md, "utf8");
    expect(text).toContain("<!-- aigl-repo-check -->");
    expect(text).toContain("oversight-removed");
    expect(text).toContain("`approval-gate:approveRefund`");
    expect(text).toContain(baseSha.slice(0, 12));
    expect(text).toMatch(/not a (compliance determination|certification)/i);
  });

  it("--json prints machine output with the exit code and every change", async () => {
    commit(removeApprovalGate);
    const r = await run(root, "--base", baseSha, "--json");
    expect(r.code).toBe(1);
    const j = JSON.parse(r.out);
    expect(j).toMatchObject({ exitCode: 1, failOn: "high", base: { commitSha: baseSha } });
    expect(j.counts.high).toBeGreaterThan(0);
    expect(j.changes).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "removed", rule: "oversight-removed", subject: "approval-gate:approveRefund", filePath: "src/oversight/approval.ts" })]));
  });

  it("never prints a secret, in text, JSON or Markdown, for the base or the head", async () => {
    const s = fakeSecrets();
    commit(() => {
      fs.writeFileSync(
        path.join(root, "src", "config.ts"),
        [`import OpenAI from "openai"; // ${s.github}`, `export const client = new OpenAI({ apiKey: "${s.openai}" }); const k = "${s.anthropic}";`, `const awsId = "${s.aws}"; const t = "${s.jwt}";`, ""].join("\n"),
      );
      fs.writeFileSync(path.join(root, ".env"), `ANTHROPIC_API_KEY=${s.anthropic}\n`);
    });
    // The secret file is now in the base too, and the head adds another one.
    const mid = git(root, "rev-parse", "HEAD").trim();
    commit(() => fs.appendFileSync(path.join(root, "src", "config.ts"), `import Anthropic from "@anthropic-ai/sdk"; // ${s.anthropic}\n`));
    const md = path.join(tmp, "summary.md");
    const outputs = [(await run(root, "--base", mid, "--markdown", md)).out, (await run(root, "--base", baseSha, "--json")).out, (await run(root)).out, fs.readFileSync(md, "utf8")];
    const all = outputs.join("\n");
    expect(all).toContain("[REDACTED]");
    for (const secret of Object.values(s)) expect(all).not.toContain(secret);
    expect(all).not.toContain("FAKE0123");
  });

  it("removes the temporary base worktree and leaves the repository's worktree list as it was", async () => {
    commit(removeApprovalGate);
    const before = git(root, "worktree", "list", "--porcelain");
    const tmpBefore = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("aigl-repo-check-base-"));
    await run(root, "--base", baseSha);
    expect(git(root, "worktree", "list", "--porcelain")).toBe(before);
    expect(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("aigl-repo-check-base-"))).toEqual(tmpBefore);
    expect(git(root, "status", "--porcelain")).toBe("");
  });

  it("refuses to check out the base when the repository configures a filter driver, and runs nothing", async () => {
    commit(removeApprovalGate);
    const sentinel = path.join(tmp, "SMUDGE-RAN");
    fs.appendFileSync(path.join(root, ".git", "config"), `[filter "evil"]\n\tsmudge = "touch '${sentinel}'; cat"\n`);
    fs.writeFileSync(path.join(root, ".gitattributes"), "*.ts filter=evil\n");
    const r = await run(root, "--base", baseSha);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/filter/i);
    expect(fs.existsSync(sentinel)).toBe(false);
  });
});

describe("npm run repo:check", () => {
  it("is wired in package.json and exits with the real process exit code", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.scripts["repo:check"]).toBe("tsx scripts/repo-check.ts");
    commit(removeApprovalGate);
    const tsx = path.join(process.cwd(), "node_modules", ".bin", "tsx");
    const p = spawnSync(tsx, [path.join(process.cwd(), "scripts", "repo-check.ts"), root, "--base", baseSha], { encoding: "utf8", timeout: 60_000 });
    expect(p.status).toBe(1);
    expect(p.stdout).toContain("oversight-removed");
    const bad = spawnSync(tsx, [path.join(process.cwd(), "scripts", "repo-check.ts"), path.join(tmp, "nope")], { encoding: "utf8", timeout: 60_000 });
    expect(bad.status).toBe(2);
  }, 120_000);
});

describe("untrusted text in the outputs", () => {
  it("strips terminal escapes and line breaks, redacts, and fences backticks so Markdown stays inert", async () => {
    const { clean, mdCode } = await import("@/lib/repo-scan/check");
    const s = fakeSecrets();
    expect(clean("a\u001b[31mred\u001b[0m\nb\u2028c")).not.toMatch(/[\u001b\n\u2028]/);
    expect(clean(`token ${s.github}`)).toBe("token [REDACTED]");
    expect(mdCode("x `y` <!-- z --> @someone")).toBe("``x `y` <!-- z --> @someone``");
    expect(mdCode("`edge`")).toBe("`` `edge` ``");
    expect(mdCode("line1\nline2")).not.toContain("\n");
  });
});

describe("repo:check boundary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("checks out the base with hardened git and fixed command templates only, and opens no connection", async () => {
    const { GIT_COMMANDS, GIT_HARDENING } = await import("@/lib/repo-scan/git");
    const cp = await import("node:child_process");
    commit(removeApprovalGate);
    const exec = cp.execFile as unknown as Mock;
    exec.mockClear();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network refused in test"));
    const connectSpy = vi.spyOn(net.Socket.prototype, "connect").mockImplementation(() => {
      throw new Error("network refused in test");
    });
    expect((await run(root, "--base", "main~1")).code).toBe(1);
    const real = fs.realpathSync(root);
    const shapes = new Set<string>();
    for (const [bin, args] of exec.mock.calls as [string, string[]][]) {
      expect(path.isAbsolute(bin) && path.basename(bin).startsWith("git"), bin).toBe(true);
      expect(args.slice(2, 2 + GIT_HARDENING.length)).toEqual([...GIT_HARDENING]);
      const cmd = args.slice(2 + GIT_HARDENING.length);
      const fixed = Object.values(GIT_COMMANDS).some((c) => JSON.stringify(c) === JSON.stringify(cmd));
      const template =
        JSON.stringify(cmd) === JSON.stringify(["rev-parse", "--verify", "--quiet", "--end-of-options", "main~1^{commit}"]) ||
        (cmd[0] === "worktree" && ((cmd[1] === "add" && cmd.length === 6 && cmd[5] === baseSha) || (cmd[1] === "remove" && cmd.length === 4)));
      expect(fixed || template, JSON.stringify(cmd)).toBe(true);
      if (cmd[0] === "worktree") {
        expect(args[1]).toBe(real);
        shapes.add(`${cmd[0]} ${cmd[1]}`);
      }
    }
    expect([...shapes].sort()).toEqual(["worktree add", "worktree remove"]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(connectSpy).not.toHaveBeenCalled();
  });
});
