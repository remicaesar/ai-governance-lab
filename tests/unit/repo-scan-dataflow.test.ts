/**
 * M11b: personal data flowing into model-provider calls, and whether a logging
 * call sits in the same function as each model call, on the M11a tree-sitter
 * call graph (detection research plan §6.1 item 6, questions 2 and 3). The
 * fixture is a fictional support desk
 * (tests/fixtures/repos/acme-callgraph-dataflow/README.md): an email address
 * reaching Anthropic across one call edge, a flow sanitised by dropping the
 * field, a Python flow of a name and a phone number to OpenAI, and model calls
 * with and without a logger.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCallGraphFindings, parserFor } from "@/lib/repo-scan/callgraph";
import { DATA_FLOW_DETECTOR, MODEL_CALL_LOG_DETECTOR } from "@/lib/repo-scan/callgraph/subjects";
import { extract } from "@/lib/repo-scan/callgraph/extract";
import { diffFindings, type DiffableFinding } from "@/lib/repo-scan/diff";
import { detectApprovalCalls, detectFile, scanRepository } from "@/lib/repo-scan/scan";
import type { RawFinding } from "@/lib/repo-scan/types";
import { expectLinearTime, LINEAR_TIME_TEST_TIMEOUT_MS } from "./linear-time";

const ROOT = path.join(process.cwd(), "tests/fixtures/repos/acme-callgraph-dataflow");

const of = (fs: RawFinding[], subject: string) => fs.filter((f) => f.subject === subject);
const one = (fs: RawFinding[], subject: string) => {
  const found = of(fs, subject);
  expect(found, `${subject} in ${JSON.stringify(fs.map((f) => `${f.subject} ${f.filePath}:${f.lineStart}`))}`).toHaveLength(1);
  return found[0];
};
const flows = (fs: RawFinding[]) => fs.filter((f) => f.detectorId === DATA_FLOW_DETECTOR.id);

/** The real detectors over inline files, then the call graph (as the scan runs them). */
async function graphOf(files: { path: string; text: string }[]): Promise<RawFinding[]> {
  const findings = files.flatMap((f) => detectFile(f.path, f.text));
  const { calls } = detectApprovalCalls(findings, files.map((f) => ({ path: f.path, lines: f.text.split("\n") })));
  return (await buildCallGraphFindings(files, [...findings, ...calls])).findings;
}

const LLM_TS = [
  'import Anthropic from "@anthropic-ai/sdk";',
  "const client = new Anthropic();",
  "export async function ask(text: string) {",
  '  return client.messages.create({ model: "claude-sonnet-4-5", max_tokens: 64, messages: [{ role: "user", content: text }] });',
  "}",
  "",
].join("\n");

describe("personal data to a provider call, on the fixture", async () => {
  const scan = await scanRepository(ROOT);
  const findings = scan.findings;

  it("follows an email address across one call edge into the Anthropic call, citing every hop", () => {
    const f = one(findings, "personal-data-to-provider:email:anthropic");
    expect(f).toMatchObject({ detectorId: DATA_FLOW_DETECTOR.id, category: "data", filePath: "src/llm.ts", lineStart: 7, basis: "inferred", context: "production" });
    expect(f.evidence).toMatch(/^\[call graph\] email reaches anthropic: /);
    expect(f.evidence).toContain("customer.email (src/tickets.ts:6)");
    expect(f.evidence).toContain("summarise (src/tickets.ts:7)");
    expect(f.evidence).toContain("client.messages.create (src/llm.ts:7)");
  });

  it("reports nothing for the flow that drops the email field before the call", () => {
    expect(flows(findings).filter((f) => f.filePath === "src/llm.ts" && f.lineStart === 13)).toEqual([]);
    expect(flows(findings).some((f) => f.evidence.includes("triageTicket") || f.evidence.includes("classify"))).toBe(false);
  });

  it("follows a Python f-string with a name and a phone number into the OpenAI call", () => {
    const name = one(findings, "personal-data-to-provider:name:openai");
    expect(name).toMatchObject({ filePath: "agents/assist.py", lineStart: 10 });
    expect(name.evidence).toContain("user.full_name (agents/assist.py:16)");
    expect(name.evidence).toContain("ask (agents/assist.py:16)");
    expect(name.evidence).toContain("client.chat.completions.create (agents/assist.py:10)");
    expect(one(findings, "personal-data-to-provider:phone:openai").evidence).toContain("user.phone (agents/assist.py:16)");
  });

  it("finds exactly these three flows", () => {
    expect(flows(findings).map((f) => f.subject).sort()).toEqual(["personal-data-to-provider:email:anthropic", "personal-data-to-provider:name:openai", "personal-data-to-provider:phone:openai"]);
  });

  it("says, for each model call, whether a logging call sits in the same function", () => {
    const logged = of(findings, "model-call-logged:anthropic");
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ detectorId: MODEL_CALL_LOG_DETECTOR.id, category: "logging", filePath: "src/llm.ts", lineStart: 7, basis: "inferred", confidence: "low" });
    expect(logged[0].evidence).toContain("[call graph]");
    expect(logged[0].evidence).toContain("logger.info (src/llm.ts:8)");
    const unlogged = one(findings, "model-call-unlogged:anthropic");
    expect(unlogged).toMatchObject({ filePath: "src/llm.ts", lineStart: 13, confidence: "low" });
    expect(unlogged.evidence).toContain("no logging call in the same function");
    expect(unlogged.evidence).toContain("classify");
    expect(one(findings, "model-call-logged:openai").evidence).toContain("log.info (agents/assist.py:11)");
  });

  it("puts the data-flow counts in the scan note", () => {
    expect(scan.notes.join("\n")).toMatch(/data flow: 3 personal-data path\(s\) to a provider call; 3 model call\(s\), 2 with a logging call in the same function/);
  });

  it("is deterministic: two scans give the same findings", async () => {
    const again = await scanRepository(ROOT);
    expect(again.findings).toEqual(findings);
  });
});

describe("personal data to a provider call: what counts as a flow", () => {
  it("within one function: a field read straight into the call", async () => {
    const fs = await graphOf([
      {
        path: "src/llm.ts",
        text: ['import Anthropic from "@anthropic-ai/sdk";', "const client = new Anthropic();", "export async function greet(user: { email: string }) {", '  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: `Hi ${user.email}` }] });', "}", ""].join("\n"),
      },
    ]);
    const f = one(fs, "personal-data-to-provider:email:anthropic");
    expect(f).toMatchObject({ filePath: "src/llm.ts", lineStart: 4 });
    expect(f.evidence).toContain("user.email (src/llm.ts:4) → client.messages.create (src/llm.ts:4)");
  });

  it("through a local variable, a destructured field and a returned value", async () => {
    const fs = await graphOf([
      { path: "src/llm.ts", text: LLM_TS },
      {
        path: "src/prompt.ts",
        text: ["export function buildPrompt(c: { dateOfBirth: string }) {", "  return `Born ${c.dateOfBirth}`;", "}", ""].join("\n"),
      },
      {
        path: "src/run.ts",
        text: [
          'import { ask } from "./llm";',
          'import { buildPrompt } from "./prompt";',
          "export async function viaReturn(c: { dateOfBirth: string }) {",
          "  const p = buildPrompt(c);",
          "  return ask(p);",
          "}",
          "export async function viaPattern(row: { iban: string }) {",
          "  const { iban: account } = row;",
          "  const text = `Account ${account}`;",
          "  return ask(text);",
          "}",
          "",
        ].join("\n"),
      },
    ]);
    const dob = one(fs, "personal-data-to-provider:date_of_birth:anthropic");
    expect(dob.evidence).toContain("c.dateOfBirth (src/prompt.ts:2)");
    expect(dob.evidence).toContain("buildPrompt (src/run.ts:4)");
    expect(dob.evidence).toContain("ask (src/run.ts:5)");
    expect(one(fs, "personal-data-to-provider:financial:anthropic").evidence).toContain("ask (src/run.ts:10)");
  });

  it("a Go field read into an anthropic-sdk-go call", async () => {
    const fs = await graphOf([
      {
        path: "svc/reply.go",
        text: [
          "package svc",
          "",
          'import "github.com/anthropics/anthropic-sdk-go"',
          "",
          "func Reply(ctx context.Context, client anthropic.Client, u User) {",
          "\tmsg := \"Write to \" + u.Email",
          "\tsend(ctx, client, msg)",
          "}",
          "",
          "func send(ctx context.Context, client anthropic.Client, text string) {",
          "\tclient.Messages.New(ctx, anthropic.MessageNewParams{Messages: []anthropic.MessageParam{anthropic.NewUserMessage(anthropic.NewTextBlock(text))}})",
          "}",
          "",
        ].join("\n"),
      },
    ]);
    const f = one(fs, "personal-data-to-provider:email:anthropic");
    expect(f).toMatchObject({ filePath: "svc/reply.go", lineStart: 11 });
    expect(f.evidence).toContain("u.Email (svc/reply.go:6)");
    expect(f.evidence).toContain("send (svc/reply.go:7)");
  });

  it("nothing when the value passes a redaction call first", async () => {
    const fs = await graphOf([
      { path: "src/llm.ts", text: LLM_TS },
      { path: "src/run.ts", text: ['import { ask } from "./llm";', "export async function run(user: { email: string }) {", "  const safe = redactPii(user.email);", "  return ask(safe);", "}", ""].join("\n") },
    ]);
    expect(flows(fs)).toEqual([]);
  });

  it("nothing where the call graph cannot resolve the callee (no guessing)", async () => {
    const fs = await graphOf([
      { path: "src/llm.ts", text: LLM_TS },
      // Two definitions named `relay`, neither imported: the call is not resolved to either.
      { path: "src/a.ts", text: 'import { ask } from "./llm";\nexport function relay(t: string) {\n  return ask(t);\n}\n' },
      { path: "src/b.ts", text: "export function relay(t: string) {\n  return t;\n}\n" },
      { path: "src/run.ts", text: "export async function run(user: { email: string }, pick: () => (t: string) => void) {\n  relay(user.email);\n  const fn = pick();\n  fn(user.email);\n}\n" },
    ]);
    expect(flows(fs)).toEqual([]);
  });

  it("nothing for a model-shaped call in a file with no provider SDK in reach", async () => {
    const fs = await graphOf([{ path: "src/queue.ts", text: "export async function run(queue: Q, user: { email: string }) {\n  await queue.messages.create({ body: user.email });\n}\n" }]);
    expect(flows(fs)).toEqual([]);
    expect(fs.filter((f) => f.detectorId === MODEL_CALL_LOG_DETECTOR.id)).toEqual([]);
  });

  it("an SDK call stays a provider call when a repository method merely shares its name", async () => {
    const fs = await graphOf([
      {
        path: "app/chat.py",
        text: ["import ollama", "", "def answer(user):", '    return ollama.chat(model="llama3", messages=[{"role": "user", "content": user.email}])', ""].join("\n"),
      },
      { path: "app/bot.py", text: ["class Bot:", "    def chat(self, msgs):", "        return msgs", ""].join("\n") },
    ]);
    expect(one(fs, "personal-data-to-provider:email:ollama")).toMatchObject({ filePath: "app/chat.py", lineStart: 4 });
    expect(one(fs, "model-call-unlogged:ollama")).toMatchObject({ filePath: "app/chat.py", lineStart: 4 });
  });

  it("a call of a same-file wrapper class whose method has an SDK name is a call of the wrapper, not a second model call", async () => {
    const fs = await graphOf([
      {
        path: "app/chat.py",
        text: [
          "import ollama",
          "",
          "class Assistant:",
          "    def chat(self, prompt):",
          '        logger.info("chat")',
          '        return ollama.chat(model="llama3", messages=[{"role": "user", "content": prompt}])',
          "",
          "def handle(user):",
          "    a = Assistant()",
          "    return a.chat(user.email)",
          "",
        ].join("\n"),
      },
    ]);
    const calls = fs.filter((x) => x.detectorId === MODEL_CALL_LOG_DETECTOR.id);
    expect(calls.map((x) => `${x.subject}@${x.lineStart}`)).toEqual(["model-call-logged:ollama@6"]);
    expect(one(fs, "personal-data-to-provider:email:ollama")).toMatchObject({ lineStart: 6 });
  });

  it("a wrapper method calling the SDK through a chained receiver of the same name is still a provider call", async () => {
    const fs = await graphOf([
      {
        path: "app/gemini.py",
        text: [
          "import google.generativeai as genai",
          "",
          "class Gemini:",
          "    def __init__(self):",
          '        self.model = genai.GenerativeModel("gemini-1.5-pro")',
          "    def generate_content(self, user):",
          "        return self.model.generate_content(user.email)",
          "",
        ].join("\n"),
      },
    ]);
    expect(one(fs, "personal-data-to-provider:email:google")).toMatchObject({ filePath: "app/gemini.py", lineStart: 7 });
  });

  it("a client created in another file still makes its calls provider calls", async () => {
    const fs = await graphOf([
      { path: "src/client.ts", text: 'import OpenAI from "openai";\nexport const openai = new OpenAI();\n' },
      { path: "src/run.ts", text: 'import { openai } from "./client";\nexport async function run(user: { phone_number: string }) {\n  return openai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: user.phone_number }] });\n}\n' },
    ]);
    expect(one(fs, "personal-data-to-provider:phone:openai")).toMatchObject({ filePath: "src/run.ts", lineStart: 3 });
    expect(one(fs, "model-call-unlogged:openai")).toMatchObject({ filePath: "src/run.ts", lineStart: 3 });
  });

  it("a test file's flow is not reported (production code only)", async () => {
    const fs = await graphOf([{ path: "tests/llm.test.ts", text: LLM_TS.replace("content: text", "content: user.email").replace("(text: string)", "(user: { email: string })") }]);
    expect(flows(fs)).toEqual([]);
  });
});

describe("the data flow and the time cap", () => {
  it("reports no data-flow or logger finding when the time cap stops it, and says so", async () => {
    const files = [{ path: "src/llm.ts", text: LLM_TS.replace("content: text", "content: user.email").replace("(text: string)", "(user: { email: string })") }];
    const known = files.flatMap((f) => detectFile(f.path, f.text));
    let total = 0;
    const full = await buildCallGraphFindings(files, known, { timeUp: () => (total++, false) });
    expect(full.findings.map((x) => x.subject).sort()).toEqual(["model-call-unlogged:anthropic", "personal-data-to-provider:email:anthropic"]);
    let calls = 0;
    // The data flow is the last stage that asks the clock: stop it on its final question.
    const r = await buildCallGraphFindings(files, known, { timeUp: () => ++calls >= total });
    expect(r.indexed).toBe(1);
    expect(r.findings).toEqual([]);
    expect(r.timeCapHit).toBe(true);
    expect(r.dataFlow.stopped).toBe(true);
    expect(r.note).toContain("the time cap stopped the data flow");
  });
});

describe("a logging call in the same function as the model call", () => {
  it("counts a logger in a callback of the same function, not one in another function", async () => {
    const fs = await graphOf([
      {
        path: "src/llm.ts",
        text: [
          'import Anthropic from "@anthropic-ai/sdk";',
          "const client = new Anthropic();",
          "export async function a(t: string) {",
          '  return client.messages.create({ model: "m", max_tokens: 9, messages: [] }).then((r) => { console.info(r.id); return r; });',
          "}",
          "export async function b(t: string) {",
          '  const r = await client.messages.create({ model: "m", max_tokens: 9, messages: [] });',
          "  return r;",
          "}",
          "export function c() {",
          '  logger.warn("unrelated");',
          "}",
          "",
        ].join("\n"),
      },
    ]);
    expect(one(fs, "model-call-logged:anthropic")).toMatchObject({ lineStart: 4 });
    expect(one(fs, "model-call-unlogged:anthropic")).toMatchObject({ lineStart: 7 });
  });

  const RETRY_TS = (wrapped: boolean) =>
    [
      'import Anthropic from "@anthropic-ai/sdk";',
      "const client = new Anthropic();",
      "export async function reply(h: string) {",
      wrapped
        ? '  const r = await withRetry(() => client.messages.create({ model: "m", max_tokens: 9, messages: [] }));'
        : '  const r = await client.messages.create({ model: "m", max_tokens: 9, messages: [] });',
      "  logger.info({ id: r.id });",
      "  return r;",
      "}",
      "",
    ].join("\n");

  it("counts a logger in the named function for a model call inside a callback written in it", async () => {
    const fs = await graphOf([{ path: "src/llm.ts", text: RETRY_TS(true) }]);
    const f = one(fs, "model-call-logged:anthropic");
    expect(f).toMatchObject({ lineStart: 4 });
    expect(f.evidence).toContain("logger.info (src/llm.ts:5)");
    expect(f.evidence).toContain("in anonymous function, src/llm.ts:4");
    expect(of(fs, "model-call-unlogged:anthropic")).toEqual([]);
  });

  it("wrapping a logged model call in a retry callback does not read as a dropped logger", async () => {
    const before = await graphOf([{ path: "src/llm.ts", text: RETRY_TS(false) }]);
    const after = await graphOf([{ path: "src/llm.ts", text: RETRY_TS(true) }]);
    const d = diffFindings(before, after);
    expect(d.filter((e) => e.rule === "model-call-logging-dropped")).toEqual([]);
    expect(d.filter((e) => (e.after ?? e.before)!.subject.startsWith("model-call-unlogged:"))).toEqual([]);
  });

  it("does not count a logger in a sibling callback: two module-level route handlers, only one logging", async () => {
    const fs = await graphOf([
      {
        path: "src/server.ts",
        text: [
          'import Anthropic from "@anthropic-ai/sdk";',
          "const client = new Anthropic();",
          'app.post("/reply", async (req, res) => {',
          '  const r = await client.messages.create({ model: "m", max_tokens: 9, messages: [] });',
          "  res.json(r);",
          "});",
          'app.post("/summary", async (req, res) => {',
          '  const r = await client.messages.create({ model: "m", max_tokens: 9, messages: [] });',
          "  logger.info({ id: r.id });",
          "  res.json(r);",
          "});",
          'app.listen(3000, () => console.log("listening"));',
          "",
        ].join("\n"),
      },
    ]);
    const unlogged = one(fs, "model-call-unlogged:anthropic");
    expect(unlogged).toMatchObject({ lineStart: 4 });
    expect(unlogged.evidence).toContain("anonymous function, src/server.ts:3");
    expect(one(fs, "model-call-logged:anthropic")).toMatchObject({ lineStart: 8 });
  });

  it("does not count a logger in a sibling closure in Go: func main registering two handlers, only one logging", async () => {
    const fs = await graphOf([
      {
        path: "svc/main.go",
        text: [
          "package main",
          "",
          'import "github.com/anthropics/anthropic-sdk-go"',
          "",
          "func main() {",
          "\tclient := anthropic.NewClient()",
          '\thttp.HandleFunc("/a", func(w http.ResponseWriter, r *http.Request) {',
          "\t\tclient.Messages.New(r.Context(), anthropic.MessageNewParams{})",
          "\t})",
          '\thttp.HandleFunc("/b", func(w http.ResponseWriter, r *http.Request) {',
          '\t\tlog.Printf("b")',
          "\t})",
          "}",
          "",
        ].join("\n"),
      },
    ]);
    expect(one(fs, "model-call-unlogged:anthropic")).toMatchObject({ lineStart: 8 });
    expect(of(fs, "model-call-logged:anthropic")).toEqual([]);
  });
});

const f = (subject: string, filePath: string, lineStart: number, evidence = subject, detectorId: string = DATA_FLOW_DETECTOR.id, category = "data"): DiffableFinding => ({
  detectorId,
  detectorVersion: "1",
  category,
  subject,
  filePath,
  lineStart,
  lineEnd: lineStart,
  evidence,
  confidence: "medium",
  basis: "inferred",
  context: "production",
});
const provider = f("anthropic", "src/llm.ts", 1, 'import Anthropic from "@anthropic-ai/sdk";', "imports.js", "provider");
const logged = (line: number, ev = `[call graph] logger in the same function: logger.info (src/llm.ts:${line + 1})`) => f("model-call-logged:anthropic", "src/llm.ts", line, ev, MODEL_CALL_LOG_DETECTOR.id, "logging");
const unlogged = (line: number) => f("model-call-unlogged:anthropic", "src/llm.ts", line, "[call graph] no logging call in the same function (ask, src/llm.ts:3) as client.messages.create", MODEL_CALL_LOG_DETECTOR.id, "logging");
const flow = (line: number, subject = "personal-data-to-provider:email:anthropic"): DiffableFinding => ({
  ...f(subject, "src/llm.ts", line, `[call graph] email reaches anthropic: user.email (src/run.ts:2) → client.messages.create (src/llm.ts:${line})`),
  flowPath: {
    hops: [
      { file: "src/run.ts", line: 2, label: "user.email" },
      { file: "src/llm.ts", line, label: "client.messages.create" },
    ],
    elided: false,
  },
});
const entry = (d: ReturnType<typeof diffFindings>, subject: string, kind?: string) => {
  const e = d.find((x) => (x.after ?? x.before)!.subject === subject && (!kind || x.kind === kind));
  expect(e, subject).toBeDefined();
  return e!;
};

describe("significance with the data flow (personal-data-to-provider, model-call-logging-dropped)", () => {
  it("a new flow of a personal-data category to a provider is high, by the call graph, citing the GDPR entry", () => {
    const d = diffFindings([provider, logged(4)], [provider, logged(4), flow(4)]);
    const e = entry(d, "personal-data-to-provider:email:anthropic", "added");
    expect(e).toMatchObject({ significance: "high", rule: "personal-data-to-provider", signals: ["gdpr-personal-data-to-providers"] });
    expect(e.reason).toContain("call graph");
  });

  it("another path for a category that already reached the provider is medium", () => {
    const d = diffFindings([provider, logged(4), flow(4)], [provider, logged(4), flow(4), f("personal-data-to-provider:email:anthropic", "src/other.ts", 9)]);
    expect(entry(d, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "medium", rule: "personal-data-to-provider" });
  });

  it("is not raised for a flow through a file the older scan did not read (over the per-file size cap)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-dataflow-unread-"));
    try {
      const write = (padding: number) => {
        fs.mkdirSync(path.join(dir, "src/lib"), { recursive: true });
        fs.writeFileSync(
          path.join(dir, "src/lib/claims.ts"),
          [
            'import Anthropic from "@anthropic-ai/sdk";',
            "const client = new Anthropic();",
            "export async function claim(customer: { email: string }) {",
            '  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: customer.email }] });',
            "}",
            `// ${"x".repeat(padding)}`,
            "",
          ].join("\n"),
        );
        fs.writeFileSync(path.join(dir, "src/lib/llm.ts"), 'import Anthropic from "@anthropic-ai/sdk";\nexport const make = () => new Anthropic();\n');
      };
      const limits = { maxFileBytes: 4_000 };
      write(8_000);
      const before = await scanRepository(dir, { limits });
      expect(before.skipped).toContainEqual({ path: "src/lib/claims.ts", reason: "too_large" });
      expect(flows(before.findings)).toEqual([]);
      const marker = one(before.findings, "reachability-fallback");
      expect(marker).toMatchObject({ filePath: "src/lib/claims.ts" });
      expect(marker.evidence).toContain("no data flow was followed through this file");
      write(10);
      const after = await scanRepository(dir, { limits });
      expect(flows(after.findings).map((x) => x.subject)).toEqual(["personal-data-to-provider:email:anthropic"]);
      const d = diffFindings(before.findings, after.findings, { beforeScan: before });
      expect(entry(d, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is not raised for a flow through a file the older scan could not parse", async () => {
    const claims = (broken: boolean) =>
      [
        'import Anthropic from "@anthropic-ai/sdk";',
        "const client = new Anthropic();",
        "export async function claim(customer: { email: string }) {",
        '  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: customer.email }] });',
        "}",
        broken ? "export const = ;" : "",
        "",
      ].join("\n");
    const other = { path: "src/lib/other.ts", text: "export function other(customer: { email: string }) {\n  return customer.email;\n}\n" };
    const before = await graphOf([{ path: "src/lib/claims.ts", text: claims(true) }, other]);
    const after = await graphOf([{ path: "src/lib/claims.ts", text: claims(false) }, other]);
    expect(flows(before)).toEqual([]);
    expect(one(before, "reachability-fallback")).toMatchObject({ filePath: "src/lib/claims.ts" });
    const d = diffFindings(before, after);
    expect(entry(d, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
    const unrelated = diffFindings([provider, f("reachability-fallback", "src/lib/broken.ts", 1)], [provider, flow(4)]);
    expect(entry(unrelated, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "high" });
  });

  it("is not raised for a flow through an unparsed file whose path has parentheses (a Next.js route group)", async () => {
    const route = (broken: boolean) =>
      [
        'import { reply } from "../../../lib/claude";',
        "export async function POST(customer: { email: string }) {",
        "  return reply(customer.email);",
        "}",
        broken ? "export const = ;" : "",
        "",
      ].join("\n");
    const claude = {
      path: "lib/claude.ts",
      text: [
        'import Anthropic from "@anthropic-ai/sdk";',
        "const client = new Anthropic();",
        "export async function reply(text: string) {",
        '  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: text }] });',
        "}",
        "",
      ].join("\n"),
    };
    const before = await graphOf([{ path: "app/(api)/claims/route.ts", text: route(true) }, claude]);
    const after = await graphOf([{ path: "app/(api)/claims/route.ts", text: route(false) }, claude]);
    expect(flows(before)).toEqual([]);
    expect(one(before, "reachability-fallback")).toMatchObject({ filePath: "app/(api)/claims/route.ts" });
    const flow = one(after, "personal-data-to-provider:email:anthropic");
    expect(flow.filePath).toBe("lib/claude.ts");
    expect(flow.evidence).toContain("(app/(api)/claims/route.ts:3)");
    expect(entry(diffFindings(before, after), "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
  });

  it("is not raised for a flow whose unparsed source hop has parentheses in its label (a getter read)", async () => {
    const contact = (broken: boolean) => ["export function contactOf(c: Customer) {", "  return c.getEmail();", "}", broken ? "export const = ;" : "", ""].join("\n");
    const claude = {
      path: "src/lib/claude.ts",
      text: [
        'import Anthropic from "@anthropic-ai/sdk";',
        'import { contactOf } from "./contact";',
        "const client = new Anthropic();",
        "export async function reply(customer: Customer) {",
        '  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: contactOf(customer) }] });',
        "}",
        "",
      ].join("\n"),
    };
    const before = await graphOf([{ path: "src/lib/contact.ts", text: contact(true) }, claude]);
    const after = await graphOf([{ path: "src/lib/contact.ts", text: contact(false) }, claude]);
    expect(flows(before)).toEqual([]);
    expect(one(before, "reachability-fallback")).toMatchObject({ filePath: "src/lib/contact.ts" });
    const flow = one(after, "personal-data-to-provider:email:anthropic");
    expect(flow.evidence).toContain("c.getEmail() (src/lib/contact.ts:2)");
    expect(entry(diffFindings(before, after), "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
  });

  it("a flow that only moves to another file (a rename, code unchanged) is not rated medium", async () => {
    const text = [
      'import Anthropic from "@anthropic-ai/sdk";',
      "const client = new Anthropic();",
      "export async function claim(customer: { email: string }) {",
      '  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: customer.email }] });',
      "}",
      "",
    ].join("\n");
    const before = await graphOf([{ path: "src/lib/claims.ts", text }]);
    const after = await graphOf([{ path: "src/lib/claim.ts", text }]);
    expect(of(before, "personal-data-to-provider:email:anthropic")).toHaveLength(1);
    const d = diffFindings(before, after);
    expect(entry(d, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
    expect(entry(d, "personal-data-to-provider:email:anthropic", "removed")).toMatchObject({ significance: "low" });
  });

  it("a flow whose path only moved is not rated", () => {
    const d = diffFindings([provider, flow(4)], [provider, flow(6)]);
    expect(entry(d, "personal-data-to-provider:email:anthropic", "changed")).toMatchObject({ significance: "low" });
  });

  it("is not raised against a scan stored before M11b: it had no data flow to compare with", () => {
    const d = diffFindings([provider], [provider, logged(4), flow(4)], { beforeScanner: "repo-scan-0.7.0" });
    expect(entry(d, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
    expect(entry(d, "model-call-logged:anthropic", "added")).toMatchObject({ significance: "low" });
  });

  it("is not raised against a scan the time cap stopped: the flows it left out are not new", async () => {
    const full = await scanRepository(ROOT);
    const capped = await scanRepository(ROOT, { limits: { timeoutMs: 0 } });
    expect(capped.limitsHit.some((l) => l.startsWith("time cap"))).toBe(true);
    expect(flows(capped.findings)).toEqual([]);
    const d = diffFindings(capped.findings, full.findings, { beforeScan: capped });
    const added = d.filter((e) => e.kind === "added" && e.after!.subject.startsWith("personal-data-to-provider:"));
    expect(added).toHaveLength(3);
    for (const e of added) expect(e.significance).toBe("low");
    expect(diffFindings(full.findings, full.findings, { beforeScan: full }).every((e) => e.kind === "unchanged")).toBe(true);
  });

  it("is not raised against a scan whose findings cap cut the call-graph findings", async () => {
    const full = await scanRepository(ROOT);
    const graphIds = new Set<string>([DATA_FLOW_DETECTOR.id, MODEL_CALL_LOG_DETECTOR.id, "oversight.gate-path"]);
    const cut = await scanRepository(ROOT, { limits: { maxFindings: full.findings.filter((x) => !graphIds.has(x.detectorId)).length } });
    expect(cut.limitsHit.some((l) => l.startsWith("findings cap"))).toBe(true);
    expect(flows(cut.findings)).toEqual([]);
    const rated = (opts: Parameters<typeof diffFindings>[2]) =>
      diffFindings(cut.findings, full.findings, opts).filter((e) => e.kind === "added" && e.after!.subject.startsWith("personal-data-to-provider:")).map((e) => e.significance);
    expect(rated({ beforeScan: cut })).toEqual(["low", "low", "low"]);
    expect(rated({ beforeScan: full })).toEqual(["high", "high", "high"]);
  });

  it("is not raised against a scan whose call graph failed or could not start", () => {
    for (const note of ["Call graph (tree-sitter) failed on this repository; approval-gate findings use the call-site count heuristic (EMI-99) only, and no data-flow findings were reported.", "Call graph (tree-sitter) could not start (boom); approval-gate findings use the call-site count heuristic (EMI-99) only."]) {
      const d = diffFindings([provider], [provider, logged(4), flow(4)], { beforeScan: { limitsHit: [], notes: [note] } });
      expect(entry(d, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "low" });
    }
    const ok = diffFindings([provider], [provider, logged(4), flow(4)], { beforeScan: { limitsHit: ["approval-gate names cap (64) reached; call sites of 1 gate name(s) not looked for"], notes: [] } });
    expect(entry(ok, "personal-data-to-provider:email:anthropic", "added")).toMatchObject({ significance: "high" });
  });

  it("never lowers an existing rating: a new provider and its flow in one change keep provider-new high", () => {
    const d = diffFindings([], [provider, unlogged(4), flow(4)], { beforeScanner: "repo-scan-0.7.0" });
    expect(entry(d, "anthropic", "added")).toMatchObject({ significance: "high", rule: "provider-new" });
  });

  it("a model call that loses the logging call in its function is medium, by the call graph", () => {
    const d = diffFindings([provider, logged(4)], [provider, unlogged(4)]);
    const e = entry(d, "model-call-unlogged:anthropic", "added");
    expect(e).toMatchObject({ significance: "medium", rule: "model-call-logging-dropped", signals: ["aia-12-logging"] });
    expect(e.reason).toContain("call graph");
  });

  it("a logged model call that only moves lines, or a new unlogged model call, is not rated medium", () => {
    const moved = diffFindings([provider, logged(4)], [provider, logged(6)]);
    expect(entry(moved, "model-call-logged:anthropic", "changed")).toMatchObject({ significance: "low" });
    const added = diffFindings([provider, logged(4)], [provider, logged(4), unlogged(12)]);
    expect(entry(added, "model-call-unlogged:anthropic", "added")).toMatchObject({ significance: "low" });
    const gone = diffFindings([provider, logged(4)], [provider]);
    expect(entry(gone, "model-call-logged:anthropic", "removed")).toMatchObject({ significance: "low" });
  });
});

describe("hostile input: deep nesting in arguments", () => {
  it("indexes nested arguments and assignments in linear time", async () => {
    const parser = await parserFor("typescript");
    const run = (text: string) => {
      const tree = parser.parse(text)!;
      try {
        extract(tree.rootNode, "typescript", new Set());
      } finally {
        tree.delete();
      }
    };
    const depth = (x: number) => Math.max(1, Math.round(800 * x));
    expectLinearTime(run, (x) => `const a = ${"f(u.email, ".repeat(depth(x))}1${")".repeat(depth(x))};\n`);
    expectLinearTime(run, (x) => `g(${"{ k: [".repeat(depth(x))}user.phone${"] }".repeat(depth(x))});\n`);
  }, LINEAR_TIME_TEST_TIMEOUT_MS);

  it("checks loggers next to many model calls in linear time (no scan of every call per model call)", async () => {
    const parser = await parserFor("typescript");
    const known = [{ detectorId: "imports.js", subject: "anthropic", filePath: "src/llm.ts", lineStart: 1, category: "provider" }];
    const graph = (await import("@/lib/repo-scan/callgraph/graph")).buildGraph;
    const { buildDataFlowFindings } = await import("@/lib/repo-scan/callgraph/dataflow");
    // Only the data flow is timed: each input is parsed and indexed once, before the clock runs.
    const n = (x: number) => Math.max(1, Math.round(6000 * x));
    const make = (x: number) => `export function f() {\n${"client.messages.create({});\n".repeat(n(x))}${"logger.info(1);\n".repeat(n(x))}}\n`;
    const graphs = new Map<string, ReturnType<typeof graph>>();
    for (const text of [make(1), make(1 / 10)]) {
      const tree = parser.parse(text)!;
      try {
        graphs.set(text, graph([{ path: "src/llm.ts", lang: "typescript", idx: extract(tree.rootNode, "typescript", new Set()) }]));
      } finally {
        tree.delete();
      }
    }
    const run = (text: string) => {
      const r = buildDataFlowFindings(graphs.get(text)!, known, () => false);
      expect(r.modelCalls).toBe(r.logged);
    };
    expectLinearTime(run, make);
  }, LINEAR_TIME_TEST_TIMEOUT_MS);
});
