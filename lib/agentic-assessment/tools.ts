/**
 * The agentic assessment's tools (M10, §6.3 "Inspect"). Read-only: they list
 * and read files of the scanned repository, search it for literal text, and
 * look up the scan's findings, the corpus and the signal map. None executes
 * anything, writes anything or reaches the network.
 *
 * The repository is hostile input:
 * - every path goes through the scanner's checkPath (no `..`, no symlink on
 *   any segment, real path inside the root, never a secret or credential
 *   file, never a dependency or build directory); binary and oversized files
 *   are refused;
 * - every line is redacted with the scanner's redactor and stripped of
 *   control characters before it leaves this module;
 * - search is for literal text and globs are matched segment by segment,
 *   never a model-written regular expression (no catastrophic backtracking);
 * - every result is wrapped in a block whose tag carries the run's random
 *   nonce, and the nonce is removed from the content first, so a file cannot
 *   close the block; the system prompt says the content is data.
 *
 * The toolbox also records what the run retrieved (corpus chunks, signal-map
 * entries), which the verification pass uses: a provision may be cited only
 * if the run read it.
 */
import fs from "node:fs/promises";
import { CORPORA } from "@/lib/corpus";
import type { CorpusFile } from "@/lib/corpus/schema";
import { checkPath, isSecretFile, walkFs } from "@/lib/repo-scan/walk";
import { redact } from "@/lib/repo-scan/redact";
import { detectFileAndPrompts, MAX_LINE_CHARS, type PromptLines } from "@/lib/repo-scan/scan";
import { DEFAULT_LIMITS } from "@/lib/repo-scan/types";
import { seedBasis, SIGNAL_MAP, signalMatches } from "@/lib/signal-map";
import type { SignalMapEntry, SignalMapFile } from "@/lib/signal-map/schema";
import type { AppliesIf } from "@/lib/tide/schema";

/** The finding fields the tools show (no review note, no reviewer). */
export type ToolFinding = { id: number; detectorId: string; category: string; subject: string; filePath: string; lineStart: number; lineEnd: number; evidence: string; basis: string; confidence: string; status: string };

export const TOOL_LIMITS = {
  spanLines: 200,
  lineChars: 1_000,
  listFiles: 500,
  searchMatches: 100,
  searchFileBytes: DEFAULT_LIMITS.maxFileBytes,
  searchTotalBytes: 30_000_000,
  maxFiles: DEFAULT_LIMITS.maxFiles,
  findingsPage: 100,
  corpusResults: 10,
  resultChars: 60_000,
} as const;

/** The longest glob the tools accept. */
export const MAX_GLOB_CHARS = 200;

// ---------------------------------------------------------------- tool definitions (sent to the model)

type JsonSchema = Record<string, unknown>;
export type ToolDefinition = { name: string; description: string; strict: true; input_schema: JsonSchema };

const obj = (properties: Record<string, JsonSchema>): JsonSchema => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const s = (description: string) => ({ type: "string", description });
const i = (description: string) => ({ type: "integer", description });

/** The read-only tools, in a fixed order (the request prefix is cached). `submit_assessment` is added by the loop. */
export const READ_TOOLS: ToolDefinition[] = [
  {
    name: "list_findings",
    description: "List the scanner's findings for this scan, except those a reviewer rejected (id, detector, category, subject, file, lines, redacted evidence, basis, confidence, review status). Filter by category and by path prefix (empty string for any). Paged.",
    strict: true,
    input_schema: obj({ category: s("A finding category, or empty for any."), path_prefix: s("A root-relative path prefix, or empty for any."), offset: i("Skip this many matches.") }),
  },
  {
    name: "list_files",
    description: `List the repository's readable files (root-relative paths, sorted), filtered by a glob such as "src/**/*.ts" (empty for all). Secret, credential, dependency and build files are never listed. At most ${TOOL_LIMITS.listFiles} per call; use offset to page.`,
    strict: true,
    input_schema: obj({ glob: s(`A glob of at most ${MAX_GLOB_CHARS} characters: * within a path segment, a whole ** segment for any number of segments, ? one character. Empty for all.`), offset: i("Skip this many paths.") }),
  },
  {
    name: "read_span",
    description: `Read lines start_line to end_line (inclusive, 1-based, at most ${TOOL_LIMITS.spanLines}) of one file. Each line comes back as "<number>| <text>", redacted (secrets replaced by [REDACTED]). Quote evidence exactly as it appears here.`,
    strict: true,
    input_schema: obj({ path: s("Root-relative path."), start_line: i("First line, 1-based."), end_line: i("Last line, inclusive.") }),
  },
  {
    name: "search_files",
    description: `Search the repository's readable files for literal text (not a regular expression), optionally only in files matching a glob. Returns up to ${TOOL_LIMITS.searchMatches} matches as "<path>:<line>: <redacted line>". Use it to find callers, callees, gates and logging around a finding.`,
    strict: true,
    input_schema: obj({ text: s("Literal text, at least 3 characters."), glob: s("A glob, or empty for all files."), case_sensitive: { type: "boolean" } }),
  },
  {
    name: "get_signal_entry",
    description: "Read one entry of the lab's obligation-to-signal map: the obligation in words, the corpus provisions it rests on, provisions not in the corpus yet (never citable), its condition and the applies_if values it allows, its signals, and the ids of this scan's findings that match them.",
    strict: true,
    input_schema: obj({ entry_id: s("A signal-map entry id, for example aia-12-logging.") }),
  },
  {
    name: "get_chunk",
    description: "Read one provision chunk of the lab's corpus verbatim, with its heading and the Library's status. Only chunks read with this tool may be cited, and a provision_quote must be copied from this text.",
    strict: true,
    input_schema: obj({ chunk_id: s("A chunk id, for example eu-ai-act-2024-1689#Art. 12(1).") }),
  },
  {
    name: "search_corpus",
    description: `Rank the lab's corpus chunks for a query (BM25 over headings and text). Returns up to ${TOOL_LIMITS.corpusResults} chunk ids with headings and the start of their text; read one with get_chunk before citing it.`,
    strict: true,
    input_schema: obj({ query: s("Words to look for.") }),
  },
];

// ---------------------------------------------------------------- helpers

/**
 * One path segment against one glob segment: `*` any run of characters, `?`
 * one character, everything else literal. The classic two-pointer wildcard
 * match, which backtracks only to the last `*` seen, so it runs in
 * O(segment × pattern) time whatever the pattern; never a RegExp.
 */
function segmentMatches(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    if (p < pattern.length && (pattern[p] === "?" || pattern[p] === text[t])) {
      p++;
      t++;
    } else if (p < pattern.length && pattern[p] === "*") {
      star = p++;
      mark = t;
    } else if (star >= 0) {
      p = star + 1;
      t = ++mark;
    } else return false;
  }
  while (p < pattern.length && pattern[p] === "*") p++;
  return p === pattern.length;
}

/**
 * Whether a root-relative POSIX path matches a glob: segments split on `/`,
 * a whole `**` segment matching any number of segments (none included), `*`
 * and `?` within a segment. The glob is written by the model, which may be
 * steered by the repository, so it is never compiled into a regular
 * expression (catastrophic backtracking): segments are matched by
 * segmentMatches and `**` by a table over (glob segment, path segment),
 * polynomial in the sizes. A glob longer than MAX_GLOB_CHARS matches nothing.
 */
export function globMatches(glob: string, filePath: string): boolean {
  if (glob.length > MAX_GLOB_CHARS) return false;
  // Collapse repeated ** segments: they mean the same as one.
  const g = glob.split("/").filter((x, k, a) => !(x === "**" && a[k - 1] === "**"));
  const f = filePath.split("/");
  // ok[i][j]: glob segments i.. match path segments j..
  const ok: boolean[][] = Array.from({ length: g.length + 1 }, () => new Array<boolean>(f.length + 1).fill(false));
  ok[g.length][f.length] = true;
  for (let i = g.length - 1; i >= 0; i--)
    for (let j = f.length; j >= 0; j--)
      ok[i][j] = g[i] === "**" ? ok[i + 1][j] || (j < f.length && ok[i][j + 1]) : j < f.length && segmentMatches(g[i], f[j]) && ok[i + 1][j + 1];
  return ok[0][0];
}

/** One line as the tools show it and as quotes are checked: redacted, control characters removed, cut to TOOL_LIMITS.lineChars. */
export function viewLine(line: string): string {
  const clean = redact(line).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\t/g, "  ");
  return clean.length > TOOL_LIMITS.lineChars ? `${clean.slice(0, TOOL_LIMITS.lineChars)}…` : clean;
}

const isBinary = (buf: Buffer) => buf.subarray(0, 8192).includes(0);

export type FileView = { lines: string[]; prompt: PromptLines };
export type FileRead = { ok: true; view: FileView } | { ok: false; reason: string };

/** Whether line `n` (1-based) is prompt text, as the scanner's prompt detectors read it. */
export const isPromptLine = (prompt: PromptLines, n: number) => Boolean(prompt && n >= 1 && n < prompt.length && prompt[n] - prompt[n - 1] > 0);

const tokenise = (t: string) => t.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** The conditions a map entry allows a provision to be stated under, plus unknown_needs_facts (the same mapping as the grounded reviewer, lib/tide/grounding.ts). */
export function entryAppliesIf(e: SignalMapEntry): AppliesIf[] {
  const c = e.appliesIf;
  const roles = c.roles.map((r) => r as AppliesIf);
  const base: AppliesIf[] = c.tier === "high-risk" ? ["high_risk", ...roles] : c.tier === "gpai-model" ? ["gpai_provider", ...roles] : c.tier === "any-ai-system" ? ["always", ...roles] : [];
  return [...new Set<AppliesIf>([...base, "unknown_needs_facts"])];
}

// ---------------------------------------------------------------- the toolbox

export type ToolResult = { text: string; error: boolean };

export class Toolbox {
  readonly root: string;
  readonly nonce: string;
  readonly findings: ToolFinding[];
  readonly map: SignalMapFile;
  readonly corpora: readonly CorpusFile[];
  /** Chunks returned by get_chunk: the only ones a citation may name. */
  readonly retrievedChunks = new Set<string>();
  readonly retrievedEntries = new Set<string>();
  private files: string[] | null = null;
  private secrets: string[] = [];
  private views = new Map<string, FileRead>();
  private chunkIndex: { id: string; heading: string; text: string; terms: Map<string, number>; length: number }[] | null = null;

  constructor(opts: { root: string; nonce: string; findings: ToolFinding[]; map?: SignalMapFile; corpora?: readonly CorpusFile[] }) {
    if (!/^[0-9a-f]{16,64}$/.test(opts.nonce)) throw new Error("The data-block nonce must be random hex.");
    this.root = opts.root;
    this.nonce = opts.nonce;
    this.findings = opts.findings;
    this.map = opts.map ?? SIGNAL_MAP;
    this.corpora = opts.corpora ?? CORPORA;
  }

  /** A value (the API key) removed from every later result wherever it appears, on top of the redactor's shapes. */
  addSecret(value: string): void {
    if (value.length >= 8) this.secrets.push(value);
  }

  /** A tool result as the model receives it: inside a nonce-tagged block, the nonce and any added secret removed from the content, capped in length. */
  wrap(tool: string, body: string, opts: { untrusted: boolean }): string {
    let text = body.split(this.nonce).join("[nonce removed]");
    for (const sec of this.secrets) text = text.split(sec).join("[REDACTED]");
    if (text.length > TOOL_LIMITS.resultChars) text = `${text.slice(0, TOOL_LIMITS.resultChars)}\n[result cut at ${TOOL_LIMITS.resultChars} characters]`;
    const tag = `${opts.untrusted ? "repo_data" : "lab_data"}_${this.nonce}`;
    return `<${tag} tool="${tool}">\n${text}\n</${tag}>`;
  }

  /** The repository's readable files: walked once, symlinks and excluded directories skipped, secret files left out. */
  async listFiles(): Promise<string[]> {
    if (!this.files) {
      const w = await walkFs(this.root, { maxFiles: TOOL_LIMITS.maxFiles });
      this.files = w.paths.filter((p) => !isSecretFile(p));
    }
    return this.files;
  }

  /** A file as the tools show it (redacted lines and prompt lines), or why it cannot be read. Cached for the run. */
  async readView(rel: string): Promise<FileRead> {
    const key = rel.replace(/^\.\//, "");
    const cached = this.views.get(key);
    if (cached) return cached;
    let out: FileRead;
    const ok = await checkPath(this.root, key);
    if (!ok.ok) out = { ok: false, reason: ok.reason };
    else if (ok.size > DEFAULT_LIMITS.maxFileBytes) out = { ok: false, reason: "too_large" };
    else {
      try {
        const buf = await fs.readFile(ok.abs);
        if (isBinary(buf)) out = { ok: false, reason: "binary" };
        else {
          const text = buf.toString("utf8");
          const raw = text.split(/\r?\n/).map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS) : l));
          let prompt: PromptLines = null;
          try {
            prompt = detectFileAndPrompts(key, text).prompt;
          } catch {
            prompt = null;
          }
          out = { ok: true, view: { lines: raw.map(viewLine), prompt } };
        }
      } catch {
        out = { ok: false, reason: "unreadable" };
      }
    }
    this.views.set(key, out);
    return out;
  }

  async run(name: string, input: unknown): Promise<ToolResult> {
    const a = (input ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "");
    const int = (k: string) => (Number.isInteger(a[k]) ? (a[k] as number) : 0);
    try {
      switch (name) {
        case "list_findings":
          return this.ok(name, this.listFindings(str("category"), str("path_prefix"), int("offset")), true);
        case "list_files":
          return this.ok(name, await this.listFilesText(str("glob"), int("offset")), true);
        case "read_span":
          return await this.readSpan(str("path"), int("start_line"), int("end_line"));
        case "search_files":
          return await this.searchFiles(str("text"), str("glob"), a.case_sensitive === true);
        case "get_signal_entry":
          return this.signalEntry(str("entry_id"));
        case "get_chunk":
          return this.getChunk(str("chunk_id"));
        case "search_corpus":
          return this.ok(name, this.searchCorpus(str("query")), false);
        default:
          return { text: `Unknown tool "${name.slice(0, 60)}". Use one of: ${READ_TOOLS.map((t) => t.name).join(", ")}, submit_assessment.`, error: true };
      }
    } catch (e) {
      return { text: `The tool failed: ${redact(e instanceof Error ? e.message : String(e)).slice(0, 300)}`, error: true };
    }
  }

  private ok(name: string, body: string, untrusted: boolean): ToolResult {
    return { text: this.wrap(name, body, { untrusted }), error: false };
  }

  private fail(text: string): ToolResult {
    return { text, error: true };
  }

  private listFindings(category: string, prefix: string, offset: number): string {
    // Rejected findings are left out, as in the seed plan and the verify pass.
    const matched = this.findings.filter((f) => f.status !== "rejected" && (!category || f.category === category) && (!prefix || f.filePath.startsWith(prefix)));
    const page = matched.slice(Math.max(0, offset), Math.max(0, offset) + TOOL_LIMITS.findingsPage);
    const rows = page.map((f) => ({ id: f.id, detector: f.detectorId, category: f.category, subject: viewLine(f.subject), path: f.filePath, lines: f.lineEnd > f.lineStart ? `${f.lineStart}-${f.lineEnd}` : String(f.lineStart), evidence: viewLine(f.evidence), basis: f.basis, confidence: f.confidence, review: f.status }));
    return `${matched.length} finding(s) match; showing ${page.length} from offset ${Math.max(0, offset)}.\n${JSON.stringify(rows, null, 1)}`;
  }

  private async listFilesText(glob: string, offset: number): Promise<string> {
    const all = await this.listFiles();
    const matched = glob ? all.filter((p) => globMatches(glob, p)) : all;
    const page = matched.slice(Math.max(0, offset), Math.max(0, offset) + TOOL_LIMITS.listFiles);
    return `${matched.length} file(s) match; showing ${page.length} from offset ${Math.max(0, offset)}.\n${page.map(viewLine).join("\n")}`;
  }

  private async readSpan(rel: string, start: number, end: number): Promise<ToolResult> {
    if (!rel) return this.fail("read_span needs a path.");
    if (start < 1 || end < start) return this.fail("read_span needs 1 <= start_line <= end_line.");
    const last = Math.min(end, start + TOOL_LIMITS.spanLines - 1);
    const r = await this.readView(rel);
    if (!r.ok) return this.fail(`Cannot read ${viewLine(rel).slice(0, 200)}: ${r.reason.replace(/_/g, " ")}. The tools never read secret, credential, dependency, build, binary or symlinked files.`);
    const lines = r.view.lines;
    if (start > lines.length) return this.fail(`${viewLine(rel)} has ${lines.length} line(s).`);
    const shown = lines.slice(start - 1, last).map((l, k) => `${start + k}| ${l}`);
    const note = last < end ? `\n[cut at ${TOOL_LIMITS.spanLines} lines; ask for the next span]` : "";
    return this.ok("read_span", `${rel} lines ${start}-${Math.min(last, lines.length)} of ${lines.length}\n${shown.join("\n")}${note}`, true);
  }

  private async searchFiles(text: string, glob: string, caseSensitive: boolean): Promise<ToolResult> {
    if (text.trim().length < 3) return this.fail("search_files needs at least 3 characters of literal text.");
    const needle = caseSensitive ? text : text.toLowerCase();
    const files = (await this.listFiles()).filter((p) => !glob || globMatches(glob, p));
    const hits: string[] = [];
    let bytes = 0;
    let stopped = "";
    for (const p of files) {
      if (hits.length >= TOOL_LIMITS.searchMatches) {
        stopped = `stopped at ${TOOL_LIMITS.searchMatches} matches`;
        break;
      }
      if (bytes > TOOL_LIMITS.searchTotalBytes) {
        stopped = "stopped at the search's byte limit";
        break;
      }
      const r = await this.readView(p);
      if (!r.ok) continue;
      for (let n = 0; n < r.view.lines.length && hits.length < TOOL_LIMITS.searchMatches; n++) {
        const line = r.view.lines[n];
        bytes += line.length + 1;
        if ((caseSensitive ? line : line.toLowerCase()).includes(needle)) hits.push(`${p}:${n + 1}: ${line.length > 240 ? `${line.slice(0, 240)}…` : line}`);
      }
    }
    return this.ok("search_files", `${hits.length} match(es) in ${files.length} file(s) searched${stopped ? ` (${stopped})` : ""}.\n${hits.join("\n")}`, true);
  }

  private signalEntry(id: string): ToolResult {
    const e = this.map.entries.find((x) => x.id === id);
    if (!e) return this.fail(`No signal-map entry "${viewLine(id).slice(0, 80)}". Entries: ${this.map.entries.map((x) => x.id).join(", ")}.`);
    this.retrievedEntries.add(e.id);
    const matching = this.findings.filter((f) => f.status !== "rejected" && e.signals.some((sg) => signalMatches(sg, f))).map((f) => f.id);
    const body = {
      id: e.id,
      title: e.title,
      obligation: e.obligation,
      provisions: e.provisions,
      notYetInCorpus: e.notYetInCorpus.map((n) => ({ ...n, citable: false })),
      condition: e.appliesIf.note,
      tier: e.appliesIf.tier,
      roles: e.appliesIf.roles,
      applies_if_allowed: entryAppliesIf(e),
      signals: e.signals,
      matchingFindingIds: matching,
      draftView: this.map.draftView,
      absenceRule: this.map.absenceRule,
    };
    return this.ok("get_signal_entry", JSON.stringify(body, null, 1), false);
  }

  private getChunk(id: string): ToolResult {
    for (const f of this.corpora) {
      const c = f.chunks.find((x) => x.chunkId === id);
      if (!c) continue;
      this.retrievedChunks.add(c.chunkId);
      const status = seedBasis(f.sourceId, c.reference);
      return this.ok("get_chunk", JSON.stringify({ chunk_id: c.chunkId, instrument: f.instrument, heading: c.heading, library_status: status.status, status_reason: status.reason, text: c.text }, null, 1), false);
    }
    return this.fail(`No corpus chunk "${viewLine(id).slice(0, 120)}". Use search_corpus or the provisions a signal-map entry lists.`);
  }

  private searchCorpus(query: string): string {
    if (!this.chunkIndex)
      this.chunkIndex = this.corpora.flatMap((f) =>
        f.chunks.map((c) => {
          const terms = new Map<string, number>();
          const toks = tokenise(`${c.heading.join(" ")} ${c.text}`);
          for (const t of toks) terms.set(t, (terms.get(t) ?? 0) + 1);
          return { id: c.chunkId, heading: c.heading.join(" › "), text: c.text, terms, length: toks.length };
        }),
      );
    const docs = this.chunkIndex;
    const q = [...new Set(tokenise(query))];
    if (!q.length || !docs.length) return "No query terms.";
    const avg = docs.reduce((n, d) => n + d.length, 0) / docs.length;
    const k1 = 1.2;
    const b = 0.75;
    const scored = docs
      .map((d) => {
        let score = 0;
        for (const t of q) {
          const tf = d.terms.get(t) ?? 0;
          if (!tf) continue;
          const df = docs.filter((x) => x.terms.has(t)).length;
          const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
          score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.length) / avg));
        }
        return { d, score };
      })
      .filter((x) => x.score > 0)
      .sort((x, y) => y.score - x.score || (x.d.id < y.d.id ? -1 : 1))
      .slice(0, TOOL_LIMITS.corpusResults);
    if (!scored.length) return "No chunk matches.";
    return scored.map((x) => `${x.d.id} (score ${x.score.toFixed(2)}) — ${x.d.heading}\n  ${x.d.text.replace(/\s+/g, " ").slice(0, 300)}…`).join("\n");
  }
}
