/**
 * One file's part of the call graph (M11a): its function definitions, call
 * sites, imports and tool-dispatch sites, read from a tree-sitter syntax tree
 * into plain data so the tree can be freed at once. Nothing here runs or
 * evaluates repository code; it only reads node types, fields and text.
 *
 * Positions are the parser's indices into the file's text: they are only
 * compared within one file, to order calls and test containment.
 *
 * M11b adds what the data flow (./dataflow.ts) needs, in the same walk: each
 * function's parameters, and the value slots of the file (a call's
 * arguments, an assignment's right side, a returned expression) with the
 * identifiers, personal-data reads and nested calls directly in each.
 *
 * M11d adds bindings: what a name, a class field or a `self.`/`this.`
 * attribute is assigned, reduced to the root of the value (`new Anthropic()`,
 * `ollama.Client()`, `Assistant()`, an alias), so the data flow can tell an
 * SDK client from a repository wrapper by what the receiver is bound to.
 */
import type { Node } from "@vscode/tree-sitter-wasm";
import { piiCategory } from "../detectors/data";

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
  /** Its parameters in order (M11b). */
  params: ParamRec[];
  /** A Python method whose first parameter is `self` or `cls`: a call through a receiver passes its first argument as the second parameter. */
  selfParam: boolean;
};

/** A parameter (M11b): its own name when it is a plain name (a keyword argument can name it), and every name it binds (a destructuring pattern binds several). */
export type ParamRec = { name: string | null; binds: string[] };

/** A read of a field, key or name that indicates personal data (M11b; the personal-data detector's names): `customer.email`, `row["phone"]`, `user.get("email")`, a variable `dateOfBirth`. */
export type PiiRead = { cat: string; text: string; line: number };

/**
 * A value slot (M11b): one argument of a call, the right side of an
 * assignment, or a returned expression. It holds the identifiers and
 * personal-data reads directly in it, and the calls whose results it takes,
 * but not what lies inside those calls' own arguments (their slots) or inside
 * a nested function (its own body). The callee of a nested call is in it, so a
 * receiver's value flows into a library call's result (`text.trim()`).
 */
export type SlotRec = { idents: string[]; pii: PiiRead[]; calls: number[] };
/** An argument: its keyword (Python `f(text=x)`), if any, and its slot. */
export type ArgRec = { kw: string | null; slot: number };
/**
 * An assignment, declaration or loop binding (M11b): the names it binds and
 * the slot of the value. `end` orders it among the function's calls (the
 * value's end, so a loop variable is bound before its body runs). A name
 * bound from a personal-data key (`const { email: to } = user`) carries that read.
 */
export type AssignRec = { fn: number; end: number; line: number; targets: { name: string; pii: PiiRead | null }[]; slot: number };
/** A returned value (M11b; an arrow function's expression body too). */
export type ReturnRec = { fn: number; end: number; slot: number };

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
  /** Its arguments in order, each with its value slot (M11b). */
  args: ArgRec[];
};

export type ImportRec = { local: string; source: string; imported: string };

/**
 * A binding (M11d): a plain name, or a member of a class (`self.model = …` or
 * `this.client = …` in a method, a class field, a Python class attribute),
 * and the root of the value it is given. `head` is the value's root name (the
 * constructor's or callee's root for `new X()`, `x.Y()`, `X()`, `&X{}`; the
 * name itself for an alias or a member read), `ctor` the constructed or
 * called name (null for an alias), `read` whether the value is a member read
 * (`assistant.client`) rather than the name itself. Nothing is evaluated: a
 * value whose root is not a plain name (a literal, a subscript, a call's
 * result called again) is not recorded.
 */
export type BindRec = { fn: number; cls: string | null; name: string; member: boolean; head: string; ctor: string | null; read: boolean; line: number };

/**
 * A tool name used to dispatch a tool call: compared in a condition, a `case`
 * label, or a key of a dispatch map. The handler is the region it guards
 * (fn, start..end), or the map entry's target.
 */
export type DispatchRec = { value: string; line: number; fn: number; start: number; end: number; targetName: string | null; targetFn: number };

export type FileIndex = { fns: FnRec[]; calls: CallRec[]; imports: ImportRec[]; dispatch: DispatchRec[]; slots: SlotRec[]; assigns: AssignRec[]; returns: ReturnRec[]; binds: BindRec[] };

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

/** Data flow (M11b): the node types read as names, members and subscripts, and those that bind a value. */
const NAME_READ = new Set(["identifier", "shorthand_property_identifier"]);
const MEMBER = new Set(["member_expression", "attribute", "selector_expression"]);
const SUBSCRIPT = new Set(["subscript_expression", "subscript", "index_expression"]);
const BIND = new Set(["identifier", "shorthand_property_identifier_pattern"]);
/** Assignments and loop bindings: [the field naming what is bound, the field holding the value]. */
const ASSIGN: Record<string, [string, string]> = {
  variable_declarator: ["name", "value"],
  assignment_expression: ["left", "right"],
  augmented_assignment_expression: ["left", "right"],
  assignment: ["left", "right"],
  augmented_assignment: ["left", "right"],
  short_var_declaration: ["left", "right"],
  assignment_statement: ["left", "right"],
  var_spec: ["name", "value"],
  for_in_statement: ["left", "right"],
  for_statement: ["left", "right"],
  range_clause: ["left", "right"],
};
const STATEMENT_BODY = new Set(["statement_block", "block"]);
/** Bounds per slot, so a hostile line cannot make one slot large: what is past them is dropped (fewer flows, never more). */
const MAX_SLOT_IDENTS = 64;
const MAX_SLOT_PII = 16;
const MAX_SLOT_CALLS = 32;
/** At most this many nodes of one parameter list are read for the names it binds. */
const MAX_PARAM_NODES = 200;
const PII_TEXT = 60;
const GETTER = /^get_?([A-Za-z]\w*)$/;

/** The names a pattern binds (`{ a, b: c }`, `[x, ...rest]`, `a`), not its keys, types or defaults; at most `budget` nodes read. */
function bindsOf(n: Node | null, budget: { left: number }): string[] {
  const out: string[] = [];
  const stack: Node[] = n ? [n] : [];
  while (stack.length && budget.left-- > 0) {
    const x = stack.pop()!;
    if (BIND.has(x.type)) {
      out.push(x.text);
      continue;
    }
    for (let i = x.childCount - 1; i >= 0; i--) {
      const c = x.child(i);
      const f = x.fieldNameForChild(i);
      if (!c || !c.isNamed || f === "type" || f === "key" || f === "right" || (f === "value" && x.type !== "pair_pattern")) continue;
      stack.push(c);
    }
  }
  return out;
}

/** A function's parameters, in order (M11b). */
function paramsOf(n: Node, lang: Lang, cls: string | null): { params: ParamRec[]; selfParam: boolean } {
  const budget = { left: MAX_PARAM_NODES };
  const list = n.childForFieldName("parameters");
  const single = n.childForFieldName("parameter");
  const params: ParamRec[] = [];
  if (single) params.push({ name: single.type === "identifier" ? single.text : null, binds: bindsOf(single, budget) });
  for (let i = 0; list && i < list.namedChildCount && budget.left > 0; i++) {
    const c = list.namedChild(i)!;
    if (c.type === "comment" || c.type === "keyword_separator" || c.type === "positional_separator") continue;
    if (lang === "go") {
      const names = c.childrenForFieldName("name").filter((x): x is Node => !!x);
      if (!names.length) params.push({ name: null, binds: [] });
      for (const x of names) params.push({ name: x.text, binds: [x.text] });
      continue;
    }
    const pat = c.childForFieldName("pattern") ?? c.childForFieldName("name") ?? c.childForFieldName("left") ?? (c.type === "typed_parameter" ? c.namedChild(0) : null) ?? c;
    params.push({ name: pat.type === "identifier" ? pat.text : null, binds: bindsOf(pat, budget) });
  }
  return { params, selfParam: lang === "python" && cls !== null && (params[0]?.name === "self" || params[0]?.name === "cls") };
}

/** M11d: wrappers a value's root may sit inside, and how far a member chain is followed to its root. */
const VALUE_WRAPPERS = new Set(["await_expression", "parenthesized_expression", "non_null_expression", "as_expression", "satisfies_expression", "type_assertion", "unary_expression", "pointer_type"]);
const MAX_CHAIN = 64;
const SELF = new Set(["this", "self"]);

/** The root name of a member chain (`genai.models` → genai) and its last name; null when the root is not a plain name or the chain is too deep. */
function chainOf(n: Node): { head: string; last: string } | null {
  const last = MEMBER.has(n.type) ? ((n.childForFieldName("property") ?? n.childForFieldName("attribute") ?? n.childForFieldName("field"))?.text ?? null) : n.type === "identifier" || n.type === "package_identifier" || n.type === "type_identifier" ? n.text : null;
  let x: Node | null = n;
  for (let i = 0; x && MEMBER.has(x.type); i++) {
    if (i >= MAX_CHAIN) return null;
    x = x.childForFieldName("object") ?? x.childForFieldName("operand");
  }
  if (!x || !last || (x.type !== "identifier" && x.type !== "package_identifier" && x.type !== "type_identifier" && x.type !== "this")) return null;
  return { head: x.text, last };
}

/** The root of an assigned value (M11d; see BindRec): `new X()`, `x.Y()`, `X()`, Go `&X{}` / `pkg.X{}`, an alias or a member read. */
function valueRoot(v: Node | null): { head: string; ctor: string | null; read: boolean } | null {
  for (let i = 0; v && VALUE_WRAPPERS.has(v.type) && i < 8; i++) v = v.childForFieldName("argument") ?? v.childForFieldName("operand") ?? v.childForFieldName("expression") ?? v.namedChild(0);
  if (!v) return null;
  let called: Node | null = null;
  if (v.type === "new_expression") called = v.childForFieldName("constructor");
  else if (v.type === "call_expression" || v.type === "call") called = v.childForFieldName("function");
  else if (v.type === "composite_literal") {
    const t = v.childForFieldName("type");
    if (t?.type === "type_identifier") return { head: t.text, ctor: t.text, read: false };
    if (t?.type === "qualified_type") {
      const pkg = t.childForFieldName("package")?.text;
      const name = t.childForFieldName("name")?.text;
      return pkg && name ? { head: pkg, ctor: name, read: false } : null;
    }
    return null;
  }
  if (called) {
    const c = chainOf(called);
    return c ? { head: c.head, ctor: c.last, read: false } : null;
  }
  if (v.type === "identifier" || MEMBER.has(v.type)) {
    const c = chainOf(v);
    return c ? { head: c.head, ctor: null, read: MEMBER.has(v.type) } : null;
  }
  return null;
}

/** What an assignment's left side binds (M11d): a plain name (Go: a one-name list), or a member of `this`/`self`; null for anything else. */
function bindTarget(left: Node | null): { name: string; member: boolean } | null {
  if (left?.type === "expression_list" || left?.type === "pattern_list") left = left.namedChildCount === 1 ? left.namedChild(0) : null;
  if (!left) return null;
  if (left.type === "identifier") return { name: left.text, member: false };
  if (!MEMBER.has(left.type)) return null;
  const obj = left.childForFieldName("object") ?? left.childForFieldName("operand");
  const prop = left.childForFieldName("property") ?? left.childForFieldName("attribute") ?? left.childForFieldName("field");
  return obj && prop && SELF.has(obj.text) && (obj.type === "this" || obj.type === "identifier") ? { name: prop.text, member: true } : null;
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
  const out: FileIndex = { fns: [], calls: [], imports: [], dispatch: [], slots: [], assigns: [], returns: [], binds: [] };
  /** M11d: the class a binding belongs to: the class body it is written in, else the class of the method it is in (climbing out of closures). */
  const classOf = (fn: number, bodyCls: string | null) => {
    if (bodyCls) return bodyCls;
    for (let x = fn; x >= 0; x = out.fns[x].parent) if (out.fns[x].cls) return out.fns[x].cls;
    return null;
  };
  const addBind = (fn: number, bodyCls: string | null, target: { name: string; member: boolean } | null, value: Node | null, at: number) => {
    const root = target ? valueRoot(value) : null;
    if (!target || !root) return;
    // A plain name in a class body is a class attribute (Python `client = OpenAI()`, read as `self.client`).
    const member = target.member || bodyCls !== null;
    const cls = member ? classOf(fn, bodyCls) : null;
    if (member && !cls) return;
    out.binds.push({ fn, cls, name: target.name, member, head: root.head, ctor: root.ctor, read: root.read, line: at });
  };
  /**
   * M11b context: the innermost value slot (-1: none), the assignment whose
   * bound names this node is part of (-1: none), the personal-data key a
   * pattern binds from, whether this subtree is a name that is not a read (a
   * keyword's name, a struct key, a Python attribute's name, a called name),
   * and whether the node is the member a call invokes (`server.address()`
   * calls `address`; it does not read it).
   */
  type Frame = { n: Node; p: Node | null; fn: number; region: [number, number]; block: [number, number]; cls: string | null; argOf: number; argsOf: number; slot: number; lhs: number; lhsPii: PiiRead | null; noRead: boolean; callee: boolean };
  const whole: [number, number] = [root.startIndex, root.endIndex];
  const stack: Frame[] = [{ n: root, p: null, fn: -1, region: whole, block: whole, cls: null, argOf: -1, argsOf: -1, slot: -1, lhs: -1, lhsPii: null, noRead: false, callee: false }];
  let dispatchStrings = 0;
  const newSlot = () => out.slots.push({ idents: [], pii: [], calls: [] }) - 1;
  const addPii = (slot: number, cat: string, text: string, at: number) => {
    const xs = out.slots[slot].pii;
    if (xs.length < MAX_SLOT_PII) xs.push({ cat, text: text.slice(0, PII_TEXT), line: at });
  };
  while (stack.length) {
    const ctx = stack.pop()!;
    const n = ctx.n;
    let inner = ctx.fn;
    let callIdx = -1;
    if (spec.fn.has(n.type)) {
      const { name, cls } = fnName(n, ctx.p, lang, ctx.cls);
      const { params, selfParam } = paramsOf(n, lang, cls);
      out.fns.push({ name, cls, line: line(n), start: n.startIndex, end: n.endIndex, parent: ctx.fn, blockStart: ctx.region[0], blockEnd: ctx.region[1], argOf: ctx.argOf, params, selfParam });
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
        out.calls.push({ fn: ctx.fn, line: line(n), start: n.startIndex, end: n.endIndex, callee: compact(f.text).slice(0, MAX_CALLEE), name, recv, recvIsIdent, blockStart: ctx.region[0], blockEnd: ctx.region[1], stmtStart: ctx.block[0], stmtEnd: ctx.block[1], identArgs, args: [] });
        if (ctx.slot >= 0 && !ctx.noRead) {
          const sl = out.slots[ctx.slot];
          if (sl.calls.length < MAX_SLOT_CALLS) sl.calls.push(callIdx);
          // A getter of a personal-data field: `user.get("email")`, `getEmail()`, `get_phone()`.
          const first = args?.namedChild(0);
          const cat = name === "get" && first && spec.str.has(first.type) ? piiCategory(unquote(first.text)) : (() => {
            const g = GETTER.exec(name);
            return g ? piiCategory(g[1]) : null;
          })();
          if (cat) addPii(ctx.slot, cat, compact(n.text), line(n));
        }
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
    // M11b: what this node reads into its slot, or binds for its assignment.
    if (ctx.lhs >= 0) {
      if (BIND.has(n.type) && !ctx.noRead) {
        const t = out.assigns[ctx.lhs].targets;
        if (t.length < MAX_SLOT_IDENTS) t.push({ name: n.text, pii: ctx.lhsPii });
      }
    } else if (ctx.slot >= 0 && !ctx.noRead) {
      const sl = out.slots[ctx.slot];
      if (NAME_READ.has(n.type)) {
        if (sl.idents.length < MAX_SLOT_IDENTS && !sl.idents.includes(n.text)) sl.idents.push(n.text);
        const cat = piiCategory(n.text);
        if (cat) addPii(ctx.slot, cat, n.text, line(n));
      } else if (MEMBER.has(n.type) && !ctx.callee) {
        const prop = n.childForFieldName("property") ?? n.childForFieldName("attribute") ?? n.childForFieldName("field");
        const cat = prop ? piiCategory(prop.text) : null;
        if (cat) addPii(ctx.slot, cat, compact(n.text), line(n));
      } else if (SUBSCRIPT.has(n.type)) {
        const idx = n.childForFieldName("index") ?? n.childForFieldName("subscript");
        const cat = idx && spec.str.has(idx.type) ? piiCategory(unquote(idx.text)) : null;
        if (cat) addPii(ctx.slot, cat, compact(n.text), line(n));
      }
    }
    // M11b: the slots this node opens for its children.
    const assign = Object.hasOwn(ASSIGN, n.type) ? ASSIGN[n.type] : null;
    const valueNode = assign ? n.childForFieldName(assign[1]) : null;
    let assignIdx = -1;
    let assignSlot = -1;
    if (assign && valueNode && n.childForFieldName(assign[0])) {
      assignSlot = newSlot();
      assignIdx = out.assigns.push({ fn: ctx.fn, end: valueNode.endIndex, line: line(n), targets: [], slot: assignSlot }) - 1;
      if (!n.type.startsWith("for") && n.type !== "range_clause" && !n.type.startsWith("augmented")) addBind(ctx.fn, ctx.cls, bindTarget(n.childForFieldName(assign[0])), valueNode, line(n));
    } else if ((n.type === "public_field_definition" || n.type === "field_definition") && ctx.cls) {
      // A class field (`private client = new Anthropic();`): a member of the class.
      const name = n.childForFieldName("name") ?? n.childForFieldName("property");
      if (name) addBind(ctx.fn, ctx.cls, { name: name.text, member: true }, n.childForFieldName("value"), line(n));
    }
    let retSlot = -1;
    if (n.type === "return_statement") {
      retSlot = newSlot();
      out.returns.push({ fn: ctx.fn, end: n.endIndex, slot: retSlot });
    }
    const isFn = spec.fn.has(n.type);
    const argsOfCall = ctx.argsOf >= 0 && spec.args.has(n.type) ? ctx.argsOf : -1;
    let patternPii: PiiRead | null = null;
    if (ctx.lhs >= 0 && n.type === "pair_pattern") {
      const key = n.childForFieldName("key");
      const cat = key ? piiCategory(unquote(key.text)) : null;
      if (cat && key) patternPii = { cat, text: key.text.slice(0, PII_TEXT), line: line(n) };
    }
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
      // M11b: a function's body has no slot of its own (an expression body is a returned value); an argument, a value and a return each open one.
      let slot = isFn ? -1 : ctx.slot;
      let lhs = isFn ? -1 : ctx.lhs;
      let lhsPii = isFn ? null : patternPii && field === "value" ? patternPii : ctx.lhsPii;
      let noRead = ctx.noRead;
      let callee = false;
      if (argsOfCall >= 0 && c.type !== "comment") {
        slot = newSlot();
        lhs = -1;
        out.calls[argsOfCall].args.push({ kw: c.type === "keyword_argument" ? (c.childForFieldName("name")?.text ?? null) : null, slot });
      } else if (assignIdx >= 0 && field === assign![0]) {
        lhs = assignIdx;
        slot = -1;
      } else if (assignIdx >= 0 && c.id === valueNode!.id) {
        slot = assignSlot;
        lhs = -1;
        lhsPii = null;
      } else if (retSlot >= 0) slot = retSlot;
      else if (isFn && field === "body" && !STATEMENT_BODY.has(c.type)) {
        slot = newSlot();
        out.returns.push({ fn: inner, end: c.endIndex, slot });
      }
      if (callIdx >= 0 && field === "function") {
        if (c.type === "identifier") noRead = true;
        else callee = true;
      }
      if ((n.type === "keyword_argument" && field === "name") || (n.type === "keyed_element" && field === "key") || (n.type === "attribute" && field === "attribute")) noRead = true;
      kids.push({ n: c, p: n, fn: inner, region, block: boundary ? own : ctx.block, cls, argOf: ctx.argsOf, argsOf: callIdx >= 0 && field === "arguments" ? callIdx : -1, slot, lhs, lhsPii, noRead, callee });
      nth++;
    }
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
  // A map entry whose value is a function expression (marked -2 above): the first function that starts inside the entry.
  for (const d of out.dispatch) if (d.targetFn === -2) d.targetFn = out.fns.findIndex((f) => f.start >= d.start && f.start < d.end);
  return out;
}
