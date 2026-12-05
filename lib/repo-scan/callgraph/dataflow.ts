/**
 * Personal data to model providers, and loggers next to model calls (M11b;
 * detection research plan §6.1 item 6, questions 2 and 3), on the call graph
 * M11a builds (./graph.ts). Two findings come out of it:
 *
 * - `personal-data-to-provider:<category>:<provider>` (data.provider-flow):
 *   a value that holds personal data reaches an argument of a model-provider
 *   call (./providers.ts), in one function or across call edges the graph
 *   resolves. One per provider call and category, at the call; the evidence
 *   cites the path hop by hop, from the read of the field to the call.
 * - `model-call-logged:<provider>` / `model-call-unlogged:<provider>`
 *   (logging.model-call): whether a logging call sits in the same function as
 *   a model call: in the call's own function or a callback written inside it,
 *   or directly in a function the call is written in, through callbacks, up to
 *   the nearest named function. A record-keeping signal, never a verdict that
 *   the call is or is not logged as the law asks.
 *
 * Sources. A read of a field, key or name the personal-data detector lists
 * (lib/repo-scan/detectors/data.ts): `customer.email`, `row["phone"]`,
 * `user.get("email")`, `getEmail()`, a variable or parameter named `email`,
 * a name destructured from a personal-data key (`const { iban: account } = row`).
 * A whole object passed along is not a source: which fields it holds is not
 * known, so it is not guessed (dropping the field before the call, as in
 * `const { email, ...rest } = customer`, leaves nothing to report).
 *
 * Propagation, in each function in source order (by where each call,
 * assignment or return ends): an assignment gives its names what its value
 * holds (and never takes it away); a library call's result holds what its
 * arguments hold, unless its name says it redacts (`redactPii`, `mask_email`,
 * `hashlib.sha256`), and a model call's result holds nothing; a call the graph
 * resolves holds what the callee returns, from its own reads or from the
 * arguments it passes through. Across a resolved call, an argument holding
 * personal data that the callee passes on to a provider call is a flow. A call
 * the graph does not resolve (dynamic dispatch, several definitions of one
 * name) is a library call: nothing is followed into it.
 *
 * Summaries per function (which parameters reach which provider call, what
 * the function returns) are computed to a fixed point, at most MAX_ROUNDS
 * rounds, and a path longer than MAX_FLOW_HOPS is dropped. Inferred, not
 * proof: loops are read once, a callback does not see its parent's
 * variables, and fields of objects are not tracked one by one.
 */
import { SNIPPET_MAX, snippet } from "../redact";
import { rawFindingSchema, type RawFinding } from "../types";
import { contextOf } from "../context";
import { buildBindings } from "./bindings";
import type { CallRec, FnRec } from "./extract";
import { hopLabel, type FlowPath } from "./flow-path";
import { fit, type FnRef, type Graph } from "./graph";
import { isLoggingCall, isRedacting, modelCallProviders } from "./providers";
import { CALL_GRAPH_LABEL, DATA_FLOW_DETECTOR, LOGGED_PREFIX, MODEL_CALL_LOG_DETECTOR, PII_FLOW_PREFIX, UNLOGGED_PREFIX } from "./subjects";

/** Rounds of the summary fixed point, and the longest path kept (hops from the read to the provider call). */
export const MAX_ROUNDS = 16;
export const MAX_FLOW_HOPS = 16;
/** At most this many provider calls are remembered per parameter of a function. */
const MAX_SINKS_PER_PARAM = 16;

export type ProviderFinding = { detectorId: string; subject: string; filePath: string; lineStart: number; category: string };
export type DataFlowResult = { findings: RawFinding[]; flows: number; modelCalls: number; logged: number; timeCapHit: boolean };

type Hop = { label: string; file: number; line: number };
/** What a value holds: `d:<category>` (personal data) or `p<i>` (the function's parameter i), each with the first path found to it. */
type Taint = Map<string, Hop[]>;
/** A model call: file, call index, provider. */
type ModelCall = { file: number; ci: number; provider: string; key: string };

const merge = (into: Taint, from: Taint | undefined, extra: Hop[] = []) => {
  let changed = false;
  if (!from) return changed;
  for (const [k, p] of from) {
    if (into.has(k)) continue;
    const path = extra.length ? [...p, ...extra] : p;
    if (path.length > MAX_FLOW_HOPS) continue;
    into.set(k, path);
    changed = true;
  }
  return changed;
};

/** Which providers each file has in reach: the scan's production `imports.*` provider findings, by file. */
function providersByFile(graph: Graph, known: ProviderFinding[]): string[][] {
  const out: string[][] = graph.files.map(() => []);
  for (const k of known) {
    if (!k.detectorId.startsWith("imports.") || k.category !== "provider" || contextOf(k.filePath) !== "production") continue;
    const i = graph.byPath.get(k.filePath);
    if (i !== undefined && !out[i].includes(k.subject)) out[i].push(k.subject);
  }
  for (const xs of out) xs.sort();
  return out;
}

/**
 * Model calls (M11b), keyed `file:callIndex`: calls of a provider SDK's shape
 * with that SDK in reach. Also read by the M11c label candidates, which leave
 * model calls out. See classifyProviderCalls for which calls they are.
 */
export function findModelCalls(graph: Graph, known: ProviderFinding[], targets?: FnRef[][][]): Map<string, ModelCall> {
  return classifyProviderCalls(graph, known, targets).model;
}

/**
 * Every call of a provider SDK's shape, as a model call or a call of a
 * repository wrapper (M11d: decided from bindings, ./bindings.ts):
 *
 * - its receiver bound to a provider module outside the repository: a model
 *   call, whatever repository method shares its name;
 * - bound to a repository class that defines the method, or resolved through
 *   a binding the graph reads (`self.chat` in the class, a repository
 *   module's namespace): the wrapper's call, and `wrappers` holds the
 *   methods the flow continues into;
 * - bound to nothing the extractor records (a parameter, a function's
 *   result): a model call, as any library call of the shape (a name some
 *   repository method shares is no binding).
 *
 * Either way a model call needs the provider's SDK in reach: the file
 * imports it (the scan's `imports.*` provider finding), the receiver is a
 * name imported from a file that does, or the receiver is bound to it.
 * `targets` are the calls' resolutions, when the caller has them already.
 */
export function classifyProviderCalls(graph: Graph, known: ProviderFinding[], targets?: FnRef[][][]): { model: Map<string, ModelCall>; wrappers: Map<string, FnRef[]> } {
  const { files } = graph;
  const reach = providersByFile(graph, known);
  const resolved = (file: number, ci: number) => (targets ? targets[file][ci] : graph.resolve(file, files[file].idx.calls[ci]));
  const bindings = buildBindings(graph);
  const model = new Map<string, ModelCall>();
  const wrappers = new Map<string, FnRef[]>();
  const modelKey = (file: number, ci: number) => `${file}:${ci}`;
  // Memoised per file and name: resolving a Python module can read every path, so it runs once per import, not once per call.
  const imported = new Map<string, number[]>();
  const importedFrom = (file: number, name: string) => {
    const k = `${file}\u0000${name}`;
    let v = imported.get(k);
    if (!v) imported.set(k, (v = graph.importedFrom(file, name)));
    return v;
  };
  /** Whether the graph resolved the call through a binding it reads: the receiver's own class (`self.chat`) or a repository module's namespace (`ns.f`). */
  const namespaces = files.map((f) => new Set(f.idx.imports.filter((i) => i.imported === "*" || i.imported === "default").map((i) => i.local)));
  const boundByGraph = (file: number, c: CallRec) => c.recvIsIdent && c.recv !== null && (c.recv === "this" || c.recv === "self" || (namespaces[file].has(c.recv) && importedFrom(file, c.recv).length > 0));
  files.forEach((f, file) => {
    f.idx.calls.forEach((c, ci) => {
      const shapes = modelCallProviders(c.callee);
      if (!shapes.length) return;
      const key = modelKey(file, ci);
      const b = bindings.receiver(file, c);
      if (b?.kind === "class") {
        const ms = bindings.methods(b, c.name);
        if (ms.length) {
          wrappers.set(key, ms);
          return;
        }
      }
      if (b?.kind !== "sdk") {
        const rs = resolved(file, ci);
        if (rs.length && boundByGraph(file, c)) {
          wrappers.set(key, rs);
          return;
        }
      }
      const avail = new Set(reach[file]);
      if (c.recv && c.recv !== "this" && c.recv !== "self") for (const from of importedFrom(file, c.recv)) for (const p of reach[from]) avail.add(p);
      if (b?.kind === "sdk") for (const p of b.providers) avail.add(p);
      const ps = shapes.filter((p) => avail.has(p));
      if (!ps.length) return;
      model.set(key, { file, ci, provider: [...ps].sort().join("+"), key });
    });
  });
  return { model, wrappers };
}

/**
 * Personal data reaching provider calls, and loggers next to model calls,
 * over the indexed production files of `graph`. `known` are the scan's other
 * findings (the provider imports among them).
 */
export function buildDataFlowFindings(graph: Graph, known: ProviderFinding[], timeUp: () => boolean): DataFlowResult {
  const { files, fns } = graph;
  const empty: DataFlowResult = { findings: [], flows: 0, modelCalls: 0, logged: 0, timeCapHit: true };

  // Every call resolved once (unlike the gate walk, gates are not set aside: a gate can pass data on).
  const targets: FnRef[][][] = files.map((f, file) => f.idx.calls.map((c) => graph.resolve(file, c)));
  const { model, wrappers } = classifyProviderCalls(graph, known, targets);
  // A wrapper call (M11d) continues into the methods its binding names, not into whatever its name resolves to.
  for (const [k, ms] of wrappers) {
    const [file, ci] = k.split(":").map(Number);
    targets[file][ci] = ms;
  }
  const modelKey = (file: number, ci: number) => `${file}:${ci}`;
  const out: RawFinding[] = [];
  const at = (file: number, line: number) => `${files[file].path}:${line}`;

  // Loggers next to each model call. A logging call marks its own function and the functions it is written in through
  // anonymous or argument functions, up to and including the nearest named function (never module level from inside a
  // function); a mark already set stops the climb. A model call has a logger when its own function is marked, or when a
  // function it is written in, through anonymous or argument functions up to and including the nearest named function,
  // holds a logging call itself (a sibling callback's logger does not count). Both are worked out once per function, so
  // the pass is linear in calls and functions.
  let logged = 0;
  const loggers = files.map((f) => {
    const marks = new Map<number, CallRec>();
    const direct = new Map<number, CallRec>();
    for (const l of f.idx.calls) {
      if (!isLoggingCall(l.callee)) continue;
      if (!direct.has(l.fn)) direct.set(l.fn, l);
      for (let x = l.fn; ; ) {
        if (marks.has(x)) break;
        marks.set(x, l);
        if (x < 0) break;
        const rec = f.idx.fns[x];
        if ((rec.name && rec.argOf < 0) || rec.parent < 0) break;
        x = rec.parent;
      }
    }
    return { marks, enclosing: enclosingLoggers(f.idx.fns, direct) };
  });
  for (const m of [...model.values()].sort((a, b) => a.file - b.file || a.ci - b.ci)) {
    const idx = files[m.file].idx;
    const c = idx.calls[m.ci];
    const { marks, enclosing } = loggers[m.file];
    const logger = marks.get(c.fn) ?? (c.fn >= 0 ? enclosing[c.fn] : null);
    const fnRec = c.fn >= 0 ? idx.fns[c.fn] : null;
    const where = fnRec ? `${fnRec.name ?? "anonymous function"}, ${at(m.file, fnRec.line)}` : `module level of ${files[m.file].path}`;
    if (logger) logged++;
    push(out, {
      detector: MODEL_CALL_LOG_DETECTOR,
      subject: `${logger ? LOGGED_PREFIX : UNLOGGED_PREFIX}${m.provider}`,
      file: files[m.file].path,
      line: c.line,
      confidence: "low",
      evidence: logger
        ? `${CALL_GRAPH_LABEL} logger in the same function: ${logger.callee} (${at(m.file, logger.line)}); model call ${c.callee} (${at(m.file, c.line)}) in ${where}`
        : `${CALL_GRAPH_LABEL} no logging call in the same function (${where}) as ${c.callee} (${at(m.file, c.line)})`,
    });
  }

  // Data flow: with no model call there is nothing to reach, and nothing to spend the time cap on.
  if (!model.size) return { findings: out, flows: 0, modelCalls: 0, logged: 0, timeCapHit: false };
  // Summaries per function id, plus one pseudo function per file for module level (key -1 - file).
  type Summary = { sinks: Map<number, Map<string, Hop[]>>; rets: Taint };
  const summaries = new Map<number, Summary>();
  const summary = (key: number) => {
    let s = summaries.get(key);
    if (!s) summaries.set(key, (s = { sinks: new Map(), rets: new Map() }));
    return s;
  };
  // Events per function, in the order they end.
  type Ev = { end: number; kind: 0 | 1 | 2; i: number };
  const events = new Map<number, { file: number; evs: Ev[] }>();
  files.forEach((f, file) => {
    const add = (fn: number, ev: Ev) => {
      const key = graph.owner(file, fn);
      const e = events.get(key) ?? { file, evs: [] };
      e.evs.push(ev);
      events.set(key, e);
    };
    f.idx.calls.forEach((c, i) => add(c.fn, { end: c.end, kind: 0, i }));
    f.idx.assigns.forEach((a, i) => add(a.fn, { end: a.end, kind: 1, i }));
    f.idx.returns.forEach((r, i) => add(r.fn, { end: r.end, kind: 2, i }));
  });
  const order = [...events.keys()].sort((a, b) => a - b);
  for (const k of order) events.get(k)!.evs.sort((a, b) => a.end - b.end || a.kind - b.kind || a.i - b.i);

  /** The best path found per provider call and category. */
  const best = new Map<string, { m: ModelCall; cat: string; path: Hop[] }>();
  const found = (m: ModelCall, cat: string, path: Hop[]) => {
    if (path.length > MAX_FLOW_HOPS + 1) return;
    const k = `${m.key}|${cat}`;
    const b = best.get(k);
    if (!b || path.length < b.path.length) best.set(k, { m, cat, path });
  };
  const callHop = (file: number, c: CallRec): Hop => ({ label: c.callee, file, line: c.line });

  /** One pass over a function: updates its summary and records flows found. Returns whether the summary grew. */
  const analyse = (key: number): boolean => {
    const { file, evs } = events.get(key)!;
    const idx = files[file].idx;
    const self = summary(key);
    let grew = false;
    const vars = new Map<string, Taint>();
    if (key >= 0) fns[key].rec.params.forEach((p, i) => {
      for (const b of p.binds) {
        const t = vars.get(b) ?? new Map();
        t.set(`p${i}`, []);
        vars.set(b, t);
      }
    });
    const results = new Map<number, Taint>();
    const slotTaint = (slot: number): Taint => {
      const s = idx.slots[slot];
      const t: Taint = new Map();
      for (const id of s.idents) merge(t, vars.get(id));
      for (const r of s.pii) merge(t, new Map([[`d:${r.cat}`, [{ label: r.text, file, line: r.line }]]]));
      for (const ci of s.calls) merge(t, results.get(ci));
      return t;
    };
    const sinkInto = (param: string, m: ModelCall, path: Hop[]) => {
      const i = Number(param.slice(1));
      const xs = self.sinks.get(i) ?? new Map<string, Hop[]>();
      if (xs.has(m.key) || xs.size >= MAX_SINKS_PER_PARAM || path.length > MAX_FLOW_HOPS) return;
      xs.set(m.key, path);
      self.sinks.set(i, xs);
      grew = true;
    };
    for (const ev of evs) {
      if (ev.kind === 1) {
        const a = idx.assigns[ev.i];
        const t = slotTaint(a.slot);
        for (const target of a.targets) {
          const v = vars.get(target.name) ?? new Map();
          merge(v, t);
          if (target.pii) merge(v, new Map([[`d:${target.pii.cat}`, [{ label: target.pii.text, file, line: target.pii.line }]]]));
          vars.set(target.name, v);
        }
        continue;
      }
      if (ev.kind === 2) {
        if (merge(self.rets, slotTaint(idx.returns[ev.i].slot))) grew = true;
        continue;
      }
      const c = idx.calls[ev.i];
      const args = c.args.map((a) => ({ kw: a.kw, t: slotTaint(a.slot) }));
      const m = model.get(modelKey(file, ev.i));
      const hop = callHop(file, c);
      if (m) {
        for (const { t } of args)
          for (const [label, path] of t) {
            if (label.startsWith("d:")) found(m, label.slice(2), [...path, hop]);
            else sinkInto(label, m, [...path, hop]);
          }
        results.set(ev.i, new Map());
        continue;
      }
      const ts = targets[file][ev.i];
      if (!ts.length) {
        const r: Taint = new Map();
        if (!isRedacting(c.name)) for (const { t } of args) merge(r, t);
        results.set(ev.i, r);
        continue;
      }
      const r: Taint = new Map();
      for (const h of ts) {
        const callee = fns[h].rec;
        const hs = summaries.get(h);
        const shift = callee.selfParam && c.recv ? 1 : 0;
        const paramOf = (j: number, kw: string | null) => (kw ? callee.params.findIndex((p) => p.name === kw) : j + shift);
        args.forEach(({ kw, t }, j) => {
          const k = paramOf(j, kw);
          const sinks = k >= 0 ? hs?.sinks.get(k) : undefined;
          if (sinks)
            for (const [mk, hpath] of sinks) {
              const mc = model.get(mk)!;
              for (const [label, path] of t) {
                const full = [...path, hop, ...hpath];
                if (label.startsWith("d:")) found(mc, label.slice(2), full);
                else sinkInto(label, mc, full);
              }
            }
          if (k >= 0 && hs?.rets.has(`p${k}`)) merge(r, t, [hop]);
        });
        if (hs) for (const [label, path] of hs.rets) if (label.startsWith("d:")) merge(r, new Map([[label, path]]), [hop]);
      }
      results.set(ev.i, r);
    }
    return grew;
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let grew = false;
    for (const key of order) {
      if (timeUp()) return { ...empty, findings: [] };
      if (analyse(key)) grew = true;
    }
    if (!grew) break;
  }

  for (const { m, cat, path } of [...best.values()].sort((a, b) => a.m.file - b.m.file || a.m.ci - b.m.ci || a.cat.localeCompare(b.cat))) {
    const c = files[m.file].idx.calls[m.ci];
    const head = `${CALL_GRAPH_LABEL} ${cat} reaches ${m.provider}: `;
    const kept = path.filter((h, i) => i === 0 || h.label !== path[i - 1].label || h.file !== path[i - 1].file || h.line !== path[i - 1].line);
    const hops = kept.map((h) => `${h.label} (${at(h.file, h.line)})`);
    const full = hops.join(" → ");
    const shown = fit(hops, SNIPPET_MAX - head.length);
    // M11d: every hop as data, for the diff; the evidence stays for people and may elide (or cut) the middle.
    const flowPath: FlowPath = { hops: kept.map((h) => ({ file: files[h.file].path, line: h.line, label: hopLabel(h.label) })), elided: shown !== full || (head + shown).length > SNIPPET_MAX };
    push(out, { detector: DATA_FLOW_DETECTOR, subject: `${PII_FLOW_PREFIX}${cat}:${m.provider}`, file: files[m.file].path, line: c.line, confidence: "medium", evidence: head + shown, flowPath });
  }
  return { findings: out, flows: best.size, modelCalls: model.size, logged, timeCapHit: false };
}

/**
 * For each function, the first logging call held directly by it or by a function it is written in, climbing through
 * anonymous or argument functions up to and including the nearest named function, never to module level; else null.
 */
function enclosingLoggers(fns: FnRec[], direct: Map<number, CallRec>): (CallRec | null)[] {
  const out: (CallRec | null | undefined)[] = new Array(fns.length).fill(undefined);
  const chain: number[] = [];
  for (let i = 0; i < fns.length; i++) {
    let x = i;
    let found: CallRec | null = null;
    for (;;) {
      if (out[x] !== undefined) {
        found = out[x]!;
        break;
      }
      chain.push(x);
      const d = direct.get(x);
      if (d) {
        found = d;
        break;
      }
      const rec = fns[x];
      if ((rec.name && rec.argOf < 0) || rec.parent < 0) break;
      x = rec.parent;
    }
    for (const y of chain) out[y] = found;
    chain.length = 0;
  }
  return out as (CallRec | null)[];
}

function push(out: RawFinding[], x: { detector: { id: string; version: string; category: RawFinding["category"] }; subject: string; file: string; line: number; confidence: RawFinding["confidence"]; evidence: string; flowPath?: FlowPath }) {
  const f: RawFinding = {
    detectorId: x.detector.id,
    detectorVersion: x.detector.version,
    category: x.detector.category,
    subject: x.subject.slice(0, 200),
    filePath: x.file,
    lineStart: x.line,
    lineEnd: x.line,
    evidence: snippet(x.evidence),
    confidence: x.confidence,
    basis: "inferred",
    context: contextOf(x.file),
    ...(x.flowPath ? { flowPath: x.flowPath } : {}),
  };
  if (rawFindingSchema.safeParse(f).success) out.push(f);
}
