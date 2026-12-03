import { describe, expect, it } from "vitest";
import { DETECTORS } from "@/lib/repo-scan/detectors/registry";
import { detectFile } from "@/lib/repo-scan/scan";
import { FINDING_CATEGORIES, type RawFinding } from "@/lib/repo-scan/types";

/**
 * One block per detector: each reads a small fictional file and must report
 * the subject, the category, the basis and the exact line. The fixtures are
 * text only; nothing is executed.
 */
const find = (path: string, text: string) => detectFile(path, text);
const pick = (fs: RawFinding[], subject: string) => fs.filter((f) => f.subject === subject);
const one = (fs: RawFinding[], subject: string) => {
  const hits = pick(fs, subject);
  expect(hits.length, `findings for ${subject}: ${JSON.stringify(fs.map((f) => f.subject))}`).toBeGreaterThan(0);
  return hits[0];
};

describe("detector registry", () => {
  it("every detector has a unique id, a version and at least one category, and together they cover every category", () => {
    expect(DETECTORS.length).toBeGreaterThanOrEqual(8);
    const ids = DETECTORS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of DETECTORS) {
      expect(d.version).toMatch(/^\d+$/);
      expect(d.categories.length).toBeGreaterThan(0);
    }
    const covered = new Set(DETECTORS.flatMap((d) => d.categories));
    expect(FINDING_CATEGORIES.filter((c) => !covered.has(c))).toEqual([]);
  });
});

describe("manifests detector", () => {
  it("reads package.json dependencies with the line of each one", () => {
    const text = ['{', '  "name": "x",', '  "dependencies": {', '    "@anthropic-ai/sdk": "0.40.0",', '    "stripe": "17.0.0",', '    "@pinecone-database/pinecone": "4.0.0"', "  }", "}"].join("\n");
    const fs = find("package.json", text);
    expect(one(fs, "anthropic")).toMatchObject({ category: "provider", basis: "observed", confidence: "high", lineStart: 4, detectorId: "manifests.npm" });
    expect(one(fs, "payments:stripe")).toMatchObject({ category: "tool", lineStart: 5 });
    expect(one(fs, "pinecone")).toMatchObject({ category: "vector_store", lineStart: 6 });
  });

  it("ignores a package.json that is not valid JSON, without throwing", () => {
    expect(find("package.json", '{ "dependencies": { "openai": ')).toEqual([]);
  });

  it("reads requirements.txt and pyproject.toml", () => {
    const req = find("jobs/requirements.txt", "# deps\nopenai==1.55.0\nlangchain-openai>=0.2\nrequests==2.0\n");
    expect(one(req, "openai")).toMatchObject({ category: "provider", lineStart: 2, detectorId: "manifests.python" });
    expect(one(req, "langchain")).toMatchObject({ category: "framework", lineStart: 3 });
    expect(req.some((f) => f.subject === "requests")).toBe(false);
    const py = find("pyproject.toml", '[project]\nname = "x"\ndependencies = [\n  "anthropic>=0.40",\n  "crewai",\n]\n');
    expect(one(py, "anthropic")).toMatchObject({ lineStart: 4 });
    expect(one(py, "crewai")).toMatchObject({ category: "framework", lineStart: 5 });
  });
});

describe("imports detector", () => {
  it("finds TS/JS imports and requires of AI SDKs", () => {
    const fs = find("src/a.ts", 'import Anthropic from "@anthropic-ai/sdk";\nconst { OpenAI } = require("openai");\nimport { ChatOpenAI } from "@langchain/openai";\nimport pgvector from "pgvector/pg";\n');
    expect(one(fs, "anthropic")).toMatchObject({ category: "provider", lineStart: 1, basis: "observed", detectorId: "imports.js" });
    expect(one(fs, "openai")).toMatchObject({ lineStart: 2 });
    expect(one(fs, "langchain")).toMatchObject({ category: "framework", lineStart: 3 });
    expect(one(fs, "pgvector")).toMatchObject({ category: "vector_store", lineStart: 4 });
  });

  it("finds Python imports, and not commented-out ones", () => {
    const fs = find("jobs/x.py", "# import anthropic\nfrom openai import OpenAI\nimport langgraph.graph\nfrom llama_index.core import VectorStoreIndex\n");
    expect(pick(fs, "anthropic")).toEqual([]);
    expect(one(fs, "openai")).toMatchObject({ lineStart: 2, detectorId: "imports.python" });
    expect(one(fs, "langgraph")).toMatchObject({ category: "framework", lineStart: 3 });
    expect(one(fs, "llamaindex")).toMatchObject({ lineStart: 4 });
  });

  it("does not read imports out of non-code files", () => {
    expect(find("notes.md", 'import Anthropic from "@anthropic-ai/sdk";').filter((f) => f.detectorId.startsWith("imports."))).toEqual([]);
  });
});

describe("mcp detector", () => {
  it("lists the servers configured in .mcp.json", () => {
    const fs = find(".mcp.json", '{\n  "mcpServers": {\n    "helpdesk": { "command": "node" },\n    "crm": { "url": "https://crm.example" }\n  }\n}\n');
    expect(one(fs, "mcp-server:helpdesk")).toMatchObject({ category: "mcp", lineStart: 3, basis: "observed" });
    expect(one(fs, "mcp-server:crm")).toMatchObject({ lineStart: 4 });
  });

  it("keeps a server name outside a plain character set out of the subject", () => {
    const fs = find(".mcp.json", '{\n  "mcpServers": {\n    "[x](javascript:alert(1))": { "command": "node" },\n    "<img src=x>": { "command": "node" }\n  }\n}\n');
    expect(fs.filter((f) => f.detectorId === "mcp.config").map((f) => f.subject)).toEqual(["mcp-server:(unusual name)", "mcp-server:(unusual name)"]);
  });

  it("finds MCP SDK usage in code", () => {
    const fs = find("src/server.ts", 'import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";\nconst server = new McpServer({ name: "x" });\n');
    expect(one(fs, "mcp-sdk")).toMatchObject({ category: "mcp", lineStart: 1 });
  });
});

describe("agent-tools detector", () => {
  const agent = [
    "const tools = [",
    "  {",
    '    name: "issue_refund",',
    '    description: "Refund an order.",',
    "    input_schema: { type: \"object\" },",
    "  },",
    "];",
    "for (;;) {",
    '  if (res.stop_reason !== "tool_use") return res;',
    "}",
  ].join("\n");

  it("names each declared tool, at the line of its name", () => {
    expect(one(find("src/agent.ts", agent), "tool:issue_refund")).toMatchObject({ category: "tool", lineStart: 3, basis: "observed", confidence: "high" });
  });

  it("finds an agent loop that acts on tool_use", () => {
    expect(one(find("src/agent.ts", agent), "agent-loop")).toMatchObject({ category: "agent", lineStart: 9 });
  });

  it("finds OpenAI-style function tools and Python @tool functions", () => {
    const ts = find("src/b.ts", '{ type: "function", function: { name: "send_email", parameters: {} } }');
    expect(one(ts, "tool:send_email")).toMatchObject({ lineStart: 1 });
    const py = find("tools.py", "@tool\ndef lookup_order(order_id: str):\n    pass\n");
    expect(one(py, "tool:lookup_order")).toMatchObject({ lineStart: 2 });
  });
});

describe("oversight detector (heuristic, always inferred)", () => {
  it("marks approval gates and kill switches as inferred", () => {
    const fs = find("src/oversight/approval.ts", "export async function approveRefund(id: string) {\n  if (process.env.AGENT_ENABLED !== \"true\") return false; // kill switch\n}\n");
    expect(one(fs, "approval-gate:approveRefund")).toMatchObject({ category: "oversight", basis: "inferred", lineStart: 1 });
    expect(one(fs, "kill-switch")).toMatchObject({ category: "oversight", basis: "inferred", lineStart: 2 });
  });

  it("marks logging and tracing libraries as inferred logging", () => {
    const fs = find("src/agent.ts", 'import pino from "pino";\nlogger.info({ tool }, "auditLog tool call");\n');
    expect(one(fs, "logging:pino")).toMatchObject({ category: "logging", lineStart: 1 });
    expect(one(fs, "audit-log")).toMatchObject({ category: "logging", basis: "inferred", lineStart: 2 });
  });
});

describe("data detector", () => {
  it("finds personal-data fields in schemas and a retention rule", () => {
    const fs = find("db/schema.sql", "CREATE TABLE customers (\n  id SERIAL,\n  email TEXT NOT NULL,\n  phone TEXT,\n  data_retention INTERVAL DEFAULT '365 days'\n);\n-- retention: see the ops runbook\n");
    expect(one(fs, "personal-data:email")).toMatchObject({ category: "data", lineStart: 3, basis: "observed" });
    expect(one(fs, "personal-data:phone")).toMatchObject({ lineStart: 4 });
    expect(one(fs, "retention")).toMatchObject({ category: "data", basis: "inferred", lineStart: 5 });
    // M1: a comment that mentions retention is not a retention rule.
    expect(pick(fs, "retention").map((f) => f.lineStart)).toEqual([5]);
  });

  it("does not treat a field name in ordinary code as a schema field", () => {
    expect(pick(find("src/agent.ts", "await sendEmail(ticket.email, body);"), "personal-data:email")).toEqual([]);
  });

  it("finds a payment action and an automated threshold decision", () => {
    expect(one(find("src/tools/refunds.ts", "  return stripe.refunds.create({ amount });"), "action:payment")).toMatchObject({ category: "tool", lineStart: 1, basis: "observed" });
    expect(one(find("src/agent.ts", "const AUTO_APPROVE_LIMIT = 50;\nif (amount > AUTO_APPROVE_LIMIT) wait();"), "threshold:AUTO_APPROVE_LIMIT")).toMatchObject({ category: "decision", basis: "inferred" });
  });
});

describe("env detector (key names only)", () => {
  it("maps key names in .env.example and never keeps a value", () => {
    const fs = find(".env.example", "# keys\nANTHROPIC_API_KEY=value-that-must-not-appear\nSTRIPE_SECRET_KEY=\nDATABASE_URL=postgres://u:p@h/db\n");
    const a = one(fs, "anthropic");
    expect(a).toMatchObject({ category: "provider", lineStart: 2, detectorId: "env.example" });
    expect(a.evidence).toBe("ANTHROPIC_API_KEY");
    expect(one(fs, "payments:stripe")).toMatchObject({ lineStart: 3 });
    expect(JSON.stringify(fs)).not.toMatch(/value-that-must-not-appear|postgres:/);
  });

  it("does not read a real .env file at all", () => {
    expect(DETECTORS.filter((d) => d.matches(".env"))).toEqual([]);
  });
});

describe("deploy detector", () => {
  it("finds a Dockerfile and a CI workflow with the provider key names it passes", () => {
    expect(one(find("Dockerfile", "FROM node:22-slim\nCMD [\"node\"]\n"), "container")).toMatchObject({ category: "deployment", lineStart: 1 });
    const ci = find(".github/workflows/ci.yml", "jobs:\n  t:\n    env:\n      ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}\n");
    expect(one(ci, "ci:.github/workflows/ci.yml")).toMatchObject({ category: "deployment", lineStart: 1 });
    expect(find(".github/workflows/[x](javascript:alert(1)).yml", "jobs: {}\n").filter((f) => f.detectorId === "deploy.ci").map((f) => f.subject)).toEqual(["ci:(unusual path)"]);
    const key = one(ci, "anthropic");
    expect(key).toMatchObject({ category: "provider", lineStart: 4 });
    expect(key.evidence).toBe("ANTHROPIC_API_KEY");
  });

  it("finds model ids named in code or configuration", () => {
    const fs = find("src/agent.ts", 'const MODEL = "claude-sonnet-4-5";\nllm = ChatOpenAI(model="gpt-4o-mini")\n');
    expect(one(fs, "model:claude-sonnet-4-5")).toMatchObject({ category: "provider", lineStart: 1, detectorId: "deploy.model-id" });
    expect(one(fs, "model:gpt-4o-mini")).toMatchObject({ lineStart: 2 });
  });
});

describe("every finding", () => {
  it("carries a redacted snippet of at most 200 characters from its own line", () => {
    const long = `import Anthropic from "@anthropic-ai/sdk"; // ${"x".repeat(400)}`;
    const [f] = find("src/long.ts", long).filter((x) => x.subject === "anthropic");
    expect(f.evidence.length).toBeLessThanOrEqual(200);
    expect(f.evidence.startsWith('import Anthropic from "@anthropic-ai/sdk";')).toBe(true);
  });
});
