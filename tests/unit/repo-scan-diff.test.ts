import { describe, expect, it } from "vitest";
import { diffFindings, SIGNIFICANCE_RULES, type DiffableFinding } from "@/lib/repo-scan/diff";
import type { FindingCategory } from "@/lib/repo-scan/types";

// M11.2: the pure comparison of two scans' findings (docs/REPO_ASSESSMENT.md, "Rescan and diff").

const f = (category: FindingCategory, subject: string, filePath: string, lineStart: number, evidence = `${subject} @ ${filePath}`, over: Partial<DiffableFinding> = {}): DiffableFinding => ({
  detectorId: `det.${category}`,
  detectorVersion: "1",
  category,
  subject,
  filePath,
  lineStart,
  lineEnd: lineStart,
  evidence,
  confidence: "high",
  basis: "observed",
  ...over,
});

const entry = (d: ReturnType<typeof diffFindings<DiffableFinding>>, subject: string, kind?: string) => {
  const e = d.find((x) => (x.after ?? x.before)!.subject === subject && (!kind || x.kind === kind));
  if (!e) throw new Error(`no diff entry for ${subject}`);
  return e;
};

describe("diffFindings: matching by fingerprint, line-insensitive", () => {
  it("classifies unchanged, added, removed and changed findings", () => {
    const before = [f("provider", "anthropic", "src/a.ts", 2), f("tool", "tool:send_email", "src/a.ts", 10), f("oversight", "approval-gate:approve", "src/gate.ts", 3, "export function approve()", { basis: "inferred" })];
    const after = [f("provider", "anthropic", "src/a.ts", 2), f("tool", "tool:send_email", "src/a.ts", 12), f("tool", "tool:delete_account", "src/a.ts", 20)];
    const d = diffFindings(before, after);
    expect(entry(d, "anthropic").kind).toBe("unchanged");
    expect(entry(d, "tool:send_email")).toMatchObject({ kind: "changed", changes: ["line"] });
    expect(entry(d, "tool:delete_account").kind).toBe("added");
    expect(entry(d, "approval-gate:approve").kind).toBe("removed");
    expect(d).toHaveLength(4);
  });

  it("does not report a moved line as a new finding, and pairs repeated findings in one file by their evidence", () => {
    const before = [f("data", "personal-data:email", "db/schema.sql", 3, "email TEXT NOT NULL"), f("data", "personal-data:email", "db/schema.sql", 9, "contact_email TEXT")];
    // A line inserted at the top moves both; the second one's text also changed.
    const after = [f("data", "personal-data:email", "db/schema.sql", 4, "email TEXT NOT NULL"), f("data", "personal-data:email", "db/schema.sql", 10, "contact_email VARCHAR(320)")];
    const d = diffFindings(before, after);
    expect(d.map((x) => x.kind)).toEqual(["changed", "changed"]);
    expect(d.find((x) => x.before!.lineStart === 3)).toMatchObject({ changes: ["line"], after: { lineStart: 4 } });
    expect(d.find((x) => x.before!.lineStart === 9)!.changes).toEqual(["line", "evidence"]);
  });

  it("treats a changed detector version, basis or confidence as a change, never as unchanged", () => {
    const d = diffFindings([f("provider", "openai", "a.py", 1)], [f("provider", "openai", "a.py", 1, undefined, { detectorVersion: "2", confidence: "medium" })]);
    expect(d[0]).toMatchObject({ kind: "changed", changes: ["detector_version", "confidence"] });
  });

  it("a different path or detector is a different finding (removed plus added)", () => {
    const d = diffFindings([f("provider", "anthropic", "src/a.ts", 2)], [f("provider", "anthropic", "src/b.ts", 2)]);
    expect(d.map((x) => x.kind).sort()).toEqual(["added", "removed"]);
  });
});

describe("governance significance (deterministic table)", () => {
  const base = [f("provider", "anthropic", "src/a.ts", 2), f("provider", "model:claude-a", "src/a.ts", 5), f("data", "personal-data:email", "db/schema.sql", 3), f("tool", "tool:send_email", "src/a.ts", 10)];

  it("high: a new model provider, a new tool or agent, a removed approval gate, a new payment action, a new personal-data category", () => {
    const d = diffFindings(
      [...base, f("oversight", "approval-gate:approveRefund", "src/gate.ts", 2, "fn", { basis: "inferred" }), f("oversight", "kill-switch", "src/gate.ts", 3, "AGENT_ENABLED", { basis: "inferred" })],
      [...base, f("provider", "mistral", "src/b.ts", 1), f("tool", "tool:delete_account", "src/a.ts", 30), f("agent", "agent-loop", "src/b.ts", 9), f("tool", "action:payment", "src/pay.ts", 4), f("tool", "payments:stripe", "package.json", 7), f("data", "personal-data:date_of_birth", "db/schema.sql", 8)],
    );
    expect(entry(d, "mistral")).toMatchObject({ significance: "high", rule: "provider-new" });
    expect(entry(d, "tool:delete_account")).toMatchObject({ significance: "high", rule: "agent-tool-new" });
    expect(entry(d, "agent-loop")).toMatchObject({ significance: "high", rule: "agent-tool-new" });
    expect(entry(d, "action:payment")).toMatchObject({ significance: "high", rule: "payment-new" });
    expect(entry(d, "payments:stripe")).toMatchObject({ significance: "high", rule: "payment-new" });
    expect(entry(d, "personal-data:date_of_birth")).toMatchObject({ significance: "high", rule: "personal-data-new" });
    expect(entry(d, "approval-gate:approveRefund")).toMatchObject({ significance: "high", rule: "oversight-removed" });
    expect(entry(d, "kill-switch")).toMatchObject({ significance: "high", rule: "oversight-removed" });
  });

  it("medium: a changed model id, a new MCP server, a deployment or logging change", () => {
    const d = diffFindings(
      [...base, f("deployment", "container", "Dockerfile", 1, "FROM node:20"), f("logging", "tracing:langfuse", "package.json", 9)],
      [...base.filter((x) => x.subject !== "model:claude-a"), f("provider", "model:claude-b", "src/a.ts", 5), f("mcp", "mcp-server:billing", ".mcp.json", 3), f("deployment", "container", "Dockerfile", 1, "FROM node:22")],
    );
    expect(entry(d, "model:claude-a")).toMatchObject({ kind: "removed", significance: "medium", rule: "model-changed" });
    expect(entry(d, "model:claude-b")).toMatchObject({ kind: "added", significance: "medium", rule: "model-changed" });
    expect(entry(d, "mcp-server:billing")).toMatchObject({ significance: "medium", rule: "mcp-new" });
    expect(entry(d, "container")).toMatchObject({ kind: "changed", significance: "medium", rule: "deploy-logging-changed" });
    // Since M4 removing tracing is high (logging-removed; tests/unit/significance-v2.test.ts).
    expect(entry(d, "tracing:langfuse")).toMatchObject({ kind: "removed", significance: "high", rule: "logging-removed" });
  });

  it("low: the same subject seen elsewhere, a moved line, anything else; unchanged findings carry no significance", () => {
    const d = diffFindings(base, [
      f("provider", "anthropic", "src/a.ts", 2),
      f("provider", "anthropic", "src/other.ts", 1), // anthropic already used: not a new provider
      f("provider", "model:claude-a", "src/a.ts", 5),
      f("data", "personal-data:email", "db/other.sql", 2), // email already a category: not new
      f("tool", "tool:send_email", "src/a.ts", 11), // moved
      f("framework", "langchain", "src/c.ts", 1),
    ]);
    expect(entry(d, "anthropic", "added")).toMatchObject({ significance: "low", rule: "other" });
    expect(entry(d, "personal-data:email", "added")).toMatchObject({ significance: "low" });
    expect(entry(d, "tool:send_email")).toMatchObject({ kind: "changed", significance: "low" });
    expect(entry(d, "langchain")).toMatchObject({ significance: "low" });
    expect(entry(d, "anthropic", "unchanged")).toMatchObject({ significance: null, rule: null });
  });

  describe("approval gate bypassed (EMI-99)", () => {
    const gate = f("oversight", "approval-gate:approveRefund", "src/oversight/approval.ts", 2, "export async function approveRefund(", { basis: "inferred" });
    const call = (filePath: string, line: number, evidence = "await approveRefund(orderId, amount)") => f("oversight", "approval-call:approveRefund", filePath, line, evidence, { basis: "inferred" });

    it("high: a call to a gate that is still defined disappears", () => {
      const d = diffFindings([gate, call("src/agent.ts", 38)], [gate]);
      expect(entry(d, "approval-call:approveRefund")).toMatchObject({ kind: "removed", significance: "high", rule: "approval-gate-bypassed", before: { filePath: "src/agent.ts", lineStart: 38 } });
      // M11a: the reason names the method; with no call-graph verdicts in either scan it is the count heuristic.
      expect(entry(d, "approval-call:approveRefund").reason).toBe("Approval gate bypassed (count heuristic: fewer call sites of a gate still defined) (signal map: aia-14-override-stop, gdpr-22-automated-decisions)");
    });

    it("high: one of two call sites disappears while the gate stays defined", () => {
      const d = diffFindings([gate, call("src/agent.ts", 38), call("src/batch.ts", 12, "approveRefund(id, n)")], [gate, call("src/agent.ts", 38)]);
      expect(entry(d, "approval-call:approveRefund", "removed")).toMatchObject({ significance: "high", rule: "approval-gate-bypassed", before: { filePath: "src/batch.ts" } });
      expect(entry(d, "approval-call:approveRefund", "unchanged").significance).toBeNull();
    });

    it("medium, not high: a call that leaves its file while the count of call sites holds (moved or replaced); a call that shifts within its file is low", () => {
      const d = diffFindings([gate, call("src/agent.ts", 38), call("src/batch.ts", 12)], [gate, call("src/agent.ts", 40), call("src/jobs.ts", 3)]);
      expect(d.filter((e) => e.rule === "approval-gate-bypassed")).toEqual([]);
      expect(entry(d, "approval-call:approveRefund", "changed")).toMatchObject({ changes: ["line"], significance: "low" });
      expect(entry(d, "approval-call:approveRefund", "removed")).toMatchObject({ significance: "medium", rule: "approval-call-moved", before: { filePath: "src/batch.ts" } });
      expect(entry(d, "approval-call:approveRefund", "added")).toMatchObject({ significance: "low", after: { filePath: "src/jobs.ts" } });
    });

    it("medium: within one file, the gate call is dropped and a different call to the gate is added (paired as changed evidence); a line-only shift stays low", () => {
      const d = diffFindings([gate, call("src/agent.ts", 38)], [gate, call("src/agent.ts", 52, "if (!(await approveRefund(ticket.id, 0))) continue;")]);
      expect(entry(d, "approval-call:approveRefund")).toMatchObject({ kind: "changed", significance: "medium", rule: "approval-call-moved" });
      const shifted = diffFindings([gate, call("src/agent.ts", 38)], [gate, call("src/agent.ts", 40)]);
      expect(entry(shifted, "approval-call:approveRefund")).toMatchObject({ kind: "changed", changes: ["line"], significance: "low" });
      const gone = diffFindings([gate, call("src/agent.ts", 38)], [call("src/agent.ts", 52, "approveRefund(x, 0)")]);
      expect(entry(gone, "approval-call:approveRefund").significance).toBe("low");
    });

    it("the gate definition removed too: only the definition is rated (oversight-removed); the dropped call is low", () => {
      const d = diffFindings([gate, call("src/agent.ts", 38)], []);
      expect(entry(d, "approval-gate:approveRefund")).toMatchObject({ significance: "high", rule: "oversight-removed" });
      expect(entry(d, "approval-call:approveRefund")).toMatchObject({ kind: "removed", significance: "low", rule: "other" });
    });
  });

  it("documents every rule with a level and a description", () => {
    expect(SIGNIFICANCE_RULES.map((r) => r.id)).toEqual([
      "payment-new",
      "remote-code-model-new",
      "ml-model-new",
      "provider-new",
      "agent-tool-new",
      "approval-gate-bypassed",
      "oversight-removed",
      "personal-data-new",
      "personal-data-to-provider",
      "biometric-new",
      "disclosure-removed",
      "provenance-removed",
      "logging-removed",
      "decision-changed",
      "approval-call-moved",
      "model-call-logging-dropped",
      "model-changed",
      "prompt-changed",
      "retention-changed",
      "eval-removed",
      "vector-store-new",
      "mcp-new",
      "deploy-logging-changed",
    ]);
    for (const r of SIGNIFICANCE_RULES) {
      expect(["high", "medium"]).toContain(r.level);
      expect(r.label.length).toBeGreaterThan(5);
    }
  });
});
