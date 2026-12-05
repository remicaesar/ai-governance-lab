/**
 * The repository's call graph as the M11a gate walk and the M11b data flow
 * both read it: global function ids over the indexed files, and the
 * resolution of a call site to the definitions it may call (see ./index.ts,
 * step 2, for the order). Nothing here walks paths; it only resolves names.
 */
import path from "node:path";
import type { CallRec, FileIndex, FnRec, Lang } from "./extract";

export type Indexed = { path: string; lang: Lang; idx: FileIndex };
/** A global function id. */
export type FnRef = number;

/** Methods that call the function they are called on (LangChain `tool.invoke`, `fn.call`). */
export const INVOKERS = new Set(["invoke", "ainvoke", "run", "arun", "call", "apply", "__call__"]);
/** Method names too common to resolve by name alone. */
const COMMON_METHODS = new Set(["get", "set", "has", "add", "run", "call", "apply", "bind", "then", "catch", "map", "filter", "push", "pop", "send", "create", "update", "delete", "remove", "save", "load", "read", "write", "close", "open", "start", "stop", "init", "next", "parse", "format", "log", "info", "warn", "error", "debug", "emit", "on", "off", "invoke", "execute", "handle", "process", "render", "build", "test", "toString", "json", "text"]);

/** Appends to the list under `key` (no copy: files can hold thousands of calls). */
export function append<K, V>(m: Map<K, V[]>, key: K, v: V) {
  const xs = m.get(key);
  if (xs) xs.push(v);
  else m.set(key, [v]);
}

/** Candidate files for a module specifier imported from `from`. */
export function moduleFiles(from: string, source: string, lang: Lang, byPath: Map<string, number>, goDirs: Map<string, number[]>): number[] {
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

export type Graph = {
  files: Indexed[];
  fns: { file: number; rec: FnRec }[];
  offset: number[];
  byPath: Map<string, number>;
  goDirs: Map<string, number[]>;
  gid: (file: number, local: number) => FnRef;
  /** The key of a call's owner: its function's id, or `-1 - file` for module level. */
  owner: (file: number, fn: number) => number;
  /** Definitions a plain name resolves to from a file. */
  plain: (file: number, name: string) => FnRef[];
  /** Definitions a call site resolves to (empty: a library call, or a name that is not resolved). */
  resolve: (file: number, c: CallRec) => FnRef[];
  /** The files a name imported into `file` comes from (empty when it is not imported, or from a package). */
  importedFrom: (file: number, local: string) => number[];
};

export function buildGraph(files: Indexed[]): Graph {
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
  const inFile = (ids: FnRef[] | undefined, file: number) => (ids ?? []).filter((id) => fns[id].file === file);
  const inFiles = (ids: FnRef[] | undefined, fs: number[]) => (ids ?? []).filter((id) => fs.includes(fns[id].file));
  const imports = files.map((f) => new Map(f.idx.imports.map((i) => [i.local, i])));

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

  const importedFrom = (file: number, local: string): number[] => {
    const imp = imports[file].get(local);
    return imp ? moduleFiles(files[file].path, imp.source, files[file].lang, byPath, goDirs) : [];
  };

  return { files, fns, offset, byPath, goDirs, gid, owner: (file, fn) => (fn >= 0 ? gid(file, fn) : -1 - file), plain, resolve, importedFrom };
}

/** The hops joined with arrows, middle hops elided when they do not fit (first hop and last two kept). */
export function fit(parts: string[], room: number): string {
  const join = (xs: string[]) => xs.join(" → ");
  if (join(parts).length <= room || parts.length <= 3) return join(parts);
  for (let keep = parts.length - 1; keep >= 2; keep--) {
    const xs = [parts[0], "…", ...parts.slice(parts.length - keep + 1)];
    if (join(xs).length <= room) return join(xs);
  }
  return join([parts[0], "…", parts[parts.length - 1]]);
}
