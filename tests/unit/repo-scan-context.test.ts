import { describe, expect, it } from "vitest";
import { contextOf, FINDING_CONTEXTS } from "@/lib/repo-scan/context";
import { diffFindings, type DiffableFinding } from "@/lib/repo-scan/diff";
import { detectFile } from "@/lib/repo-scan/scan";
import type { RawFinding } from "@/lib/repo-scan/types";
import { expectLinearTime, fill, LINEAR_TIME_TEST_TIMEOUT_MS, grid, manyLines, type Maker } from "./linear-time";

/**
 * M1 precision hygiene (detection research plan §6.1.1): every finding carries
 * the context of its file (production, test, fixture, docs), detectors skip
 * comments and docstrings, the approval-gate and kill-switch heuristics are
 * tighter, and a change outside production code is never above low.
 */
const subjects = (fs: RawFinding[]) => fs.map((f) => `${f.subject}@${f.lineStart}`);
const has = (fs: RawFinding[], subject: string, line?: number) => fs.some((f) => f.subject === subject && (line === undefined || f.lineStart === line));

describe("contextOf: the context of a path, from path conventions across languages", () => {
  it.each([
    ["src/agent.ts", "production"],
    ["packages/api/src/tutor.ts", "production"],
    ["app/generate.py", "production"],
    ["cmd/explainer/main.go", "production"],
    ["lib/contest.ts", "production"],
    ["src/main/java/com/example/Contest.java", "production"],
    ["requirements.txt", "production"],
    ["package.json", "production"],
    ["latest/client.py", "production"],
    ["tests/compare.test.ts", "test"],
    ["test/agent.ts", "test"],
    ["packages/api/tests/gemini-parity.test.ts", "test"],
    ["src/__tests__/agent.ts", "test"],
    ["src/agent.test.ts", "test"],
    ["src/agent.spec.tsx", "test"],
    ["svc/handler_test.go", "test"],
    ["app/test_generate.py", "test"],
    ["app/generate_test.py", "test"],
    ["conftest.py", "test"],
    ["spec/models/user_spec.rb", "test"],
    ["src/test/java/com/example/AgentTest.java", "test"],
    ["e2e/chat.ts", "test"],
    ["src/__mocks__/openai.ts", "test"],
    ["tests/fixtures/repos/acme/src/agent.ts", "fixture"],
    ["fixtures/agent.ts", "fixture"],
    ["src/__fixtures__/reply.json", "fixture"],
    ["pkg/parser/testdata/input.go", "fixture"],
    ["docs/faq.yaml", "docs"],
    ["doc/setup.py", "docs"],
    ["examples/quickstart.py", "docs"],
    ["src/main/java/com/example/agent/Client.java", "production"],
    ["README.md", "docs"],
    ["packages/api/CHANGELOG.md", "docs"],
    ["guide/intro.mdx", "docs"],
    ["app/docs/assistant/route.ts", "production"],
    ["src/examples/agent.ts", "production"],
    ["packages/web/doc/client.ts", "production"],
    ["app/docs/getting-started.md", "docs"],
    ["app/docs/tests/route.ts", "test"],
  ])("%s is %s", (path, context) => {
    expect(contextOf(path)).toBe(context);
  });

  it("names exactly four contexts", () => {
    expect([...FINDING_CONTEXTS]).toEqual(["production", "test", "fixture", "docs"]);
  });

  it("every finding carries the context of its file", () => {
    const text = 'import OpenAI from "openai";\n';
    expect(detectFile("src/a.ts", text)[0]).toMatchObject({ subject: "openai", context: "production" });
    expect(detectFile("tests/a.test.ts", text)[0]).toMatchObject({ subject: "openai", context: "test" });
    expect(detectFile("tests/fixtures/a.ts", text)[0]).toMatchObject({ subject: "openai", context: "fixture" });
    expect(detectFile("examples/a.ts", text)[0]).toMatchObject({ subject: "openai", context: "docs" });
  });
});

describe("comments and docstrings are skipped, per language and conservatively", () => {
  it("skips a retention word in a Python comment, and keeps a real retention rule", () => {
    const fs = detectFile("app/generate.py", "DRAFT_TTL_DAYS = 30\n# purge drafts nightly; see the ops runbook\ndata_retention = timedelta(days=30)\n");
    expect(has(fs, "retention", 2)).toBe(false);
    expect(has(fs, "retention", 3)).toBe(true);
  });

  it("skips audit-log and kill-switch words in // comments, /* */ blocks and trailing comments", () => {
    const text = [
      "// TODO: wire the audit_log table before launch.", // 1
      "/*", // 2
      "  The kill switch lives in the gateway;", // 3
      "  audit_trail rows are written there too.", // 4
      "*/", // 5
      'export const logger = pino({ level: "info" }); // audit_log later', // 6
      "await auditLog.record({ type: \"refund\" });", // 7
    ].join("\n");
    const fs = detectFile("src/lib/logging.ts", text);
    expect(subjects(fs).filter((s) => s.startsWith("audit-log") || s.startsWith("kill-switch"))).toEqual(["audit-log@7"]);
  });

  it("does not treat a JS private field (#name) as a comment", () => {
    const fs = detectFile("src/agent.ts", 'class Guard {\n  #killSwitch = process.env.AGENT_KILL_SWITCH === "on";\n}\n');
    expect(has(fs, "kill-switch", 2)).toBe(true);
  });

  it("does not end a // comment inside a string (a URL) and does not open a block comment inside a string", () => {
    const text = ['const url = "https://approvals.example.com/x"; await auditLog.record(url);', 'const glob = "src/**/*.ts";', "await auditLog.write(glob);"].join("\n");
    const fs = detectFile("src/a.ts", text);
    expect(has(fs, "audit-log", 1)).toBe(true);
    expect(has(fs, "audit-log", 3)).toBe(true);
  });

  it("a JS regex literal is not a comment or a string: code after it on the line and on later lines is still read", () => {
    const text = ["const re = /https?:\\/\\//; await auditLog.record(re);", "const tick = /`/;", 'import OpenAI from "openai";', "const q = /[\"']/; const quoted = await auditLog.write(q);"].join("\n");
    const fs = detectFile("src/a.ts", text);
    expect(has(fs, "audit-log", 1)).toBe(true);
    expect(has(fs, "openai", 3)).toBe(true);
    expect(has(fs, "audit-log", 4)).toBe(true);
  });

  it("fails closed when a / earlier on the line makes a later // or /* ambiguous: the rest of the line stays code", () => {
    const text = ['if (x) /\\/\\//.test(s) || require("openai");', "let n = i++ / 2; const m = k / 2; await auditLog.record(n); // tail", "// audit_log in a whole-line comment is still skipped"].join("\n");
    const fs = detectFile("src/a.ts", text);
    expect(has(fs, "openai", 1)).toBe(true);
    expect(has(fs, "audit-log", 2)).toBe(true);
    expect(has(fs, "audit-log", 3)).toBe(false);
  });

  it("text after an ambiguous // cannot open a string or template that carries over to later lines", () => {
    const text = ["let q = a / b; // a ` here", "const t = `", "/* template text, not a comment", "`;", "await auditLog.record(1);", "/* real */"].join("\n");
    expect(has(detectFile("src/a.ts", text), "audit-log", 5)).toBe(true);
  });

  it("reads a template literal's ${…} as code, so a backtick inside it does not end the template early", () => {
    const text = ['const s = `a ${"`"} b // not a comment`; await auditLog.record(s);', "const t = `x ${f({ y: 1 })} z`; // audit_log here is a comment"].join("\n");
    const fs = detectFile("src/a.ts", text);
    expect(subjects(fs).filter((x) => x.startsWith("audit-log"))).toEqual(["audit-log@1"]);
  });

  it("a /* after code that does not close on its line blanks nothing, so the code below it is still read", () => {
    const fs = detectFile("src/a.ts", "run(); /* a note\nawait auditLog.record(1);\n*/\n");
    expect(has(fs, "audit-log", 2)).toBe(true);
  });

  it("a backtick or triple quote that never closes opens no string, so later imports are still read", () => {
    expect(has(detectFile("src/a.ts", 'const s = `unclosed;\nimport OpenAI from "openai";\n'), "openai", 2)).toBe(true);
    expect(has(detectFile("src/a.py", 'x = """unclosed\nimport openai\n'), "openai", 2)).toBe(true);
  });

  it("an unclosed /* opens no comment, so nothing after it is lost", () => {
    const fs = detectFile("src/a.ts", 'const re = "x"; /* never closed\nawait auditLog.record(1);\n');
    expect(has(fs, "audit-log", 2)).toBe(true);
  });

  it("skips an import inside a Python docstring, and keeps the real import below it", () => {
    const text = ['"""Notes bot.', "", "from anthropic import Anthropic", '"""', "import os", "", "from mistralai import Mistral"].join("\n");
    const fs = detectFile("src/bot.py", text);
    expect(has(fs, "anthropic")).toBe(false);
    expect(has(fs, "mistral", 7)).toBe(true);
  });

  it("skips a function's docstring but keeps code after it", () => {
    const text = ["def summarise(x):", '    """Calls audit_log and the kill switch."""', "    audit_log.write(x)"].join("\n");
    const fs = detectFile("app/s.py", text);
    expect(subjects(fs).filter((s) => s.startsWith("audit-log"))).toEqual(["audit-log@3"]);
  });

  it("keeps an assigned triple-quoted string (it may be SQL), and its content still counts as code", () => {
    const text = ['DDL = """', "CREATE TABLE t (", "  purge_after INTEGER", ')"""'].join("\n");
    expect(has(detectFile("db/migration.py", text), "retention", 3)).toBe(true);
  });

  it("skips an import statement inside a JS string literal, and keeps real imports and requires", () => {
    const text = ['export const EXAMPLE = \'import OpenAI from "openai"\';', 'import Anthropic from "@anthropic-ai/sdk";', 'const { Mistral } = require("@mistralai/mistralai");', '} from "openai";'].join("\n");
    const fs = detectFile("src/notes.ts", text);
    expect(subjects(fs).filter((s) => !s.startsWith("model:"))).toEqual(["anthropic@2", "mistral@3", "openai@4"]);
  });
});

describe("tighter approval-gate matching", () => {
  it("a variable holding the gate's answer is not a gate; a function-valued const is", () => {
    const fs = detectFile("src/agent.ts", "const approved = await requireManagerApproval(input);\nconst requireApproval = async (req) => ask(req);\n");
    expect(has(fs, "approval-gate:approved")).toBe(false);
    expect(has(fs, "approval-gate:requireApproval", 2)).toBe(true);
  });

  it("an approve-verb function declared to return something other than a yes/no answer performs an approval; it is not a gate", () => {
    const text = ["def approve(applicant: dict) -> str:", "def approve_loan(applicant) -> None:", "def approve_refund(req) -> bool:", "def approve_claim(req):", "def require_human_approval(req) -> str:", "def escalate_to_reviewer(req):"].join("\n");
    const fs = detectFile("scoring/actions.py", text);
    expect(subjects(fs)).toEqual(["approval-gate:approve_refund@3", "approval-gate:approve_claim@4", "approval-gate:require_human_approval@5", "approval-gate:escalate_to_reviewer@6"]);
    expect(has(detectFile("src/approvals.ts", "export async function approveInvoice(id: string, managerId: string): Promise<void> {\n"), "approval-gate:approveInvoice")).toBe(false);
    expect(has(detectFile("src/oversight/approval.ts", "export async function approveRefund(orderId: string, amount: number): Promise<boolean> {\n"), "approval-gate:approveRefund", 1)).toBe(true);
    expect(has(detectFile("src/a.ts", "export function approveRefund(id: string) {\n"), "approval-gate:approveRefund", 1)).toBe(true);
  });

  it("helpers that name data about approvals (patterns, names, call lists) are not gates", () => {
    const text = ["export function approvalGateNames(fs) {}", "export function approvalCallPattern(names) {}", "export function detectApprovalCalls(fs) {}", "export async function requestManagerApproval(req) {}"].join("\n");
    expect(subjects(detectFile("lib/scan/oversight.ts", text))).toEqual(["approval-gate:requestManagerApproval@4"]);
  });

  it("calls of an excluded name are not recorded as gate calls", async () => {
    const { detectApprovalCalls } = await import("@/lib/repo-scan/scan");
    const defs = detectFile("scoring/actions.py", "def approve(applicant: dict) -> str:\n    return 1\n");
    const { calls } = detectApprovalCalls(defs, [{ path: "scoring/decide.py", lines: ["    return approve(applicant)"] }]);
    expect(calls).toEqual([]);
  });

  it("a gate defined only in a test file does not make production calls of the same name gate calls", async () => {
    const { detectApprovalCalls } = await import("@/lib/repo-scan/scan");
    const defs = detectFile("tests/helpers.ts", "export function requireApproval() { return true; }\n");
    expect(defs[0]).toMatchObject({ subject: "approval-gate:requireApproval", context: "test" });
    const { calls } = detectApprovalCalls(defs, [{ path: "src/agent.ts", lines: ["if (requireApproval()) refund();"] }]);
    expect(calls).toEqual([]);
  });
});

describe("tighter kill-switch matching: flag checks, not declarations", () => {
  it("does not flag a column declaration or a constant that is never read", () => {
    expect(has(detectFile("packages/api/src/db/schema.ts", '  killSwitch: integer("kill_switch").default(0),\n'), "kill-switch")).toBe(false);
    expect(has(detectFile("src/insights.ts", "export const AI_ENABLED = true;\n"), "kill-switch")).toBe(false);
    expect(has(detectFile("src/flags.ts", "  killSwitch?: boolean;\n"), "kill-switch")).toBe(false);
  });

  it("flags a check of the flag, in a condition, a comparison or an environment read", () => {
    const text = [
      'export const AGENT_KILL_SWITCH = process.env.AGENT_KILL_SWITCH === "on";',
      'if (AGENT_KILL_SWITCH) throw new Error("stopped");',
      "if (!flags.killSwitch) run();",
      "return settings.AI_ENABLED ? reply() : refuse();",
    ].join("\n");
    expect(subjects(detectFile("src/agent.ts", text))).toEqual(["kill-switch@1", "kill-switch@2", "kill-switch@3", "kill-switch@4"]);
    expect(has(detectFile("app/agent.py", "if not settings.KILL_SWITCH:\n    run()\n"), "kill-switch", 1)).toBe(true);
    expect(has(detectFile("svc/main.go", 'if os.Getenv("AGENT_KILL_SWITCH") == "on" {\n'), "kill-switch", 1)).toBe(true);
  });
});

describe("retention reads code and config keys, not prose in data files", () => {
  it("matches a retention key in YAML or JSON and not a retention word in a value", () => {
    expect(has(detectFile("config/settings.yaml", "transcripts:\n  transcript_retention_days: 365\n"), "retention", 2)).toBe(true);
    expect(has(detectFile("config/policy.json", '{\n  "retention_days": 30\n}\n'), "retention", 2)).toBe(true);
    expect(has(detectFile("data/curriculum/week1.json", '{ "summary": "Discusses data retention under GDPR." }\n'), "retention")).toBe(false);
    expect(has(detectFile("docs/runbook.yaml", "steps:\n  - purge drafts after the retention period\n"), "retention")).toBe(false);
  });

  it("does not take a cache, token or job TTL for a retention rule", () => {
    for (const key of ["cache_ttl", "token_ttl", "ttlSecondsAfterFinished"]) {
      expect(has(detectFile("config/settings.yaml", `app:\n  ${key}: 60\n`), "retention")).toBe(false);
      expect(has(detectFile("config/settings.json", `{\n  "${key}": 60\n}\n`), "retention")).toBe(false);
    }
  });

  it("matches a TTL or purge key only together with a retention, days or data word", () => {
    for (const key of ["transcript_retention_days", "purge_after_days", "data_ttl", "ttl_days", "retainFor", "keep_for"]) {
      expect(has(detectFile("config/settings.yaml", `app:\n  ${key}: 30\n`), "retention", 2)).toBe(true);
    }
    expect(has(detectFile("config/settings.yaml", "jobs:\n  purge_schedule: nightly\n"), "retention")).toBe(false);
  });
});

describe("the comment lexer stays linear on hostile input", () => {
  // Scaling, not a wall-clock bound: see tests/unit/linear-time.ts.
  const linear = (path: string, ...makers: Maker[]) => expectLinearTime((text) => detectFile(path, text), ...makers);
  it("a Python file of 20k one-line docstrings", () => {
    linear("app/hostile.py", manyLines(() => '"""a"""', 20_000));
  }, LINEAR_TIME_TEST_TIMEOUT_MS);
  it("JS lines of 4000 characters full of slashes or unclosed regex classes", () => {
    linear("src/slashes.ts", ...grid(fill("a/"), { len: 4000 }));
    linear("src/classes.ts", ...grid(fill("(/["), { len: 3999 }));
    linear("src/blocks.go", ...grid(fill("x /* "), { len: 4000 }));
  }, LINEAR_TIME_TEST_TIMEOUT_MS);
});

// ---------------------------------------------------------------------------
// Significance: a change outside production code is never above low, and test,
// fixture and docs findings do not count when deciding whether a subject is new
// or gone.

const f = (subject: string, filePath: string, over: Partial<DiffableFinding> = {}): DiffableFinding => ({
  detectorId: "det.x",
  detectorVersion: "1",
  category: "provider",
  subject,
  filePath,
  lineStart: 1,
  lineEnd: 1,
  evidence: subject,
  confidence: "high",
  basis: "observed",
  ...over,
});
const only = (before: DiffableFinding[], after: DiffableFinding[]) => {
  const d = diffFindings(before, after).filter((e) => e.kind !== "unchanged");
  expect(d).toHaveLength(1);
  return d[0];
};

describe("significance: test, fixture and docs context", () => {
  it("a new provider, tool or agent loop in a test file is low, not high", () => {
    expect(only([], [f("openai", "tests/compare.test.ts", { context: "test" })])).toMatchObject({ significance: "low", rule: "non-production" });
    expect(only([], [f("tool:fake_lookup", "packages/api/tests/parity.test.ts", { category: "tool", context: "test" })])).toMatchObject({ significance: "low" });
    expect(only([], [f("agent-loop", "tests/loop.test.py", { category: "agent", context: "test" })])).toMatchObject({ significance: "low" });
  });

  it("a fixture's new provider and payment action are low (the benchmark fixtures that turned the lab's TIDE check red)", () => {
    expect(only([], [f("anthropic", "tests/benchmarks/repos/r04/tree/src/agent.ts")])).toMatchObject({ significance: "low", rule: "non-production" });
    expect(only([], [f("action:payment", "tests/fixtures/repos/x/src/pay.ts", { category: "tool" })])).toMatchObject({ significance: "low" });
  });

  it("a removed gate or kill switch in a fixture or a test is low", () => {
    expect(only([f("approval-gate:requireApproval", "tests/fixtures/a/approval.ts", { category: "oversight" })], [])).toMatchObject({ significance: "low" });
    expect(only([f("kill-switch", "src/__tests__/agent.ts", { category: "oversight" })], [])).toMatchObject({ significance: "low" });
  });

  it("a model id named in docs is low, not model-changed", () => {
    expect(only([], [f("model:gpt-5", "docs/faq.yaml")])).toMatchObject({ significance: "low", rule: "non-production" });
  });

  it("derives the context from the path when a finding has none (a scan stored before M1)", () => {
    expect(only([], [f("openai", "tests/compare.test.ts")])).toMatchObject({ significance: "low", rule: "non-production" });
  });

  it("a provider that only tests used before is new when production code starts using it", () => {
    const before = [f("openai", "tests/compare.test.ts", { context: "test" })];
    const after = [...before, f("openai", "src/fallback.ts", { context: "production" })];
    expect(only(before, after)).toMatchObject({ significance: "high", rule: "provider-new" });
  });

  it("a production kill switch removed is high even when a test still mentions one", () => {
    const test = f("kill-switch", "tests/agent.test.ts", { category: "oversight", context: "test" });
    expect(only([test, f("kill-switch", "src/agent.ts", { category: "oversight", context: "production" })], [test])).toMatchObject({ significance: "high", rule: "oversight-removed" });
  });

  it("production changes keep today's ratings", () => {
    expect(only([], [f("openai", "src/a.ts", { context: "production" })])).toMatchObject({ significance: "high", rule: "provider-new" });
    expect(only([], [f("model:gpt-5", "src/a.ts")])).toMatchObject({ significance: "medium", rule: "model-changed" });
  });

  it("a new provider in an App Router docs route is production code and high", () => {
    const [finding] = detectFile("app/docs/assistant/route.ts", 'import OpenAI from "openai";\n');
    expect(finding).toMatchObject({ subject: "openai", context: "production" });
    expect(only([], [finding])).toMatchObject({ significance: "high", rule: "provider-new" });
  });
});
