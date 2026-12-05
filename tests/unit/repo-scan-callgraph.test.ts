/**
 * M11a: the tree-sitter call graph and gate reachability (detection research
 * plan §6.1 item 6, decision D8(a)). The fixture is a fictional billing agent
 * (tests/fixtures/repos/acme-callgraph-gates/README.md): a gated MCP tool, an
 * ungated bypass through a helper, a gated Python tool, an ungated Go tool and
 * a file that does not parse.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { GATE_PATH_DETECTOR, buildCallGraphFindings, parserFor } from "@/lib/repo-scan/callgraph";
import { gatesOfEvidence } from "@/lib/repo-scan/callgraph/subjects";
import { extract } from "@/lib/repo-scan/callgraph/extract";
import { expectLinearTime, LINEAR_TIME_TEST_TIMEOUT_MS } from "./linear-time";
import { diffFindings, type DiffableFinding } from "@/lib/repo-scan/diff";
import { scanRepository } from "@/lib/repo-scan/scan";
import type { RawFinding } from "@/lib/repo-scan/types";

const ROOT = path.join(process.cwd(), "tests/fixtures/repos/acme-callgraph-gates");
const tmp: string[] = [];
afterAll(() => {
  for (const d of tmp) fs.rmSync(d, { recursive: true, force: true });
});

const of = (fs: RawFinding[], subject: string) => fs.filter((f) => f.subject === subject);
const one = (fs: RawFinding[], subject: string) => {
  const found = of(fs, subject);
  expect(found, subject).toHaveLength(1);
  return found[0];
};

describe("gate reachability on the fixture (call graph)", async () => {
  const scan = await scanRepository(ROOT);
  const findings = scan.findings;

  it("reports a tool whose every path to a payment passes a gate, citing the path hop by hop and the gate", () => {
    const f = one(findings, "gated-path:refund_order");
    expect(f).toMatchObject({ detectorId: GATE_PATH_DETECTOR.id, category: "oversight", filePath: "src/server.ts", lineStart: 7, basis: "inferred", context: "production" });
    expect(f.evidence).toContain("[call graph]");
    expect(f.evidence).toContain("gated by requireManagerApproval (src/server.ts:8)");
    expect(f.evidence).toContain("issueRefund (src/server.ts:9)");
    expect(f.evidence).toContain("stripe.refunds.create (src/payments.ts:8) [payment]");
  });

  it("reports the ungated bypass: below the limit the refund runs with no approval", () => {
    const f = one(findings, "ungated-path:quick_refund");
    expect(f).toMatchObject({ detectorId: GATE_PATH_DETECTOR.id, filePath: "src/server.ts", lineStart: 13 });
    expect(f.evidence).toContain("[call graph] no approval gate");
    expect(f.evidence).toMatch(/fastRefund \(src\/server\.ts:14\) → issueRefund \(src\/payments\.ts:17\) → stripe\.refunds\.create \(src\/payments\.ts:8\) \[payment\]/);
    expect(of(findings, "gated-path:quick_refund")).toHaveLength(0);
  });

  it("follows a Python tool through a helper to an email send, gated by a human review", () => {
    const f = one(findings, "gated-path:email_statement");
    expect(f).toMatchObject({ filePath: "agents/notify.py", lineStart: 9 });
    expect(f.evidence).toContain("gated by human_review (agents/notify.py:11)");
    expect(f.evidence).toContain("send_mail (agents/notify.py:13)");
    expect(f.evidence).toContain("smtp.sendmail (agents/notify.py:18) [email]");
  });

  it("follows a Go tool from its dispatch case to a file deletion with no gate", () => {
    const f = one(findings, "ungated-path:close_account");
    expect(f).toMatchObject({ filePath: "svc/accounts.go", lineStart: 19 });
    expect(f.evidence).toContain("closeAccount (svc/accounts.go:20)");
    expect(f.evidence).toContain("os.RemoveAll (svc/accounts.go:26) [file-write]");
  });

  it("falls back to the count heuristic for a file that does not parse, and says so on the finding", () => {
    const f = one(findings, "reachability-fallback");
    expect(f).toMatchObject({ detectorId: GATE_PATH_DETECTOR.id, filePath: "src/broken.ts", category: "oversight", confidence: "low" });
    expect(f.evidence).toContain("[count heuristic]");
    // The count heuristic's own call site stays recorded there.
    expect(findings.some((x) => x.subject === "approval-call:requireManagerApproval" && x.filePath === "src/broken.ts")).toBe(true);
    // Parsed files get no fallback marker.
    expect(of(findings, "reachability-fallback").map((x) => x.filePath)).toEqual(["src/broken.ts"]);
  });

  it("notes how many code files the call graph indexed and which fell back", () => {
    expect(scan.notes.join("\n")).toMatch(/Call graph \(tree-sitter\): 7 of 8 code files indexed; 1 fell back to the count heuristic/);
  });

  it("is deterministic: two scans give the same findings", async () => {
    const again = await scanRepository(ROOT);
    expect(again.findings).toEqual(findings);
  });
});

describe("the call graph's limits", () => {
  const files = [
    { path: "src/a.ts", text: 'import { pay } from "./b";\nexport function approveX(): boolean { return true; }\nserver.registerTool("t", {}, async () => pay());\n' },
    { path: "src/b.ts", text: "export async function pay() { await stripe.refunds.create({}); }\n" },
    { path: "lib/c.rb", text: "approveX()\n" },
  ];
  const known = [
    { detectorId: "agent-tools.declared", subject: "tool:t", filePath: "src/a.ts", lineStart: 3 },
    { detectorId: "oversight.approval", subject: "approval-gate:approveX", filePath: "src/a.ts", lineStart: 2 },
    { detectorId: "oversight.approval-call", subject: "approval-call:approveX", filePath: "lib/c.rb", lineStart: 1 },
  ];

  it("indexes nothing after the time cap and labels the files that matter as count heuristic", async () => {
    const r = await buildCallGraphFindings(files, known, { timeUp: () => true });
    expect(r.findings.filter((f) => f.subject !== "reachability-fallback")).toEqual([]);
    expect(r.findings.filter((f) => f.subject === "reachability-fallback").map((f) => [f.filePath, f.evidence])).toEqual([
      ["lib/c.rb", "[count heuristic] no call-graph grammar for .rb files; approval-gate findings here use the call-site count"],
      ["src/a.ts", "[count heuristic] the scan's time cap was reached before the call graph indexed this file; approval-gate findings here use the call-site count"],
    ]);
    expect(r.timeCapHit).toBe(true);
  });

  it("without the cap, finds the ungated path and marks only the unsupported language", async () => {
    const r = await buildCallGraphFindings(files, known, { timeUp: () => false });
    expect(r.findings.map((f) => `${f.subject} ${f.filePath}:${f.lineStart}`)).toEqual(["reachability-fallback lib/c.rb:1", "ungated-path:t src/a.ts:3"]);
  });
});

/** A finding as the diff sees it. */
const f = (subject: string, filePath: string, lineStart: number, evidence = subject): DiffableFinding => ({
  detectorId: subject.startsWith("approval-call:") ? "oversight.approval-call" : subject.startsWith("approval-gate:") ? "oversight.approval" : GATE_PATH_DETECTOR.id,
  detectorVersion: "1",
  category: "oversight",
  subject,
  filePath,
  lineStart,
  lineEnd: lineStart,
  evidence,
  confidence: "medium",
  basis: "inferred",
  context: "production",
});
const gate = f("approval-gate:approveRefund", "src/approval.ts", 3);
const call = (file: string, line: number, evidence = "if (!(await approveRefund(x))) return;") => f("approval-call:approveRefund", file, line, evidence);
const gated = (tool: string, file = "src/agent.ts", line = 10) => f(`gated-path:${tool}`, file, line, `[call graph] gated by approveRefund (${file}:${line + 1}): ${tool} handler (${file}:${line}) → refund (${file}:${line + 2}) → stripe.refunds.create (src/pay.ts:4) [payment]`);
const ungated = (tool: string, file = "src/agent.ts", line = 10) => f(`ungated-path:${tool}`, file, line, `[call graph] no approval gate: ${tool} handler (${file}:${line}) → refund (${file}:${line + 2}) → stripe.refunds.create (src/pay.ts:4) [payment]`);
const fallback = (file: string) => f("reachability-fallback", file, 1, "[count heuristic] tree-sitter could not parse this file; approval-gate findings here use the call-site count");
const entry = (d: ReturnType<typeof diffFindings>, subject: string, kind?: string) => {
  const e = d.find((x) => (x.after ?? x.before)!.subject === subject && (!kind || x.kind === kind));
  expect(e, `${subject} ${kind ?? ""}`).toBeDefined();
  return e!;
};

describe("significance with the call graph (approval-gate-bypassed, approval-call-moved)", () => {
  it("a dropped gate call that leaves a tool's path ungated is a bypass, decided by the call graph", () => {
    const d = diffFindings([gate, call("src/agent.ts", 11), gated("refund")], [gate, ungated("refund")]);
    expect(entry(d, "approval-call:approveRefund", "removed")).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(entry(d, "approval-call:approveRefund", "removed").reason).toContain("call graph");
    expect(entry(d, "ungated-path:refund", "added")).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(entry(d, "ungated-path:refund", "added").reason).toContain("call graph");
  });

  it("a gate call that moves while the count holds is still a bypass when the call graph shows the path lost its gate", () => {
    // The count heuristic alone rates this medium (approval-call-moved): the call left its file but the count held.
    const d = diffFindings([gate, call("src/agent.ts", 11), gated("refund")], [gate, call("src/other.ts", 4), ungated("refund")]);
    expect(entry(d, "approval-call:approveRefund", "removed")).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
  });

  it("a gate call count that drops while every tool path is still gated stays a bypass by the count: the call graph never lowers a rating", () => {
    const d = diffFindings([gate, call("src/agent.ts", 11), call("src/agent.ts", 30), gated("refund")], [gate, call("src/agent.ts", 11), gated("refund")]);
    const e = entry(d, "approval-call:approveRefund", "removed");
    expect(e).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(e.reason).toContain("count heuristic");
  });

  it("a gate call that moves to another file while every tool path is still gated is a moved call, by the count", () => {
    const d = diffFindings([gate, call("src/agent.ts", 11), gated("refund")], [gate, call("src/other.ts", 4), gated("refund")]);
    const e = entry(d, "approval-call:approveRefund", "removed");
    expect(e).toMatchObject({ significance: "medium", rule: "approval-call-moved" });
    expect(e.reason).toContain("count heuristic");
  });

  it("falls back to the count heuristic for a call site in a file the call graph could not parse, and labels the method", () => {
    const d = diffFindings([gate, call("src/legacy.ts", 11), gated("refund"), fallback("src/legacy.ts")], [gate, gated("refund"), fallback("src/legacy.ts")]);
    const e = entry(d, "approval-call:approveRefund", "removed");
    expect(e).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(e.reason).toContain("count heuristic");
  });

  it("uses the count heuristic when either scan has no call-graph result (a scan stored before M11a)", () => {
    const d = diffFindings([gate, call("src/agent.ts", 11), call("src/agent.ts", 30)], [gate, call("src/agent.ts", 11), gated("refund")]);
    const e = entry(d, "approval-call:approveRefund", "removed");
    expect(e).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(e.reason).toContain("count heuristic");
  });

  it("an ungated path whose gate was deleted is left to oversight-removed, not rated a bypass", () => {
    const d = diffFindings([gate, call("src/agent.ts", 11), gated("refund")], [ungated("refund")]);
    expect(entry(d, "approval-gate:approveRefund")).toMatchObject({ significance: "high", rule: "oversight-removed" });
    expect(entry(d, "ungated-path:refund", "added").rule).not.toBe("approval-gate-bypassed");
    expect(entry(d, "approval-call:approveRefund", "removed")).toMatchObject({ significance: "low", rule: "other" });
  });

  it("a new tool with an ungated path is not a bypass (nothing was gated before); a path that stays gated is not rated", () => {
    const d = diffFindings([gate, gated("refund")], [gate, gated("refund"), ungated("cancel", "src/agent.ts", 40)]);
    expect(entry(d, "ungated-path:cancel", "added").rule).not.toBe("approval-gate-bypassed");
    expect(d.filter((e) => e.kind !== "unchanged" && (e.after ?? e.before)!.subject === "gated-path:refund")).toEqual([]);
  });
});

describe("the call graph decides only for gates it assessed", () => {
  const payoutGate = f("approval-gate:approvePayout", "jobs/payouts.ts", 2);
  const payoutCall = f("approval-call:approvePayout", "jobs/payouts.ts", 6, "if (!(await approvePayout(id))) return;");

  it("a gate call no tool verdict names (a batch job) keeps the count heuristic: dropping it is a bypass, high", () => {
    const d = diffFindings([gate, gated("refund"), payoutGate, payoutCall], [gate, gated("refund"), payoutGate]);
    const e = entry(d, "approval-call:approvePayout", "removed");
    expect(e).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(e.reason).toContain("count heuristic");
  });

  it("a gate whose tool has no verdict in the newer scan (its handler's file fell back) is rated by the count", () => {
    const tool = f("tool:refund", "src/tools.ts", 10);
    const before = [gate, tool, call("src/agent.ts", 11), call("src/agent.ts", 41), gated("refund", "src/tools.ts"), gated("cancel", "src/agent.ts", 40)];
    const after = [gate, tool, call("src/agent.ts", 41), gated("cancel", "src/agent.ts", 40), fallback("src/tools.ts")];
    const e = entry(diffFindings(before, after), "approval-call:approveRefund", "removed");
    expect(e).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(e.reason).toContain("count heuristic");
  });
});

describe.each(["src/tools.ts", "app/(admin)/tools.ts"])("a gate shared by two paths of one tool (%s)", (file) => {
  const known = [
    { detectorId: "agent-tools.declared", subject: "tool:refund", filePath: file, lineStart: 2 },
    { detectorId: "oversight.approval", subject: "approval-gate:approveRefund", filePath: "src/gates.ts", lineStart: 1 },
  ];
  const gates = { path: "src/gates.ts", text: "export async function approveRefund(x: unknown) { return true; }\n" };
  const tools = (elseGated: boolean) => ({
    path: file,
    text: `import { approveRefund } from "./gates";\nserver.registerTool("refund", {}, async (x) => {\n  if (x.k) {\n    if (!(await approveRefund(x))) return;\n    await stripe.refunds.create({});\n  } else {\n${elseGated ? "    if (!(await approveRefund(x))) return;\n" : ""}    await stripe.payouts.create({});\n  }\n});\n`,
  });

  it("dropping the gate on one branch is a bypass by the call graph, though the gate still guards the other branch", async () => {
    const before = await buildCallGraphFindings([tools(true), gates], known);
    const after = await buildCallGraphFindings([tools(false), gates], known);
    expect(before.findings.map((x) => x.subject)).toEqual(["gated-path:refund"]);
    expect(after.findings.map((x) => x.subject)).toEqual(["ungated-path:refund"]);
    expect(gatesOfEvidence(before.findings[0].evidence)).toEqual(["approveRefund"]);
    expect(gatesOfEvidence(after.findings[0].evidence)).toEqual(["approveRefund"]);
    const def = f("approval-gate:approveRefund", "src/gates.ts", 1);
    const d = diffFindings([def, call(file, 4), call(file, 7), ...before.findings], [def, call(file, 4), ...after.findings]);
    const removed = entry(d, "approval-call:approveRefund", "removed");
    expect(removed).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(removed.reason).toContain("call graph");
    expect(entry(d, "ungated-path:refund", "added")).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
  });
});

describe("a tool that already had an ungated path loses the gate on one more path", () => {
  const known = [
    { detectorId: "agent-tools.declared", subject: "tool:t", filePath: "src/tools.ts", lineStart: 2 },
    { detectorId: "oversight.approval", subject: "approval-gate:approveRefund", filePath: "src/gates.ts", lineStart: 1 },
  ];
  const gates = { path: "src/gates.ts", text: "export async function approveRefund(x: unknown) { return true; }\n" };
  const tools = (payoutGated: boolean) => ({
    path: "src/tools.ts",
    text: `import { approveRefund } from "./gates";\nserver.registerTool("t", {}, async (x) => {\n  if (x.amt < 10) {\n    await stripe.refunds.create({});\n  } else if (x.k) {\n    if (!(await approveRefund(x))) return;\n    await stripe.refunds.create({});\n  } else {\n${payoutGated ? "    if (!(await approveRefund(x))) return;\n" : ""}    await stripe.payouts.create({});\n  }\n});\n`,
  });

  it("the dropped call is never rated below the count heuristic (high: fewer call sites of a gate still defined)", async () => {
    const before = await buildCallGraphFindings([tools(true), gates], known);
    const after = await buildCallGraphFindings([tools(false), gates], known);
    expect(before.findings.map((x) => x.subject)).toEqual(["ungated-path:t"]);
    expect(after.findings.map((x) => x.subject)).toEqual(["ungated-path:t"]);
    const def = f("approval-gate:approveRefund", "src/gates.ts", 1);
    const d = diffFindings([def, call("src/tools.ts", 6), call("src/tools.ts", 9), ...before.findings], [def, call("src/tools.ts", 6), ...after.findings]);
    const removed = entry(d, "approval-call:approveRefund", "removed");
    expect(removed).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(removed.reason).toContain("count heuristic");
  });
});

describe("the call graph's evidence and bounds", () => {
  const known = (file: string, gates: string[]) => [
    { detectorId: "agent-tools.declared", subject: "tool:t", filePath: file, lineStart: 2 },
    ...gates.map((g) => ({ detectorId: "oversight.approval", subject: `approval-gate:${g}`, filePath: "src/gates.ts", lineStart: 1 })),
  ];
  const gateFile = (gates: string[]) => ({ path: "src/gates.ts", text: gates.map((g) => `export async function ${g}(): Promise<boolean> { return true; }\n`).join("") });

  it("names every gate on the tool's paths even with a long path, so dropping the fifth gate is a bypass by the call graph", async () => {
    const names = ["approveAlpha", "approveBeta", "approveDelta", "approveEpsilon", "approveGamma"];
    const file = "packages/billing-platform-service/src/modules/customer-refunds/handlers/approvals/registered-tools.ts";
    const branch = (g: string, k: number) => `  if (a.k === ${k}) { if (!(await ${g}())) return; await stripe.refunds.create({}); }\n`;
    const src = (gs: string[]) => `import { ${names.join(", ")} } from "../../../../../../../src/gates";\nserver.registerTool("t", {}, async (a) => {\n${names.map((g, k) => (gs.includes(g) ? branch(g, k) : `  if (a.k === ${k}) { await stripe.refunds.create({}); }\n`)).join("")}});\n`;
    const before = await buildCallGraphFindings([{ path: file, text: src(names) }, gateFile(names)], known(file, names));
    const v = one(before.findings, "gated-path:t");
    expect(v.evidence.length).toBeLessThanOrEqual(200);
    expect(gatesOfEvidence(v.evidence)?.sort()).toEqual(names);

    const kept = names.filter((g) => g !== "approveGamma");
    const after = await buildCallGraphFindings([{ path: file, text: src(kept) }, gateFile(names)], known(file, names));
    const callOf = (g: string, k: number) => f(`approval-call:${g}`, file, 3 + k, `if (!(await ${g}())) return;`);
    const defs = names.map((g) => f(`approval-gate:${g}`, "src/gates.ts", 1));
    const d = diffFindings([...defs, ...names.map(callOf), ...before.findings], [...defs, ...kept.map((g) => callOf(g, names.indexOf(g))), ...after.findings]);
    const e = entry(d, "approval-call:approveGamma", "removed");
    expect(e).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(e.reason).toContain("call graph");
  });

  it("with too many long gate names to list, the gates are unknown, not lost: adding a gated branch is not a bypass", async () => {
    const names = Array.from({ length: 6 }, (_, i) => `requireFinanceManagerApproval${i + 1}`);
    const file = "src/tools.ts";
    const src = (gs: string[]) =>
      `server.registerTool("t", {}, async (a) => {\n  if (a.amt < 10) { await stripe.refunds.create({}); }\n${gs.map((g, k) => `  if (a.k === ${k}) { if (!(await ${g}())) return; await stripe.refunds.create({}); }\n`).join("")}});\n`;
    const known6 = [{ detectorId: "agent-tools.declared", subject: "tool:t", filePath: file, lineStart: 1 }, ...names.map((g) => ({ detectorId: "oversight.approval", subject: `approval-gate:${g}`, filePath: "src/gates.ts", lineStart: 1 }))];
    const before = await buildCallGraphFindings([{ path: file, text: src(names.slice(0, 4)) }, gateFile(names)], known6);
    const after = await buildCallGraphFindings([{ path: file, text: src(names) }, gateFile(names)], known6);
    const v = one(after.findings, "ungated-path:t");
    expect(v.evidence.length).toBeLessThanOrEqual(200);
    expect(v.evidence).toMatch(/^\[call graph\] no approval gate; gates on other paths: .*…: /);
    expect(gatesOfEvidence(one(before.findings, "ungated-path:t").evidence)).toEqual(names.slice(0, 4));
    expect(gatesOfEvidence(v.evidence)).toBeNull();
    const defs = names.map((g) => f(`approval-gate:${g}`, "src/gates.ts", 1));
    const callOf = (g: string, k: number) => f(`approval-call:${g}`, file, 3 + k, `if (!(await ${g}())) return;`);
    const d = diffFindings([...defs, ...names.slice(0, 4).map(callOf), ...before.findings], [...defs, ...names.map(callOf), ...after.findings]);
    expect(d.filter((e) => e.rule === "approval-gate-bypassed")).toEqual([]);
  });

  it("says so when the time cap stops the walk after every file was indexed, and claims no complete pass", async () => {
    const files = [
      { path: "src/a.ts", text: 'server.registerTool("t", {}, async () => { await stripe.refunds.create({}); });\n' },
      { path: "src/gates.ts", text: "export async function approveX() { return true; }\n" },
    ];
    const knownT = [
      { detectorId: "agent-tools.declared", subject: "tool:t", filePath: "src/a.ts", lineStart: 1 },
      { detectorId: "oversight.approval", subject: "approval-gate:approveX", filePath: "src/gates.ts", lineStart: 1 },
    ];
    let total = 0;
    const full = await buildCallGraphFindings(files, knownT, { timeUp: () => (total++, false) });
    expect(full.findings.map((x) => x.subject)).toEqual(["ungated-path:t"]);
    let calls = 0;
    const r = await buildCallGraphFindings(files, knownT, { timeUp: () => ++calls >= total });
    expect(r.indexed).toBe(2);
    expect(r.findings).toEqual([]);
    expect(r.timeCapHit).toBe(true);
    expect(r.unwalkedTools).toBe(1);
    expect(r.note).toContain("1 tool(s) left without a verdict");
  });

  it("gives no verdict when an ungated side effect lies beyond the hop bound, rather than calling the tool gated", async () => {
    const chain = Array.from({ length: 20 }, (_, i) => `function f${i}() { ${i === 19 ? "stripe.refunds.create({});" : `f${i + 1}();`} }\n`).join("");
    const text = `${chain}server.registerTool("t", {}, async () => { f0(); if (!(await approveX())) return; await stripe.refunds.create({}); });\n`;
    const r = await buildCallGraphFindings(
      [{ path: "src/a.ts", text }, { path: "src/gates.ts", text: "export async function approveX() { return true; }\n" }],
      [
        { detectorId: "agent-tools.declared", subject: "tool:t", filePath: "src/a.ts", lineStart: 21 },
        { detectorId: "oversight.approval", subject: "approval-gate:approveX", filePath: "src/gates.ts", lineStart: 1 },
      ],
    );
    expect(r.findings.map((x) => x.subject)).toEqual([]);
  });
});

describe("end to end: scan a change that drops the gate on one tool", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-callgraph-"));
  tmp.push(dir);
  fs.cpSync(ROOT, path.join(dir, "before"), { recursive: true });
  fs.cpSync(ROOT, path.join(dir, "after"), { recursive: true });
  const server = path.join(dir, "after", "src", "server.ts");
  fs.writeFileSync(server, fs.readFileSync(server, "utf8").replace('  if (!(await requireManagerApproval(args))) return { content: [{ type: "text", text: "refused" }] };\n', ""));
  const before = await scanRepository(path.join(dir, "before"));
  const after = await scanRepository(path.join(dir, "after"));
  const d = diffFindings(before.findings, after.findings);

  it("rates the dropped call and the newly ungated tool path high, by the call graph", () => {
    const call = d.find((e) => e.kind === "removed" && e.before?.subject === "approval-call:requireManagerApproval" && e.before.filePath === "src/server.ts")!;
    expect(call).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(call.reason).toContain("call graph");
    const path_ = d.find((e) => e.kind === "added" && e.after?.subject === "ungated-path:refund_order")!;
    expect(path_).toMatchObject({ significance: "high", rule: "approval-gate-bypassed" });
    expect(path_.after!.evidence).toContain("issueRefund (src/server.ts:8)");
  });
});

describe("gate-path findings are verdicts, not oversight markers", () => {
  it("a gated path that goes away is not rated oversight-removed, and neither is a fallback marker", () => {
    const d = diffFindings([gate, call("src/agent.ts", 11), gated("refund"), fallback("src/legacy.ts")], [gate, call("src/agent.ts", 11)]);
    expect(entry(d, "gated-path:refund", "removed").rule).not.toBe("oversight-removed");
    expect(entry(d, "reachability-fallback", "removed").rule).not.toBe("oversight-removed");
  });
});

describe("hostile input: deep nesting", () => {
  // Scaling, not a wall-clock bound (tests/unit/linear-time.ts). tree-sitter finds a node's parent by walking down from the root,
  // so an extractor that climbs ancestors per node is cubic in the nesting depth; the walk must carry its context down instead.
  const tools = new Set(["t"]);
  const index = async (lang: "typescript" | "python") => {
    const parser = await parserFor(lang);
    return (text: string) => {
      const tree = parser.parse(text)!;
      try {
        extract(tree.rootNode, lang, tools);
      } finally {
        tree.delete();
      }
    };
  };

  it("indexes nested calls and nested branches in linear time", async () => {
    const run = await index("typescript");
    const depth = (f: number) => Math.max(1, Math.round(800 * f));
    expectLinearTime(run, (f) => `server.registerTool("t", {}, async () => ${"f(".repeat(depth(f))}1${")".repeat(depth(f))});\n`);
    expectLinearTime(run, (f) => `server.registerTool("t", {}, async () => {${"if (a) {".repeat(depth(f))}if (block.name === "t") g();${"}".repeat(depth(f))}});\n`);
  }, LINEAR_TIME_TEST_TIMEOUT_MS);
});
