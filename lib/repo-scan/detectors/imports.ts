/**
 * Import statements of AI SDKs and frameworks in TS/JS and Python source, and
 * since M2 in Go and in Java and Kotlin (import paths matched by module or
 * package prefix, lib/repo-scan/detectors/packages.ts).
 * Comments and docstrings are not read (./comments.ts). Since M1 a JS module
 * specifier counts only as a string literal of its own, right after `from`,
 * `import`, `require(` or `import(`: an import statement written inside a
 * string ('import OpenAI from "openai"') is not an import. Python lines that
 * start inside a triple-quoted string are not read as imports.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeView } from "./comments";
import { ONCE_PER_FILE, PACKAGE_CATEGORIES, goModule, jvmImport, npmPackage, pyModule, type PackageHit } from "./packages";
import { JS_CODE, PY_CODE, hit } from "./util";

/**
 * One hit per subject per line; for the M3 categories (provenance, biometric,
 * evaluation, guardrail, monitoring) one per subject per file, at the first
 * import: `from guardrails.hub import …` after `from guardrails import Guard`
 * is the same library.
 */
function push(file: ScanFile, out: DetectorHit[], seen: Set<string>, hits: PackageHit[], line: number) {
  for (const p of hits) {
    if (seen.has(p.subject)) continue;
    seen.add(p.subject);
    if (ONCE_PER_FILE.has(p.category) && out.some((h) => h.subject === p.subject)) continue;
    out.push(hit(file, { category: p.category, subject: p.subject, line }));
  }
}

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
    for (const spec of specifiers(line)) if (!spec.startsWith(".")) push(file, out, seen, npmPackage(spec), i + 1);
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
    for (const mod of mods) push(file, out, seen, pyModule(mod), i + 1);
  });
  return out;
}

/**
 * Go: `import "path"`, `import alias "path"` and each line of an `import ( … )`
 * block. Comments are blanked first, so a commented-out import is not read;
 * a string that only contains an import statement is not one.
 */
const GO_SPEC = /^\s*(?:[A-Za-z_][\w]*\s+|[._]\s+)?"([^"\s]+)"\s*(?:;\s*)?$/;
function go(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  let block = false;
  codeView(file).code.forEach((line, i) => {
    let spec: string | undefined;
    if (block) {
      if (/^\s*\)/.test(line)) {
        block = false;
        return;
      }
      spec = GO_SPEC.exec(line)?.[1];
    } else {
      const open = /^\s*import\s*\(\s*(.*)$/.exec(line);
      if (open) {
        block = true;
        spec = GO_SPEC.exec(open[1])?.[1];
      } else spec = /^\s*import\s+((?:[A-Za-z_]\w*|[._])\s+)?"([^"\s]+)"/.exec(line)?.[2];
    }
    if (spec) push(file, out, new Set(), goModule(spec), i + 1);
  });
  return out;
}

/** Java and Kotlin: `import a.b.C;`, `import static a.b.C.X;`, `import a.b.*` (Kotlin without the semicolon, or with `as`). */
const JVM_IMPORT = /^\s*import\s+(?:static\s+)?([A-Za-z_][\w]*(?:\.[A-Za-z_*][\w]*)*)/;
function jvm(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeView(file).code.forEach((line, i) => {
    const m = JVM_IMPORT.exec(line);
    if (m) push(file, out, new Set(), jvmImport(m[1]), i + 1);
  });
  return out;
}

const CATS = PACKAGE_CATEGORIES;
export const importsDetectors: Detector[] = [
  { id: "imports.js", version: "4", categories: CATS, matches: (p) => JS_CODE.test(p), detect: js },
  { id: "imports.python", version: "4", categories: CATS, matches: (p) => PY_CODE.test(p), detect: py },
  { id: "imports.go", version: "2", categories: CATS, matches: (p) => /\.go$/i.test(p), detect: go },
  { id: "imports.java", version: "2", categories: CATS, matches: (p) => /\.(?:java|kt|kts)$/i.test(p) && !/(?:^|\/)build\.gradle\.kts$/i.test(p), detect: jvm },
];
