/** Import statements of AI SDKs and frameworks in TS/JS and Python source. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { npmPackage, pyModule } from "./packages";
import { JS_CODE, PY_CODE, hit, isCommentLine } from "./util";

const JS_SPECS = [/\bfrom\s+["']([^"']+)["']/g, /\brequire\(\s*["']([^"']+)["']\s*\)/g, /\bimport\(\s*["']([^"']+)["']\s*\)/g, /^\s*import\s+["']([^"']+)["']/g];

function js(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (isCommentLine(line)) return;
    const seen = new Set<string>();
    for (const re of JS_SPECS)
      for (const m of line.matchAll(re)) {
        if (m[1].startsWith(".")) continue;
        const p = npmPackage(m[1]);
        if (!p || seen.has(p.subject)) continue;
        seen.add(p.subject);
        out.push(hit(file, { category: p.category, subject: p.subject, line: i + 1 }));
      }
  });
  return out;
}

const PY_IMPORT = /^\s*(?:from\s+([\w.]+)\s+import\b|import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*))/;

function py(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    const m = PY_IMPORT.exec(line);
    if (!m) return;
    const mods = m[1] ? [m[1]] : m[2].split(",").map((s) => s.trim().split(/\s+/)[0]);
    const seen = new Set<string>();
    for (const mod of mods) {
      const p = pyModule(mod);
      if (!p || seen.has(p.subject)) continue;
      seen.add(p.subject);
      out.push(hit(file, { category: p.category, subject: p.subject, line: i + 1 }));
    }
  });
  return out;
}

const CATS = ["provider", "framework", "mcp", "vector_store", "tool", "logging"] as const;
export const importsDetectors: Detector[] = [
  { id: "imports.js", version: "1", categories: CATS, matches: (p) => JS_CODE.test(p), detect: js },
  { id: "imports.python", version: "1", categories: CATS, matches: (p) => PY_CODE.test(p), detect: py },
];
