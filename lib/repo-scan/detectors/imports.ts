/**
 * Import statements of AI SDKs and frameworks in TS/JS and Python source.
 * Comments and docstrings are not read (./comments.ts). Since M1 a JS module
 * specifier counts only as a string literal of its own, right after `from`,
 * `import`, `require(` or `import(`: an import statement written inside a
 * string ('import OpenAI from "openai"') is not an import. Python lines that
 * start inside a triple-quoted string are not read as imports.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeView } from "./comments";
import { npmPackage, pyModule } from "./packages";
import { JS_CODE, PY_CODE, hit } from "./util";

/** What may stand before a module specifier: `from`, a bare `import`, `require(` or `import(`. */
const BEFORE_SPEC = /(?:\bfrom|^\s*import|^\s*export\s+\*|\brequire\s*\(|\bimport\s*\()\s*$/;

/** The module specifiers on one line of code: each top-level string literal that follows BEFORE_SPEC. */
function specifiers(line: string): string[] {
  const out: string[] = [];
  let skeleton = "";
  for (let j = 0; j < line.length; j++) {
    const q = line[j];
    if (q !== '"' && q !== "'" && q !== "`") {
      skeleton += q;
      continue;
    }
    let k = j + 1;
    while (k < line.length && line[k] !== q) k += line[k] === "\\" ? 2 : 1;
    if (k >= line.length) break; // an unclosed string: nothing after it is code
    if (q !== "`" && BEFORE_SPEC.test(skeleton)) out.push(line.slice(j + 1, k));
    skeleton += '""';
    j = k;
  }
  return out;
}

function js(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  // Every line is read, even one the code view thinks is inside a template literal: a mis-read string must not hide an import (fail closed).
  codeView(file).code.forEach((line, i) => {
    const seen = new Set<string>();
    for (const spec of specifiers(line)) {
      if (spec.startsWith(".")) continue;
      const p = npmPackage(spec);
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
  const { code, inString } = codeView(file);
  code.forEach((line, i) => {
    const m = inString[i] ? null : PY_IMPORT.exec(line);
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
  { id: "imports.js", version: "2", categories: CATS, matches: (p) => JS_CODE.test(p), detect: js },
  { id: "imports.python", version: "2", categories: CATS, matches: (p) => PY_CODE.test(p), detect: py },
];
