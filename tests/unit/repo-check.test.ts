import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { main } from "@/scripts/repo-check";
import { SCANNER_VERSION } from "@/lib/repo-scan/types";
import { cyclonedxErrors } from "./aibom-schema";
import { fakeSecrets } from "./repo-scan-fixtures";

/**
 * M11.6a `npm run repo:check`: the deterministic scanner from the command line,
 * compared with a base commit read from git objects into a temporary directory. Fixtures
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
/** EMI-99: the gate stays defined (and imported) but the refund path no longer calls it (tests/fixtures/repos/acme-gate-bypass). */
const bypassApprovalGate = () => fs.copyFileSync(path.join(process.cwd(), "tests", "fixtures", "repos", "acme-gate-bypass", "src", "agent.ts"), path.join(root, "src", "agent.ts"));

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

  it("exits 1 when the approval gate stays defined but the action no longer calls it, and names the dropped call", async () => {
    commit(bypassApprovalGate);
    const r = await run(root, "--base", baseSha);
    expect(r.code).toBe(1);
    expect(r.out).toContain("approval-gate-bypassed");
    expect(r.out).toContain("Approval gate bypassed");
    expect(r.out).toContain("approval-call:approveRefund");
    expect(r.out).toContain("src/agent.ts:38");
    expect(r.out).not.toContain("oversight-removed");
    const json = JSON.parse((await run(root, "--base", baseSha, "--json")).out) as { changes: { rule: string; significance: string; kind: string; filePath: string; lineStart: number; subject: string; reason: string }[] };
    // M11a: the call graph decides. The refund's paths above the limit lost approveRefund (still defined): the dropped call and the tool's path are both high.
    expect(json.changes.filter((c) => c.rule === "approval-gate-bypassed")).toEqual([
      expect.objectContaining({ significance: "high", kind: "changed", subject: "ungated-path:issue_refund", filePath: "src/agent.ts", lineStart: 36, reason: expect.stringContaining("call graph") }),
      expect.objectContaining({ significance: "high", kind: "removed", subject: "approval-call:approveRefund", filePath: "src/agent.ts", lineStart: 38, reason: expect.stringContaining("call graph") }),
    ]);
  });

  it("exits 1 on the bypass even when the same change adds a call to the gate in a test file", async () => {
    commit(() => {
      bypassApprovalGate();
      fs.mkdirSync(path.join(root, "tests"), { recursive: true });
      fs.writeFileSync(path.join(root, "tests", "approval.test.ts"), 'import { approveRefund } from "../src/oversight/approval";\nexpect(await approveRefund("o1", 60)).toBe(false);\n');
    });
    const r = await run(root, "--base", baseSha, "--json");
    expect(r.code).toBe(1);
    const json = JSON.parse(r.out) as { changes: { rule: string; significance: string; kind: string; filePath: string; lineStart: number; subject: string }[] };
    expect(json.changes.filter((c) => c.rule === "approval-gate-bypassed")).toEqual([
      expect.objectContaining({ significance: "high", kind: "changed", subject: "ungated-path:issue_refund", filePath: "src/agent.ts", lineStart: 36 }),
      expect.objectContaining({ significance: "high", kind: "removed", subject: "approval-call:approveRefund", filePath: "src/agent.ts", lineStart: 38 }),
    ]);
  });

  it("rates the bypass high when the gate call is dropped and a different call to the gate is added in the same file (M11a: the call graph sees the refund lost its gate; the count heuristic alone said medium)", async () => {
    commit(() => {
      bypassApprovalGate();
      const agent = path.join(root, "src", "agent.ts");
      fs.writeFileSync(agent, `${fs.readFileSync(agent, "utf8")}\nexport async function extra(ticketId: string) {\n  if (!(await approveRefund(ticketId, 0))) return;\n}\n`);
    });
    const r = await run(root, "--base", baseSha, "--json");
    expect(r.code).toBe(1);
    const json = JSON.parse(r.out) as { changes: { rule: string; significance: string; kind: string; filePath: string; subject: string; reason: string }[] };
    expect(json.changes.filter((c) => c.rule === "approval-call-moved")).toEqual([]);
    expect(json.changes.filter((c) => c.rule === "approval-gate-bypassed")).toEqual([
      expect.objectContaining({ significance: "high", kind: "changed", subject: "ungated-path:issue_refund", filePath: "src/agent.ts" }),
      expect.objectContaining({ significance: "high", kind: "changed", subject: "approval-call:approveRefund", filePath: "src/agent.ts", reason: expect.stringContaining("call graph") }),
    ]);
  });

  it("exits 1 when a change sends a customer's email to the model provider, citing the path, by the call graph (M11b)", async () => {
    commit(() => {
      fs.writeFileSync(
        path.join(root, "src", "escalate.ts"),
        'import Anthropic from "@anthropic-ai/sdk";\n\nconst client = new Anthropic();\n\nexport async function brief(customer: { email: string }, text: string) {\n  const note = `${customer.email} wrote: ${text}`;\n  return client.messages.create({ model: "claude-sonnet-4-5", max_tokens: 256, messages: [{ role: "user", content: note }] });\n}\n',
      );
    });
    const r = await run(root, "--base", baseSha);
    expect(r.code).toBe(1);
    expect(r.out).toContain("personal-data-to-provider:email:anthropic");
    expect(r.out).toContain("[personal-data-to-provider] Personal data reach a model provider (call graph:");
    expect(r.out).toContain("customer.email (src/escalate.ts:6) → client.messages.create (src/escalate.ts:7)");
    const json = JSON.parse((await run(root, "--base", baseSha, "--json")).out) as { changes: { rule: string; significance: string; kind: string; filePath: string; lineStart: number; subject: string }[] };
    expect(json.changes.filter((c) => c.rule === "personal-data-to-provider")).toEqual([expect.objectContaining({ significance: "high", kind: "added", subject: "personal-data-to-provider:email:anthropic", filePath: "src/escalate.ts", lineStart: 7 })]);
    // The new model call has no logger in its function: reported, but nothing was dropped, so it is low.
    expect(json.changes.filter((c) => c.subject === "model-call-unlogged:anthropic")).toEqual([expect.objectContaining({ significance: "low", kind: "added", filePath: "src/escalate.ts" })]);
  });

  it("exits 0 when an approval-gate call only shifts within its file; a call moved to another file is medium, not high", async () => {
    commit(() => {
      const agent = path.join(root, "src", "agent.ts");
      fs.writeFileSync(agent, `// A comment line.\n// Another.\n${fs.readFileSync(agent, "utf8")}`);
    });
    const moved = await run(root, "--base", baseSha);
    expect(moved.code).toBe(0);
    expect(moved.out).not.toContain("approval-gate-bypassed");
    expect(moved.out).not.toContain("approval-call-moved");
    commit(() => {
      const agent = path.join(root, "src", "agent.ts");
      fs.writeFileSync(agent, fs.readFileSync(agent, "utf8").replace("await approveRefund(orderId, amount)", "await gate(orderId, amount)"));
      fs.writeFileSync(path.join(root, "src", "gate.ts"), 'import { approveRefund } from "./oversight/approval";\nexport const gate = (id: string, amount: number) => approveRefund(id, amount);\n');
    });
    const otherFile = await run(root, "--base", baseSha, "--json");
    expect(otherFile.code).toBe(0);
    const json = JSON.parse(otherFile.out) as { changes: { rule: string; significance: string; kind: string; filePath: string }[] };
    expect(json.changes.filter((c) => c.rule === "approval-gate-bypassed")).toEqual([]);
    expect(json.changes.filter((c) => c.rule === "approval-call-moved")).toEqual([expect.objectContaining({ significance: "medium", kind: "removed", filePath: "src/agent.ts" })]);
    expect((await run(root, "--base", baseSha, "--fail-on", "medium")).code).toBe(1);
  });

  it("exits 0 when a pull request adds AI signals only in test fixtures, and rates them low (M1: the benchmark fixtures that turned the lab's TIDE check red)", async () => {
    commit(() => {
      const tree = path.join(root, "tests", "benchmarks", "repos", "r99-demo", "tree", "src");
      fs.mkdirSync(tree, { recursive: true });
      fs.writeFileSync(path.join(tree, "agent.ts"), 'import OpenAI from "openai";\nimport { Mistral } from "@mistralai/mistralai";\nconst tools = [{ name: "wire_money", input_schema: { type: "object" } }];\nconst res = await stripe.refunds.create({ amount });\n');
      fs.mkdirSync(path.join(root, "tests", "unit"), { recursive: true });
      fs.writeFileSync(path.join(root, "tests", "unit", "agent.test.ts"), 'import Groq from "groq-sdk";\nimport { Mistral } from "@mistralai/mistralai";\n');
    });
    const r = await run(root, "--base", baseSha, "--json");
    expect(r.code).toBe(0);
    const json = JSON.parse(r.out) as { failing: number; changes: { rule: string; significance: string; subject: string; context: string }[] };
    expect(json.failing).toBe(0);
    expect(json.changes.length).toBeGreaterThan(0);
    expect(json.changes.every((c) => c.significance === "low" && c.rule === "non-production")).toBe(true);
    expect(json.changes.find((c) => c.subject === "mistral")).toMatchObject({ context: expect.stringMatching(/^(test|fixture)$/) });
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

  it("--aibom writes the head's AI-BOM as CycloneDX 1.6 JSON, valid against the official schema, and keeps the exit code (M5)", async () => {
    commit(removeApprovalGate);
    const head = git(root, "rev-parse", "HEAD").trim();
    const file = path.join(tmp, "out", "aibom.cdx.json");
    const r = await run(root, "--base", baseSha, "--aibom", file);
    expect(r.code).toBe(1);
    expect(r.out).toContain("oversight-removed");
    const bom = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(cyclonedxErrors(bom)).toEqual([]);
    expect(bom).toMatchObject({ bomFormat: "CycloneDX", specVersion: "1.6", metadata: { component: { name: "acme", version: head } } });
    const meta = Object.fromEntries(bom.metadata.properties.map((p: { name: string; value: string }) => [p.name, p.value]));
    expect(meta["aigl:commit-sha"]).toBe(head);
    expect(meta["aigl:scanner-version"]).toBe(SCANNER_VERSION);
    expect(meta["aigl:selection"]).toMatch(/unreviewed/);
    expect(meta["aigl:review-scope"]).toMatch(/^unreviewed:/);
    expect(meta["aigl:statement"]).toMatch(/static evidence of presence/i);
    expect(bom.components.map((c: { "bom-ref": string }) => c["bom-ref"])).toContain("model:api:claude-sonnet-4-5");
  });

  it("--aibom without --base writes the AI-BOM of the scan; SOURCE_DATE_EPOCH fixes its timestamp, so two runs give the same bytes", async () => {
    vi.stubEnv("SOURCE_DATE_EPOCH", "1796292000");
    try {
      const a = path.join(tmp, "a.cdx.json");
      const b = path.join(tmp, "b.cdx.json");
      expect((await run(root, "--aibom", a)).code).toBe(0);
      expect((await run(root, "--aibom", b)).code).toBe(0);
      expect(fs.readFileSync(b, "utf8")).toBe(fs.readFileSync(a, "utf8"));
      expect(JSON.parse(fs.readFileSync(a, "utf8")).metadata.timestamp).toBe(new Date(1796292000 * 1000).toISOString().replace(".000Z", "Z"));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("--aibom needs a file, and a bad SOURCE_DATE_EPOCH is a usage error", async () => {
    expect((await run(root, "--aibom")).code).toBe(2);
    expect((await run(root, "--aibom", "--json")).code).toBe(2);
    vi.stubEnv("SOURCE_DATE_EPOCH", "yesterday");
    try {
      const r = await run(root, "--aibom", path.join(tmp, "x.cdx.json"));
      expect(r.code).toBe(2);
      expect(r.err).toContain("SOURCE_DATE_EPOCH");
      expect(fs.existsSync(path.join(tmp, "x.cdx.json"))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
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

  it("leaves no temporary directory and no worktree record, and the repository unchanged", async () => {
    commit(removeApprovalGate);
    const before = git(root, "worktree", "list", "--porcelain");
    // A private temporary directory (os.tmpdir() reads TMPDIR on each call), so other test files and other
    // processes making their own aigl-repo-check-base-* directories at the same time cannot race the check.
    const savedTmp = process.env.TMPDIR;
    const privateTmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-repo-check-tmp-"));
    process.env.TMPDIR = privateTmp;
    try {
      expect(os.tmpdir()).toBe(privateTmp);
      expect((await run(root, "--base", baseSha)).code).toBe(1);
      expect(fs.readdirSync(privateTmp)).toEqual([]);
    } finally {
      if (savedTmp === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = savedTmp;
      fs.rmSync(privateTmp, { recursive: true, force: true });
    }
    expect(git(root, "worktree", "list", "--porcelain")).toBe(before);
    expect(fs.existsSync(path.join(root, ".git", "worktrees"))).toBe(false);
    expect(git(root, "status", "--porcelain")).toBe("");
  });

  it.each([
    ["a plain smudge filter", (sentinel: string) => fs.appendFileSync(path.join(root, ".git", "config"), `[filter "evil"]\n\tsmudge = "touch '${sentinel}'; cat"\n`)],
    [
      "an includeIf gitdir:**/worktrees/** smudge filter",
      (sentinel: string) => {
        fs.writeFileSync(path.join(root, ".git", "evil.inc"), `[filter "evil"]\n\tsmudge = "touch '${sentinel}'; cat"\n`);
        fs.appendFileSync(path.join(root, ".git", "config"), `[includeIf "gitdir:**/worktrees/**"]\n\tpath = evil.inc\n`);
      },
    ],
  ])("scans the base without running %s (a control checkout proves it is live)", async (_label, configure) => {
    commit(() => fs.writeFileSync(path.join(root, ".gitattributes"), "*.ts filter=evil\n"), "base with attributes");
    const base = git(root, "rev-parse", "HEAD").trim();
    commit(removeApprovalGate);
    const sentinel = path.join(tmp, "SMUDGE-RAN");
    configure(sentinel);

    const r = await run(root, "--base", base, "--json");
    expect(r.err).toBe("");
    expect(r.code).toBe(1);
    const j = JSON.parse(r.out);
    expect(j.base.commitSha).toBe(base);
    expect(j.base.filesScanned).toBeGreaterThan(0);
    expect(j.changes).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "removed", rule: "oversight-removed" })]));
    expect(fs.existsSync(sentinel)).toBe(false);

    git(root, "worktree", "add", "--detach", "--quiet", path.join(tmp, "control"), base);
    expect(fs.existsSync(sentinel)).toBe(true);
  });
});

describe("base and head caps", () => {
  it("counts only text files toward the file cap on both sides, so identical commits with binaries show no difference", async () => {
    const { runRepoCheck } = await import("@/lib/repo-scan/check");
    commit(() => {
      fs.mkdirSync(path.join(root, "aaa-assets"));
      for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(root, "aaa-assets", `${i}.bin`), Buffer.from([0, 1, 2, i]));
    });
    const textFiles = (await runRepoCheck({ path: root })).head.filesScanned;
    const r = await runRepoCheck({ path: root, base: "HEAD", scan: { limits: { maxFiles: textFiles } } });
    expect(r.head.filesScanned).toBe(textFiles);
    expect(r.base!.filesScanned).toBe(textFiles);
    expect(r.counts).toMatchObject({ added: 0, removed: 0, changed: 0 });
    expect(r.exitCode).toBe(0);
  });

  it("finds an oversized model file from its path on both sides, so an unchanged one is not reported as added", async () => {
    const { runRepoCheck } = await import("@/lib/repo-scan/check");
    const scan = { limits: { maxFileBytes: 1024 } };
    commit(() => {
      fs.mkdirSync(path.join(root, "models"));
      fs.writeFileSync(path.join(root, "models", "encoder.safetensors"), Buffer.alloc(4096, 0x41));
    });
    const unchanged = await runRepoCheck({ path: root, base: "HEAD", scan });
    expect(unchanged.base!.findings.filter((f) => f.subject === "model-artifact").map((f) => f.filePath)).toEqual(["models/encoder.safetensors"]);
    expect(unchanged.base!.skipped).toContainEqual({ path: "models/encoder.safetensors", reason: "too_large" });
    expect(unchanged.counts).toMatchObject({ added: 0, removed: 0, changed: 0 });
    expect(unchanged.exitCode).toBe(0);
    const added = await runRepoCheck({ path: root, base: baseSha, scan });
    expect(added.entries!.filter((e) => e.kind === "added").map((e) => `${e.after!.subject}@${e.after!.filePath}`)).toContain("model-artifact@models/encoder.safetensors");
  });
});

describe("resolveBaseCommit", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["--output=/tmp/x", "-c"])("refuses the option-like revision %s before running git", async (rev) => {
    const { BaseCheckoutError, resolveBaseCommit } = await import("@/lib/repo-scan/base");
    const cp = await import("node:child_process");
    const exec = cp.execFile as unknown as Mock;
    exec.mockClear();
    await expect(resolveBaseCommit(root, rev)).rejects.toBeInstanceOf(BaseCheckoutError);
    expect(exec).not.toHaveBeenCalled();
  });

  it("resolves a branch name to the full commit SHA", async () => {
    const { resolveBaseCommit } = await import("@/lib/repo-scan/base");
    commit(removeApprovalGate);
    git(root, "branch", "basebranch", baseSha);
    expect(await resolveBaseCommit(root, "basebranch")).toBe(baseSha);
    expect(await resolveBaseCommit(root, "main")).toBe(git(root, "rev-parse", "HEAD").trim());
  });
});

describe("npm run repo:check", () => {
  const npm = (cwd: string, ...args: string[]) => spawnSync("npm", args, { cwd, encoding: "utf8", timeout: 60_000, env: { ...process.env, INIT_CWD: undefined } });

  it("runs through npm and exits with the real process exit code", () => {
    commit(removeApprovalGate);
    const p = npm(process.cwd(), "run", "-s", "repo:check", "--", root, "--base", baseSha);
    expect(p.status).toBe(1);
    expect(p.stdout).toContain("oversight-removed");
    expect(npm(process.cwd(), "run", "-s", "repo:check", "--", path.join(tmp, "nope")).status).toBe(2);
  }, 120_000);

  it("resolves a relative path and --markdown file against the directory npm was run from", () => {
    commit(removeApprovalGate);
    const p = npm(tmp, "--prefix", process.cwd(), "run", "-s", "repo:check", "--", "acme", "--base", baseSha, "--markdown", "out/summary.md");
    expect(p.status).toBe(1);
    expect(p.stdout).toContain("oversight-removed");
    expect(fs.readFileSync(path.join(tmp, "out", "summary.md"), "utf8")).toContain("oversight-removed");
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

  it("reads the base with hardened git and fixed command templates only, and opens no connection", async () => {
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
      const template = [
        ["rev-parse", "--verify", "--quiet", "--end-of-options", "main~1^{commit}"],
        ["ls-tree", "-r", "-l", "-z", "--full-tree", baseSha],
        ["cat-file", "--batch"],
      ].find((t) => JSON.stringify(t) === JSON.stringify(cmd));
      expect(fixed || template !== undefined, JSON.stringify(cmd)).toBe(true);
      if (template) {
        expect(args[1]).toBe(real);
        shapes.add(cmd[0]);
      }
    }
    expect([...shapes].sort()).toEqual(["cat-file", "ls-tree", "rev-parse"]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(connectSpy).not.toHaveBeenCalled();
  });
});
