/** Model Context Protocol: configured servers (.mcp.json and friends) and SDK server/client construction in code. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines } from "./comments";
import { base, escapeRe, hit, isCode, lineOf } from "./util";

const CONFIG_NAMES = new Set([".mcp.json", "mcp.json", "claude_desktop_config.json", "mcp_config.json"]);

function config(file: ScanFile): DetectorHit[] {
  let json: unknown;
  try {
    json = JSON.parse(file.text);
  } catch {
    return [];
  }
  const o = json as Record<string, unknown> | null;
  const servers = (o && typeof o === "object" ? (o.mcpServers ?? o.servers) : null) as Record<string, unknown> | null;
  if (!servers || typeof servers !== "object") return [];
  return Object.keys(servers).flatMap((name) => {
    const line = lineOf(file, new RegExp(`"${escapeRe(name)}"\\s*:`));
    return line ? [hit(file, { category: "mcp", subject: `mcp-server:${/^[A-Za-z0-9_.-]{1,80}$/.test(name) ? name : "(unusual name)"}`, line })] : [];
  });
}

const MCP_CODE = /\bnew\s+(?:McpServer|Client)\s*\(\s*\{[^}]*\bname\b|\bnew\s+McpServer\s*\(|\bFastMCP\s*\(|\bStdioServerTransport\s*\(|\bStreamableHTTPServerTransport\s*\(|\bstdio_client\s*\(|\bClientSession\s*\(/;

function code(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    if (MCP_CODE.test(line)) out.push(hit(file, { category: "mcp", subject: "mcp-sdk", line: i + 1 }));
  });
  return out;
}

export const mcpDetectors: Detector[] = [
  { id: "mcp.config", version: "1", categories: ["mcp"], matches: (p) => CONFIG_NAMES.has(base(p)), detect: config },
  { id: "mcp.code", version: "2", categories: ["mcp"], matches: (p) => isCode(p), detect: code },
];
