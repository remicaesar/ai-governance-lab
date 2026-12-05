/**
 * What a call's receiver is bound to (M11d), for the one question the M11b
 * data flow asks of a provider-shaped call: is it the provider SDK's call, or
 * a call of a repository wrapper whose method has the SDK's name? Decided
 * from bindings only, never from a name match:
 *
 * - **SDK**: the receiver's root is bound to a module outside the repository
 *   that the import detectors name as a model provider: the import itself
 *   (`ollama.chat`), or a name, class field or `self.`/`this.` attribute
 *   assigned from it (`const client = new Anthropic()`,
 *   `self.model = genai.GenerativeModel(…)`, `client = ollama.Client()`),
 *   in this file or exported from another (`import { openai } from "./client"`).
 * - **Wrapper**: the receiver is bound to an instance of a repository class
 *   (same file, or imported from a repository file) that defines the called
 *   method (`a = Assistant(); a.chat(…)`, `self.assistant.chat(…)`,
 *   `this.llm.converse(…)`). The flow continues into that method.
 * - **Unknown**: anything else (a parameter, a function's result, a value
 *   the extractor does not record). The caller then keeps M11b's base rule.
 *
 * Bindings are read from ./extract.ts (BindRec): nothing is evaluated, and
 * a name bound to different kinds of values in one scope is unknown.
 */
import { goModule, npmPackage, pyModule } from "../detectors/packages";
import type { BindRec, CallRec, ImportRec } from "./extract";
import { append, moduleFiles, type FnRef, type Graph } from "./graph";

export type Binding = { kind: "sdk"; providers: string[] } | { kind: "class"; file: number; name: string };

/** How many bindings, imports and aliases are followed for one receiver, and how many bindings of one name in one scope are read. */
const MAX_DEPTH = 6;
const MAX_BINDS_PER_NAME = 32;
const SELF = new Set(["this", "self"]);
const SIMPLE_CHAIN = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/;

/** The model providers a module outside the repository stands for (the import detectors' own table). */
export function providersOfModule(source: string, lang: string): string[] {
  const hits = lang === "go" ? goModule(source) : lang === "python" ? pyModule(source) : npmPackage(source);
  return [...new Set(hits.filter((h) => h.category === "provider").map((h) => h.subject))].sort();
}

export type Bindings = {
  /** What the receiver of a member call is bound to, or null when bindings do not say. */
  receiver: (file: number, c: CallRec) => Binding | null;
  /** The methods named `name` that a repository class defines. */
  methods: (b: Extract<Binding, { kind: "class" }>, name: string) => FnRef[];
};

export function buildBindings(graph: Graph): Bindings {
  const { files, gid } = graph;
  const locals = files.map((f) => {
    const m = new Map<string, BindRec[]>();
    for (const b of f.idx.binds) if (!b.member) append(m, `${b.fn}\u0000${b.name}`, b);
    return m;
  });
  const members = files.map((f) => {
    const m = new Map<string, BindRec[]>();
    for (const b of f.idx.binds) if (b.member && b.cls) append(m, `${b.cls}\u0000${b.name}`, b);
    return m;
  });
  const imports = files.map((f) => new Map<string, ImportRec>(f.idx.imports.map((i) => [i.local, i])));
  // Methods per file, class and name.
  const classes = files.map((f, file) => {
    const m = new Map<string, Map<string, FnRef[]>>();
    f.idx.fns.forEach((r, i) => {
      if (!r.cls || !r.name) return;
      const byName = m.get(r.cls) ?? new Map<string, FnRef[]>();
      append(byName, r.name, gid(file, i));
      m.set(r.cls, byName);
    });
    return m;
  });
  /** The repository class `name` as seen from `file`: defined there (Go: in its directory). */
  const classIn = (file: number, name: string): Binding | null => {
    if (classes[file].has(name)) return { kind: "class", file, name };
    if (files[file].lang === "go") {
      const dir = files[file].path.includes("/") ? files[file].path.slice(0, files[file].path.lastIndexOf("/")) : "";
      for (const i of graph.goDirs.get(dir) ?? []) if (classes[i].has(name)) return { kind: "class", file: i, name };
    }
    return null;
  };
  /** Bindings that agree (nulls set aside), else null. */
  const combine = (bs: (Binding | null)[]): Binding | null => {
    const xs = bs.filter((b): b is Binding => b !== null);
    if (!xs.length) return null;
    if (xs.every((b) => b.kind === "sdk")) return { kind: "sdk", providers: [...new Set(xs.flatMap((b) => (b as Extract<Binding, { kind: "sdk" }>).providers))].sort() };
    const c = xs[0];
    return c.kind === "class" && xs.every((b) => b.kind === "class" && b.file === c.file && b.name === c.name) ? c : null;
  };
  const fnRec = (file: number, fn: number) => files[file].idx.fns[fn];

  /** A plain name's bindings in the nearest scope from `fn` outwards that binds it; undefined when no scope does, null when a parameter shadows it or they disagree. */
  const local = (file: number, fn: number, name: string, depth: number): Binding | null | undefined => {
    for (let x = fn; ; x = fnRec(file, x).parent) {
      const bs = locals[file].get(`${x}\u0000${name}`);
      if (bs) return combine(bs.slice(0, MAX_BINDS_PER_NAME).map((b) => bound(file, b, depth + 1)));
      if (x < 0) return undefined;
      if (fnRec(file, x).params.some((p) => p.binds.includes(name))) return null;
    }
  };

  // Memoised per file, scope and value, with a cycle guard (`a = b; b = a`): a hostile file cannot make the lookup blow up.
  const memo = new Map<string, Binding | null>();
  /** What a value rooted at `head` (constructed or called as `ctor`, or an alias when null) is bound to. */
  const value = (file: number, fn: number, head: string, ctor: string | null, depth: number): Binding | null => {
    if (depth > MAX_DEPTH || SELF.has(head)) return null;
    const k = `${file}\u0000${fn}\u0000${head}\u0000${ctor ?? ""}`;
    if (memo.has(k)) return memo.get(k)!;
    memo.set(k, null);
    const b = valueOf(file, fn, head, ctor, depth);
    memo.set(k, b);
    return b;
  };
  /** What a binding's value is bound to: a member read of a class instance (`assistant.client`) is not the instance, so unknown. */
  const bound = (file: number, b: BindRec, depth: number): Binding | null => {
    const v = value(file, b.fn, b.head, b.ctor, depth);
    return b.read && v?.kind === "class" ? null : v;
  };
  const valueOf = (file: number, fn: number, head: string, ctor: string | null, depth: number): Binding | null => {
    const l = local(file, fn, head, depth);
    if (l !== undefined) {
      // A call on an SDK object stays the SDK's (`genai.Client().models`); a call on a class instance is a method's result: unknown.
      if (ctor === null || l?.kind === "sdk") return l;
      return null;
    }
    const imp = imports[file].get(head);
    if (imp) {
      const f = files[file];
      const target = moduleFiles(f.path, imp.source, f.lang, graph.byPath, graph.goDirs);
      if (!target.length) {
        const providers = providersOfModule(imp.source, f.lang);
        return providers.length ? { kind: "sdk", providers } : null;
      }
      // The name wanted from the repository module: `ns.X()` from a namespace, else the imported name constructed, called or aliased whole.
      const whole = ctor === null || ctor === head;
      const want = imp.imported === "*" ? (ctor !== null && ctor !== head ? ctor : null) : whole ? (imp.imported === "default" ? head : imp.imported) : null;
      if (!want) return null;
      for (const t of target) {
        if (ctor !== null) {
          const cls = classIn(t, want);
          if (cls) return cls;
        }
        // An exported module-level binding (`export const openai = new OpenAI()`).
        const exported = locals[t].get(`-1\u0000${want}`);
        if (exported) {
          const b = combine(exported.slice(0, MAX_BINDS_PER_NAME).map((x) => bound(t, x, depth + 1)));
          return ctor === null || b?.kind === "sdk" ? b : null;
        }
      }
      return null;
    }
    // A class of this file constructed or called (`new Assistant()`, `Assistant()`).
    return ctor !== null && ctor === head ? classIn(file, ctor) : null;
  };

  const receiver = (file: number, c: CallRec): Binding | null => {
    if (!c.recv || !SIMPLE_CHAIN.test(c.callee)) return null;
    const segs = c.callee.split(".");
    if (segs[0] !== c.recv) return null;
    let b: Binding | null;
    let methodDepth: number;
    if (SELF.has(c.recv)) {
      let cls: string | null = null;
      for (let x = c.fn; x >= 0 && !cls; x = fnRec(file, x).parent) cls = fnRec(file, x).cls;
      if (!cls) return null;
      if (segs.length === 2) return classes[file].get(cls)?.has(c.name) ? { kind: "class", file, name: cls } : null;
      b = combine((members[file].get(`${cls}\u0000${segs[1]}`) ?? []).slice(0, MAX_BINDS_PER_NAME).map((x) => bound(file, x, 1)));
      methodDepth = 3;
    } else {
      b = value(file, c.fn, c.recv, null, 0);
      methodDepth = 2;
    }
    // A class instance's method is the call only when it is called on the instance itself (`a.chat`, `self.a.chat`).
    if (b?.kind === "class" && segs.length !== methodDepth) return null;
    return b;
  };

  const methods = (b: Extract<Binding, { kind: "class" }>, name: string) => classes[b.file].get(b.name)?.get(name) ?? [];
  return { receiver, methods };
}
