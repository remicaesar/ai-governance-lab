/**
 * One file's part of the call graph (M11a): its function definitions, call
 * sites, imports and tool-dispatch sites, read from a tree-sitter syntax tree
 * into plain data so the tree can be freed at once. Nothing here runs or
 * evaluates repository code; it only reads node types, fields and text.
 *
 * Positions are the parser's indices into the file's text: they are only
 * compared within one file, to order calls and test containment.
 */
import type { Node } from "@vscode/tree-sitter-wasm";

export const LANGS = ["javascript", "typescript", "tsx", "python", "go"] as const;
export type Lang = (typeof LANGS)[number];

/** The grammar for a path, or null when the call graph has none (Ruby, Java, Kotlin, C#, Rust, PHP: the count heuristic stays). */
export function langOf(path: string): Lang | null {
  if (/\.tsx$/i.test(path)) return "tsx";
  if (/\.[cm]?ts$/i.test(path)) return "typescript";
  if (/\.[cm]?jsx?$/i.test(path)) return "javascript";
  if (/\.py$/i.test(path)) return "python";
  if (/\.go$/i.test(path)) return "go";
  return null;
}

/** A function or method. `parent` is the enclosing function's index, -1 at module level. */
export type FnRec = {
  name: string | null;
  cls: string | null;
  line: number;
  start: number;
  end: number;
  parent: number;
  /** The conditional region the function expression sits in, for the implicit edge from its parent (see CallRec.block*). */
  blockStart: number;
  blockEnd: number;
  /** The call this anonymous function is an argument of (a callback), else -1. */
  argOf: number;
};

/** A call site. `fn` is the enclosing function's index, -1 at module level. */
export type CallRec = {
  fn: number;
  line: number;
  start: number;
  end: number;
  /** The callee expression, whitespace removed: `stripe.refunds.create`, `issueRefund`. */
  callee: string;
  /** The called name: the identifier, or the last property of a member call. */
  name: string;
  /** For a member call, the root of the receiver chain (`stripe` in `stripe.refunds.create`, `this`, `self`); null for a plain call. */
  recv: string | null;
  /** Whether the receiver is a bare identifier (`issue_payout.invoke`, `ns.f`), not a chain. */
  recvIsIdent: boolean;
  /**
   * The region the call runs in unconditionally relative to what comes before
   * it: its nearest enclosing block, branch or function. A gate call earlier
   * in the same function dominates a later call when the later call is inside
   * the gate call's region (graph.ts).
   */
  blockStart: number;
  blockEnd: number;
  /**
   * The nearest enclosing block or function, ignoring branches inside
   * expressions: a gate call here guards some of the calls after it in this
   * block (`if (amount > LIMIT && !(await approve())) continue;` guards the
   * refund above the limit only), which is how a gate that only covers part
   * of the paths is still seen (graph.ts, "gates on other paths").
   */
  stmtStart: number;
  stmtEnd: number;
  /** Identifiers passed as arguments (a handler passed by name: `registerTool("x", schema, handleX)`). */
  identArgs: string[];
};

export type ImportRec = { local: string; source: string; imported: string };

/**
 * A tool name used to dispatch a tool call: compared in a condition, a `case`
 * label, or a key of a dispatch map. The handler is the region it guards
 * (fn, start..end), or the map entry's target.
 */
export type DispatchRec = { value: string; line: number; fn: number; start: number; end: number; targetName: string | null; targetFn: number };

export type FileIndex = { fns: FnRec[]; calls: CallRec[]; imports: ImportRec[]; dispatch: DispatchRec[] };

type Spec = {
  fn: Set<string>;
  call: string;
  block: Set<string>;
  args: Set<string>;
  str: Set<string>;
  cls: Set<string>;
};

const JS: Spec = {
  fn: new Set(["function_declaration", "generator_function_declaration", "function_expression", "function", "generator_function", "arrow_function", "method_definition"]),
  call: "call_expression",
  block: new Set(["statement_block", "program", "switch_case", "switch_default", "class_body"]),
  args: new Set(["arguments"]),
  str: new Set(["string"]),
  cls: new Set(["class_declaration", "class", "abstract_class_declaration"]),
};
const PY: Spec = {
  fn: new Set(["function_definition", "lambda"]),
  call: "call",
  block: new Set(["block", "module", "case_clause"]),
  args: new Set(["argument_list"]),
  str: new Set(["string"]),
  cls: new Set(["class_definition"]),
};
const GO: Spec = {
  fn: new Set(["function_declaration", "method_declaration", "func_literal"]),
  call: "call_expression",
  block: new Set(["block", "source_file", "expression_case", "default_case", "type_case", "communication_case"]),
  args: new Set(["argument_list"]),
  str: new Set(["interpreted_string_literal", "raw_string_literal"]),
  cls: new Set(),
};
const SPEC: Record<Lang, Spec> = { javascript: JS, typescript: JS, tsx: JS, python: PY, go: GO };

/** Branching parents: a child other than the condition runs only sometimes. */
const BRANCH = new Set([
  "if_statement",
  "elif_clause",
  "else_clause",
  "while_statement",
  "do_statement",
  "for_statement",
  "for_in_statement",
  "for_of_statement",
  "for_range_loop",
  "ternary_expression",
  "conditional_expression",
  "catch_clause",
  "except_clause",
  "finally_clause",
  "select_statement",
]);
/** Field names of a branching parent that always run first. */
const ALWAYS = new Set(["condition", "initializer", "left", "right_hand_side", "value"]);
const LOGICAL = new Set(["&&", "||", "??", "and", "or"]);
const EQ = new Set(["===", "=="]);
const NE = new Set(["!==", "!="]);
const TOOL_NAME = /^[A-Za-z_][\w.-]{0,63}$/;
/** Calls whose callee is wider than this are cut: the text is for display and matching. */
const MAX_CALLEE = 120;

const compact = (s: string) => s.replace(/\s+/g, "");
const line = (n: Node) => n.startPosition.row + 1;
const unquote = (s: string) => s.replace(/^[rRbBuUfF]{0,2}(['"`]{1,3})([\s\S]*)\1$/, "$2");

/** The operator of a binary or comparison node: its `operator` field, else its first anonymous child. */
function operatorOf(n: Node): string | null {
  const op = n.childForFieldName("operator");
  if (op) return op.text;
  for (let i = 0; i < n.childCount; i++) {
    const c = n.child(i);
    if (c && !c.isNamed) return c.text;
  }
  return null;
}

/**
 * Whether the child at `field` (its named index `nth`) runs only sometimes
 * under `parent`: a branch other than the condition, the right side of && or ||.
 */
function conditional(parent: Node, field: string | null, nth: number): boolean {
  if (BRANCH.has(parent.type)) {
    if (parent.type === "conditional_expression") return nth !== 1; // Python: a if cond else b
    return !(field && ALWAYS.has(field));
  }
  if (parent.type === "binary_expression" || parent.type === "boolean_operator") {
    const op = operatorOf(parent);
    return op !== null && LOGICAL.has(op) && field === "right";
  }
  return false;
}

/** The callee's name, receiver root and whether the receiver is a bare identifier. */
function calleeParts(f: Node): { name: string; recv: string | null; recvIsIdent: boolean } {
  const member = f.type === "member_expression" || f.type === "attribute" || f.type === "selector_expression";
  if (!member) return { name: f.type === "identifier" ? f.text : "", recv: null, recvIsIdent: false };
  const prop = f.childForFieldName("property") ?? f.childForFieldName("attribute") ?? f.childForFieldName("field");
  let obj = f.childForFieldName("object") ?? f.childForFieldName("operand");
  const recvIsIdent = !!obj && (obj.type === "identifier" || obj.type === "this" || obj.type === "package_identifier");
  while (obj && (obj.type === "member_expression" || obj.type === "attribute" || obj.type === "selector_expression")) obj = obj.childForFieldName("object") ?? obj.childForFieldName("operand");
  const recv = obj && (obj.type === "identifier" || obj.type === "this" || obj.type === "package_identifier") ? obj.text : null;
  return { name: prop?.text ?? "", recv, recvIsIdent };
}

/** The name a function definition or expression goes by (from its own name, else from what it is assigned to), and its class. */
function fnName(n: Node, p: Node | null, lang: Lang, cls: string | null): { name: string | null; cls: string | null } {
  let name: string | null = n.childForFieldName("name")?.text ?? null;
  if (!name && p) {
    if (p.type === "variable_declarator") {
      const v = p.childForFieldName("name");
      name = v?.type === "identifier" ? v.text : null;
    } else if (p.type === "pair") name = unquote(p.childForFieldName("key")?.text ?? "") || null;
    else if (p.type === "assignment_expression") {
      const left = p.childForFieldName("left");
      name = left?.type === "member_expression" ? (left.childForFieldName("property")?.text ?? null) : left?.type === "identifier" ? left.text : null;
    } else if (p.type === "public_field_definition" || p.type === "field_definition") name = (p.childForFieldName("name") ?? p.childForFieldName("property"))?.text ?? null;
  }
  if (lang === "go" && n.type === "method_declaration") {
    const recv = n.childForFieldName("receiver")?.text ?? "";
    return { name, cls: /\*?\s*([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*\)\s*$/.exec(recv)?.[1] ?? null };
  }
  return { name, cls: n.type === "method_definition" || lang === "python" ? cls : null };
}

function imports(n: Node, lang: Lang, out: ImportRec[]) {
  if (lang === "python") {
    if (n.type === "import_from_statement") {
      const mod = n.childForFieldName("module_name")?.text ?? "";
      for (const c of n.childrenForFieldName("name")) {
        if (!c) continue;
        if (c.type === "aliased_import") out.push({ local: c.childForFieldName("alias")?.text ?? "", source: mod, imported: c.childForFieldName("name")?.text ?? "" });
        else out.push({ local: c.text, source: mod, imported: c.text });
      }
    } else if (n.type === "import_statement") {
      for (const c of n.childrenForFieldName("name")) {
        if (!c) continue;
        if (c.type === "aliased_import") out.push({ local: c.childForFieldName("alias")?.text ?? "", source: c.childForFieldName("name")?.text ?? "", imported: "*" });
        else out.push({ local: c.text.split(".")[0], source: c.text, imported: "*" });
      }
    }
    return;
  }
  if (lang === "go") {
    if (n.type !== "import_spec") return;
    const source = unquote(n.childForFieldName("path")?.text ?? "");
    const alias = n.childForFieldName("name")?.text;
    if (source && alias !== "_" && alias !== ".") out.push({ local: alias ?? source.split("/").pop()!, source, imported: "*" });
    return;
  }
  if (n.type === "import_statement") {
    const source = unquote(n.childForFieldName("source")?.text ?? "");
    for (let i = 0; i < n.namedChildCount; i++) {
      const clause = n.namedChild(i);
      if (clause?.type !== "import_clause") continue;
      for (let j = 0; j < clause.namedChildCount; j++) {
        const c = clause.namedChild(j);
        if (!c) continue;
        if (c.type === "identifier") out.push({ local: c.text, source, imported: "default" });
        else if (c.type === "namespace_import") out.push({ local: c.namedChild(0)?.text ?? "", source, imported: "*" });
        else if (c.type === "named_imports") {
          for (let k = 0; k < c.namedChildCount; k++) {
            const s = c.namedChild(k);
            if (s?.type !== "import_specifier") continue;
            const name = s.childForFieldName("name")?.text ?? "";
            out.push({ local: s.childForFieldName("alias")?.text ?? name, source, imported: name });
          }
        }
      }
    }
  } else if (n.type === "variable_declarator") {
    // const x = require("./x") / const { a, b: c } = require("./x")
    const v = n.childForFieldName("value");
    if (v?.type !== "call_expression" || v.childForFieldName("function")?.text !== "require") return;
    const arg = v.childForFieldName("arguments")?.namedChild(0);
    if (!arg || arg.type !== "string") return;
    const source = unquote(arg.text);
    const pat = n.childForFieldName("name");
    if (pat?.type === "identifier") out.push({ local: pat.text, source, imported: "*" });
    else if (pat?.type === "object_pattern") {
      for (let k = 0; k < pat.namedChildCount; k++) {
        const p = pat.namedChild(k);
        if (p?.type === "shorthand_property_identifier_pattern") out.push({ local: p.text, source, imported: p.text });
        else if (p?.type === "pair_pattern") out.push({ local: p.childForFieldName("value")?.text ?? "", source, imported: unquote(p.childForFieldName("key")?.text ?? "") });
      }
    }
  }
}

/**
 * The handler region a tool-name string guards, when it is a dispatch: a
 * `case` label (the case), an equality in a condition (the branch it guards),
 * or an inequality in a condition whose branch leaves (`if (name !== "x")
 * continue;`: the rest of the enclosing block). Null when the string is not a
 * dispatch (a schema's `name: "x"`, a log message).
 */
function dispatchRegion(s: Node): [number, number] | null {
  let p = s.parent;
  if (p && (p.type === "string" || p.type === "concatenated_string")) {
    s = p;
    p = s.parent;
  }
  if (!p) return null;
  // case "x": (JS switch_case value; Go expression_case value list; Python match case pattern)
  if (p.type === "switch_case") return p.childForFieldName("value")?.id === s.id ? [p.startIndex, p.endIndex] : null;
  if (p.type === "expression_list" && p.parent?.type === "expression_case") return [p.parent.startIndex, p.parent.endIndex];
  if (p.type === "case_pattern") {
    const clause = p.parent;
    return clause?.type === "case_clause" ? [clause.startIndex, clause.endIndex] : null;
  }
  // name === "x" / name == "x" / name != "x"
  let op: string | null = null;
  if (p.type === "binary_expression" || p.type === "comparison_operator") op = operatorOf(p);
  if (!op || (!EQ.has(op) && !NE.has(op))) return null;
  let cond: Node = p;
  let up = p.parent;
  while (up && (up.type === "parenthesized_expression" || ((up.type === "binary_expression" || up.type === "boolean_operator") && LOGICAL.has(operatorOf(up) ?? "")))) {
    cond = up;
    up = up.parent;
  }
  if (!up || (up.type !== "if_statement" && up.type !== "elif_clause") || up.childForFieldName("condition")?.id !== cond.id) return null;
  if (EQ.has(op)) {
    const then = up.childForFieldName("consequence");
    return then ? [then.startIndex, then.endIndex] : null;
  }
  const block = up.parent;
  return block ? [up.endIndex, block.endIndex] : null;
}

/** A dispatch map entry `{ issue_refund: issueRefund }` / `{"issue_refund": issue_refund}` / Go `"x": handleX`: key and value nodes. */
function mapEntry(n: Node): { key: string; value: Node } | null {
  if (n.type === "pair") {
    const k = n.childForFieldName("key");
    const v = n.childForFieldName("value");
    if (!k || !v) return null;
    return { key: unquote(k.text), value: v };
  }
  if (n.type === "keyed_element") {
    const k = n.namedChild(0);
    const v = n.namedChild(1);
    if (!k || !v) return null;
    return { key: unquote(k.text), value: v.type === "literal_element" ? (v.namedChild(0) ?? v) : v };
  }
  return null;
}

/** At most this many tool-name strings are read as dispatch sites in one file (each looks at a few ancestors). */
const MAX_DISPATCH_STRINGS = 200;

/**
 * Reads one parsed file. `tools` are the tool names the scan found: only
 * strings naming one of them are kept as dispatch sites.
 *
 * One pre-order walk with an explicit stack that carries each node's context
 * down (enclosing function, region, block, class, parent, the call whose
 * arguments it is): tree-sitter finds a node's parent by walking down from
 * the root, so climbing ancestors per node would cost time cubic in the
 * nesting depth, and a hostile file could stall the scan past its time cap.
 */
export function extract(root: Node, lang: Lang, tools: ReadonlySet<string>): FileIndex {
  const spec = SPEC[lang];
  const out: FileIndex = { fns: [], calls: [], imports: [], dispatch: [] };
  type Frame = { n: Node; p: Node | null; fn: number; region: [number, number]; block: [number, number]; cls: string | null; argOf: number; argsOf: number };
  const whole: [number, number] = [root.startIndex, root.endIndex];
  const stack: Frame[] = [{ n: root, p: null, fn: -1, region: whole, block: whole, cls: null, argOf: -1, argsOf: -1 }];
  let dispatchStrings = 0;
  while (stack.length) {
    const ctx = stack.pop()!;
    const n = ctx.n;
    let inner = ctx.fn;
    let callIdx = -1;
    if (spec.fn.has(n.type)) {
      const { name, cls } = fnName(n, ctx.p, lang, ctx.cls);
      out.fns.push({ name, cls, line: line(n), start: n.startIndex, end: n.endIndex, parent: ctx.fn, blockStart: ctx.region[0], blockEnd: ctx.region[1], argOf: ctx.argOf });
      inner = out.fns.length - 1;
    } else if (n.type === spec.call) {
      const f = n.childForFieldName("function");
      if (f) {
        const { name, recv, recvIsIdent } = calleeParts(f);
        const args = n.childForFieldName("arguments");
        const identArgs: string[] = [];
        for (let i = 0; args && i < args.namedChildCount; i++) {
          const a = args.namedChild(i);
          if (a?.type === "identifier") identArgs.push(a.text);
        }
        callIdx = out.calls.length;
        out.calls.push({ fn: ctx.fn, line: line(n), start: n.startIndex, end: n.endIndex, callee: compact(f.text).slice(0, MAX_CALLEE), name, recv, recvIsIdent, blockStart: ctx.region[0], blockEnd: ctx.region[1], stmtStart: ctx.block[0], stmtEnd: ctx.block[1], identArgs });
      }
    } else if (spec.str.has(n.type) && tools.size && dispatchStrings < MAX_DISPATCH_STRINGS) {
      const value = unquote(n.text);
      if (TOOL_NAME.test(value) && tools.has(value)) {
        dispatchStrings++;
        const region = dispatchRegion(n);
        if (region) out.dispatch.push({ value, line: line(n), fn: ctx.fn, start: region[0], end: region[1], targetName: null, targetFn: -1 });
      }
    }
    if (tools.size) {
      const e = mapEntry(n);
      if (e && TOOL_NAME.test(e.key) && tools.has(e.key)) {
        if (e.value.type === "identifier") out.dispatch.push({ value: e.key, line: line(n), fn: ctx.fn, start: n.startIndex, end: n.endIndex, targetName: e.value.text, targetFn: -1 });
        else if (spec.fn.has(e.value.type)) out.dispatch.push({ value: e.key, line: line(n), fn: ctx.fn, start: n.startIndex, end: n.endIndex, targetName: null, targetFn: -2 });
      }
    }
    imports(n, lang, out.imports);
    // The children's context.
    const own: [number, number] = [n.startIndex, n.endIndex];
    const boundary = spec.block.has(n.type) || spec.fn.has(n.type);
    const cls = spec.cls.has(n.type) ? (n.childForFieldName("name")?.text ?? null) : spec.fn.has(n.type) ? null : ctx.cls;
    const kids: Frame[] = [];
    for (let i = 0, nth = 0; i < n.childCount; i++) {
      const c = n.child(i);
      if (!c || !c.isNamed) continue;
      const field = n.fieldNameForChild(i);
      const region: [number, number] = boundary ? own : conditional(n, field, nth) ? [c.startIndex, c.endIndex] : ctx.region;
      kids.push({ n: c, p: n, fn: inner, region, block: boundary ? own : ctx.block, cls, argOf: ctx.argsOf, argsOf: callIdx >= 0 && field === "arguments" ? callIdx : -1 });
      nth++;
    }
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  // A map entry whose value is a function expression (marked -2 above): the first function that starts inside the entry.
  for (const d of out.dispatch) if (d.targetFn === -2) d.targetFn = out.fns.findIndex((f) => f.start >= d.start && f.start < d.end);
  return out;
}
