/**
 * Prompts (M3, coverage pack B; detection research plan §6.1 item 3): system
 * prompts defined or passed in code, configuration and Terraform, and prompt
 * files. A prompt is never stored in full: the finding's evidence is the
 * prompt's SHA-256 (first 16 hex digits), its length and an excerpt of at
 * most 40 characters of its first line, never more than half the prompt,
 * redacted before it is cut. So a change anywhere in the prompt changes the
 * evidence (a changed finding in a diff; M4's prompt-changed rule will rate
 * it), a prompt that only moves keeps it, and the text stays in the repository.
 *
 * Read:
 * - a variable, constant, object key or keyword argument whose name contains
 *   system prompt, system message or system instruction(s) (`SYSTEM_PROMPT`,
 *   `systemPrompt`, `system_message`, `system_instruction=`), set to a string
 *   literal: a JS/TS template literal, a Python triple-quoted or parenthesised
 *   run of strings (also inside `dedent(…)` or `cleandoc(…)`), a Go raw string,
 *   a Java text block;
 * - a literal passed inline as `system:` / `system=`, as a `("system", "…")`
 *   pair or as `instructions=` of an agent or Responses call (prose only: three
 *   words or more, so `z.enum(["system", "organization"])` is not a prompt),
 *   or as the content of a `role: "system"` message or to `SystemMessage(…)`;
 * - in YAML, JSON and TOML, a system-prompt key (also a YAML block scalar) and
 *   a `role: system` message's `content`;
 * - in Terraform, a Bedrock agent's `instruction` and any system-prompt key
 *   (also a heredoc);
 * - prompt files: anything under a `prompts/` or `prompt/` directory with a
 *   text or template extension, and `*.prompt`, `*.prompty`, `*.prompt.yml`
 *   and the like. A file whose name says system is `system-prompt`; any
 *   other is `prompt-template`. Its hash covers the whole file.
 *
 * A prompt passed by name (`system: SYSTEM_PROMPT`) is reported where the name
 * is set, not where it is used. Comments are not read (./comments.ts).
 */
import { createHash } from "node:crypto";
import { redact } from "../redact";
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeView } from "./comments";
import { base, hit, isCode, isConfig } from "./util";

/** At most this many characters of a prompt's first line are kept (and never more than half the prompt). */
export const PROMPT_EXCERPT_MAX = 40;

/** The evidence of a prompt finding: hash, length and a short redacted excerpt, never the prompt. */
export function promptEvidence(content: string, name?: string): string {
  const sha = createHash("sha256").update(content).digest("hex").slice(0, 16);
  // The first line with words: not empty, and not only a Python or shell line continuation (`"""\`).
  const first = redact(content.split(/\r?\n/).map((l) => l.trim()).find((l) => l && l !== "\\") ?? "");
  const n = Math.max(0, Math.min(PROMPT_EXCERPT_MAX, Math.floor(content.trim().length / 2), first.length));
  const excerpt = first.slice(0, n).trimEnd();
  return `prompt sha256:${sha} (${content.length} chars)${name ? ` ${name}` : ""}: "${excerpt}…"`;
}

/** A name that says it holds a system prompt; not one that names where it is or what it is called (`SYSTEM_PROMPT_PATH`, `system_prompt_id`, `SYSTEM_MESSAGE_KEY`). */
const SYSTEM_NAME = /system_?(?:prompt|message|instructions?)/i;
/** The name's last segment, after `_`, `-` or `.` or as a capitalised camelCase word, is one of these. */
const NOT_PROMPT_SEGMENT = /(?:^|[_.-])(?:path|file|filename|dir|id|key|name|env|var|ref|url|uri|version|type)s?$/i;
const NOT_PROMPT_CAMEL = /(?<=[a-z0-9])(?:Path|File|Filename|Dir|Id|ID|Key|Name|Env|Var|Ref|Url|URL|Uri|URI|Version|Type)s?$/;
const isSystemName = (name: string) => {
  const m = SYSTEM_NAME.exec(name);
  if (m === null) return false;
  const rest = name.slice(m.index + m[0].length);
  return !NOT_PROMPT_SEGMENT.test(rest) && !NOT_PROMPT_CAMEL.test(name);
};
/** Three words or more: an inline literal under a generic key must read as prose. */
const PROSE = /\S+\s+\S+\s+\S+/;

/** At most this many lines, and characters, are read for one literal or block. */
const MAX_LITERAL_LINES = 200;
const MAX_LITERAL_CHARS = 100_000;
/**
 * At most this many characters are read for literals in one file (twice the
 * scanner's 1 MB per-file cap). A hostile file of unclosed literals would
 * otherwise make every read run to its line cap; once the budget is spent the
 * rest of the file's literals are not read.
 */
export const PROMPT_READ_BUDGET = 2_000_000;
type Budget = { left: number };

type Literal = { content: string; endLine: number; endCol: number };

/**
 * Reads one string literal starting at (line, col) of `lines` (the original
 * lines, so string contents are intact): an optional Python prefix, then
 * `"""`, `'''`, `"`, `'` or a backtick. Returns its body and where it ends,
 * or null when no literal starts there or it does not close within
 * MAX_LITERAL_LINES. Escapes skip one character (except in a Go or JS raw
 * backtick string, where only a backtick ends it).
 */
function readLiteral(lines: string[], line: number, col: number, lang: Lang, budget: Budget): Literal | null {
  if (budget.left <= 0) return null;
  let c = col;
  const text = lines[line] ?? "";
  if (lang === "py") {
    const pre = /^[rRbBuUfF]{1,2}(?=["'])/.exec(text.slice(c));
    if (pre) c += pre[0].length;
  }
  const rest = text.slice(c);
  const triple = (lang === "py" || lang === "jvm") && /^("""|''')/.exec(rest);
  const quote = triple ? triple[1] : rest[0];
  if (!quote || !(quote === '"' || quote === "'" || quote === "`" || triple)) return null;
  if (quote === "`" && lang !== "js" && lang !== "go") return null;
  const multiline = Boolean(triple) || quote === "`";
  const raw = quote === "`" && lang === "go";
  let body = "";
  let i = line;
  let j = c + quote.length;
  while (i < lines.length && i - line < MAX_LITERAL_LINES) {
    const l = lines[i];
    budget.left -= l.length - j + 1;
    if (budget.left < 0 || body.length > MAX_LITERAL_CHARS) return null;
    while (j < l.length) {
      if (!raw && l[j] === "\\") {
        body += l.slice(j, j + 2);
        j += 2;
        continue;
      }
      if (l.startsWith(quote, j)) return { content: body, endLine: i, endCol: j + quote.length };
      body += l[j];
      j++;
    }
    if (!multiline) return null;
    body += "\n";
    i++;
    j = 0;
  }
  return null;
}

type Lang = "js" | "py" | "go" | "jvm" | "other";
const langOf = (path: string): Lang => (/\.[cm]?[jt]sx?$/i.test(path) ? "js" : /\.pyi?$/i.test(path) ? "py" : /\.go$/i.test(path) ? "go" : /\.(?:java|kt|kts|scala)$/i.test(path) ? "jvm" : "other");

/** Wrappers a prompt literal may sit in: dedent / cleandoc / a parenthesised group. */
const WRAPPER = /^(?:(?:textwrap\.)?dedent|inspect\.cleandoc|cleandoc|String\.raw|outdent|trim)?\s*\(?\s*/;
const TAGGED = /^(?:dedent|outdent|String\.raw|stripIndent)(?=`)/;

/**
 * The string value starting at (line, col): one or more literals joined by
 * white space, newlines or `+`, optionally in a wrapper call or parentheses.
 * Null when the value is not a literal (a name, a call, a number).
 */
function readValue(lines: string[], line: number, col: number, lang: Lang, budget: Budget): { content: string; endLine: number } | null {
  let i = line;
  let j = col;
  const skipSpace = (allowNewline: boolean) => {
    for (let n = 0; n < 10 && i < lines.length; n++) {
      const l = lines[i];
      while (j < l.length && /\s/.test(l[j])) j++;
      if (j < l.length || !allowNewline) return;
      i++;
      j = 0;
    }
  };
  skipSpace(false);
  const tail = (lines[i] ?? "").slice(j);
  const tagged = TAGGED.exec(tail);
  if (tagged) j += tagged[0].length;
  else {
    const w = WRAPPER.exec(tail);
    if (w && w[0].includes("(")) {
      j += w[0].length;
      skipSpace(true);
    }
  }
  let content = "";
  let found = false;
  let endLine = line;
  for (let n = 0; n < 50; n++) {
    const lit = readLiteral(lines, i, j, lang, budget);
    if (!lit) break;
    content += lit.content;
    found = true;
    endLine = lit.endLine;
    i = lit.endLine;
    j = lit.endCol;
    skipSpace(true);
    const l = lines[i] ?? "";
    if (l[j] === "+") {
      j++;
      skipSpace(true);
    }
  }
  return found && content.trim() ? { content, endLine } : null;
}

/**
 * An assignment, keyword argument or object key with a name: `NAME =`,
 * `NAME :=`, `NAME: Type =`, `NAME:` / `"NAME":`. It starts only where an
 * identifier starts, so a 4000-character identifier is tried once, not from
 * each of its characters (linear, not quadratic, on a hostile line).
 */
const ASSIGN = /(?<![\w$])(["']?)([A-Za-z_$][\w$]*)\1[ \t]*(?::[ \t]*[A-Za-z_][\w.[\]<>|, ]{0,60}?[ \t]*(?==(?![=>])))?(:=|=(?![=>])|:(?![:=]))[ \t]*/g;
/** Generic keys whose literal value is a system prompt when it reads as prose. */
const INLINE_KEY = /(?:^|[^\w$.])["']?system["']?[ \t]*(?::(?![:=])|=(?![=>]))[ \t]*/g;
const ROLE_SYSTEM = /["']?role["']?\s*[:=]\s*["']system["']/;
const CONTENT_KEY = /["']?content["']?\s*[:=]\s*/g;
const SYSTEM_CALL = /\b(?:SystemMessage|SystemMessagePromptTemplate\.from_template|SystemMessagePromptTemplate)\s*\(\s*(?:\{\s*)?(?:content\s*[:=]\s*|template\s*=\s*)?/g;
const SYSTEM_PAIR = /[([]\s*["']system["']\s*,\s*/g;
const INSTRUCTIONS = /\binstructions\s*[:=](?![=>])\s*/g;
const AGENT_CALL = /\b(?:Agent|RealtimeAgent|responses\.create|assistants\.create|assistants\.update)\s*\(/;

/** System prompts in code files. */
function codePrompts(file: ScanFile): DetectorHit[] {
  const { code } = codeView(file);
  const lines = file.lines;
  const lang = langOf(file.path);
  const budget: Budget = { left: PROMPT_READ_BUDGET };
  const out: DetectorHit[] = [];
  const at = new Set<number>();
  const report = (line: number, content: string, endLine: number, name?: string) => {
    if (at.has(line)) return;
    at.add(line);
    out.push(hit(file, { category: "prompt", subject: "system-prompt", line: line + 1, evidence: promptEvidence(content, name), promptLines: [line + 1, endLine + 1] }));
  };
  code.forEach((cl, i) => {
    if (!/system|instructions/i.test(cl)) return;
    for (const m of cl.matchAll(ASSIGN)) {
      if (!isSystemName(m[2])) continue;
      const v = readValue(lines, i, (m.index ?? 0) + m[0].length, lang, budget);
      if (v) report(i, v.content, v.endLine, m[2]);
    }
    const inline = (re: RegExp, prose: boolean) => {
      for (const m of cl.matchAll(re)) {
        const v = readValue(lines, i, (m.index ?? 0) + m[0].length, lang, budget);
        if (v && (!prose || PROSE.test(v.content))) report(i, v.content, v.endLine);
      }
    };
    inline(INLINE_KEY, true);
    inline(SYSTEM_CALL, false);
    inline(SYSTEM_PAIR, true); // ("system", "…") is also an enum or a tuple of role names: prose only
    if (AGENT_CALL.test([code[i - 2] ?? "", code[i - 1] ?? "", cl].join(" "))) inline(INSTRUCTIONS, true);
    if (ROLE_SYSTEM.test(cl)) {
      // The message's content: on this line after the role, or on one of the next three lines.
      for (let k = i; k < Math.min(code.length, i + 4); k++) {
        const from = k === i ? cl.search(ROLE_SYSTEM) : 0;
        const m = [...code[k].slice(from).matchAll(CONTENT_KEY)][0];
        if (!m) continue;
        const v = readValue(lines, k, from + (m.index ?? 0) + m[0].length, lang, budget);
        if (v) report(k, v.content, v.endLine);
        break;
      }
    }
  });
  return out;
}

/** A YAML block scalar (`key: |` / `key: >-`) starting after line `i`: the lines indented deeper than the key, and the last of them. */
function yamlBlock(lines: string[], i: number, budget: Budget): { content: string; endLine: number } {
  const indent = /^\s*/.exec(lines[i])![0].length;
  const body: string[] = [];
  let endLine = i;
  for (let k = i + 1; k < lines.length && k - i <= MAX_LITERAL_LINES; k++) {
    const l = lines[k];
    budget.left -= l.length + 1;
    if (budget.left < 0) return { content: "", endLine: i };
    if (l.trim() && /^\s*/.exec(l)![0].length <= indent) break;
    body.push(l.trim());
    endLine = k;
  }
  return { content: body.join("\n").trim(), endLine };
}

const CONFIG_KEY = /^\s*(?:-\s+)?["']?([A-Za-z_][\w.-]*)["']?\s*[:=]\s*(.*)$/;

/** The value of a configuration key: a block scalar, a quoted string or a bare scalar, and the line it ends on. */
function configValue(lines: string[], i: number, valueText: string, col: number, budget: Budget): { content: string; endLine: number } | null {
  const v = valueText.trim().replace(/,$/, "");
  if (/^[|>][+-]?\d*\s*(?:#.*)?$/.test(v)) {
    const block = yamlBlock(lines, i, budget);
    return block.content ? block : null;
  }
  if (/^["'`]/.test(v)) return readValue(lines, i, col, "other", budget);
  if (!v || /^[[{&*!]/.test(v)) return null;
  return { content: v, endLine: i };
}

/** System prompts in YAML, JSON and TOML. */
function configPrompts(file: ScanFile): DetectorHit[] {
  const code = codeView(file).code;
  const lines = file.lines;
  const budget: Budget = { left: PROMPT_READ_BUDGET };
  const out: DetectorHit[] = [];
  const at = new Set<number>();
  const report = (line: number, content: string, endLine: number, name?: string) => {
    if (at.has(line) || !content.trim()) return;
    at.add(line);
    out.push(hit(file, { category: "prompt", subject: "system-prompt", line: line + 1, evidence: promptEvidence(content, name), promptLines: [line + 1, endLine + 1] }));
  };
  code.forEach((cl, i) => {
    const m = CONFIG_KEY.exec(cl);
    if (!m) return;
    const col = cl.length - m[2].length;
    if (isSystemName(m[1])) {
      const v = configValue(lines, i, lines[i].slice(col), col, budget);
      if (v) report(i, v.content, v.endLine, m[1]);
    } else if (m[1] === "role" && /^["']?system["']?\s*,?\s*$/.test(m[2].trim())) {
      for (let k = i + 1; k < Math.min(code.length, i + 4); k++) {
        const c = CONFIG_KEY.exec(code[k]);
        if (!c || c[1] !== "content") continue;
        const ccol = code[k].length - c[2].length;
        const v = configValue(lines, k, lines[k].slice(ccol), ccol, budget);
        if (v) report(k, v.content, v.endLine);
        break;
      }
    }
  });
  return out;
}

/** System prompts in Terraform: a Bedrock agent's `instruction` and any system-prompt key, quoted or as a heredoc. */
function terraformPrompts(file: ScanFile): DetectorHit[] {
  const code = codeView(file).code;
  const lines = file.lines;
  const budget: Budget = { left: PROMPT_READ_BUDGET };
  const out: DetectorHit[] = [];
  let resource = "";
  code.forEach((cl, i) => {
    const r = /^\s*resource\s+"([A-Za-z0-9_]+)"/.exec(cl);
    if (r) resource = r[1];
    else if (/^}/.test(cl)) resource = "";
    const m = /^\s*([A-Za-z_][\w-]*)\s*=\s*/.exec(cl);
    if (!m) return;
    const isPrompt = isSystemName(m[1]) || (m[1] === "instruction" && /^aws_bedrockagent_agent/.test(resource));
    if (!isPrompt) return;
    let content: string | null = null;
    let endLine = i;
    const here = /^<<-?\s*([A-Z_][A-Z0-9_]*)\s*$/.exec(lines[i].slice(m[0].length).trim());
    if (here) {
      const body: string[] = [];
      for (let k = i + 1; k < lines.length && k - i <= MAX_LITERAL_LINES; k++) {
        budget.left -= lines[k].length + 1;
        if (budget.left < 0) break;
        if (lines[k].trim() === here[1]) {
          content = body.join("\n");
          endLine = k;
          break;
        }
        body.push(lines[k]);
      }
    } else {
      const v = readValue(lines, i, m[0].length, "other", budget);
      if (v) ({ content, endLine } = v);
    }
    if (content && content.trim()) out.push(hit(file, { category: "prompt", subject: "system-prompt", line: i + 1, evidence: promptEvidence(content, m[1]), promptLines: [i + 1, endLine + 1] }));
  });
  return out;
}

const PROMPT_DIR = /(?:^|\/)prompts?\/(?:[^/]+\/)*[^/]+\.(?:txt|md|mdx|markdown|j2|jinja|jinja2|tmpl|tpl|hbs|mustache|liquid|prompt|xml)$/i;
const PROMPT_EXT = /\.(?:prompt|prompty)$|\.prompt\.(?:ya?ml|md|txt|json|j2|jinja2?)$/i;
const NOT_PROMPT = /^(?:readme|changelog|license|licence|contributing)(?:\.|$)/i;
export const isPromptFile = (p: string) => (PROMPT_DIR.test(p) || PROMPT_EXT.test(base(p))) && !NOT_PROMPT.test(base(p));

/** A prompt file: one finding at its first line, hashing the whole file. */
function promptFile(file: ScanFile): DetectorHit[] {
  if (!file.text.trim()) return [];
  const subject = /system/i.test(base(file.path)) ? "system-prompt" : "prompt-template";
  return [hit(file, { category: "prompt", subject, line: 1, evidence: promptEvidence(file.text), promptLines: [1, Math.max(1, file.lines.length)] })];
}

const isIac = (p: string) => /\.(?:tf|hcl)$/i.test(p);

export const promptDetectors: Detector[] = [
  {
    id: "prompt.system",
    version: "1",
    categories: ["prompt"],
    matches: (p) => !isPromptFile(p) && (isCode(p) || isConfig(p) || isIac(p)),
    detect: (file) => (isIac(file.path) ? terraformPrompts(file) : isCode(file.path) ? codePrompts(file) : configPrompts(file)),
  },
  { id: "prompt.file", version: "1", categories: ["prompt"], matches: isPromptFile, detect: promptFile },
];
