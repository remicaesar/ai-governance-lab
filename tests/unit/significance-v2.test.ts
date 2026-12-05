/**
 * Significance v2 (detection research plan §6.1.4, milestone M4): the new
 * rules, each firing and deliberately not firing; the context rule (test,
 * fixture and documentation changes are never above low); and the labels,
 * which cite the obligation-to-signal map's entry ids (data/signal-map/v1.json),
 * never provisions directly.
 */
import { describe, expect, it } from "vitest";
import { diffFindings, NON_PRODUCTION_RULE, SIGNIFICANCE_RULES, type DiffableFinding } from "@/lib/repo-scan/diff";
import { formatMarkdown, formatText, toJson, type RepoCheckResult } from "@/lib/repo-scan/check";
import { PROPOSED_RULES } from "@/lib/benchmark/gold";
import { detectFile } from "@/lib/repo-scan/scan";
import { SIGNAL_MAP, signalMatches } from "@/lib/signal-map";
import type { FindingCategory, RawFinding, ScanResult } from "@/lib/repo-scan/types";

const f = (category: FindingCategory, subject: string, filePath: string, lineStart: number, evidence = `${subject} @ ${filePath}`, over: Partial<DiffableFinding> = {}): DiffableFinding => ({
  detectorId: `det.${category}`,
  detectorVersion: "1",
  category,
  subject,
  filePath,
  lineStart,
  lineEnd: lineStart,
  evidence,
  confidence: "medium",
  basis: "inferred",
  ...over,
});

const entry = (d: ReturnType<typeof diffFindings<DiffableFinding>>, subject: string, kind?: string) => {
  const e = d.find((x) => (x.after ?? x.before)!.subject === subject && (!kind || x.kind === kind));
  if (!e) throw new Error(`no diff entry for ${subject}${kind ? ` (${kind})` : ""}`);
  return e;
};
const rated = (d: ReturnType<typeof diffFindings<DiffableFinding>>, subject: string, kind?: string) => {
  const e = entry(d, subject, kind);
  return `${e.significance} ${e.rule}`;
};

// A credit-scoring module: a model is loaded and scored in decide.py.
const model = f("provider", "model-load:joblib", "scoring/decide.py", 7, 'model = joblib.load("models/credit_lr.joblib")');
const inference = f("model", "ml-inference", "scoring/decide.py", 11, "p_default = model.predict_proba([x])[0][1]");

describe("decision-changed", () => {
  it("high: a literal cutoff on a model score changes in a file with a model", () => {
    const d = diffFindings([model, inference, f("decision", "threshold:literal", "scoring/decide.py", 12, "if p_default > 0.7:")], [model, inference, f("decision", "threshold:literal", "scoring/decide.py", 12, "if p_default > 0.6:")]);
    expect(rated(d, "threshold:literal")).toBe("high decision-changed");
  });

  it("high: a named threshold's definition changes value in a file with a provider call", () => {
    const call = f("provider", "anthropic", "risk/review.ts", 1, 'import Anthropic from "@anthropic-ai/sdk";');
    const d = diffFindings([call, f("decision", "threshold:RISK_THRESHOLD", "risk/review.ts", 4, "const RISK_THRESHOLD = 0.8;")], [call, f("decision", "threshold:RISK_THRESHOLD", "risk/review.ts", 4, "const RISK_THRESHOLD = 0.5;")]);
    expect(rated(d, "threshold:RISK_THRESHOLD")).toBe("high decision-changed");
  });

  it("medium: a threshold changes in a file with no model or provider finding", () => {
    const d = diffFindings([f("decision", "threshold:AUTO_APPROVE_LIMIT", "rules/approve.py", 3, "if score > APPROVE_SCORE:")], [f("decision", "threshold:AUTO_APPROVE_LIMIT", "rules/approve.py", 3, "if score >= APPROVE_SCORE:")]);
    expect(rated(d, "threshold:AUTO_APPROVE_LIMIT")).toBe("medium decision-changed");
  });

  it("a model in another file does not make it high", () => {
    const d = diffFindings([model, f("decision", "threshold:literal", "rules/limits.py", 2, "if amount > 100:")], [model, f("decision", "threshold:literal", "rules/limits.py", 2, "if amount > 250:")]);
    expect(rated(d, "threshold:literal")).toBe("medium decision-changed");
  });

  it("not when the threshold line is edited but its numbers and comparison stay (an approval call swapped on the same line)", () => {
    const agent = f("provider", "anthropic", "src/agent.ts", 2, 'import Anthropic from "@anthropic-ai/sdk";');
    const line = (call: string) => f("decision", "threshold:AUTO_APPROVE_LIMIT", "src/agent.ts", 38, `if (amount > AUTO_APPROVE_LIMIT && !(await ${call}(orderId, amount))) continue;`);
    const d = diffFindings([agent, line("approveRefund")], [agent, line("withinRefundPolicy")]);
    expect(entry(d, "threshold:AUTO_APPROVE_LIMIT").rule).not.toBe("decision-changed");
    const flipped = diffFindings([agent, line("approveRefund")], [agent, f("decision", "threshold:AUTO_APPROVE_LIMIT", "src/agent.ts", 38, "if (amount >= AUTO_APPROVE_LIMIT && !(await approveRefund(orderId, amount))) continue;")]);
    expect(rated(flipped, "threshold:AUTO_APPROVE_LIMIT")).toBe("high decision-changed");
  });

  it("a new threshold is rated too; a line that only moves is low", () => {
    const added = diffFindings([model, inference], [model, inference, f("decision", "threshold:literal", "scoring/decide.py", 12, "if p_default > 0.7:")]);
    expect(rated(added, "threshold:literal")).toBe("high decision-changed");
    const moved = diffFindings([model, inference, f("decision", "threshold:literal", "scoring/decide.py", 12, "if p_default > 0.7:")], [model, inference, f("decision", "threshold:literal", "scoring/decide.py", 14, "if p_default > 0.7:")]);
    expect(rated(moved, "threshold:literal")).toBe("low other");
  });
});

describe("ml-model-new and remote-code-model-new", () => {
  it("high: a new ML library, a new model artefact and new training", () => {
    const d = diffFindings([], [f("model", "ml:xgboost", "requirements.txt", 4), f("provider", "model-artifact", "models/clf.onnx", 1), f("model", "ml-training", "train.py", 9)]);
    expect(rated(d, "ml:xgboost")).toBe("high ml-model-new");
    expect(rated(d, "model-artifact")).toBe("high ml-model-new");
    expect(rated(d, "ml-training")).toBe("high ml-model-new");
  });

  it("not when the library is already used elsewhere in production, or a feature is added to the same model", () => {
    const d = diffFindings([f("model", "ml:xgboost", "requirements.txt", 4), f("model", "ml-training", "train.py", 9, "clf.fit(X, y)")], [f("model", "ml:xgboost", "requirements.txt", 4), f("model", "ml:xgboost", "scoring/train.py", 1), f("model", "ml-training", "train.py", 10, "clf.fit(X, y)")]);
    expect(rated(d, "ml:xgboost", "added")).toBe("low other");
    expect(rated(d, "ml-training")).toBe("low other");
  });

  it("high: remote code or an unsafe load, ahead of provider-new", () => {
    const d = diffFindings([], [f("provider", "trust-remote-code", "ranker/encode.py", 8), f("provider", "model-load:torch", "ranker/load.py", 3)]);
    expect(rated(d, "trust-remote-code")).toBe("high remote-code-model-new");
    expect(rated(d, "model-load:torch")).toBe("high remote-code-model-new");
  });

  it("not when remote code was already enabled elsewhere in production", () => {
    const d = diffFindings([f("provider", "trust-remote-code", "ranker/encode.py", 8)], [f("provider", "trust-remote-code", "ranker/encode.py", 8), f("provider", "trust-remote-code", "ranker/other.py", 2)]);
    expect(rated(d, "trust-remote-code", "added")).toBe("low other");
  });
});

describe("biometric-new and vector-store-new", () => {
  it("high: a new biometric or emotion-recognition library or call", () => {
    const d = diffFindings([], [f("biometric", "biometric:deepface", "requirements.txt", 3), f("biometric", "biometric:emotion-recognition", "kiosk/mood.py", 12)]);
    expect(rated(d, "biometric:deepface")).toBe("high biometric-new");
    expect(rated(d, "biometric:emotion-recognition")).toBe("high biometric-new");
  });

  it("not when the same biometric subject is already in production", () => {
    const d = diffFindings([f("biometric", "biometric:deepface", "requirements.txt", 3)], [f("biometric", "biometric:deepface", "requirements.txt", 3), f("biometric", "biometric:deepface", "kiosk/other.py", 1)]);
    expect(rated(d, "biometric:deepface", "added")).toBe("low other");
  });

  it("medium: a new vector store; not one already used", () => {
    expect(rated(diffFindings([], [f("vector_store", "pinecone", "pyproject.toml", 9)]), "pinecone")).toBe("medium vector-store-new");
    const known = diffFindings([f("vector_store", "pinecone", "pyproject.toml", 9)], [f("vector_store", "pinecone", "pyproject.toml", 9), f("vector_store", "pinecone", "app/retriever.py", 1)]);
    expect(rated(known, "pinecone", "added")).toBe("low other");
  });
});

describe("removals: logging, disclosure, provenance, evaluation, retention", () => {
  it("high: an audit write removed while the audit logger stays elsewhere (fewer production call sites)", () => {
    const keep = f("logging", "audit-log", "src/audit.ts", 3, "export function auditLog(");
    const d = diffFindings([keep, f("logging", "audit-log", "src/oversight/approval.ts", 9, "auditLog({ action })")], [keep]);
    expect(rated(d, "audit-log", "removed")).toBe("high logging-removed");
  });

  it("high: tracing removed; adding logging or tracing is low, and so is a logging line that only moves", () => {
    expect(rated(diffFindings([f("logging", "tracing:opentelemetry", "package.json", 8)], []), "tracing:opentelemetry")).toBe("high logging-removed");
    const added = diffFindings([], [f("logging", "tracing:opentelemetry", "package.json", 8), f("logging", "logging:pino", "package.json", 9)]);
    expect(added.map((e) => e.significance)).toEqual(["low", "low"]);
    const moved = diffFindings([f("logging", "logging:pino", "package.json", 8, '"pino": "9.6.0",')], [f("logging", "logging:pino", "package.json", 9, '"pino": "9.6.0",')]);
    expect(rated(moved, "logging:pino")).toBe("low other");
  });

  it("an audit write moved to another file (the count holds) is not logging-removed", () => {
    const d = diffFindings([f("logging", "audit-log", "src/a.ts", 9, "auditLog(x)")], [f("logging", "audit-log", "src/b.ts", 4, "auditLog(x)")]);
    expect(entry(d, "audit-log", "removed").rule).not.toBe("logging-removed");
  });

  it("medium: a logging configuration edited or a logging library removed stays deploy-logging-changed", () => {
    const d = diffFindings([f("logging", "logging:winston", "src/log.ts", 2, "level: 'info'"), f("logging", "logging:pino", "package.json", 8)], [f("logging", "logging:winston", "src/log.ts", 2, "level: 'warn'")]);
    expect(rated(d, "logging:winston")).toBe("medium deploy-logging-changed");
    expect(rated(d, "logging:pino")).toBe("medium deploy-logging-changed");
  });

  it("high: the AI-interaction notice removed; not when it moves to another file", () => {
    expect(rated(diffFindings([f("disclosure", "ai-disclosure", "src/components/ChatWidget.tsx", 13)], []), "ai-disclosure")).toBe("high disclosure-removed");
    const moved = diffFindings([f("disclosure", "ai-disclosure", "src/Chat.tsx", 13, "You are chatting with an AI assistant")], [f("disclosure", "ai-disclosure", "src/ChatFooter.tsx", 4, "You are chatting with an AI assistant")]);
    expect(entry(moved, "ai-disclosure", "removed").rule).not.toBe("disclosure-removed");
  });

  it("high: a disclosure line removed from inside a system prompt (stored as a placeholder) counts like any other", () => {
    const prompt = (h: string) => f("prompt", "system-prompt", "src/lib/prompt.ts", 2, `system prompt sha256:${h} len 900`);
    const inPrompt = f("disclosure", "ai-disclosure", "src/lib/prompt.ts", 3, "ai-disclosure (line in a prompt)");
    const d = diffFindings([prompt("aaaa"), inPrompt], [prompt("bbbb")]);
    expect(rated(d, "ai-disclosure")).toBe("high disclosure-removed");
    expect(rated(d, "system-prompt")).toBe("medium prompt-changed");
  });

  it("high: content marking or an AI-content label removed", () => {
    const d = diffFindings([f("provenance", "content-provenance:c2pa", "requirements.txt", 5), f("disclosure", "ai-content-label", "app/caption.py", 4)], []);
    expect(rated(d, "content-provenance:c2pa")).toBe("high provenance-removed");
    expect(rated(d, "ai-content-label")).toBe("high provenance-removed");
  });

  it("medium: an evaluation removed; not when another file keeps the count", () => {
    expect(rated(diffFindings([f("evaluation", "eval:lm-eval", "evals/lm_eval.yaml", 1)], []), "eval:lm-eval")).toBe("medium eval-removed");
    const moved = diffFindings([f("evaluation", "eval:promptfoo", "promptfooconfig.yaml", 1)], [f("evaluation", "eval:promptfoo", "evals/promptfooconfig.yaml", 1)]);
    expect(entry(moved, "eval:promptfoo", "removed").rule).not.toBe("eval-removed");
  });

  it("medium: a retention rule edited or removed; a moved retention line is low", () => {
    expect(rated(diffFindings([f("data", "retention", "hr/retention.py", 3, "RETENTION_DAYS = 365")], [f("data", "retention", "hr/retention.py", 3, "RETENTION_DAYS = 30")]), "retention")).toBe("medium retention-changed");
    expect(rated(diffFindings([f("data", "retention", "config/settings.yaml", 3)], []), "retention")).toBe("medium retention-changed");
    expect(rated(diffFindings([f("data", "retention", "hr/retention.py", 3, "RETENTION_DAYS = 365")], [f("data", "retention", "hr/retention.py", 5, "RETENTION_DAYS = 365")]), "retention")).toBe("low other");
  });
});

describe("prompt-changed", () => {
  it("medium: a system prompt's hash changes; a prompt that only moves or a new prompt is not prompt-changed", () => {
    const p = (line: number, h: string) => f("prompt", "system-prompt", "src/lib/prompt.ts", line, `system prompt sha256:${h} len 900`);
    expect(rated(diffFindings([p(2, "aaaa")], [p(2, "bbbb")]), "system-prompt")).toBe("medium prompt-changed");
    expect(rated(diffFindings([p(2, "aaaa")], [p(6, "aaaa")]), "system-prompt")).toBe("low other");
    expect(entry(diffFindings([], [p(2, "aaaa")]), "system-prompt").rule).not.toBe("prompt-changed");
  });
});

describe("deployment", () => {
  it("medium: a deployment workflow added or edited; a detector-version-only change is low", () => {
    expect(rated(diffFindings([], [f("deployment", "ci:.github/workflows/deploy.yml", ".github/workflows/deploy.yml", 1)]), "ci:.github/workflows/deploy.yml")).toBe("medium deploy-logging-changed");
    const bumped = diffFindings([f("deployment", "container", "Dockerfile", 1, "FROM node:22")], [f("deployment", "container", "Dockerfile", 1, "FROM node:22", { detectorVersion: "2" })]);
    expect(rated(bumped, "container")).toBe("low other");
  });
});

describe("context: test, fixture and documentation changes are never above low", () => {
  const cases: [string, DiffableFinding[], DiffableFinding[], string][] = [
    ["a threshold", [f("decision", "threshold:literal", "tests/test_decide.py", 4, "assert p > 0.7")], [f("decision", "threshold:literal", "tests/test_decide.py", 4, "assert p > 0.6")], "threshold:literal"],
    ["an ML library", [], [f("model", "ml:xgboost", "tests/test_train.py", 1)], "ml:xgboost"],
    ["a biometric library", [], [f("biometric", "biometric:deepface", "docs/mood.md", 3)], "biometric:deepface"],
    ["remote code", [], [f("provider", "trust-remote-code", "examples/encode.py", 2)], "trust-remote-code"],
    ["a vector store", [], [f("vector_store", "pinecone", "tests/fixtures/retriever.py", 1)], "pinecone"],
    ["an audit write", [f("logging", "audit-log", "src/a.test.ts", 9)], [], "audit-log"],
    ["a disclosure", [f("disclosure", "ai-disclosure", "docs/chat.md", 9)], [], "ai-disclosure"],
    ["content marking", [f("provenance", "content-provenance:c2pa", "tests/test_c2pa.py", 1)], [], "content-provenance:c2pa"],
    ["an evaluation", [f("evaluation", "eval:lm-eval", "tests/fixtures/lm_eval.yaml", 1)], [], "eval:lm-eval"],
    ["a retention rule", [f("data", "retention", "docs/runbook.yaml", 4, "retention_days: 90")], [f("data", "retention", "docs/runbook.yaml", 4, "retention_days: 30")], "retention"],
    ["a system prompt", [f("prompt", "system-prompt", "tests/prompt.test.ts", 2, "sha256:a")], [f("prompt", "system-prompt", "tests/prompt.test.ts", 2, "sha256:b")], "system-prompt"],
  ];
  it.each(cases)("%s", (_name, before, after, subject) => {
    expect(rated(diffFindings(before, after), subject)).toBe(`low ${NON_PRODUCTION_RULE.id}`);
  });

  it("a finding's stored context wins over its path", () => {
    const d = diffFindings([], [f("biometric", "biometric:deepface", "src/mood.py", 1, "x", { context: "test" })]);
    expect(rated(d, "biometric:deepface")).toBe(`low ${NON_PRODUCTION_RULE.id}`);
  });

  it("a subject used only in tests before is still new when production starts using it", () => {
    const d = diffFindings([f("model", "ml:xgboost", "tests/test_train.py", 1)], [f("model", "ml:xgboost", "tests/test_train.py", 1), f("model", "ml:xgboost", "requirements.txt", 4)]);
    expect(rated(d, "ml:xgboost", "added")).toBe("high ml-model-new");
  });
});

describe("the table and its labels", () => {
  const ids = SIGNIFICANCE_RULES.map((r) => r.id);
  const entries = new Map(SIGNAL_MAP.entries.map((e) => [e.id, e]));

  it("holds every rule the research plan proposed for M4, and the benchmark has no proposed rule left", () => {
    for (const r of ["decision-changed", "ml-model-new", "biometric-new", "logging-removed", "retention-changed", "prompt-changed", "disclosure-removed", "provenance-removed", "eval-removed", "remote-code-model-new", "vector-store-new"]) expect(ids).toContain(r);
    expect(PROPOSED_RULES).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("orders the specific rules before the general ones", () => {
    const at = (id: string) => ids.indexOf(id);
    expect(at("remote-code-model-new")).toBeLessThan(at("provider-new"));
    expect(at("ml-model-new")).toBeLessThan(at("provider-new"));
    expect(at("logging-removed")).toBeLessThan(at("deploy-logging-changed"));
  });

  it("every rule cites at least one signal-map entry id, and only ids the map has", () => {
    for (const r of SIGNIFICANCE_RULES) {
      expect(r.signals.length, r.id).toBeGreaterThan(0);
      for (const s of r.signals) expect(entries.has(s), `${r.id} cites ${s}, which is not in data/signal-map/v1.json`).toBe(true);
    }
  });

  // One finding per rule that fires it: every entry the rule cites must list a signal that matches it.
  const SAMPLES: Record<string, { category: string; subject: string }[]> = {
    "payment-new": [{ category: "tool", subject: "action:payment" }],
    "remote-code-model-new": [{ category: "provider", subject: "trust-remote-code" }, { category: "provider", subject: "model-load:torch" }],
    "ml-model-new": [{ category: "model", subject: "ml:xgboost" }, { category: "model", subject: "ml-training" }, { category: "provider", subject: "model-artifact" }],
    "provider-new": [{ category: "provider", subject: "openai" }],
    "agent-tool-new": [{ category: "tool", subject: "tool:refund" }, { category: "agent", subject: "agent-loop" }],
    "approval-gate-bypassed": [{ category: "oversight", subject: "approval-call:approveRefund" }],
    "oversight-removed": [{ category: "oversight", subject: "approval-gate:approveRefund" }, { category: "oversight", subject: "kill-switch" }],
    "personal-data-new": [{ category: "data", subject: "personal-data:email" }],
    "personal-data-to-provider": [{ category: "data", subject: "personal-data-to-provider:email:anthropic" }],
    "biometric-new": [{ category: "biometric", subject: "biometric:deepface" }],
    "disclosure-removed": [{ category: "disclosure", subject: "ai-disclosure" }],
    "provenance-removed": [{ category: "provenance", subject: "content-provenance:c2pa" }, { category: "disclosure", subject: "ai-content-label" }],
    "logging-removed": [{ category: "logging", subject: "audit-log" }, { category: "logging", subject: "tracing:opentelemetry" }],
    "decision-changed": [{ category: "decision", subject: "threshold:literal" }],
    "approval-call-moved": [{ category: "oversight", subject: "approval-call:approveRefund" }],
    "model-call-logging-dropped": [{ category: "logging", subject: "model-call-unlogged:anthropic" }],
    "model-changed": [{ category: "provider", subject: "model:claude-a" }],
    "prompt-changed": [{ category: "prompt", subject: "system-prompt" }],
    "retention-changed": [{ category: "data", subject: "retention" }],
    "eval-removed": [{ category: "evaluation", subject: "eval:lm-eval" }],
    "vector-store-new": [{ category: "vector_store", subject: "pinecone" }],
    "mcp-new": [{ category: "mcp", subject: "mcp-server:billing" }],
    "deploy-logging-changed": [{ category: "logging", subject: "logging:pino" }],
  };

  it("cites only entries whose signals the rule's own changes match", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual([...ids].sort());
    for (const r of SIGNIFICANCE_RULES) {
      for (const id of r.signals) {
        const e = entries.get(id)!;
        const hit = SAMPLES[r.id].some((s) => e.signals.some((sig) => signalMatches(sig, s)));
        expect(hit, `${r.id} cites ${id}, but none of its changes matches a signal of that entry`).toBe(true);
      }
    }
  });

  it("names the entry ids in the reason every change carries (what TIDE stores and the PR comment shows), within TIDE's 300 characters", () => {
    const d = diffFindings([], [f("biometric", "biometric:deepface", "requirements.txt", 3)]);
    expect(entry(d, "biometric:deepface").reason).toContain("signal map: aia-biometric-emotion");
    expect(entry(d, "biometric:deepface").signals).toEqual(["aia-biometric-emotion"]);
    for (const r of SIGNIFICANCE_RULES) {
      for (const id of r.signals) expect(r.label).toContain(id);
      expect(r.label.length).toBeLessThanOrEqual(300);
    }
    const low = diffFindings([], [f("framework", "langchain", "src/a.ts", 1)]);
    expect(entry(low, "langchain").signals).toEqual([]);
  });

  it("repo:check shows them in the text, the Markdown comment and the JSON", () => {
    const raw = (x: DiffableFinding): RawFinding => ({ ...x, context: "production" }) as RawFinding;
    const after = [raw(f("biometric", "biometric:deepface", "requirements.txt", 3))];
    const scan = (findings: RawFinding[]): ScanResult => ({ commitSha: "a".repeat(40), branch: "main", mode: "git", worktreeDirty: "no", filesScanned: 1, filesSkipped: 0, skipped: [], findings, limitsHit: [], notes: [], cancelled: false }) as unknown as ScanResult;
    const entries2 = diffFindings<RawFinding>([], after);
    const r: RepoCheckResult = { head: scan(after), base: scan([]), baseRev: "main", entries: entries2, counts: { added: 1, removed: 0, changed: 0, unchanged: 0, high: 1, medium: 0, low: 0 }, failOn: "high", failing: 1, exitCode: 1, warnings: [] };
    expect(formatText(r)).toContain("signal map: aia-biometric-emotion");
    expect(formatMarkdown(r)).toContain("signal map: aia-biometric-emotion");
    expect(toJson(r).changes[0]).toMatchObject({ rule: "biometric-new", signals: ["aia-biometric-emotion"] });
  });
});

// The two detector passes decision-changed and retention-changed need (M2 deferred the first to here).
describe("detector passes behind decision-changed and retention-changed", () => {
  const at = (p: string, text: string, subject: string) =>
    detectFile(p, text)
      .filter((x) => x.subject === subject)
      .map((x) => x.lineStart);

  it("reports where a compared decision constant is defined, so a change of its value is a changed finding", () => {
    const py = ["import joblib", "", "DECLINE_THRESHOLD = 0.35", "model = joblib.load('m.joblib')", "", "def decide(a):", "    p = model.predict_proba([a])[0][1]", "    return p >= DECLINE_THRESHOLD"].join("\n");
    expect(at("scoring/decide.py", py, "threshold:DECLINE_THRESHOLD")).toEqual([3, 8]);
    const ts = ["export const SHORTLIST_THRESHOLD: number = 0.62;", "export function keep(s: number) {", "  return s >= SHORTLIST_THRESHOLD;", "}"].join("\n");
    expect(at("src/rank.ts", ts, "threshold:SHORTLIST_THRESHOLD")).toEqual([1, 3]);
    const go = ["package risk", "", "const RISK_CUTOFF = 0.8", "", "func Flag(s float64) bool { return s > RISK_CUTOFF }"].join("\n");
    expect(at("risk/flag.go", go, "threshold:RISK_CUTOFF")).toEqual([3, 5]);
  });

  it("does not report a decision-word constant that nothing compares, a non-numeric value, or a comment", () => {
    expect(at("a.py", "RISK_TABLE = 'risk'\nSCORE_LABEL = 3\n", "threshold:SCORE_LABEL")).toEqual([]);
    expect(at("a.py", "APPROVAL_MODE = 'manual'\nif mode > APPROVAL_MODE:\n    pass\n", "threshold:APPROVAL_MODE")).toEqual([2]);
    expect(at("a.py", "# DECLINE_THRESHOLD = 0.4\nDECLINE_THRESHOLD = 0.5\nok = p < DECLINE_THRESHOLD\n", "threshold:DECLINE_THRESHOLD")).toEqual([2, 3]);
  });

  it("reports a retention period defined in an identifier (RETENTION_DAYS, draftRetentionDays), not every use of it", () => {
    const py = ["from datetime import timedelta", "", "RETENTION_DAYS = 30", "", "", "def purge_expired(session, now):", "    cutoff = now - timedelta(days=RETENTION_DAYS)"].join("\n");
    expect(at("hr/retention.py", py, "retention")).toEqual([3, 6]);
    expect(at("src/drafts.ts", "const draftRetentionDays = 14;\nexport const keep = () => draftRetentionDays;\n", "retention")).toEqual([1]);
    expect(at("src/cache.ts", "const CACHE_TTL = 60;\nconst retries = 3;\n", "retention")).toEqual([]);
  });
});
