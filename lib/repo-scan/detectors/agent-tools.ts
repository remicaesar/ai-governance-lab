/** Tool definitions an agent can call (function-calling schemas, @tool functions, MCP tools) and agent loops that act on tool calls. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines } from "./comments";
import { PY_CODE, hit, isCode } from "./util";

/** Lines that mark a tool schema: Anthropic input_schema, OpenAI function tools, Gemini function declarations, Vercel AI tool(). */
const SCHEMA_MARKER = /\binput_?[sS]chema\b|\btype["']?\s*:\s*["']function["']|\bfunction_declarations\b|\bfunctionDeclarations\b|\btool\(\s*\{/;
const NAME = /\bname["']?\s*[:=]\s*["']([A-Za-z_][\w.-]{1,63})["']/;
const REGISTER = /\b(?:server\.tool|registerTool|server\.registerTool|addTool)\(\s*["']([A-Za-z_][\w.-]{1,63})["']/;
/** A registration call whose arguments start on the next line (`server.registerTool(` then `"write_note",`). */
const REGISTER_OPEN = /\b(?:server\.tool|registerTool|server\.registerTool|addTool)\(\s*$/;
const REGISTER_ANY = /\b(?:server\.tool|registerTool|server\.registerTool|addTool)\(/;
const NAME_ARG = /^\s*["']([A-Za-z_][\w.-]{1,63})["']\s*,/;
const PY_DECORATOR = /^\s*@(?:[\w.]+\.)?(?:tool|function_tool)\b/;
const PY_DEF = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/;

function declared(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  const add = (name: string, line: number) => {
    const key = `${name}@${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(hit(file, { category: "tool", subject: `tool:${name}`, line }));
  };
  const L = codeLines(file);
  for (let i = 0; i < L.length; i++) {
    const line = L[i];
    const reg = REGISTER.exec(line);
    if (reg) add(reg[1], i + 1);
    const next = REGISTER_OPEN.test(line) && i + 1 < L.length ? NAME_ARG.exec(L[i + 1]) : null;
    if (next) add(next[1], i + 2);
    if (PY_CODE.test(file.path) && PY_DECORATOR.test(line)) {
      for (let j = i + 1; j < Math.min(L.length, i + 4); j++) {
        const d = PY_DEF.exec(L[j]);
        if (d) {
          add(d[1], j + 1);
          break;
        }
      }
      continue;
    }
    // A registration names its tool; a `name:` near its schema (the server's own, in `new McpServer({ name })`) is not the tool's (M2).
    if (!SCHEMA_MARKER.test(line) || REGISTER_ANY.test(line)) continue;
    // The tool's name: on this line, else the nearest line above (within 6), else just below (within 3).
    const same = NAME.exec(line);
    if (same) {
      add(same[1], i + 1);
      continue;
    }
    let found = false;
    for (let j = i - 1; j >= Math.max(0, i - 6) && !found; j--) {
      if (REGISTER_ANY.test(L[j]) || (j > 0 && REGISTER_OPEN.test(L[j - 1]) && NAME_ARG.test(L[j]))) break;
      const m = NAME.exec(L[j]);
      if (m) {
        add(m[1], j + 1);
        found = true;
      }
    }
    for (let j = i + 1; j < Math.min(L.length, i + 4) && !found; j++) {
      const m = NAME.exec(L[j]);
      if (m) {
        add(m[1], j + 1);
        found = true;
      }
    }
  }
  return out;
}

const LOOP = /\bstop_reason\s*[!=]==?\s*["']tool_use["']|\bfinish_reason\s*[!=]==?\s*["']tool_calls["']|\bAgentExecutor\b|\bcreate_react_agent\b|\bcreateReactAgent\b|\binitialize_agent\b|\bnew\s+Agent\s*\(|\bCrew\s*\(|\bStateGraph\s*\(|\bRunner\.run(?:_sync)?\s*\(|\btool_runner\b/;

function loop(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    if (LOOP.test(line)) out.push(hit(file, { category: "agent", subject: "agent-loop", line: i + 1 }));
  });
  return out;
}

export const agentToolsDetectors: Detector[] = [
  { id: "agent-tools.declared", version: "3", categories: ["tool"], matches: (p) => isCode(p), detect: declared },
  { id: "agent-tools.loop", version: "2", categories: ["agent"], matches: (p) => isCode(p), detect: loop },
];
