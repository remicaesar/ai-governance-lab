/**
 * Gate reachability on a tree-sitter call graph (M11a; detection research
 * plan §6.1 item 6, decision D8(a)). It answers one question per tool
 * handler: does every call path from the handler to a side-effecting call
 * pass through an approval gate?
 *
 * 1. Index. Every production code file the scan read in JavaScript,
 *    TypeScript (TSX), Python or Go is parsed with tree-sitter (WebAssembly;
 *    nothing in the repository runs) into definitions, call sites, imports
 *    and tool-dispatch sites (./extract.ts). Files are taken in path order, so
 *    the index is deterministic. A file that does not parse cleanly, a
 *    language with no grammar here, and anything left when the scan's time
 *    cap runs out are not indexed: the count heuristic (EMI-99) stays for
 *    them, and each such file that matters (a tool, gate, gate call or
 *    payment finding in it) gets a `reachability-fallback` finding saying so.
 * 2. Resolve. A call resolves to definitions: an imported name to the file it
 *    is imported from (relative paths and `@/`), a plain name to the same
 *    file (Go: the same directory), `this.`/`self.` to the class, a module or
 *    package namespace to its file, `tool.invoke(...)` to the tool function,
 *    and failing all that to the one definition in the repository with that
 *    name (not to several). A call that resolves nowhere is a library call; if
 *    its callee names a side effect (./sinks.ts) it is a sink.
 * 3. Gate. Gates are the approval gates the scan found (oversight.approval,
 *    production). A gate call dominates a later call in the same function
 *    when the later call is inside the gate call's region: its block, or the
 *    branch it sits in (`if (amount > LIMIT) { if (!await gate()) return; }`
 *    does not dominate a call after the `if`). Calls inside a gate are the
 *    gate's own and are not followed.
 * 4. Walk. From each tool's handlers (the registered callback, the decorated
 *    function, or the branch a dispatch on the tool's name guards), a
 *    breadth-first walk over undominated calls looks for a sink: found, the
 *    tool has an ungated path (`ungated-path:<tool>`); not found but a walk
 *    over all calls reaches one, every path found is gated
 *    (`gated-path:<tool>`). A walk the hop or visit bound cuts short, or one
 *    the time cap stops, gives the tool no verdict. The evidence cites the path hop by hop (callee,
 *    file:line) and, for a gated path, the gate.
 *
 * Inferred, not proof: names decide what a gate and a sink are; dynamic
 * dispatch, dependency injection, callbacks stored and called later, and
 * gates outside the code (a LangGraph interrupt, a workflow tool) are not
 * seen. Short-circuit and early-return logic is read from block structure,
 * not a control-flow graph.
 */
import path from "node:path";
import type { Language, Parser } from "@vscode/tree-sitter-wasm";
import { contextOf } from "../context";
import { approvalGateNames } from "../detectors/oversight";
import { isCode } from "../detectors/util";
import { SNIPPET_MAX, snippet } from "../redact";
import { rawFindingSchema, type RawFinding } from "../types";
import { extract, langOf, type CallRec, type FileIndex, type FnRec, type Lang } from "./extract";
import { sinkKind, type SinkKind } from "./sinks";
import { CALL_GRAPH_LABEL, COUNT_HEURISTIC_LABEL, FALLBACK_SUBJECT, GATED_PATH_PREFIX, GATE_PATH_DETECTOR, UNGATED_PATH_PREFIX } from "./subjects";
import { wasmBytes, type WasmFile } from "./wasm";

export { CALL_GRAPH_LABEL, COUNT_HEURISTIC_LABEL, FALLBACK_SUBJECT, GATED_PATH_PREFIX, GATE_PATH_DETECTOR, UNGATED_PATH_PREFIX } from "./subjects";

/** Bounds on one tool's walk: hops on a path and functions visited. */
export const MAX_PATH_HOPS = 16;
export const MAX_VISITS = 20_000;
/** A walk the hop or visit bound cut short: the tool gets no verdict. */
const CAPPED = "capped";
/** Registration calls whose function argument is the tool's handler. */
const REGISTRARS = new Set(["tool", "registerTool", "addTool"]);
/** Methods that call the function they are called on (LangChain `tool.invoke`, `fn.call`). */
const INVOKERS = new Set(["invoke", "ainvoke", "run", "arun", "call", "apply", "__call__"]);
/** Method names too common to resolve by name alone. */
const COMMON_METHODS = new Set(["get", "set", "has", "add", "run", "call", "apply", "bind", "then", "catch", "map", "filter", "push", "pop", "send", "create", "update", "delete", "remove", "save", "load", "read", "write", "close", "open", "start", "stop", "init", "next", "parse", "format", "log", "info", "warn", "error", "debug", "emit", "on", "off", "invoke", "execute", "handle", "process", "render", "build", "test", "toString", "json", "text"]);

const GRAMMAR: Record<Lang, WasmFile> = {
  javascript: "tree-sitter-javascript.wasm",
  typescript: "tree-sitter-typescript.wasm",
  tsx: "tree-sitter-tsx.wasm",
  python: "tree-sitter-python.wasm",
  go: "tree-sitter-go.wasm",
};

type TreeSitter = typeof import("@vscode/tree-sitter-wasm");
let runtime: Promise<TreeSitter> | null = null;
const languages = new Map<Lang, Promise<Language>>();

/** The tree-sitter runtime, initialised once from the bundled bytes (no file lookup at run time). */
function treeSitter(): Promise<TreeSitter> {
  runtime ??= (async () => {
    const mod = (await import("@vscode/tree-sitter-wasm")) as TreeSitter & { default?: TreeSitter };
    const ts = (mod.default ?? mod) as TreeSitter;
    await ts.Parser.init({ wasmBinary: wasmBytes("tree-sitter.wasm") } as unknown as Parameters<TreeSitter["Parser"]["init"]>[0]);
    return ts;
  })();
  runtime.catch(() => (runtime = null));
  return runtime;
}

function language(ts: TreeSitter, lang: Lang): Promise<Language> {
  let l = languages.get(lang);
  if (!l) {
    l = ts.Language.load(wasmBytes(GRAMMAR[lang]));
    languages.set(lang, l);
    l.catch(() => languages.delete(lang));
  }
  return l;
}

/** A parser for one grammar, ready to use (for tests that time parsing and extraction together). The caller deletes it. */
export async function parserFor(lang: Lang): Promise<Parser> {
  const ts = await treeSitter();
  const p = new ts.Parser();
  p.setLanguage(await language(ts, lang));
  return p;
}

export type GateFileInput = { path: string; text: string };
export type KnownFinding = { detectorId: string; subject: string; filePath: string; lineStart: number };
export type FallbackReason = "unsupported" | "parse-error" | "time-cap" | "unavailable";
export type GatePathResult = {
  findings: RawFinding[];
  /** Production code files considered, and how many were indexed. */
  total: number;
  indexed: number;
  fellBack: Record<FallbackReason, number>;
  timeCapHit: boolean;
  /** Tools the time cap left without a verdict after every file was indexed (the walk stopped). */
  unwalkedTools: number;
  /** One line for the scan's notes. */
  note: string;
};

const FALLBACK_TEXT: Record<FallbackReason, (p: string) => string> = {
  unsupported: (p) => `no call-graph grammar for ${path.posix.extname(p) || p} files`,
  "parse-error": () => "tree-sitter could not parse this file",
  "time-cap": () => "the scan's time cap was reached before the call graph indexed this file",
  unavailable: () => "the call graph could not start",
};

/** Appends to the list under `key` (no copy: files can hold thousands of calls). */
function append<K, V>(m: Map<K, V[]>, key: K, v: V) {
  const xs = m.get(key);
  if (xs) xs.push(v);
  else m.set(key, [v]);
}

/** Findings that make an unindexed file matter for gate reachability: a tool, a gate, a gate call or a payment action in it. */
const relevant = (f: KnownFinding) => f.subject.startsWith("tool:") || f.subject.startsWith("approval-gate:") || f.subject.startsWith("approval-call:") || f.subject === "action:payment";

type Indexed = { path: string; lang: Lang; idx: FileIndex };
type FnRef = number; // a global function id
/** Where a tool's handler starts: a function (fn, local index; -1 for module level) and the region of it that handles the tool. */
type Entry = { file: number; line: number; fn: number; start: number; end: number };
type Edge = { from: FnRef; file: number; call: CallRec | null; fnTarget: FnRef | null; line: number; label: string; targets: FnRef[]; sink: SinkKind | null;
  /** The gate call that dominates this call (every path to it passes the gate), if any. */
  gateBy: { name: string; via: string | null; file: number; line: number } | null;
  /** Gates called before this call in its block: they guard some of the paths to it, maybe not all (sorted). */
  guards: string[];
};

/**
 * Builds the call graph of the given files and reports, for every tool the
 * scan found, whether its paths to side effects are gated. `known` are the
 * scan's other findings (tools, gates, gate calls, payment actions).
 */
export async function buildGatePathFindings(files: GateFileInput[], known: KnownFinding[], opts: { timeUp?: () => boolean } = {}): Promise<GatePathResult> {
  const timeUp = opts.timeUp ?? (() => false);
  const prod = files.filter((f) => isCode(f.path) && contextOf(f.path) === "production").sort((a, b) => a.path.localeCompare(b.path));
  const fellBack: Record<FallbackReason, number> = { unsupported: 0, "parse-error": 0, "time-cap": 0, unavailable: 0 };
  const failed = new Map<string, FallbackReason>();
  const indexed: Indexed[] = [];
  const tools = new Set<string>();
  for (const f of known) if (f.subject.startsWith("tool:") && contextOf(f.filePath) === "production") tools.add(f.subject.slice(5));

  let ts: TreeSitter | null = null;
  let unavailable: string | null = null;
  try {
    if (prod.some((f) => langOf(f.path))) ts = await treeSitter();
  } catch (e) {
    unavailable = (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 200) || "unknown error";
  }
  let timeCapHit = false;
  const parsers = new Map<Lang, Parser>();
  try {
    for (const f of prod) {
      const lang = langOf(f.path);
      if (!lang) {
        failed.set(f.path, "unsupported");
        continue;
      }
      if (!ts) {
        failed.set(f.path, "unavailable");
        continue;
      }
      if (timeCapHit || timeUp()) {
        timeCapHit = true;
        failed.set(f.path, "time-cap");
        continue;
      }
      let parser = parsers.get(lang);
      if (!parser) {
        parser = new ts.Parser();
        parser.setLanguage(await language(ts, lang));
        parsers.set(lang, parser);
      }
      const tree = parser.parse(f.text, null, { progressCallback: () => timeUp() });
      if (!tree) {
        parser.reset();
        timeCapHit = true;
        failed.set(f.path, "time-cap");
        continue;
      }
      try {
        if (tree.rootNode.hasError) failed.set(f.path, "parse-error");
        else indexed.push({ path: f.path, lang, idx: extract(tree.rootNode, lang, tools) });
      } catch {
        failed.set(f.path, "parse-error"); // odd input never fails the scan, as with the detectors
      } finally {
        tree.delete();
      }
    }
  } finally {
    for (const p of parsers.values()) p.delete();
  }
  for (const r of failed.values()) fellBack[r]++;

  const out: RawFinding[] = [];
  // Fallback markers: one per unindexed production code file holding a finding that matters here, at the first such line.
  const firstLine = new Map<string, number>();
  for (const f of known) if (failed.has(f.filePath) && relevant(f)) firstLine.set(f.filePath, Math.min(firstLine.get(f.filePath) ?? Infinity, f.lineStart));
  for (const [file, line] of [...firstLine].sort((a, b) => a[0].localeCompare(b[0]))) {
    const reason = failed.get(file)!;
    if (reason === "unavailable") continue;
    push(out, { subject: FALLBACK_SUBJECT, file, line, confidence: "low", evidence: `${COUNT_HEURISTIC_LABEL} ${FALLBACK_TEXT[reason](file)}; approval-gate findings here use the call-site count` });
  }
  let unwalkedTools = 0;
  if (indexed.length && tools.size) {
    const r = reach(indexed, known, tools.size, timeUp);
    out.push(...r.findings);
    unwalkedTools = r.unwalked;
    if (unwalkedTools) timeCapHit = true;
  }
  out.sort((a, b) => a.filePath.localeCompare(b.filePath) || a.lineStart - b.lineStart || a.subject.localeCompare(b.subject));

  const parts: string[] = [];
  if (fellBack["parse-error"]) parts.push(`${fellBack["parse-error"]} did not parse`);
  if (fellBack.unsupported) parts.push(`${fellBack.unsupported} in a language with no call-graph grammar`);
  if (fellBack["time-cap"]) parts.push(`${fellBack["time-cap"]} not indexed before the time cap`);
  if (fellBack.unavailable) parts.push(`${fellBack.unavailable} not indexed because the parser could not start`);
  const fell = prod.length - indexed.length;
  const note = unavailable
    ? `Call graph (tree-sitter) could not start (${unavailable}); approval-gate findings use the call-site count heuristic (EMI-99) only.`
    : `Call graph (tree-sitter): ${indexed.length} of ${prod.length} code files indexed; ${fell} fell back to the count heuristic${parts.length ? ` (${parts.join(", ")})` : ""}${unwalkedTools ? `; the time cap stopped the walk with ${unwalkedTools} tool(s) left without a verdict (count heuristic only)` : ""}.`;
  return { findings: out, total: prod.length, indexed: indexed.length, fellBack, timeCapHit, unwalkedTools, note };
}

function push(out: RawFinding[], x: { subject: string; file: string; line: number; confidence: RawFinding["confidence"]; evidence: string }) {
  const f: RawFinding = {
    detectorId: GATE_PATH_DETECTOR.id,
    detectorVersion: GATE_PATH_DETECTOR.version,
    category: GATE_PATH_DETECTOR.category,
    subject: x.subject.slice(0, 200),
    filePath: x.file,
    lineStart: x.line,
    lineEnd: x.line,
    evidence: snippet(x.evidence),
    confidence: x.confidence,
    basis: "inferred",
    context: contextOf(x.file),
  };
  if (rawFindingSchema.safeParse(f).success) out.push(f);
}

/** Candidate files for a module specifier imported from `from`. */
function moduleFiles(from: string, source: string, lang: Lang, byPath: Map<string, number>, goDirs: Map<string, number[]>): number[] {
  const pick = (cands: string[]) => {
    for (const c of cands) {
      const i = byPath.get(c);
      if (i !== undefined) return [i];
    }
    return [];
  };
  if (lang === "go") {
    const out: number[] = [];
    for (const [dir, fs] of goDirs) if (dir && (source === dir || source.endsWith(`/${dir}`))) out.push(...fs);
    return out;
  }
  if (lang === "python") {
    const dots = /^\.+/.exec(source)?.[0].length ?? 0;
    const rest = source.slice(dots).replace(/\./g, "/");
    let base: string;
    if (dots) {
      let dir = path.posix.dirname(from);
      for (let i = 1; i < dots; i++) dir = path.posix.dirname(dir);
      base = rest ? path.posix.join(dir, rest) : dir;
    } else base = rest;
    const direct = pick([`${base}.py`, `${base}/__init__.py`, `src/${base}.py`, `src/${base}/__init__.py`]);
    if (direct.length || dots) return direct;
    // An absolute module under another source root: the one file whose path ends with it.
    const tail = [...byPath.keys()].filter((p) => p.endsWith(`/${base}.py`) || p.endsWith(`/${base}/__init__.py`));
    return tail.length === 1 ? [byPath.get(tail[0])!] : [];
  }
  let base: string;
  if (source.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), source));
  else if (source.startsWith("@/") || source.startsWith("~/")) base = source.slice(2);
  else return [];
  const stem = base.replace(/\.(?:[cm]?jsx?)$/, "");
  const exts = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"];
  return pick([base, ...exts.map((e) => stem + e), ...exts.map((e) => `${base}/index${e}`)]);
}

/** The walk (steps 2 to 4 of the module comment): one finding per tool whose handlers reach a sink. */
function reach(files: Indexed[], known: KnownFinding[], toolCount: number, timeUp: () => boolean): { findings: RawFinding[]; unwalked: number } {
  const gates = new Set(approvalGateNames(known).names);
  // Global function ids: base offset per file.
  const offset: number[] = [];
  const fns: { file: number; rec: FnRec }[] = [];
  files.forEach((f, i) => {
    offset.push(fns.length);
    for (const rec of f.idx.fns) fns.push({ file: i, rec });
  });
  const gid = (file: number, local: number) => offset[file] + local;
  const byPath = new Map(files.map((f, i) => [f.path, i]));
  const goDirs = new Map<string, number[]>();
  files.forEach((f, i) => {
    if (f.lang !== "go") return;
    const d = path.posix.dirname(f.path);
    append(goDirs, d === "." ? "" : d, i);
  });
  const named = new Map<string, FnRef[]>();
  const methods = new Map<string, FnRef[]>();
  fns.forEach(({ rec }, id) => {
    if (!rec.name) return;
    append(rec.cls ? methods : named, rec.name, id);
  });
  const isGateFn = (id: FnRef) => gates.has(fns[id].rec.name ?? "") || wraps.has(id);
  const inFile = (ids: FnRef[] | undefined, file: number) => (ids ?? []).filter((id) => fns[id].file === file);
  const inFiles = (ids: FnRef[] | undefined, fs: number[]) => (ids ?? []).filter((id) => fs.includes(fns[id].file));
  const imports = files.map((f) => new Map(f.idx.imports.map((i) => [i.local, i])));

  /** Definitions a plain name resolves to from a file. */
  const plain = (file: number, name: string): FnRef[] => {
    const f = files[file];
    const imp = imports[file].get(name);
    if (imp) {
      const target = moduleFiles(f.path, imp.source, f.lang, byPath, goDirs);
      const want = imp.imported === "default" || imp.imported === "*" ? name : imp.imported;
      const hit = inFiles(named.get(want), target);
      if (hit.length) return hit;
      if (target.length) return [];
    }
    const local = inFile(named.get(name), file);
    if (local.length) return local;
    if (f.lang === "go") {
      const dir = path.posix.dirname(f.path);
      const same = inFiles(named.get(name), goDirs.get(dir === "." ? "" : dir) ?? []);
      if (same.length) return same;
    }
    const all = named.get(name) ?? [];
    return all.length === 1 ? all : [];
  };

  const resolve = (file: number, c: CallRec): FnRef[] => {
    if (!c.name) return [];
    if (!c.recv) return plain(file, c.name);
    if (c.recv === "this" || c.recv === "self") {
      const own = c.fn >= 0 ? fns[gid(file, c.fn)].rec.cls : null;
      const ms = inFile(methods.get(c.name), file).filter((id) => !own || fns[id].rec.cls === own);
      return ms.length ? ms : inFile(named.get(c.name), file);
    }
    const f = files[file];
    const imp = c.recvIsIdent ? imports[file].get(c.recv) : undefined;
    if (imp && (imp.imported === "*" || imp.imported === "default")) {
      const target = moduleFiles(f.path, imp.source, f.lang, byPath, goDirs);
      const hit = inFiles(named.get(c.name), target);
      if (hit.length || target.length) return hit;
    }
    if (c.recvIsIdent && INVOKERS.has(c.name)) {
      const fn = plain(file, c.recv);
      if (fn.length) return fn;
    }
    if (c.name.length >= 3 && !COMMON_METHODS.has(c.name)) {
      const ms = methods.get(c.name) ?? [];
      if (ms.length === 1) return ms;
    }
    return [];
  };

  // Every call resolved once.
  const owner = (file: number, fn: number) => (fn >= 0 ? gid(file, fn) : -1 - file);
  const targetsOf = files.map((f, file) => f.idx.calls.map((c) => (gates.has(c.name) ? [] : resolve(file, c))));
  /** Implicit children: function expressions that run as part of their parent (a callback, a .then, a map). */
  const implicit = (rec: FnRec) => !rec.name || rec.argOf >= 0;
  const callsIn = new Map<number, { file: number; ci: number }[]>();
  // Which functions can reach a side effect (gates excluded): from the direct sink calls back over callers and parents of callbacks.
  const sinky = new Set<number>();
  const callers = new Map<FnRef, number[]>();
  const queue: FnRef[] = [];
  const mark = (id: number) => {
    if (id < 0 || sinky.has(id) || gates.has(fns[id].rec.name ?? "")) return;
    sinky.add(id);
    queue.push(id);
  };
  files.forEach((f, file) => {
    f.idx.calls.forEach((c, ci) => {
      const from = owner(file, c.fn);
      append(callsIn, from, { file, ci });
      const ts = targetsOf[file][ci];
      if (ts.length) for (const t of ts) append(callers, t, from);
      else if (!gates.has(c.name) && sinkKind(c.callee) !== null) mark(from);
    });
    f.idx.fns.forEach((rec, local) => {
      if (implicit(rec)) append(callers, gid(file, local), owner(file, rec.parent));
    });
  });
  for (let i = 0; i < queue.length; i++) for (const c of callers.get(queue[i]) ?? []) mark(c);
  /**
   * Gate wrappers: a named function that calls a gate (or another wrapper)
   * and reaches no side effect stands for that gate
   * (`const gate = (id, amount) => approveRefund(id, amount)`). Its callers'
   * calls of it count as calls of the gates it wraps.
   */
  const wraps = new Map<FnRef, string[]>();
  const gateNamesOf = (file: number, ci: number): string[] => {
    const c = files[file].idx.calls[ci];
    if (gates.has(c.name)) return [c.name];
    const ts = targetsOf[file][ci];
    if (!ts.length || !ts.every((t) => wraps.has(t))) return [];
    return [...new Set(ts.flatMap((t) => wraps.get(t)!))].sort();
  };
  for (let changed = true, rounds = 0; changed && rounds < 8; rounds++) {
    changed = false;
    for (let id = 0; id < fns.length; id++) {
      if (wraps.has(id) || gates.has(fns[id].rec.name ?? "") || sinky.has(id) || !fns[id].rec.name) continue;
      const names = [...new Set((callsIn.get(id) ?? []).flatMap(({ file, ci }) => gateNamesOf(file, ci)))].sort();
      if (names.length) {
        wraps.set(id, names);
        changed = true;
      }
    }
  }

  // Edges out of each function (and out of module level, keyed -1 - file), in source order.
  const out = new Map<number, Edge[]>();
  const add = (key: number, e: Edge) => append(out, key, e);
  for (let file = 0; file < files.length; file++) {
    const f = files[file];
    const gateCalls = f.idx.calls.map((c, ci) => ({ c, names: gateNamesOf(file, ci) })).filter((g) => g.names.length);
    const dominator = (fn: number, start: number, end: number) => gateCalls.find(({ c: g }) => g.fn === fn && g.end <= start && g.blockStart <= start && end <= g.blockEnd) ?? null;
    const guards = (fn: number, start: number, end: number) => [...new Set(gateCalls.filter(({ c: g }) => g.fn === fn && g.end <= start && g.stmtStart <= start && end <= g.stmtEnd).flatMap((g) => g.names))].sort();
    const gateRef = (g: { c: CallRec; names: string[] } | null) => (g ? { name: g.names[0], via: gates.has(g.c.name) ? null : g.c.callee, file, line: g.c.line } : null);
    for (let ci = 0; ci < f.idx.calls.length; ci++) {
      if (timeUp()) return { findings: [], unwalked: toolCount };
      const c = f.idx.calls[ci];
      if (gateNamesOf(file, ci).length) continue; // a gate call is the gate, not a hop
      const targets = targetsOf[file][ci];
      const sink = targets.length ? null : sinkKind(c.callee);
      if (!targets.length && !sink) continue;
      add(owner(file, c.fn), { from: owner(file, c.fn), file, call: c, fnTarget: null, line: c.line, label: c.callee, targets, sink, gateBy: gateRef(dominator(c.fn, c.start, c.end)), guards: guards(c.fn, c.start, c.end) });
    }
    for (let local = 0; local < f.idx.fns.length; local++) {
      if (timeUp()) return { findings: [], unwalked: toolCount };
      const rec = f.idx.fns[local];
      if (!implicit(rec)) continue;
      add(owner(file, rec.parent), { from: owner(file, rec.parent), file, call: null, fnTarget: gid(file, local), line: rec.line, label: "callback", targets: [gid(file, local)], sink: null, gateBy: gateRef(dominator(rec.parent, rec.start, rec.start)), guards: guards(rec.parent, rec.start, rec.start) });
    }
  }
  for (const es of out.values()) es.sort((a, b) => a.line - b.line || (a.call?.start ?? 0) - (b.call?.start ?? 0) || a.label.localeCompare(b.label));

  // Handlers per tool.
  const entries = new Map<string, Entry[]>();
  const addEntry = (tool: string, e: Entry) => {
    const xs = entries.get(tool) ?? [];
    if (!xs.some((x) => x.file === e.file && x.fn === e.fn && x.start === e.start && x.end === e.end)) xs.push(e);
    entries.set(tool, xs);
  };
  const wholeFn = (tool: string, id: FnRef) => {
    const { file, rec } = fns[id];
    addEntry(tool, { file, line: rec.line, fn: id - offset[file], start: rec.start, end: rec.end });
  };
  for (const k of known) {
    if (!k.subject.startsWith("tool:") || contextOf(k.filePath) !== "production") continue;
    const file = byPath.get(k.filePath);
    if (file === undefined) continue;
    const tool = k.subject.slice(5);
    const idx = files[file].idx;
    // A decorated function: its definition is on the finding's line.
    idx.fns.forEach((rec, local) => {
      if (rec.line === k.lineStart && rec.name === tool) wholeFn(tool, gid(file, local));
    });
    // A registration call on the line (or the line above, when the name is on the next): its function argument, or a handler passed by name.
    idx.calls.forEach((c, ci) => {
      if (!REGISTRARS.has(c.name) || (c.line !== k.lineStart && c.line !== k.lineStart - 1)) return;
      const cb = idx.fns.map((rec, local) => [rec, local] as const).filter(([rec]) => rec.argOf === ci);
      if (cb.length) wholeFn(tool, gid(file, cb[cb.length - 1][1]));
      else if (c.identArgs.length) for (const id of plain(file, c.identArgs[c.identArgs.length - 1])) wholeFn(tool, id);
    });
  }
  files.forEach((f, file) => {
    for (const d of f.idx.dispatch) {
      if (d.targetFn >= 0) wholeFn(d.value, gid(file, d.targetFn));
      else if (d.targetName) for (const id of plain(file, d.targetName)) wholeFn(d.value, id);
      else addEntry(d.value, { file, line: d.line, fn: d.fn, start: d.start, end: d.end });
    }
  });

  const results: RawFinding[] = [];
  const order = [...entries.keys()].sort();
  for (const [i, tool] of order.entries()) {
    if (timeUp()) return { findings: results, unwalked: order.length - i };
    const es = entries.get(tool)!.sort((a, b) => a.file - b.file || a.line - b.line || a.start - b.start);
    const starts = es.map((e) => ({ e, edges: (out.get(owner(e.file, e.fn)) ?? []).filter((x) => (x.call ? x.call.start >= e.start && x.call.end <= e.end : fnStart(x) >= e.start && fnStart(x) < e.end)) }));
    const ungated = walk(starts, out, isGateFn, false);
    if (ungated === CAPPED) continue;
    const found = ungated ?? walk(starts, out, isGateFn, true);
    if (!found || found === CAPPED) continue;
    const onPaths = gatesOnSinkPaths(starts, out, isGateFn, sinky);
    const { entry, path: hops } = found;
    const where = (file: number, line: number) => `${files[file].path}:${line}`;
    const last = hops[hops.length - 1];
    const parts = [`${tool} handler (${where(entry.file, entry.line)})`, ...hops.map((h) => `${h.label} (${where(h.file, h.line)})${h === last ? ` [${h.sink}]` : ""}`)];
    let head: string;
    if (ungated) head = bounded((l) => `${CALL_GRAPH_LABEL} no approval gate${l ? `; gates on other paths: ${l}` : ""}: `, onPaths);
    else {
      const g = hops.find((h) => h.gateBy)!.gateBy!;
      const others = onPaths.filter((n) => n !== g.name);
      const at = ` (${where(g.file, g.line)})`;
      const via = g.via && /^[\w$.]+$/.test(g.via) ? ` via ${g.via}${at}` : at;
      const gatedHead = (loc: string) => (l: string) => `${CALL_GRAPH_LABEL} gated by ${g.name}${loc}${l ? `; other gates: ${l}` : ""}: `;
      head = [via, at].map((loc) => gatedHead(loc)(others.join(", "))).find((h) => h.length <= SNIPPET_MAX) ?? bounded(gatedHead(""), others);
    }
    push(results, { subject: `${ungated ? UNGATED_PATH_PREFIX : GATED_PATH_PREFIX}${tool}`, file: files[entry.file].path, line: entry.line, confidence: "medium", evidence: head + fit(parts, SNIPPET_MAX - head.length) });
  }
  return { findings: results, unwalked: 0 };

  function fnStart(e: Edge): number {
    return e.fnTarget !== null ? fns[e.fnTarget].rec.start : 0;
  }
}

/**
 * The gates that guard at least one path from the handlers to a sink, fully
 * or partly (sorted): what a change can take away from the tool even when it
 * already had an ungated path (an auto-approve limit below which no one
 * approves, EMI-99's fixture).
 */
function gatesOnSinkPaths(starts: { edges: Edge[] }[], out: Map<number, Edge[]>, isGate: (id: FnRef) => boolean, sinky: ReadonlySet<FnRef>): string[] {
  const reached = new Set<FnRef>();
  const queue: FnRef[] = [];
  const visit = (es: Edge[]) => {
    for (const e of es)
      for (const t of e.targets) {
        if (reached.has(t) || isGate(t) || reached.size >= MAX_VISITS) continue;
        reached.add(t);
        queue.push(t);
      }
  };
  for (const s of starts) visit(s.edges);
  for (let i = 0; i < queue.length; i++) visit(out.get(queue[i]) ?? []);
  const names = new Set<string>();
  const collect = (es: Edge[]) => {
    for (const e of es) if (e.sink || e.targets.some((t) => sinky.has(t))) for (const g of e.guards) names.add(g);
  };
  for (const s of starts) collect(s.edges);
  for (const n of reached) collect(out.get(n) ?? []);
  return [...names].sort();
}

/**
 * The evidence head `make` builds from the gate names, listing as many as fit
 * within SNIPPET_MAX and marking the rest elided (`A, B, …`), so the head's
 * closing `: ` always survives the cut. A reader of an elided list knows it
 * is incomplete.
 */
function bounded(make: (list: string) => string, names: string[]): string {
  let h = make(names.join(", "));
  for (let n = names.length - 1; n >= 0 && h.length > SNIPPET_MAX; n--) h = make([...names.slice(0, n), "…"].join(", "));
  return h;
}

/** The hops joined with arrows, middle hops elided when they do not fit (first hop and last two kept). */
function fit(parts: string[], room: number): string {
  const join = (xs: string[]) => xs.join(" → ");
  if (join(parts).length <= room || parts.length <= 3) return join(parts);
  for (let keep = parts.length - 1; keep >= 2; keep--) {
    const xs = [parts[0], "…", ...parts.slice(parts.length - keep + 1)];
    if (join(xs).length <= room) return join(xs);
  }
  return join([parts[0], "…", parts[parts.length - 1]]);
}

/**
 * Breadth-first from the handlers' edges to the first sink, in source order
 * (so the path is a shortest one and the same every run). With `all` false,
 * only edges no gate dominates are taken: a sink reached that way is an
 * ungated path. Gate functions are never entered. CAPPED when no sink was
 * found but the hop or visit bound cut the search short.
 */
function walk(starts: { e: Entry; edges: Edge[] }[], out: Map<number, Edge[]>, isGate: (id: FnRef) => boolean, all: boolean): { entry: Entry; path: Edge[] } | typeof CAPPED | null {
  type Step = { edge: Edge; prev: Step | null; entry: Entry; depth: number };
  const seen = new Set<FnRef>();
  let frontier: Step[] = [];
  const pathOf = (s: Step) => {
    const xs: Edge[] = [];
    for (let p: Step | null = s; p; p = p.prev) xs.unshift(p.edge);
    return xs;
  };
  for (const { e, edges } of starts) for (const edge of edges) frontier.push({ edge, prev: null, entry: e, depth: 1 });
  let visits = 0;
  let capped = false;
  while (frontier.length) {
    const next: Step[] = [];
    for (const s of frontier) {
      if (!all && s.edge.gateBy) continue;
      if (s.edge.sink) return { entry: s.entry, path: pathOf(s) };
      if (s.depth >= MAX_PATH_HOPS) {
        capped ||= s.edge.targets.some((t) => !seen.has(t) && !isGate(t));
        continue;
      }
      for (const t of s.edge.targets) {
        if (seen.has(t) || isGate(t)) continue;
        seen.add(t);
        if (++visits > MAX_VISITS) return CAPPED;
        for (const edge of out.get(t) ?? []) next.push({ edge, prev: s, entry: s.entry, depth: s.depth + 1 });
      }
    }
    frontier = next;
  }
  return capped ? CAPPED : null;
}
