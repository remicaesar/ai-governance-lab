/**
 * Where the tree-sitter runtime and its grammars come from (M11a, decision
 * D8(a): tree-sitter first, bundled, with a permissive licence).
 *
 * Everything is WebAssembly from one package, @vscode/tree-sitter-wasm (MIT,
 * Microsoft): the web-tree-sitter runtime and prebuilt grammars, among them
 * JavaScript, TypeScript, TSX, Python and Go (each grammar MIT, from the
 * tree-sitter project). It has no install script and no native code, so
 * `npm ci` builds nothing (docs/REPO_ASSESSMENT.md, "Call graph").
 *
 * This module reads the bytes from node_modules. The TIDE checker bundle
 * (scripts/build-tide-checker.ts) replaces it with a module that carries the
 * same bytes inline, raw-deflated and base64-encoded, so the checker stays one self-contained file.
 * Keep the exports of both in step: `wasmBytes(file)` and `WASM_FILES`.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** The runtime and the grammars the call graph loads, by file name in the package's wasm/ folder. */
export const WASM_FILES = ["tree-sitter.wasm", "tree-sitter-javascript.wasm", "tree-sitter-typescript.wasm", "tree-sitter-tsx.wasm", "tree-sitter-python.wasm", "tree-sitter-go.wasm"] as const;
export type WasmFile = (typeof WASM_FILES)[number];

let dir: string | null = null;

/** The package's wasm/ folder, resolved from the project root (where npm scripts, the tests and the Next.js server run). */
function wasmDir(): string {
  if (!dir) dir = path.dirname(createRequire(path.join(process.cwd(), "package.json")).resolve("@vscode/tree-sitter-wasm"));
  return dir;
}

/** The bytes of one of the bundled WebAssembly files. */
export function wasmBytes(file: WasmFile): Uint8Array {
  return fs.readFileSync(path.join(wasmDir(), file));
}
