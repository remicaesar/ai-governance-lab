/**
 * M11d: the follow-up to M11b's two known limits.
 *
 * (A) Each personal-data flow carries its hop path as structured data
 * (`flowPath`: every hop's file, line and label, and whether the display
 * evidence elided middle hops), stored with the finding. The diff reads the
 * files on a flow's path from it, not by re-parsing the evidence text, so hop
 * labels and paths with parentheses and elided hops no longer decide whether
 * a flow is comparable. A finding stored before M11d has no `flowPath`: the
 * diff then reads the evidence as before and says so in the reason.
 *
 * (B) Whether a provider-shaped call is the provider SDK's or a repository
 * wrapper's is decided from bindings: the receiver's root bound (through
 * assignments, class fields, `self.`/`this.` attributes and imports) to a
 * provider module outside the repository is the SDK's; bound to a repository
 * class that defines the method, the wrapper's, and the flow continues into
 * it. A method name some repository class happens to share is no evidence.
 * All code here is fictional.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCallGraphFindings, parserFor } from "@/lib/repo-scan/callgraph";
import { buildDataFlowFindings } from "@/lib/repo-scan/callgraph/dataflow";
import { extract } from "@/lib/repo-scan/callgraph/extract";
import { buildGraph } from "@/lib/repo-scan/callgraph/graph";
import { DATA_FLOW_DETECTOR, MODEL_CALL_LOG_DETECTOR } from "@/lib/repo-scan/callgraph/subjects";
import { diffFindings, type DiffableFinding } from "@/lib/repo-scan/diff";
import { detectApprovalCalls, detectFile } from "@/lib/repo-scan/scan";
import type { RawFinding } from "@/lib/repo-scan/types";
import * as schema from "@/lib/db/schema";
import * as ra from "@/lib/services/repo-assessment";
import { memoryDb } from "./helpers";
import { expectLinearTime, LINEAR_TIME_TEST_TIMEOUT_MS } from "./linear-time";

async function graphOf(files: { path: string; text: string }[]): Promise<RawFinding[]> {
  const findings = files.flatMap((f) => detectFile(f.path, f.text));
  const { calls } = detectApprovalCalls(findings, files.map((f) => ({ path: f.path, lines: f.text.split("\n") })));
  return (await buildCallGraphFindings(files, [...findings, ...calls])).findings;
}
const modelCalls = (fs: RawFinding[]) => fs.filter((f) => f.detectorId === MODEL_CALL_LOG_DETECTOR.id).map((f) => `${f.subject}@${f.filePath}:${f.lineStart}`);
const one = (fs: RawFinding[], subject: string) => {
  const found = fs.filter((f) => f.subject === subject);
  expect(found, `${subject} in ${JSON.stringify(fs.map((f) => `${f.subject} ${f.filePath}:${f.lineStart}`))}`).toHaveLength(1);
  return found[0];
};
const marker = (file: string): DiffableFinding => ({
  detectorId: "oversight.gate-path",
  detectorVersion: "1",
  category: "oversight",
  subject: "reachability-fallback",
  filePath: file,
  lineStart: 1,
  lineEnd: 1,
  evidence: "[count heuristic] tree-sitter could not parse this file; no data flow was followed through this file",
  confidence: "low",
  basis: "inferred",
  context: "production",
});
/** The older scan: the newer one without its flows, plus a fallback marker for each file given (files it did not index). */
const olderOf = (after: RawFinding[], unindexed: string[]): DiffableFinding[] => [...after.filter((f) => f.detectorId !== DATA_FLOW_DETECTOR.id), ...unindexed.map(marker)];
const rated = (before: DiffableFinding[], after: DiffableFinding[], subject: string) => {
  const e = diffFindings(before, after).find((x) => x.kind === "added" && x.after!.subject === subject);
  expect(e, subject).toBeDefined();
  return e!;
};

const CLAUDE_TS = (importLine: string, call: string) =>
  [
    'import Anthropic from "@anthropic-ai/sdk";',
    importLine,
    "const client = new Anthropic();",
    "export async function reply(customer: Customer) {",
    `  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: ${call} }] });`,
    "}",
    "",
  ].join("\n");

describe("a flow's hop path is stored as structured data (M11d)", () => {
  it("lists every hop's file, line and label in order, matching the evidence", async () => {
    const fs = await graphOf([
      { path: "src/lib/contact.ts", text: "export function contactOf(c: Customer) {\n  return c.getEmail();\n}\n" },
      { path: "src/lib/claude.ts", text: CLAUDE_TS('import { contactOf } from "./contact";', "contactOf(customer)") },
    ]);
    const flow = one(fs, "personal-data-to-provider:email:anthropic");
    expect(flow.flowPath).toEqual({
      hops: [
        { file: "src/lib/contact.ts", line: 2, label: "c.getEmail()" },
        { file: "src/lib/claude.ts", line: 5, label: "contactOf" },
        { file: "src/lib/claude.ts", line: 5, label: "client.messages.create" },
      ],
      elided: false,
    });
    expect(flow.evidence).toBe("[call graph] email reaches anthropic: c.getEmail() (src/lib/contact.ts:2) → contactOf (src/lib/claude.ts:5) → client.messages.create (src/lib/claude.ts:5)");
  });

  it("keeps every hop when the evidence elides the middle ones, and says it was elided", async () => {
    const dir = "src/services/customer-notifications/outbound";
    const step = (i: number) => ({
      path: `${dir}/relay-step-number-${i}.ts`,
      text: `import { relayStepNumber${i + 1} } from "./relay-step-number-${i + 1}";\nexport function relayStepNumber${i}(text: string) {\n  return relayStepNumber${i + 1}(text);\n}\n`,
    });
    const last = {
      path: `${dir}/relay-step-number-4.ts`,
      text: 'import Anthropic from "@anthropic-ai/sdk";\nconst client = new Anthropic();\nexport function relayStepNumber4(text: string) {\n  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: text }] });\n}\n',
    };
    const entry = { path: "src/routes/claims.ts", text: `import { relayStepNumber1 } from "../${dir.slice(4)}/relay-step-number-1";\nexport function POST(customer: { email: string }) {\n  return relayStepNumber1(customer.email);\n}\n` };
    const fs = await graphOf([entry, step(1), step(2), step(3), last]);
    const flow = one(fs, "personal-data-to-provider:email:anthropic");
    expect(flow.evidence).toContain("…");
    expect(flow.flowPath!.elided).toBe(true);
    expect(flow.flowPath!.hops.map((h) => h.file)).toEqual([
      "src/routes/claims.ts",
      "src/routes/claims.ts",
      `${dir}/relay-step-number-1.ts`,
      `${dir}/relay-step-number-2.ts`,
      `${dir}/relay-step-number-3.ts`,
      `${dir}/relay-step-number-4.ts`,
    ]);
    // An unindexed file in the elided middle makes the flow not comparable; one off the path no longer does.
    expect(rated(olderOf(fs, [`${dir}/relay-step-number-2.ts`]), fs, flow.subject).significance).toBe("low");
    expect(rated(olderOf(fs, ["src/unrelated/broken.ts"]), fs, flow.subject)).toMatchObject({ significance: "high", rule: "personal-data-to-provider" });
  });

  it("a getter label with parentheses: the files decide, not the label's text", async () => {
    const fs = await graphOf([
      { path: "src/lib/contact.ts", text: "export function contactOf(c: Customer) {\n  return c.getEmail();\n}\n" },
      { path: "src/lib/claude.ts", text: CLAUDE_TS('import { contactOf } from "./contact";', "contactOf(customer)") },
    ]);
    const subject = "personal-data-to-provider:email:anthropic";
    expect(rated(olderOf(fs, ["src/lib/contact.ts"]), fs, subject).significance).toBe("low");
    expect(rated(olderOf(fs, ["src/lib/other.ts"]), fs, subject).significance).toBe("high");
  });

  it("a route-group path with parentheses: the files decide", async () => {
    const fs = await graphOf([
      { path: "app/(api)/claims/route.ts", text: 'import { reply } from "../../../lib/claude";\nexport async function POST(customer: { email: string }) {\n  return reply(customer.email);\n}\n' },
      { path: "lib/claude.ts", text: 'import Anthropic from "@anthropic-ai/sdk";\nconst client = new Anthropic();\nexport async function reply(text: string) {\n  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: text }] });\n}\n' },
    ]);
    const flow = one(fs, "personal-data-to-provider:email:anthropic");
    expect(flow.flowPath!.hops[0]).toEqual({ file: "app/(api)/claims/route.ts", line: 3, label: "customer.email" });
    expect(rated(olderOf(fs, ["app/(api)/claims/route.ts"]), fs, flow.subject).significance).toBe("low");
    expect(rated(olderOf(fs, ["app/(api)/other/route.ts"]), fs, flow.subject).significance).toBe("high");
  });

  it("a finding stored before M11d (no structured path) falls back to reading the evidence, and the reason says so", () => {
    const f = (evidence: string): DiffableFinding => ({
      detectorId: DATA_FLOW_DETECTOR.id,
      detectorVersion: "1",
      category: "data",
      subject: "personal-data-to-provider:email:anthropic",
      filePath: "src/llm.ts",
      lineStart: 4,
      lineEnd: 4,
      evidence,
      confidence: "medium",
      basis: "inferred",
      context: "production",
      flowPath: null,
    });
    const whole = f("[call graph] email reaches anthropic: user.email (src/run.ts:2) → client.messages.create (src/llm.ts:4)");
    const high = rated([marker("src/other.ts")], [whole], whole.subject);
    expect(high.significance).toBe("high");
    expect(high.reason).toContain("path read from the evidence text");
    expect(rated([marker("src/run.ts")], [whole], whole.subject).significance).toBe("low");
    // Elided evidence hides hops: with any file unindexed before, the fallback cannot tell, so the flow is not comparable.
    const elided = f("[call graph] email reaches anthropic: user.email (src/run.ts:2) → … → client.messages.create (src/llm.ts:4)");
    expect(rated([marker("src/other.ts")], [elided], elided.subject).significance).toBe("low");
    // With the structured path the same flow is comparable, and the reason carries no fallback note.
    const structured = { ...elided, flowPath: { hops: [{ file: "src/run.ts", line: 2, label: "user.email" }, { file: "src/mid.ts", line: 3, label: "relay" }, { file: "src/llm.ts", line: 4, label: "client.messages.create" }], elided: true } };
    const e = rated([marker("src/other.ts")], [structured], structured.subject);
    expect(e.significance).toBe("high");
    expect(e.reason).not.toContain("evidence text");
    expect(rated([marker("src/mid.ts")], [structured], structured.subject).significance).toBe("low");
  });

  it("is not raised against a scan stored before M11d: its flows were found by the older model-call rule", () => {
    const flow: DiffableFinding = {
      detectorId: DATA_FLOW_DETECTOR.id,
      detectorVersion: DATA_FLOW_DETECTOR.version,
      category: "data",
      subject: "personal-data-to-provider:email:anthropic",
      filePath: "src/llm.ts",
      lineStart: 4,
      lineEnd: 4,
      evidence: "[call graph] email reaches anthropic: user.email (src/run.ts:2) → client.messages.create (src/llm.ts:4)",
      confidence: "medium",
      basis: "inferred",
      context: "production",
      flowPath: { hops: [{ file: "src/run.ts", line: 2, label: "user.email" }, { file: "src/llm.ts", line: 4, label: "client.messages.create" }], elided: false },
    };
    const added = (beforeScanner: string) => diffFindings([], [flow], { beforeScanner }).find((e) => e.kind === "added")!;
    expect(added("repo-scan-0.9.0").significance).toBe("low");
    expect(added("repo-scan-0.10.0")).toMatchObject({ significance: "high", rule: "personal-data-to-provider" });
  });

  it("is stored with the finding and read back from the database", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-flowpath-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "src/claims.ts"), 'import Anthropic from "@anthropic-ai/sdk";\nconst client = new Anthropic();\nexport async function claim(customer: { email: string }) {\n  return client.messages.create({ model: "m", max_tokens: 9, messages: [{ role: "user", content: customer.email }] });\n}\n');
      const db = memoryDb();
      const conn = await ra.addConnection(db, { label: "claims", localPath: root, organizationId: null }, { allowedRoots: [path.dirname(root)] });
      const scan = await ra.runScan(db, conn.id, { allowedRoots: [path.dirname(root)] });
      expect(scan.status).toBe("completed");
      const rows = ra.listFindings(db, scan.id);
      const flow = rows.find((r) => r.subject === "personal-data-to-provider:email:anthropic")!;
      expect(flow.flowPath).toEqual({ hops: [{ file: "src/claims.ts", line: 4, label: "customer.email" }, { file: "src/claims.ts", line: 4, label: "client.messages.create" }], elided: false });
      expect(rows.filter((r) => r.detectorId !== DATA_FLOW_DETECTOR.id).every((r) => r.flowPath === null)).toBe(true);
      expect(Object.keys(schema.repoFindings)).toContain("flowPath");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("SDK call or repository wrapper, from bindings (M11d)", () => {
  it("a same-file wrapper reached through a chained receiver (self.assistant.chat) is the wrapper's call, and the flow continues into it", async () => {
    const fs = await graphOf([
      {
        path: "app/chat.py",
        text: [
          "import ollama",
          "",
          "class Assistant:",
          "    def chat(self, prompt):",
          '        return ollama.chat(model="llama3", messages=[{"role": "user", "content": prompt}])',
          "",
          "class Desk:",
          "    def __init__(self):",
          "        self.assistant = Assistant()",
          "    def handle(self, user):",
          "        return self.assistant.chat(user.email)",
          "",
        ].join("\n"),
      },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:ollama@app/chat.py:5"]);
    const flow = one(fs, "personal-data-to-provider:email:ollama");
    expect(flow.lineStart).toBe(5);
    expect(flow.flowPath!.hops.map((h) => `${h.label}@${h.line}`)).toEqual(["user.email@11", "self.assistant.chat@11", "ollama.chat@5"]);
  });

  it("an imported wrapper class is the wrapper's call, even when another class defines a method of the same name", async () => {
    const fs = await graphOf([
      { path: "app/assistant.py", text: ["import ollama", "", "class Assistant:", "    def chat(self, prompt):", '        return ollama.chat(model="llama3", messages=[{"role": "user", "content": prompt}])', ""].join("\n") },
      { path: "app/bot.py", text: ["class Bot:", "    def chat(self, msgs):", "        return msgs", ""].join("\n") },
      { path: "app/desk.py", text: ["import ollama", "from app.assistant import Assistant", "", "def handle(user):", "    a = Assistant()", "    return a.chat(user.email)", ""].join("\n") },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:ollama@app/assistant.py:5"]);
    const flow = one(fs, "personal-data-to-provider:email:ollama");
    expect(flow).toMatchObject({ filePath: "app/assistant.py", lineStart: 5 });
    expect(flow.flowPath!.hops.map((h) => h.file)).toEqual(["app/desk.py", "app/desk.py", "app/assistant.py"]);
  });

  it("an imported TypeScript wrapper class holding the SDK client in a class field", async () => {
    const fs = await graphOf([
      {
        path: "src/assistant.ts",
        text: ['import { Ollama } from "ollama";', "export class Assistant {", "  private client = new Ollama();", "  chat(text: string) {", '    return this.client.chat({ model: "llama3", messages: [{ role: "user", content: text }] });', "  }", "}", ""].join("\n"),
      },
      { path: "src/bot.ts", text: "export class Bot {\n  chat(msgs: string[]) {\n    return msgs;\n  }\n}\n" },
      { path: "src/desk.ts", text: ['import { Assistant } from "./assistant";', "const assistant = new Assistant();", "export function reply(user: { email: string }) {", "  return assistant.chat(user.email);", "}", ""].join("\n") },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:ollama@src/assistant.ts:5"]);
    expect(one(fs, "personal-data-to-provider:email:ollama").flowPath!.hops.map((h) => `${h.file}:${h.line}`)).toEqual(["src/desk.ts:4", "src/desk.ts:4", "src/assistant.ts:5"]);
  });

  it("an SDK client stored in a variable stays a provider call when a repository class defines a method of the same name", async () => {
    const fs = await graphOf([
      { path: "app/chat.py", text: ["import ollama", "", "client = ollama.Client()", "", "def answer(user):", '    return client.chat(model="llama3", messages=[{"role": "user", "content": user.email}])', ""].join("\n") },
      { path: "app/bot.py", text: ["class Bot:", "    def chat(self, msgs):", "        return msgs", ""].join("\n") },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:ollama@app/chat.py:6"]);
    expect(one(fs, "personal-data-to-provider:email:ollama")).toMatchObject({ filePath: "app/chat.py", lineStart: 6 });
  });

  it("a receiver bound to nothing (a parameter) is not made a wrapper by a repository method that merely shares its name", async () => {
    const fs = await graphOf([
      { path: "app/chat.py", text: ["import ollama", "", "def answer(client, user):", '    return client.chat(model="llama3", messages=[{"role": "user", "content": user.email}])', ""].join("\n") },
      { path: "app/bot.py", text: ["class Bot:", "    def chat(self, msgs):", "        return msgs", ""].join("\n") },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:ollama@app/chat.py:4"]);
    expect(one(fs, "personal-data-to-provider:email:ollama")).toMatchObject({ filePath: "app/chat.py", lineStart: 4 });
  });

  it("a Gemini wrapper held in an attribute: one model call, inside the wrapper, with the flow through it", async () => {
    const fs = await graphOf([
      {
        path: "app/gemini.py",
        text: ["import google.generativeai as genai", "", "class Gemini:", "    def __init__(self):", '        self.model = genai.GenerativeModel("gemini-1.5-pro")', "    def generate_content(self, prompt):", "        return self.model.generate_content(prompt)", ""].join("\n"),
      },
      {
        path: "app/desk.py",
        text: ["import google.generativeai as genai", "from app.gemini import Gemini", "", "class Desk:", "    def __init__(self):", "        self.gemini = Gemini()", "    def handle(self, user):", "        return self.gemini.generate_content(user.email)", ""].join("\n"),
      },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:google@app/gemini.py:7"]);
    const flow = one(fs, "personal-data-to-provider:email:google");
    expect(flow).toMatchObject({ filePath: "app/gemini.py", lineStart: 7 });
    expect(flow.flowPath!.hops.map((h) => `${h.label}@${h.file}`)).toEqual(["user.email@app/desk.py", "self.gemini.generate_content@app/desk.py", "self.model.generate_content@app/gemini.py"]);
  });

  it("a Bedrock wrapper in a class field: one model call, inside the wrapper, with the flow through it", async () => {
    const fs = await graphOf([
      {
        path: "src/bedrock.ts",
        text: [
          'import { BedrockRuntime } from "@aws-sdk/client-bedrock-runtime";',
          "export class Bedrock {",
          '  private client = new BedrockRuntime({ region: "eu-west-1" });',
          "  async converse(text: string) {",
          '    return this.client.converse({ modelId: "m", messages: [{ role: "user", content: [{ text }] }] });',
          "  }",
          "}",
          "",
        ].join("\n"),
      },
      {
        path: "src/desk.ts",
        text: [
          'import type { ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";',
          'import { Bedrock } from "./bedrock";',
          "export class Desk {",
          "  private llm = new Bedrock();",
          "  async handle(customer: { email: string }): Promise<ConverseCommandOutput> {",
          "    return this.llm.converse(customer.email);",
          "  }",
          "}",
          "",
        ].join("\n"),
      },
    ]);
    expect(modelCalls(fs)).toEqual(["model-call-unlogged:aws-bedrock@src/bedrock.ts:5"]);
    const flow = one(fs, "personal-data-to-provider:email:aws-bedrock");
    expect(flow.flowPath!.hops.map((h) => `${h.label}@${h.file}:${h.line}`)).toEqual(["customer.email@src/desk.ts:6", "this.llm.converse@src/desk.ts:6", "this.client.converse@src/bedrock.ts:5"]);
  });

  it("hostile input: many rebindings of one receiver and many calls on it stay linear (bindings are memoised)", async () => {
    const parser = await parserFor("typescript");
    const known = [{ detectorId: "imports.js", subject: "anthropic", filePath: "src/llm.ts", lineStart: 1, category: "provider" }];
    const n = (x: number) => Math.max(1, Math.round(4000 * x));
    const make = (x: number) => `import Anthropic from "@anthropic-ai/sdk";\nexport function f() {\n  let client = new Anthropic();\n${"  client = client;\n".repeat(n(x))}${"  client.messages.create({});\n".repeat(n(x))}}\n`;
    const graphs = new Map<string, ReturnType<typeof buildGraph>>();
    for (const text of [make(1), make(1 / 10)]) {
      const tree = parser.parse(text)!;
      try {
        graphs.set(text, buildGraph([{ path: "src/llm.ts", lang: "typescript", idx: extract(tree.rootNode, "typescript", new Set()) }]));
      } finally {
        tree.delete();
      }
    }
    const run = (text: string) => {
      const r = buildDataFlowFindings(graphs.get(text)!, known, () => false);
      expect(r.modelCalls).toBeGreaterThan(0);
    };
    expectLinearTime(run, make);
  }, LINEAR_TIME_TEST_TIMEOUT_MS);
});
