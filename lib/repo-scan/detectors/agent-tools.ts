/** Tool definitions an agent can call (function-calling schemas, @tool functions, MCP tools) and agent loops that act on tool calls. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { PY_CODE, hit, isCode, isCommentLine } from "./util";

/** Lines that mark a tool schema: Anthropic input_schema, OpenAI function tools, Gemini function declarations, Vercel AI tool(). */
const SCHEMA_MARKER = /\binput_?[sS]chema\b|\btype["']?\s*:\s*["']function["']|\bfunction_declarations\b|\bfunctionDeclarations\b|\btool\(\s*\{/;
const NAME = /\bname["']?\s*[:=]\s*["']([A-Za-z_][\w.-]{1,63})["']/;
const REGISTER = /\b(?:server\.tool|registerTool|server\.registerTool|addTool)\(\s*["']([A-Za-z_][\w.-]{1,63})["']/;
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
  const L = file.lines;
  for (let i = 0; i < L.length; i++) {
    const line = L[i];
    if (isCommentLine(line)) continue;
    const reg = REGISTER.exec(line);
    if (reg) add(reg[1], i + 1);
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
    if (!SCHEMA_MARKER.test(line)) continue;
    // The tool's name: on this line, else the nearest line above (within 6), else just below (within 3).
    const same = NAME.exec(line);
    if (same) {
      add(same[1], i + 1);
      continue;
    }
    let found = false;
    for (let j = i - 1; j >= Math.max(0, i - 6) && !found; j--) {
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
  file.lines.forEach((line, i) => {
    if (!isCommentLine(line) && LOOP.test(line)) out.push(hit(file, { category: "agent", subject: "agent-loop", line: i + 1 }));
  });
  return out;
}

export const agentToolsDetectors: Detector[] = [
  { id: "agent-tools.declared", version: "1", categories: ["tool"], matches: (p) => isCode(p), detect: declared },
  { id: "agent-tools.loop", version: "1", categories: ["agent"], matches: (p) => isCode(p), detect: loop },
];
