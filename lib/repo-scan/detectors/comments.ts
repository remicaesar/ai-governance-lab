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
 *   outside string literals. A block comment spans lines only when its `/*`
 *   starts the line (after white space) and a `*\/` follows somewhere after
 *   it; a `/*` after code on its line is a comment only up to a `*\/` on the
 *   same line. So a mis-read `/*` cannot blank code that runs. In JS/TS a
 *   regex literal (`/https?:\/\//`, `/["'`]/`) is skipped as a unit, and a
 *   template literal's `${…}` is read as code. Telling a regex from a division
 *   is a guess, so after any `/` in code on a line, a later `//` or `/*` on
 *   that line is left as code and not read further, so nothing in it can open
 *   a string that carries over (fail closed). Terraform, HCL and PHP also
 *   take `#`.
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
 * triple-quoted string or a JS/Go backtick string). A string spans lines only
 * when its closing quote occurs somewhere later in the file. The Python import
 * detector does not read such a line as an import statement; the JS one reads
 * every line, so a mis-read template literal can never hide an import (fail
 * closed).
 */
import type { ScanFile } from "../types";
import { base } from "./util";

/** js: regex literals and template-literal interpolation (`${…}`) are recognised. */
type Lang = { line: string[]; hashAfterSpace: boolean; block: boolean; quotes: string; multiline: string; python: boolean; js?: boolean };

const C_LIKE: Lang = { line: ["//"], hashAfterSpace: false, block: true, quotes: "'\"`", multiline: "`", python: false };
const LANGS: [RegExp, Lang][] = [
  [/\.pyi?$/i, { line: ["#"], hashAfterSpace: false, block: false, quotes: "'\"", multiline: "", python: true }],
  [/\.[cm]?[jt]sx?$/i, { ...C_LIKE, js: true }],
  [/\.go$/i, C_LIKE],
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

/** JS: what may stand before a regex literal (anything else makes `/` a division). */
const REGEX_AFTER_CHAR = /[(,=:[!&|?{};+\-*%<>~^]/;
const REGEX_AFTER_WORD = /\b(?:return|typeof|case|do|else|in|of|yield|await|void|delete|instanceof|new|throw)$/;

/** JS: the index just past a regex literal starting at `j` (flags included), or -1 when `/` there is not a regex on this line. */
function regexEnd(line: string, j: number, prev: string): number {
  if (/(?:\+\+|--)$/.test(prev)) return -1; // i++ / 2 is a division
  if (prev && !REGEX_AFTER_CHAR.test(prev[prev.length - 1]) && !REGEX_AFTER_WORD.test(prev)) return -1;
  let cls = false;
  for (let k = j + 1; k < line.length; k++) {
    const c = line[k];
    if (c === "\\") k++;
    else if (c === "[") cls = true;
    else if (c === "]") cls = false;
    else if (c === "/" && !cls) {
      let e = k + 1;
      while (e < line.length && /[a-z]/i.test(line[e])) e++;
      return e;
    }
  }
  return -1;
}

function build(path: string, lines: string[]): CodeView {
  const lang = langOf(path);
  if (!lang) return { code: lines.map((l) => (LEGACY_COMMENT.test(l) ? blank(l) : l)), inString: lines.map(() => false) };
  const lastBlockClose = lang.block ? lastOf(lines, "*/") : null;
  const lastQuote: Record<string, [number, number] | null> = {};
  for (const q of [...lang.multiline, ...(lang.python ? ['"""', "'''"] : [])]) lastQuote[q] = lastOf(lines, q);
  const code: string[] = [];
  const inString: boolean[] = [];
  // A comment block, or a string spanning lines: its closing quote, and whether it is blanked (a docstring).
  let mode: { kind: "block" } | { kind: "string"; quote: string; doc: boolean } | null = null;
  // JS: for each open `${` of a template literal, how many `{` are open inside it.
  const interp: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const out = line.split("");
    const blankRange = (from: number, to: number) => {
      for (let k = from; k < Math.min(to, out.length); k++) if (out[k] !== "\t") out[k] = " ";
    };
    /** The code before column j that a regex literal would follow: this line's, else the previous code line's end. */
    const prevCode = (j: number) => {
      const here = out.slice(0, j).join("").trimEnd();
      if (here) return here;
      for (let k = code.length - 1; k >= 0; k--) if (code[k].trim()) return code[k].trimEnd();
      return "";
    };
    inString.push(mode?.kind === "string");
    // JS: a `/` (division or regex) already read in code on this line. A regex can be mistaken for a division and
    // the reverse, so after one a `//` or `/*` on the same line is left as code rather than blanked (fail closed).
    let sawSlash = false;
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
        if (lang.js && mode.quote === "`") {
          // A template literal: it ends at a backtick, or pauses at `${` while the interpolation is code.
          let k = j;
          for (; k < line.length; k++) {
            if (line[k] === "\\") k++;
            else if (line[k] === "`" || line.startsWith("${", k)) break;
          }
          if (k >= line.length) break;
          if (line[k] === "`") {
            mode = null;
            j = k + 1;
          } else {
            interp.push(0);
            mode = null;
            j = k + 2;
          }
          continue;
        }
        const end = closeOf(line, j, mode.quote);
        if (mode.doc) blankRange(j, end < 0 ? line.length : end + mode.quote.length);
        if (end < 0) break;
        j = end + mode.quote.length;
        mode = null;
        continue;
      }
      const c = line[j];
      if (lang.js && interp.length && (c === "{" || c === "}")) {
        if (c === "{") interp[interp.length - 1]++;
        else if (interp[interp.length - 1] > 0) interp[interp.length - 1]--;
        else {
          interp.pop(); // the `}` closing a `${`: back inside the template literal
          mode = { kind: "string", quote: "`", doc: false };
        }
        j++;
        continue;
      }
      if (lang.js && sawSlash && (line.startsWith("//", j) || line.startsWith("/*", j))) {
        // Left as code, but not read further: a quote, backtick or brace in an ambiguous comment must not open a
        // string or template that carries over to later lines. A same-line `/* … */` is stepped over.
        const end = line.startsWith("/*", j) ? line.indexOf("*/", j + 2) : -1;
        if (end < 0) break;
        j = end + 2;
        continue;
      }
      const lc = lang.line.find((m) => line.startsWith(m, j) && (m !== "#" || !lang.hashAfterSpace || j === 0 || /\s/.test(line[j - 1])));
      if (lc) {
        blankRange(j, line.length);
        break;
      }
      if (lang.block && line.startsWith("/*", j)) {
        const end = line.indexOf("*/", j + 2);
        if (end >= 0) {
          blankRange(j, end + 2);
          j = end + 2;
          continue;
        }
        if (!line.slice(0, j).trim() && before(lastBlockClose, i, j + 2)) {
          mode = { kind: "block" };
          blankRange(j, line.length);
          break;
        }
        j += 2; // a `/*` after code that does not close on its line: left as code
        continue;
      }
      if (lang.js && c === "/") {
        sawSlash = true;
        const end = regexEnd(line, j, prevCode(j));
        if (end > 0) {
          j = end;
          continue;
        }
      }
      if (lang.quotes.includes(c)) {
        const triple = lang.python && line.startsWith(c.repeat(3), j) ? c.repeat(3) : null;
        if (triple) {
          const end = closeOf(line, j + 3, triple);
          const spans = end < 0 && before(lastQuote[triple], i + 1, 0);
          const doc = statementPosition(lines, code, i, j) && (end >= 0 || spans);
          if (doc) blankRange(j, end < 0 ? line.length : end + 3);
          if (end < 0) {
            if (spans) mode = { kind: "string", quote: triple, doc };
            break; // an unclosed triple-quoted string with no close anywhere after it: the rest of the line only
          }
          j = end + 3;
          continue;
        }
        if (lang.js && c === "`") {
          mode = { kind: "string", quote: "`", doc: false };
          j++;
          if (!before(lastQuote["`"], i, j)) {
            // No backtick anywhere after this one: not a template literal that spans lines.
            mode = null;
            break;
          }
          continue;
        }
        const end = closeOf(line, j + 1, c);
        if (end < 0) {
          if (lang.multiline.includes(c) && before(lastQuote[c], i + 1, 0)) mode = { kind: "string", quote: c, doc: false };
          break; // an unclosed ' or " ends at the line's end
        }
        j = end + 1;
        continue;
      }
      j++;
    }
    // A JS template literal still open at the line's end without a backtick on a later line: it ends here.
    if (mode?.kind === "string" && mode.quote === "`" && !before(lastQuote["`"], i + 1, 0)) mode = null;
    code.push(out.join(""));
  }
  return { code, inString };
}
