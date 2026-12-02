/**
 * The code view of a file (M1, detection research plan §6.1.1): each line with
 * its comments, and Python docstrings, blanked to spaces, so that a detector
 * reading it does not match a word in a comment ("// TODO: add a kill
 * switch", "# purge drafts nightly") or an import written inside a docstring.
 * Columns are kept, so a match's position and the evidence line (always the
 * original line) still agree.
 *
 * Per language, and conservative: when in doubt, text is left as code, which
 * is what every detector read before M1.
 * - C-like (JS/TS, Go, Java, Kotlin, C#, Rust, Swift, Scala, C/C++, Dart, PHP,
 *   JSON, Terraform/HCL): `//` to the end of the line and `/* … *\/` blocks,
 *   outside string literals. A `/*` with no `*\/` anywhere after it opens no
 *   comment, so a stray `/*` cannot blank the rest of a file. Terraform, HCL
 *   and PHP also take `#`.
 * - Hash (Ruby, shell, YAML, TOML, INI, Dockerfile, requirements, R, Perl):
 *   `#` at the start of a line or after white space, outside strings.
 * - Python: `#` outside strings, and docstrings: a triple-quoted string that
 *   stands as a statement (first on its line, the previous line not left open
 *   by a bracket, comma, operator or backslash). An assigned or passed
 *   triple-quoted string (`DDL = """…`) stays code: it may be SQL or a schema.
 * - SQL: `--` and `/* … *\/`.
 * - Anything else: a whole line that starts like a comment (the pre-M1 rule).
 *
 * `inString[i]` says line i starts inside a string that spans lines (a Python
 * triple-quoted string or a JS/Go backtick string): an import detector does not
 * read such a line as an import statement.
 */
import type { ScanFile } from "../types";
import { base } from "./util";

type Lang = { line: string[]; hashAfterSpace: boolean; block: boolean; quotes: string; multiline: string; python: boolean };

const C_LIKE: Lang = { line: ["//"], hashAfterSpace: false, block: true, quotes: "'\"`", multiline: "`", python: false };
const LANGS: [RegExp, Lang][] = [
  [/\.pyi?$/i, { line: ["#"], hashAfterSpace: false, block: false, quotes: "'\"", multiline: "", python: true }],
  [/\.(?:[cm]?[jt]sx?|go)$/i, C_LIKE],
  [/\.(?:java|kt|kts|cs|swift|scala|c|cc|cpp|h|hpp|dart|gradle|proto)$/i, { ...C_LIKE, quotes: "'\"", multiline: "" }],
  [/\.rs$/i, { ...C_LIKE, quotes: '"', multiline: "" }], // ' is also a lifetime in Rust
  [/\.jsonc?$/i, { ...C_LIKE, quotes: '"', multiline: "" }],
  [/\.(?:tf|tfvars|hcl|php)$/i, { line: ["//", "#"], hashAfterSpace: false, block: true, quotes: "'\"", multiline: "", python: false }],
  [/\.sql$/i, { line: ["--"], hashAfterSpace: false, block: true, quotes: "'\"", multiline: "", python: false }],
  [
    /\.(?:rb|sh|bash|zsh|ya?ml|toml|ini|cfg|conf|r|pl)$|(?:^|\/)(?:Dockerfile|Containerfile|Gemfile|Pipfile|Makefile)(?:\.[^/]*)?$|(?:^|\/)requirements[^/]*\.txt$|(?:^|\/)\.env(?:\.[^/]*)?$/i,
    { line: ["#"], hashAfterSpace: true, block: false, quotes: "'\"", multiline: "", python: false },
  ],
];

const langOf = (path: string): Lang | null => LANGS.find(([re]) => re.test(path) || re.test(base(path)))?.[1] ?? null;

/** A line that is only a comment, for a file of no known language (the rule every detector used before M1). */
const LEGACY_COMMENT = /^\s*(?:\/\/|\/\*|\*|#(?!!)|--)/;

export type CodeView = { code: string[]; inString: boolean[] };
const cache = new WeakMap<ScanFile, CodeView>();

/** The code view of a file (cached per file object). */
export function codeView(file: ScanFile): CodeView {
  let v = cache.get(file);
  if (!v) {
    v = build(file.path, file.lines);
    cache.set(file, v);
  }
  return v;
}

/** The lines of a file with comments and docstrings blanked (see codeView). */
export const codeLines = (file: ScanFile) => codeView(file).code;

const blank = (s: string) => s.replace(/[^\t]/g, " ");

/** The last position (line, column) of `needle` in the file, or null. */
function lastOf(lines: string[], needle: string): [number, number] | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const c = lines[i].lastIndexOf(needle);
    if (c >= 0) return [i, c];
  }
  return null;
}
const before = (pos: [number, number] | null, i: number, j: number) => pos !== null && (i < pos[0] || (i === pos[0] && j <= pos[1]));

/** The index of the quote closing a string that opened before `from` (backslash escapes skipped), or -1. */
function closeOf(line: string, from: number, quote: string): number {
  for (let j = from; j < line.length; j++) {
    if (line[j] === "\\") {
      j++;
      continue;
    }
    if (line.startsWith(quote, j)) return j;
  }
  return -1;
}

/** Python: whether a string opening at column j of line i stands as a statement (a docstring or a bare string). */
function statementPosition(lines: string[], code: string[], i: number, j: number): boolean {
  if (!/^\s*[rRbBuUfF]{0,2}$/.test(lines[i].slice(0, j))) return false;
  for (let k = i - 1; k >= 0; k--) {
    const prev = code[k].trimEnd();
    if (!prev.trim()) continue;
    return !/[([{,=+\-*/%&|\\]$/.test(prev);
  }
  return true;
}

function build(path: string, lines: string[]): CodeView {
  const lang = langOf(path);
  if (!lang) return { code: lines.map((l) => (LEGACY_COMMENT.test(l) ? blank(l) : l)), inString: lines.map(() => false) };
  const lastBlockClose = lang.block ? lastOf(lines, "*/") : null;
  const lastTriple = lang.python ? { '"""': lastOf(lines, '"""'), "'''": lastOf(lines, "'''") } : null;
  const code: string[] = [];
  const inString: boolean[] = [];
  // A comment block, or a string spanning lines: its closing quote, and whether it is blanked (a docstring).
  let mode: { kind: "block" } | { kind: "string"; quote: string; doc: boolean } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const out = line.split("");
    const blankRange = (from: number, to: number) => {
      for (let k = from; k < Math.min(to, out.length); k++) if (out[k] !== "\t") out[k] = " ";
    };
    inString.push(mode?.kind === "string");
    let j = 0;
    while (j < line.length) {
      if (mode?.kind === "block") {
        const end = line.indexOf("*/", j);
        blankRange(j, end < 0 ? line.length : end + 2);
        if (end < 0) break;
        mode = null;
        j = end + 2;
        continue;
      }
      if (mode?.kind === "string") {
        const end = closeOf(line, j, mode.quote);
        if (mode.doc) blankRange(j, end < 0 ? line.length : end + mode.quote.length);
        if (end < 0) break;
        j = end + mode.quote.length;
        mode = null;
        continue;
      }
      const lc = lang.line.find((m) => line.startsWith(m, j) && (m !== "#" || !lang.hashAfterSpace || j === 0 || /\s/.test(line[j - 1])));
      if (lc) {
        blankRange(j, line.length);
        break;
      }
      if (lang.block && line.startsWith("/*", j) && before(lastBlockClose, i, j + 2)) {
        mode = { kind: "block" };
        blankRange(j, j + 2);
        j += 2;
        continue;
      }
      const q = line[j];
      if (lang.quotes.includes(q)) {
        const triple = lang.python && line.startsWith(q.repeat(3), j) ? q.repeat(3) : null;
        if (triple) {
          const doc = statementPosition(lines, code, i, j) && before(lastTriple![triple as '"""' | "'''"], i, j + 3);
          const end = closeOf(line, j + 3, triple);
          if (doc) blankRange(j, end < 0 ? line.length : end + 3);
          if (end < 0) {
            mode = { kind: "string", quote: triple, doc };
            break;
          }
          j = end + 3;
          continue;
        }
        const end = closeOf(line, j + 1, q);
        if (end < 0) {
          if (lang.multiline.includes(q)) mode = { kind: "string", quote: q, doc: false };
          break; // an unclosed ' or " ends at the line's end
        }
        j = end + 1;
        continue;
      }
      j++;
    }
    code.push(out.join(""));
  }
  return { code, inString };
}
