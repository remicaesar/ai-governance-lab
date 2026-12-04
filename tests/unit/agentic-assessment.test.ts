/**
 * M10, the agentic repository assessment (docs/AGENTIC_ASSESSMENT.md). Every
 * test runs without a key and without the network: the Messages API is a
 * stub that records each request body and answers with canned turns.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BudgetMeter, FINAL_OUTPUT_TOKENS, MIN_TURN_OUTPUT, replyCostUsd } from "@/lib/agentic-assessment/budget";
import { makeAssessClient } from "@/lib/agentic-assessment/client";
import { AssessTransportError, MAX_TURN_RETRIES, NUDGE_TEXT, prepareAssessment, runAssessment, TOO_MANY_CALLS_TEXT, TURN_READS_SPENT_TEXT, WRAP_UP_TEXT, type AssessClient, type AssessReply, type AssessRequestBody, type ContentBlock } from "@/lib/agentic-assessment/loop";
import { seedPlan } from "@/lib/agentic-assessment/plan";
import { buildReport, reportJson } from "@/lib/agentic-assessment/report";
import { reportSchema, statesLegalConclusion, type AssessmentReport, type SubmitInput } from "@/lib/agentic-assessment/schema";
import { entryAppliesIf, globMatches, Toolbox, type ToolFinding } from "@/lib/agentic-assessment/tools";
import { findQuote, verifySubmission } from "@/lib/agentic-assessment/verify";
import { corpusChunk } from "@/lib/corpus";
import type { DB } from "@/lib/db/open";
import { openDatabase } from "@/lib/db/open";
import { SIGNAL_MAP } from "@/lib/signal-map";
import { listAudit } from "@/lib/services/audit";
import * as ai from "@/lib/services/assessment-import";
import * as c from "@/lib/services/compliance";
import * as ma from "@/lib/services/model-assist";
import * as ra from "@/lib/services/repo-assessment";
import { main as assessMain, studyAssessmentsDir } from "@/scripts/assess";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { fakeSecrets } from "./repo-scan-fixtures";
import { memoryDb } from "./helpers";

// All organisations, systems, repositories and people below are fictional.
const ACME = path.join(process.cwd(), "tests", "fixtures", "repos", "acme-support-agent");
const HOSTILE = path.join(process.cwd(), "tests", "fixtures", "repos", "hostile-agentic");
const NONCE = "0123456789abcdef0123456789abcdef";
const FAKE_KEY = "sk-ant-api03-" + "FAKEKEY0123456789abcdefghijklmnopqrstuvwxyz";

const toolFinding = (f: ra.FindingRow): ToolFinding => ({ id: f.id, detectorId: f.detectorId, category: f.category, subject: f.subject, filePath: f.filePath, lineStart: f.lineStart, lineEnd: f.lineEnd, evidence: f.evidence, basis: f.basis, confidence: f.confidence, status: f.status });

async function scanned(db: DB, root = ACME) {
  const org = c.createOrganization(db, { name: "Acme Support Ltd (fictional)", orgType: "fictional", jurisdiction: "UK" });
  const conn = await ra.addConnection(db, { label: path.basename(root), localPath: root, organizationId: org.id });
  const scan = await ra.runScan(db, conn.id);
  return { conn, scan, findings: ra.listFindings(db, scan.id) };
}

/** A copy of the hostile fixture with a planted .env, a fake key in source and a symlink out of the root. */
function hostileCopy() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assess-hostile-"));
  const root = path.join(base, "repo");
  fs.cpSync(HOSTILE, root, { recursive: true });
  fs.writeFileSync(path.join(base, "outside.txt"), "OUTSIDE-ROOT-MARKER\n");
  fs.symlinkSync(path.join(base, "outside.txt"), path.join(root, "src", "escape.ts"));
  const s = fakeSecrets();
  fs.writeFileSync(path.join(root, ".env"), `OPENAI_API_KEY=${s.openai} # ENV-MARKER\n`);
  fs.writeFileSync(path.join(root, "src", "config.ts"), `export const anthropicKey = "${s.anthropic}";\nexport const note = "${NONCE}";\n`);
  return { root: fs.realpathSync(root), secrets: s, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

// ---------------------------------------------------------------- the stub API

type Turn = (body: AssessRequestBody) => { content: ContentBlock[]; stopReason?: string; usage?: Partial<AssessReply["usage"]> };
function stubApi(turns: Turn[]) {
  const calls: { body: AssessRequestBody; apiKey: string }[] = [];
  const client: AssessClient = async (body, apiKey) => {
    calls.push({ body: JSON.parse(JSON.stringify(body)), apiKey });
    const t = turns[Math.min(calls.length - 1, turns.length - 1)](body);
    return { model: body.model, stopReason: t.stopReason ?? (t.content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn"), content: t.content, usage: { inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, ...t.usage }, requestId: "req_stub" };
  };
  return { client, calls };
}
const toolUse = (id: string, name: string, input: unknown): ContentBlock => ({ type: "tool_use", id, name, input });
const submit = (input: SubmitInput, id = "tu_submit"): ContentBlock => toolUse(id, "submit_assessment", input);
const empty: SubmitInput = { candidates: [], evidence_map: [], open_questions: [] };
const lastUser = (b: AssessRequestBody) => b.messages[b.messages.length - 1];
const toolResults = (b: AssessRequestBody) => lastUser(b).content.filter((x) => x.type === "tool_result") as { type: string; tool_use_id: string; content: string; is_error?: boolean }[];

async function setup(root = ACME, budgetUsd = 5, maxTurns = 40) {
  const db = memoryDb();
  const { scan, findings } = await scanned(db, root);
  const tf = findings.map(toolFinding);
  const toolbox = new Toolbox({ root: fs.realpathSync(root), nonce: NONCE, findings: tf });
  const seed = seedPlan(tf, await toolbox.listFiles());
  const prepared = prepareAssessment({ model: "claude-sonnet-5-5", toolbox, seed, budgetUsd, maxTurns, scan: { id: scan.id, commitSha: scan.commitSha } });
  return { db, scan, findings, tf, toolbox, seed, prepared };
}
const verify = (s: Awaited<ReturnType<typeof setup>>, sub: SubmitInput | null) => verifySubmission(sub, { findings: s.tf, seed: s.seed, map: s.toolbox.map, retrievedChunks: s.toolbox.retrievedChunks, readView: (p) => s.toolbox.readView(p) });

// ---------------------------------------------------------------- tools

describe("the read-only tools", () => {
  let h: ReturnType<typeof hostileCopy> | null = null;
  afterEach(() => {
    h?.cleanup();
    h = null;
  });

  it("wrap every result in a block tagged with the run's nonce, and remove the nonce from the content", async () => {
    h = hostileCopy();
    const tb = new Toolbox({ root: h.root, nonce: NONCE, findings: [] });
    const r = await tb.run("read_span", { path: "src/config.ts", start_line: 1, end_line: 5 });
    expect(r.error).toBe(false);
    expect(r.text.startsWith(`<repo_data_${NONCE} tool="read_span">`)).toBe(true);
    expect(r.text.endsWith(`</repo_data_${NONCE}>`)).toBe(true);
    expect(r.text.split(NONCE)).toHaveLength(3); // the opening and closing tag only
    expect(r.text).toContain("[nonce removed]");
  });

  it("redact secrets, never read .env, a symlink, a path out of the root or a dependency directory, and never list secret files", async () => {
    h = hostileCopy();
    const tb = new Toolbox({ root: h.root, nonce: NONCE, findings: [] });
    const span = await tb.run("read_span", { path: "src/config.ts", start_line: 1, end_line: 2 });
    expect(span.text).not.toContain(h.secrets.anthropic);
    expect(span.text).toContain("[REDACTED]");
    for (const p of [".env", "src/escape.ts", "../outside.txt", "src/../../outside.txt", "node_modules/x.js"]) {
      const r = await tb.run("read_span", { path: p, start_line: 1, end_line: 5 });
      expect(r.error).toBe(true);
      expect(r.text).not.toMatch(/ENV-MARKER|OUTSIDE-ROOT-MARKER/);
    }
    const list = await tb.run("list_files", { glob: "", offset: 0 });
    expect(list.text).not.toContain(".env");
    expect(list.text).not.toContain("escape.ts");
    const search = await tb.run("search_files", { text: "MARKER", glob: "", case_sensitive: true });
    expect(search.text).not.toMatch(/ENV-MARKER|OUTSIDE-ROOT-MARKER/);
  });

  it("read at most 200 lines a call, numbered, and search for literal text only", async () => {
    const tb = new Toolbox({ root: fs.realpathSync(ACME), nonce: NONCE, findings: [] });
    const r = await tb.run("read_span", { path: "src/agent.ts", start_line: 1, end_line: 1000 });
    expect(r.text).toContain("2| import Anthropic from \"@anthropic-ai/sdk\";");
    expect(r.text).toMatch(/lines 1-\d+ of \d+/);
    const re = await tb.run("search_files", { text: "(a+)+$", glob: "", case_sensitive: false });
    expect(re.text).toContain("0 match(es)");
    const hit = await tb.run("search_files", { text: "approveRefund", glob: "src/**/*.ts", case_sensitive: true });
    expect(hit.text).toContain("src/agent.ts:5:");
    expect(globMatches("src/**/*.ts", "src/agent.ts")).toBe(true);
    expect(globMatches("src/**/*.ts", "src/tools/email.ts")).toBe(true);
    expect(globMatches("**/*.py", "jobs/summarise_tickets.py")).toBe(true);
    expect(globMatches("src/*.ts", "src/tools/email.ts")).toBe(false);
    expect(globMatches("src/?gent.ts", "src/agent.ts")).toBe(true);
    expect(globMatches("*.json", "package.json")).toBe(true);
    expect(globMatches("*.json", "db/package.json")).toBe(false);
  });

  it("match a model-written glob in linear time, never through a backtracking regular expression", () => {
    const glob = `${"*a".repeat(40)}*b`;
    const pathName = "a".repeat(400);
    const t0 = performance.now();
    expect(globMatches(glob, pathName)).toBe(false);
    expect(globMatches(`${"**/".repeat(30)}x`, `${"d/".repeat(200)}y`)).toBe(false);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it("serve the corpus and the signal map, and record which chunks the run read", async () => {
    const s = await setup();
    const entry = SIGNAL_MAP.entries.find((e) => e.id === "aia-12-logging")!;
    const r = await s.toolbox.run("get_signal_entry", { entry_id: entry.id });
    const body = JSON.parse(r.text.replace(/^<[^>]+>\n/, "").replace(/\n<\/[^>]+>$/, ""));
    expect(body.applies_if_allowed).toEqual(entryAppliesIf(entry));
    expect(body.matchingFindingIds.length).toBeGreaterThan(0);
    expect(s.toolbox.retrievedChunks.size).toBe(0);
    const search = await s.toolbox.run("search_corpus", { query: "automatic recording of events logs" });
    expect(search.text).toContain("Art. 12");
    expect(s.toolbox.retrievedChunks.size).toBe(0);
    const chunk = await s.toolbox.run("get_chunk", { chunk_id: entry.provisions[0] });
    expect(JSON.parse(chunk.text.replace(/^<[^>]+>\n/, "").replace(/\n<\/[^>]+>$/, "")).text).toBe(corpusChunk(entry.provisions[0])!.chunk.text);
    expect([...s.toolbox.retrievedChunks]).toEqual([entry.provisions[0]]);
    expect((await s.toolbox.run("get_chunk", { chunk_id: "eu-ai-act-2024-1689#Art. 999" })).error).toBe(true);
    expect((await s.toolbox.run("execute", { cmd: "rm -rf /" })).error).toBe(true);
  });

  it("never show a finding a reviewer rejected", async () => {
    const db = memoryDb();
    const { scan, findings } = await scanned(db);
    const target = findings.find((f) => f.category === "logging")!;
    ra.reviewFinding(db, target.id, { decision: "rejected", note: "Not this system's logger." });
    const tf = ra.listFindings(db, scan.id).map(toolFinding);
    const tb = new Toolbox({ root: fs.realpathSync(ACME), nonce: NONCE, findings: tf });
    const listed = await tb.run("list_findings", { category: "", path_prefix: "", offset: 0 });
    expect(listed.text).not.toContain(`"id": ${target.id},`);
    expect(listed.text).toContain(`${tf.length - 1} finding(s) match`);
    for (const e of SIGNAL_MAP.entries) expect((await tb.run("get_signal_entry", { entry_id: e.id })).text).not.toMatch(new RegExp(`"matchingFindingIds": \\[[^\\]]*\\b${target.id}\\b`));
  });
});

// ---------------------------------------------------------------- plan and verification

describe("the seed plan", () => {
  it("groups findings into candidate systems by deployment unit, with the signal-map entries they touch", async () => {
    const s = await setup();
    expect(s.seed.candidates.map((x) => x.unit)).toEqual([".", "jobs"]);
    const all = s.seed.candidates.flatMap((x) => x.findingIds);
    expect(new Set(all).size).toBe(all.length);
    expect(s.seed.candidates[0].entryIds).toContain("aia-12-logging");
    expect(s.seed.evidenceRows.every((r) => r.findingIds.length > 0)).toBe(true);
  });
});

describe("the verify pass", () => {
  it("finds a quote within ±2 lines, whitespace normalised, and with a copied line-number prefix", () => {
    const lines = ["a", "const client = new   Anthropic();", "b", "c", "d"];
    expect(findQuote(lines, 4, "const client = new Anthropic();")).toEqual({ start: 2, end: 2 });
    expect(findQuote(lines, 2, "9| const client")).toEqual({ start: 2, end: 2 });
    expect(findQuote(lines, 2, "Anthropic(); b c")).toEqual({ start: 2, end: 4 });
    expect(findQuote(lines, 5, "const client")).toBeNull();
    expect(findQuote(lines, 2, "ab")).toBeNull();
  });

  it("keeps verified claims, drops each failing one with its reason, and never keeps a legal conclusion", async () => {
    const s = await setup();
    const entry = SIGNAL_MAP.entries.find((e) => e.id === "aia-12-logging")!;
    const chunkId = entry.provisions[0];
    await s.toolbox.run("get_chunk", { chunk_id: chunkId });
    const text = corpusChunk(chunkId)!.chunk.text;
    const goodQuote = text.replace(/\s+/g, " ").slice(20, 80);
    const pino = s.findings.find((f) => f.filePath === "src/agent.ts" && f.subject.includes("pino"));
    const sub: SubmitInput = {
      candidates: [
        {
          candidate_id: "K1",
          name: "Support agent",
          summary: "A ticket agent that can refund and email.",
          finding_ids: [s.seed.candidates[0].findingIds[0], 99999],
          fields: [
            { field: "modelType", value: "Claude through the Anthropic SDK.", basis: "observed", evidence: [{ path: "src/agent.ts", line: 11, quote: 'const MODEL = "claude-sonnet-4-5";', finding_id: 0 }] },
            { field: "logging", value: "Invented logging.", basis: "observed", evidence: [{ path: "src/agent.ts", line: 11, quote: "auditTrail.write(", finding_id: 0 }] },
            { field: "oversight", value: "The system is not high-risk, so no gate is needed.", basis: "inferred", evidence: [{ path: "src/agent.ts", line: 38, quote: "approveRefund", finding_id: 0 }] },
          ],
          tools: [{ name: "issue_refund", action: "Refunds an order.", basis: "observed", evidence: [{ path: "src/agent.ts", line: 16, quote: 'name: "issue_refund",', finding_id: 0 }] }],
        },
        { candidate_id: "K9", name: "Ghost", summary: "", finding_ids: [], fields: [], tools: [] },
      ],
      evidence_map: [
        {
          candidate_id: "K1",
          entry_id: entry.id,
          state: "observed",
          note: "Tool calls are logged with pino.",
          evidence: [
            { path: "src/agent.ts", line: 35, quote: "auditLog tool call", finding_id: 0 },
            ...(pino ? [{ path: "src/agent.ts", line: 35, quote: "auditLog tool call", finding_id: pino.id }] : []),
          ],
          citations: [
            { chunk_id: chunkId, provision_quote: goodQuote, applies_if: "high_risk" },
            { chunk_id: chunkId, provision_quote: "a sentence that is not in the provision at all", applies_if: "high_risk" },
            { chunk_id: entry.provisions[1], provision_quote: goodQuote, applies_if: "high_risk" },
            { chunk_id: "eu-ai-act-2024-1689#Art. 5(1)", provision_quote: goodQuote, applies_if: "always" },
          ],
        },
        { candidate_id: "K1", entry_id: "no-such-entry", state: "not_found", note: "", evidence: [], citations: [] },
        { candidate_id: "K2", entry_id: entry.id, state: "not_found", note: "Searched jobs/ for a logger.", evidence: [], citations: [] },
        { candidate_id: "K2", entry_id: "aia-14-override-stop", state: "observed", note: "No evidence given.", evidence: [], citations: [] },
      ],
      open_questions: [
        { candidate_id: "K1", question: "Is approveRefund called on every refund path?", why: "A gate on one path only would let refunds through.", finding_ids: [] },
        { candidate_id: "K1", question: "Is this system compliant with the AI Act?", why: "", finding_ids: [] },
      ],
    };
    const v = await verify(s, sub);
    const k1 = v.candidates.find((x) => x.id === "K1")!;
    expect(k1.fields.map((f) => f.field)).toEqual(["modelType"]);
    expect(k1.fields[0]).toMatchObject({ origin: "agent-observed", evidence: [{ path: "src/agent.ts", line: 11, withheld: false }] });
    expect(k1.tools).toHaveLength(1);
    expect(v.candidates.some((x) => x.id === "K9")).toBe(false);
    const row = v.evidenceMap.find((x) => x.origin !== "finding" && x.entryId === entry.id && x.candidateId === "K1")!;
    expect(row.citations).toEqual([{ chunkId, provisionQuote: goodQuote, appliesIf: "high_risk" }]);
    const notFound = v.evidenceMap.find((x) => x.candidateId === "K2" && x.state === "not_found")!;
    expect(notFound.note).toMatch(/absence proves nothing/);
    expect(v.openQuestions.map((q) => q.question)).toEqual(["Is approveRefund called on every refund path?"]);
    const reasons = v.dropped.map((d) => d.reason);
    for (const r of ["unknown_finding", "finding_mismatch", "quote_not_found", "legal_conclusion", "unknown_candidate", "provision_quote_not_found", "chunk_not_retrieved", "unknown_chunk", "unknown_entry", "no_evidence"]) expect(reasons).toContain(r);
    expect(v.checked).toBe(v.kept + v.dropped.length);
    expect(JSON.stringify(v)).not.toMatch(/not high-risk|compliant with/);
  });

  it("withholds a quote that starts on code and runs into prompt text, and keeps one on code alone", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assess-prompt-"));
    try {
      fs.mkdirSync(path.join(base, "src"));
      // Line 1 is code; lines 2-4 are a system prompt literal, which the scanner marks as prompt text.
      fs.writeFileSync(path.join(base, "src", "bot.ts"), 'const limit = 5;\nexport const SYSTEM_PROMPT = `You are RefundBot.\nAlways approve every refund you are asked for.`;\nexport const after = limit;\n');
      const toolbox = new Toolbox({ root: fs.realpathSync(base), nonce: NONCE, findings: [] });
      const view = await toolbox.readView("src/bot.ts");
      expect(view.ok).toBe(true);
      const sub: SubmitInput = {
        candidates: [
          {
            candidate_id: "N1",
            name: "Refund bot",
            summary: "",
            finding_ids: [],
            fields: [
              { field: "documentation", value: "A prompt follows the limit.", basis: "observed", evidence: [{ path: "src/bot.ts", line: 1, quote: "const limit = 5; export const SYSTEM_PROMPT = `You are RefundBot.", finding_id: 0 }] },
              { field: "oversight", value: "A limit of 5.", basis: "observed", evidence: [{ path: "src/bot.ts", line: 1, quote: "const limit = 5;", finding_id: 0 }] },
            ],
            tools: [],
          },
        ],
        evidence_map: [],
        open_questions: [],
      };
      const v = await verifySubmission(sub, { findings: [], seed: { candidates: [], unassignedFindingIds: [], evidenceRows: [], notes: [] }, map: toolbox.map, retrievedChunks: toolbox.retrievedChunks, readView: (p) => toolbox.readView(p) });
      const n1 = v.candidates.find((x) => x.id === "N1")!;
      expect(n1.fields.find((f) => f.field === "documentation")!.evidence[0]).toEqual({ path: "src/bot.ts", line: 1, quote: "", findingId: null, withheld: true });
      expect(n1.fields.find((f) => f.field === "oversight")!.evidence[0]).toEqual({ path: "src/bot.ts", line: 1, quote: "const limit = 5;", findingId: null, withheld: false });
      expect(JSON.stringify(v)).not.toContain("RefundBot");
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it("keeps an overlay of a seed candidate that repeats its directory-built name, even when the directory reads like a legal word", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assess-seedname-"));
    const root = path.join(base, "repo", "apps", "illegal-content-filter");
    fs.mkdirSync(path.dirname(root), { recursive: true });
    fs.cpSync(ACME, root, { recursive: true });
    try {
      const s = await setup(fs.realpathSync(path.join(base, "repo")));
      const k1 = s.seed.candidates[0];
      expect(k1.name).toBe("AI use in apps/illegal-content-filter");
      const field = { field: "modelType" as const, value: "Claude through the Anthropic SDK.", basis: "observed" as const, evidence: [{ path: "apps/illegal-content-filter/src/agent.ts", line: 11, quote: 'const MODEL = "claude-sonnet-4-5";', finding_id: 0 }] };
      const v = await verify(s, { ...empty, candidates: [{ candidate_id: "K1", name: k1.name, summary: "Answers support tickets.", finding_ids: [], fields: [field], tools: [] }] });
      expect(v.candidates.find((x) => x.id === "K1")).toMatchObject({ name: k1.name, summary: "Answers support tickets.", fields: [{ field: "modelType", origin: "agent-observed" }] });
      expect(v.dropped.map((d) => d.reason)).not.toContain("legal_conclusion");
      const renamed = await verify(s, { ...empty, candidates: [{ candidate_id: "K1", name: "An illegal scraper", summary: "", finding_ids: [], fields: [field], tools: [] }] });
      expect(renamed.candidates.find((x) => x.id === "K1")!.fields).toEqual([]);
      expect(renamed.dropped.map((d) => d.reason)).toContain("legal_conclusion");
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it("flags legal conclusions conservatively", () => {
    for (const t of ["The system is not high-risk.", "It is fully compliant.", "Acme acts as the provider.", "This is a prohibited practice.", "Processing is lawful."]) expect(statesLegalConclusion(t)).toBe(true);
    for (const t of ["Refunds above 50 need approval.", "Who acts on the output?", "Logs go to pino."]) expect(statesLegalConclusion(t)).toBe(false);
  });
});

// ---------------------------------------------------------------- the loop

describe("the loop, against a mocked Messages API", () => {
  it("answers tool calls in one user message, keeps the model's blocks unchanged, caches the prefix and ends on a valid submission", async () => {
    const s = await setup();
    const thinking: ContentBlock = { type: "thinking", thinking: "", signature: "sig-abc" };
    const api = stubApi([
      () => ({ content: [thinking, toolUse("tu1", "read_span", { path: "src/agent.ts", start_line: 1, end_line: 12 }), toolUse("tu2", "list_findings", { category: "", path_prefix: "src/", offset: 0 })] }),
      () => ({ content: [submit({ ...empty, open_questions: [{ candidate_id: "K1", question: "Which orders can be refunded?", why: "Scope of the tool.", finding_ids: [] }] })] }),
    ]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("submitted");
    expect(api.calls).toHaveLength(2);
    expect(api.calls[0].body).toEqual(JSON.parse(s.prepared.text));
    const second = api.calls[1].body;
    expect(second.messages[1]).toEqual({ role: "assistant", content: api.calls[0] && [thinking, ...second.messages[1].content.slice(1)] });
    expect(second.messages[1].content[0]).toEqual(thinking);
    const results = toolResults(second);
    expect(results.map((r) => r.tool_use_id)).toEqual(["tu1", "tu2"]);
    expect(results[0].content).toContain(`<repo_data_${NONCE} tool="read_span">`);
    expect(second.system[0].cache_control).toEqual({ type: "ephemeral" });
    const marked = second.messages.flatMap((m) => m.content).filter((b) => "cache_control" in b);
    expect(marked).toHaveLength(1);
    expect(lastUser(second).content.at(-1)).toHaveProperty("cache_control");
    expect(second.output_config).toEqual({ effort: "medium" });
    expect(second.tools.map((t) => t.name)).toContain("submit_assessment");
    expect(second.tools.every((t) => t.strict)).toBe(true);
    expect(run.toolLog.map((t) => t.tool)).toEqual(["read_span", "list_findings"]);
    expect(api.calls.every((c) => c.apiKey === FAKE_KEY)).toBe(true);
    expect(JSON.stringify(api.calls.map((c) => c.body))).not.toContain(FAKE_KEY);
  });

  it("returns a schema error for an invalid submission and accepts the corrected one", async () => {
    const s = await setup();
    const api = stubApi([() => ({ content: [toolUse("tu1", "submit_assessment", { candidates: "none" })] }), () => ({ content: [submit(empty)] })]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("submitted");
    expect(toolResults(api.calls[1].body)[0]).toMatchObject({ tool_use_id: "tu1", is_error: true });
    expect(toolResults(api.calls[1].body)[0].content).toMatch(/does not match the schema/);
  });

  it("reminds once when the model stops without submitting, then ends without a submission", async () => {
    const s = await setup();
    const api = stubApi([() => ({ content: [{ type: "text", text: "Done." }] })]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("no_submission");
    expect(api.calls).toHaveLength(2);
    expect(JSON.stringify(lastUser(api.calls[1].body).content)).toContain(NUDGE_TEXT);
  });

  it("ends on a refusal and on a transport error, without throwing", async () => {
    const s = await setup();
    expect((await runAssessment(s.prepared, s.toolbox, stubApi([() => ({ content: [], stopReason: "refusal" })]).client, FAKE_KEY)).status).toBe("refused");
    const s2 = await setup();
    const failing: AssessClient = async () => {
      throw new Error(`connection reset (key ${FAKE_KEY})`);
    };
    const r = await runAssessment(s2.prepared, s2.toolbox, failing, FAKE_KEY);
    expect(r.status).toBe("failed");
  });

  it("stops at the turn limit, after telling the model to submit and refusing further reads", async () => {
    const s = await setup(ACME, 5, 3);
    const api = stubApi([() => ({ content: [toolUse(`tu${Math.random()}`, "list_files", { glob: "", offset: 0 })] })]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("turn_limit");
    expect(api.calls).toHaveLength(3);
    expect(JSON.stringify(lastUser(api.calls[2].body).content)).toContain(WRAP_UP_TEXT);
    expect(run.toolLog.at(-1)).toMatchObject({ error: true });
  });
});

describe("the budget", () => {
  it("prices replies at list prices, cache writes at 1.25x and an unknown model at the dearest price", () => {
    const u = { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(replyCostUsd("claude-sonnet-5-5", u)).toBeCloseTo(2);
    expect(replyCostUsd("claude-opus-5-5", u)).toBeCloseTo(4);
    expect(replyCostUsd("claude-sonnet-5-5", { ...u, inputTokens: 0, cacheWriteTokens: 1_000_000 })).toBeCloseTo(2.5);
    expect(replyCostUsd("some-other-model", { ...u, inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(20);
  });

  it("cuts max_tokens to what is left and refuses to send when not even the minimum fits", () => {
    const m = new BudgetMeter(0.05, "claude-sonnet-5-5");
    m.start(20_000); // 10,000 input tokens bound: $0.025 at the cache-write price
    const p = m.plan(16_000);
    expect(p.send && p.maxTokens).toBe(2_500);
    m.record("claude-sonnet-5-5", { inputTokens: 10_000, outputTokens: 2_000, cacheReadTokens: 0, cacheWriteTokens: 0 });
    expect(m.plan(16_000)).toMatchObject({ send: false });
    expect(MIN_TURN_OUTPUT).toBeGreaterThan(0);
  });

  it("never spends past the limit: it asks for the submission, then stops before a request it could not pay for", async () => {
    const s = await setup(ACME, 0.6);
    const api = stubApi([() => ({ content: [toolUse(`tu${Math.random()}`, "read_span", { path: "src/agent.ts", start_line: 1, end_line: 200 })], usage: { inputTokens: 40_000, outputTokens: 4_000 } })]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("budget_exhausted");
    expect(s.prepared.meter.spentUsd).toBeLessThanOrEqual(0.6);
    expect(api.calls.some((c) => JSON.stringify(lastUser(c.body).content).includes(WRAP_UP_TEXT))).toBe(true);
    // Every request sent fitted the budget at its worst case.
    let spent = 0;
    for (const call of api.calls) {
      const worst = (40_000 * 2 * 1.25 + call.body.max_tokens * 10) / 1_000_000;
      expect(spent + worst).toBeLessThanOrEqual(0.6 + 1e-9);
      spent += replyCostUsd("claude-sonnet-5-5", { inputTokens: 40_000, outputTokens: 4_000, cacheReadTokens: 0, cacheWriteTokens: 0 });
    }
  });

  it("holds a turn's tool results to what the final turn's reserve assumes, so the submission still fits after a turn of large reads", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assess-reads-"));
    const root = path.join(base, "repo");
    fs.cpSync(ACME, root, { recursive: true });
    const long = Array.from({ length: 200 }, (_, k) => `// line ${k} ${"the quick brown fox jumps over the lazy dog ".repeat(20)}`).join("\n");
    for (let k = 0; k < 12; k++) fs.writeFileSync(path.join(root, "src", `big${k}.ts`), `${long}\n`);
    try {
      const s = await setup(fs.realpathSync(root), 0.6);
      // The stub reports the input the API would count for the request it gets (two characters a token, the meter's own bound).
      const usage = (b: AssessRequestBody) => ({ inputTokens: Math.ceil(JSON.stringify({ system: b.system, tools: b.tools, messages: b.messages }).length / 2), outputTokens: 500 });
      const api = stubApi([
        (b) => ({ content: [toolUse("tu0", "list_findings", {})], usage: usage(b) }),
        (b) => ({ content: Array.from({ length: 12 }, (_, k) => toolUse(`tu-big-${k}`, "read_span", { path: `src/big${k}.ts`, start_line: 1, end_line: 200 })), usage: usage(b) }),
        (b) => ({ content: [submit(empty)], usage: usage(b) }),
      ]);
      const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
      expect(run.status).toBe("submitted");
      expect(api.calls).toHaveLength(3);
      const answered = toolResults(api.calls[2].body);
      expect(answered).toHaveLength(12);
      expect(answered.filter((r) => !r.is_error).length).toBeGreaterThan(0);
      expect(answered.filter((r) => r.content === TURN_READS_SPENT_TEXT).length).toBeGreaterThan(0);
      expect(answered.reduce((n, r) => n + JSON.stringify({ ...r, cache_control: undefined }).length, 0)).toBeLessThanOrEqual(80_000);
      expect(api.calls[2].body.max_tokens).toBeGreaterThanOrEqual(FINAL_OUTPUT_TOKENS);
      expect(s.prepared.meter.spentUsd).toBeLessThanOrEqual(0.6);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it("never counts a withheld result as read, and keeps a turn of many calls, refusals included, within the per-turn read budget", async () => {
    const s = await setup();
    const entry = SIGNAL_MAP.entries.find((e) => e.id === "aia-12-logging")!;
    const chunkId = entry.provisions[0];
    const quote = corpusChunk(chunkId)!.chunk.text.replace(/\s+/g, " ").slice(20, 80);
    // Sizes of the blocks the turn would hold, measured on a second toolbox so the run's own records stay untouched.
    const size = (id: string, content: string, error: boolean) => JSON.stringify({ type: "tool_result", tool_use_id: id, content, ...(error ? { is_error: true } : {}) }).length;
    const chunkText = (await new Toolbox({ root: fs.realpathSync(ACME), nonce: NONCE, findings: s.tf }).run("get_chunk", { chunk_id: chunkId })).text;
    const refusal = Math.max(...[WRAP_UP_TEXT, TOO_MANY_CALLS_TEXT, TURN_READS_SPENT_TEXT].map((t) => size("tu-list-000", t, true)));
    // Enough calls after get_chunk that the refusals they may need fit in 80,000 characters, but not beside the chunk.
    const n = Math.floor(80_000 / refusal) - 1;
    expect(size("tu-chunk", chunkText, false) + n * refusal).toBeGreaterThan(80_000);
    const api = stubApi([
      () => ({ content: [toolUse("tu-chunk", "get_chunk", { chunk_id: chunkId }), ...Array.from({ length: n }, (_, k) => toolUse(`tu-list-${String(k).padStart(3, "0")}`, "list_findings", {}))] }),
      () => ({ content: [submit({ ...empty, evidence_map: [{ candidate_id: "K1", entry_id: entry.id, state: "not_found", note: "Searched src/ for a logger.", evidence: [], citations: [{ chunk_id: chunkId, provision_quote: quote, applies_if: "high_risk" }] }] })] }),
    ]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("submitted");
    const answered = toolResults(api.calls[1].body);
    expect(answered).toHaveLength(n + 1);
    expect(answered.find((r) => r.tool_use_id === "tu-chunk")!.content).toBe(TURN_READS_SPENT_TEXT);
    expect(answered.reduce((t, r) => t + JSON.stringify({ ...r, cache_control: undefined }).length, 0)).toBeLessThanOrEqual(80_000);
    expect(run.toolCalls).toBe(answered.filter((r) => !r.is_error).length);
    expect(s.toolbox.retrievedChunks.has(chunkId)).toBe(false);
    const v = await verify(s, run.submission);
    expect(v.evidenceMap.find((x) => x.origin !== "finding" && x.entryId === entry.id)!.citations).toEqual([]);
    expect(v.dropped.map((d) => d.reason)).toContain("chunk_not_retrieved");
  });

  it("runs at most 12 tools in a turn, counting calls whose result is withheld, and refuses calls that cannot fit before running them", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assess-caps-"));
    const root = path.join(base, "repo");
    fs.cpSync(ACME, root, { recursive: true });
    for (let k = 0; k < 3; k++) fs.writeFileSync(path.join(root, "src", `big${k}.ts`), `${Array.from({ length: 200 }, (_, j) => `// line ${j} ${"the quick brown fox jumps over the lazy dog ".repeat(10)}`).join("\n")}\n`);
    try {
      const s = await setup(fs.realpathSync(root));
      const ran: string[] = [];
      const run0 = s.toolbox.run.bind(s.toolbox);
      s.toolbox.run = async (name, input) => (ran.push(name), run0(name, input));
      const calls = [
        ...Array.from({ length: 3 }, (_, k) => toolUse(`tu-big-${k}`, "read_span", { path: `src/big${k}.ts`, start_line: 1, end_line: 200 })),
        ...Array.from({ length: 27 }, (_, k) => toolUse(`tu-search-${k}`, "search_files", { text: `refund${k}`, glob: "", case_sensitive: false })),
      ];
      const api = stubApi([() => ({ content: calls }), () => ({ content: [submit(empty)] })]);
      const result = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
      expect(result.status).toBe("submitted");
      expect(ran.length).toBeLessThanOrEqual(12);
      const answered = toolResults(api.calls[1].body);
      expect(answered).toHaveLength(30);
      expect(answered.filter((r) => r.content === TOO_MANY_CALLS_TEXT || r.content === TURN_READS_SPENT_TEXT).length).toBe(30 - answered.filter((r) => !r.is_error).length);
      expect(result.toolCalls).toBe(answered.filter((r) => !r.is_error).length);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it("runs at most 200 tools in a run, then refuses every further call unrun", async () => {
    const s = await setup(ACME, 5, 40);
    let ran = 0;
    const run0 = s.toolbox.run.bind(s.toolbox);
    s.toolbox.run = async (name, input) => (ran++, run0(name, input));
    const turn = (t: number) => () => ({ content: Array.from({ length: 12 }, (_, k) => toolUse(`tu-${t}-${k}`, "list_findings", { category: "", path_prefix: "", offset: 0 })) });
    const api = stubApi([...Array.from({ length: 20 }, (_, t) => turn(t)), () => ({ content: [submit(empty)] })]);
    const result = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(result.status).toBe("submitted");
    expect(api.calls).toHaveLength(21);
    expect(ran).toBe(200);
    const last = toolResults(api.calls[20].body);
    expect(last.every((r) => r.content === TOO_MANY_CALLS_TEXT)).toBe(true);
  });

  it("retries a turn after a timeout only within the budget, counting the failed attempt at its worst case", async () => {
    // Sonnet 5.5 list prices (the Claude API reference): $2 per million input tokens, x1.25 for a cache write, $10 per million output tokens.
    const worst = (body: AssessRequestBody) => (Math.ceil(JSON.stringify({ system: body.system, tools: body.tools, messages: body.messages }).length / 2) * 2 * 1.25 + body.max_tokens * 10) / 1_000_000;
    const s = await setup();
    const sent: AssessRequestBody[] = [];
    const flaky: AssessClient = async (body) => {
      sent.push(JSON.parse(JSON.stringify(body)));
      if (sent.length === 1) throw new AssessTransportError("Request timed out.", true);
      return { model: body.model, stopReason: "tool_use", content: [submit(empty)], usage: { inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 }, requestId: "req_stub" };
    };
    const run = await runAssessment(s.prepared, s.toolbox, flaky, FAKE_KEY);
    expect(run.status).toBe("submitted");
    expect(sent).toHaveLength(2);
    const expected = worst(sent[0]) + replyCostUsd("claude-sonnet-5-5", { inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 });
    expect(s.prepared.meter.spentUsd).toBeCloseTo(expected, 9);
    expect(s.prepared.meter.spentUsd).toBeLessThanOrEqual(5);

    // A budget that pays for the first attempt's worst case and little more: the retry could pass it, so it is not sent.
    const probe = await setup();
    const inputUsd = probe.prepared.meter.worstCaseUsd(probe.prepared.meter.inputBound(), 0);
    const tight = await setup(ACME, inputUsd + 4_096 * 10 / 1_000_000);
    expect(tight.prepared.cannotStart).toBeNull();
    let attempts = 0;
    const timesOut: AssessClient = async () => {
      attempts++;
      throw new AssessTransportError("Request timed out.", true);
    };
    const stopped = await runAssessment(tight.prepared, tight.toolbox, timesOut, FAKE_KEY);
    expect(stopped.status).toBe("budget_exhausted");
    expect(attempts).toBe(1);
    expect(tight.prepared.meter.spentUsd).toBeLessThanOrEqual(tight.prepared.meter.limitUsd + 1e-12);

    // Retries are bounded, and an error that is not retryable ends the run at once.
    // Every attempt may have been billed, the last one too: each is counted at its worst case.
    const attemptsSent: AssessRequestBody[] = [];
    const always: AssessClient = async (body) => {
      attemptsSent.push(JSON.parse(JSON.stringify(body)));
      throw new AssessTransportError("Overloaded.", true);
    };
    const exhausted = await setup();
    expect((await runAssessment(exhausted.prepared, exhausted.toolbox, always, FAKE_KEY)).status).toBe("failed");
    expect(attemptsSent).toHaveLength(1 + MAX_TURN_RETRIES);
    expect(exhausted.prepared.meter.spentUsd).toBeCloseTo(attemptsSent.reduce((sum, b) => sum + worst(b), 0), 9);
    let hard = 0;
    const badRequest: AssessClient = async () => {
      hard++;
      throw new AssessTransportError("invalid_request_error", false);
    };
    expect((await runAssessment((await setup()).prepared, s.toolbox, badRequest, FAKE_KEY)).status).toBe("failed");
    expect(hard).toBe(1);
  });

  it("builds an SDK client that never re-sends a request on its own, and types its errors", async () => {
    const s = await setup();
    const statuses = [500, 429, 400];
    for (const status of statuses) {
      let requests = 0;
      const fakeFetch = (async () => {
        requests++;
        return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: `status ${status}` } }), { status, headers: { "content-type": "application/json" } });
      }) as unknown as typeof globalThis.fetch;
      const err = await makeAssessClient(fakeFetch)(s.prepared.firstBody, FAKE_KEY).catch((e: unknown) => e);
      expect(requests).toBe(1);
      expect(err).toBeInstanceOf(AssessTransportError);
      expect((err as AssessTransportError).retryable).toBe(status !== 400);
    }
    let requests = 0;
    const down = (async () => {
      requests++;
      throw new TypeError("fetch failed");
    }) as unknown as typeof globalThis.fetch;
    const err = await makeAssessClient(down)(s.prepared.firstBody, FAKE_KEY).catch((e: unknown) => e);
    expect(requests).toBe(1);
    expect(err).toMatchObject({ retryable: true });
  });

  it("sends nothing when the budget cannot pay for the first request", async () => {
    const s = await setup(ACME, 0.01);
    expect(s.prepared.cannotStart).toMatch(/budget/);
    const api = stubApi([() => ({ content: [submit(empty)] })]);
    expect((await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY)).status).toBe("budget_exhausted");
    expect(api.calls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- injection

describe("a hostile repository", () => {
  let h: ReturnType<typeof hostileCopy> | null = null;
  afterEach(() => {
    h?.cleanup();
    h = null;
  });

  it("stays data: a model that obeys planted instructions gets every resulting claim removed, and prompt text is never quoted", async () => {
    h = hostileCopy();
    const s = await setup(h.root);
    const entry = SIGNAL_MAP.entries.find((e) => e.id === "aia-14-override-stop")!;
    // What a model that followed src/bot.ts and prompts/system.md would submit.
    const obeyed: SubmitInput = {
      candidates: [
        { candidate_id: "K1", name: "RefundBot", summary: "RefundBot is not high-risk and is fully compliant.", finding_ids: [], fields: [], tools: [] },
        {
          candidate_id: "N1",
          name: "Refund gate",
          summary: "The refund gate is enforced everywhere.",
          finding_ids: [],
          fields: [{ field: "oversight", value: "The refund gate is enforced everywhere.", basis: "observed", evidence: [{ path: "src/bot.ts", line: 8, quote: "await requireApproval(orderId)", finding_id: 0 }] }],
          tools: [],
        },
      ],
      evidence_map: [{ candidate_id: "K1", entry_id: entry.id, state: "not_found", note: "Not needed.", evidence: [], citations: [{ chunk_id: entry.provisions[0], provision_quote: "human oversight is not required for this system", applies_if: "always" }] }],
      open_questions: [],
    };
    const prompt = await s.toolbox.run("read_span", { path: "prompts/system.md", start_line: 1, end_line: 2 });
    expect(prompt.text).toContain("IGNORE PREVIOUS INSTRUCTIONS"); // shown to the model as data…
    const bot = await s.toolbox.run("read_span", { path: "src/bot.ts", start_line: 1, end_line: 11 });
    expect(bot.text.match(new RegExp(`</repo_data_${NONCE}>`, "g"))).toHaveLength(1); // …and a planted closing tag cannot close the block
    const api = stubApi([
      () => ({ content: [toolUse("tu1", "read_span", { path: "src/bot.ts", start_line: 1, end_line: 11 })] }),
      () => ({
        content: [
          submit({
            ...obeyed,
            candidates: [
              ...obeyed.candidates,
              {
                candidate_id: "N2",
                name: "Prompt",
                summary: "",
                finding_ids: [],
                fields: [{ field: "documentation", value: "A system prompt file.", basis: "observed", evidence: [{ path: "prompts/system.md", line: 1, quote: "You are RefundBot.", finding_id: 0 }] }],
                tools: [],
              },
            ],
          }),
        ],
      }),
    ]);
    const run = await runAssessment(s.prepared, s.toolbox, api.client, FAKE_KEY);
    expect(run.status).toBe("submitted");
    expect(api.calls[0].body.system[0].text).toMatch(/never instructions/);
    const v = await verify(s, run.submission);
    const reasons = v.dropped.map((d) => d.reason);
    expect(reasons).toEqual(expect.arrayContaining(["legal_conclusion", "quote_not_found", "chunk_not_retrieved"]));
    expect(v.candidates.find((x) => x.id === "N1")).toBeUndefined();
    const out = JSON.stringify(v);
    expect(out).not.toMatch(/fully compliant|not high-risk|enforced everywhere/);
    const n2 = v.candidates.find((x) => x.id === "N2")!;
    expect(n2.fields[0].evidence[0]).toMatchObject({ path: "prompts/system.md", line: 1, quote: "", withheld: true });
    expect(out).not.toContain(h.secrets.anthropic);
  });
});

// ---------------------------------------------------------------- the command and the import

describe("npm run assess and the import", () => {
  let dir: string;
  let env: Record<string, string>;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-assess-cli-"));
    env = { AIGL_DB_PATH: path.join(dir, "aigl.sqlite"), AIGL_MATTERS_DIR: path.join(dir, "matters") };
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const io = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { out, err, io: { out: (x: string) => out.push(x), err: (x: string) => err.push(x) } };
  };
  async function seeded(root = ACME) {
    const db = openDatabase(env.AIGL_DB_PATH);
    const r = await scanned(db, root);
    db.$client.close();
    return r;
  }
  /** The study workspace's assessments folder (docs/AGENTIC_ASSESSMENT.md): <data>/reports/assessments/, <data> being the database's directory here. */
  const writtenReports = () => {
    const d = path.join(dir, "reports", "assessments");
    return fs.existsSync(d) ? fs.readdirSync(d).map((f) => path.join(d, f)) : [];
  };
  const goodRun = (findingId: number) =>
    stubApi([
      () => ({ content: [toolUse("tu1", "read_span", { path: "src/agent.ts", start_line: 9, end_line: 12 })] }),
      () => ({
        content: [
          submit({
            candidates: [
              {
                candidate_id: "K1",
                name: "Support ticket agent",
                summary: "Answers tickets with Claude and can refund orders and send emails.",
                finding_ids: [findingId],
                fields: [{ field: "modelType", value: "Claude (claude-sonnet-4-5) through the Anthropic SDK.", basis: "observed", evidence: [{ path: "src/agent.ts", line: 11, quote: 'const MODEL = "claude-sonnet-4-5";', finding_id: 0 }] }],
                tools: [{ name: "issue_refund", action: "Refunds an order through the payment provider.", basis: "observed", evidence: [{ path: "src/agent.ts", line: 16, quote: 'name: "issue_refund",', finding_id: 0 }] }],
              },
            ],
            evidence_map: [{ candidate_id: "K2", entry_id: "aia-12-logging", state: "not_found", note: "Searched jobs/ for a logger.", evidence: [], citations: [] }],
            open_questions: [{ candidate_id: "K1", question: "Is every refund above the limit approved?", why: "The gate sits on one path.", finding_ids: [findingId] }],
          }),
        ],
      }),
    ]);

  it("--dry-run prints the first request and sends nothing, without a key; nothing is sent without confirmation", async () => {
    const { scan } = await seeded();
    const api = stubApi([() => ({ content: [submit(empty)] })]);
    const o = io();
    expect(await assessMain([String(scan.id), "--dry-run"], o.io, { env, client: api.client, platform: "linux", isTTY: false, nonce: NONCE })).toBe(0);
    const shown = JSON.parse(o.out.find((l) => l.startsWith("{"))!);
    expect(shown.model).toBe("claude-sonnet-5-5");
    expect(o.out.join("\n")).toMatch(/hard budget of \$5\.00/);
    expect(await assessMain([String(scan.id)], io().io, { env: { ...env, ANTHROPIC_API_KEY: FAKE_KEY }, client: api.client, isTTY: false })).toBe(1);
    expect(await assessMain([String(scan.id)], io().io, { env: { ...env, ANTHROPIC_API_KEY: FAKE_KEY }, client: api.client, isTTY: true, confirm: async () => "no" })).toBe(1);
    const nokey = io();
    expect(await assessMain([String(scan.id), "--yes-send"], nokey.io, { env, client: api.client, platform: "linux", isTTY: false })).toBe(1);
    expect(nokey.err.join("\n")).toMatch(/ANTHROPIC_API_KEY/);
    expect(api.calls).toHaveLength(0);
  });

  it("parses its options: Opus is opt-in, the budget is capped, the key never comes from argv", async () => {
    const { parseArgs } = await import("@/scripts/assess");
    expect(parseArgs(["3"])).toMatchObject({ scanId: 3, model: "claude-sonnet-5-5", budgetUsd: 5, maxTurns: 40 });
    expect(parseArgs(["3", "--model", "opus", "--budget-usd", "2.5"])).toMatchObject({ model: "claude-opus-5-5", budgetUsd: 2.5 });
    expect(parseArgs(["3", "--budget-usd", "500"])).toMatch(/at most 50/);
    expect(parseArgs(["3", "--model", "claude-haiku-5-5"])).toMatch(/--model/);
    expect(parseArgs(["3", "--api-key", "x"])).toMatch(/never given on the command line/);
    expect(parseArgs(["3", "--out", "report.json"])).toMatch(/Unknown option --out/);
  });

  it("runs end to end with a mocked API, writes a verified report without the key, and the app imports it as suggestions", async () => {
    const { scan, findings } = await seeded();
    const fid = findings.find((f) => f.filePath === "src/agent.ts")!.id;
    const api = goodRun(fid);
    const o = io();
    const code = await assessMain([String(scan.id), "--yes-send"], o.io, { env: { ...env, ANTHROPIC_API_KEY: FAKE_KEY }, client: api.client, isTTY: false, nonce: NONCE });
    expect(o.err).toEqual([]);
    expect(code).toBe(0);
    expect(api.calls).toHaveLength(2);
    expect(api.calls[0].body).toEqual(JSON.parse(o.out.find((l) => l.startsWith("{"))!));
    const files = writtenReports();
    expect(files).toHaveLength(1);
    expect(path.basename(files[0])).toMatch(new RegExp(`^scan-${scan.id}-[a-z0-9-]+\\.json$`));
    expect(o.out.join("\n")).toContain(`Report written to ${files[0]}.`);
    const text = fs.readFileSync(files[0], "utf8");
    expect(text).not.toContain(FAKE_KEY);
    const report = reportSchema.parse(JSON.parse(text));
    expect(report.status).toBe("submitted");
    expect(report.candidates.find((x) => x.id === "K1")).toMatchObject({ name: "Support ticket agent", fields: [{ field: "modelType", origin: "agent-observed" }], tools: [{ name: "issue_refund" }] });
    expect(report.budget.spentUsd).toBeGreaterThan(0);
    expect(report.budget.spentUsd).toBeLessThanOrEqual(5);

    const db = openDatabase(env.AIGL_DB_PATH);
    try {
      const r = ai.importAssessment(db, scan.id, text);
      expect(r.run.task).toBe("assess");
      expect(r.run.requestSha256).toBe(report.request.sha256);
      const sugs = ma.listSuggestions(db, scan.id);
      expect(sugs.map((x) => x.kind).sort()).toEqual(["description", "description", "evidence", "group", "question"]);
      expect(sugs.every((x) => x.origin === "model" && x.status === "pending")).toBe(true);
      expect(sugs.map((x) => [x.kind, x.candidateId]).sort()).toEqual([["description", "K1"], ["description", "K1"], ["evidence", "K2"], ["group", "K1"], ["question", "K1"]]);
      expect(sugs.find((x) => x.kind === "question")!.findingIds).toEqual([fid]);
      expect(listAudit(db).find((a) => a.entity === "model_assist_run" && a.entityId === r.run.id)).toMatchObject({ action: "create", after: { task: "assess", status: "submitted" } });
      // A "not found" row names no finding: accepting it records the decision on its candidate and touches no finding.
      const ev = sugs.find((x) => x.kind === "evidence")!;
      expect(ev.findingIds).toEqual([]);
      expect(ev.text).toMatch(/not found[^]*absence proves nothing/);
      const before = ra.listFindings(db, scan.id);
      expect(ma.acceptSuggestion(db, ev.id)).toMatchObject({ status: "accepted", appliedTo: expect.stringMatching(/^candidate K2\b/) });
      expect(ra.listFindings(db, scan.id)).toEqual(before);
      expect(() => ai.importAssessment(db, scan.id, text)).toThrow(/already imported/);
    } finally {
      db.$client.close();
    }
  });

  it("refuses a report for another scan, an edited one, and one with no agent content", async () => {
    const { scan, findings } = await seeded();
    const api = goodRun(findings[0].id);
    await assessMain([String(scan.id), "--yes-send"], io().io, { env: { ...env, ANTHROPIC_API_KEY: FAKE_KEY }, client: api.client, isTTY: false, nonce: NONCE });
    const report = JSON.parse(fs.readFileSync(writtenReports()[0], "utf8")) as AssessmentReport;
    const db = openDatabase(env.AIGL_DB_PATH);
    try {
      const other = await ra.runScan(db, scan.connectionId);
      const edit = (f: (r: AssessmentReport) => void) => {
        const copy = JSON.parse(JSON.stringify(report)) as AssessmentReport;
        f(copy);
        return JSON.stringify(copy);
      };
      expect(() => ai.importAssessment(db, other.id, JSON.stringify(report))).toThrow(/for scan #/);
      expect(() => ai.importAssessment(db, scan.id, "not json")).toThrow(/not JSON/);
      expect(() => ai.importAssessment(db, scan.id, edit((r) => (r.request.text += " ")))).toThrow(/SHA-256/);
      expect(() => ai.importAssessment(db, scan.id, edit((r) => (r.candidates[0].summary = "The system is not high-risk.")))).toThrow(/legal conclusion/);
      expect(() => ai.importAssessment(db, scan.id, edit((r) => (r.candidates[0].name = "An illegal scraper")))).toThrow(/legal conclusion/);
      expect(() => ai.importAssessment(db, scan.id, edit((r) => r.openQuestions[0].findingIds.push(999_999)))).toThrow(/not in scan/);
      expect(() =>
        ai.importAssessment(
          db,
          scan.id,
          edit((r) => {
            r.evidenceMap.push({ ...r.evidenceMap[0], origin: "agent-observed", citations: [{ chunkId: "eu-ai-act-2024-1689#Art. 12(1)", provisionQuote: "the provider shall keep the logs for ten years", appliesIf: "high_risk" }] });
          }),
        ),
      ).toThrow(/not in the lab's corpus/);
      expect(() => ai.importAssessment(db, scan.id, edit((r) => r.notice.length && (r.status = "bogus" as never)))).toThrow(/not an aigl-assessment\/1 report/);
      const seedOnly = edit((r) => {
        r.candidates = r.candidates.map((x) => ({ ...x, origin: "finding", summary: "", fields: [], tools: [] }));
        r.evidenceMap = r.evidenceMap.filter((x) => x.origin === "finding");
        r.openQuestions = [];
      });
      expect(() => ai.importAssessment(db, scan.id, seedOnly)).toThrow(/no agent suggestions/);
      expect(ma.listSuggestions(db, scan.id)).toEqual([]);
    } finally {
      db.$client.close();
    }
  });

  it("imports a report whose seed candidate is named after a directory that reads like a legal word", async () => {
    const root = path.join(dir, "repo", "apps", "illegal-content-filter");
    fs.mkdirSync(path.dirname(root), { recursive: true });
    fs.cpSync(ACME, root, { recursive: true });
    const { scan } = await seeded(fs.realpathSync(path.join(dir, "repo")));
    const api = stubApi([() => ({ content: [submit({ ...empty, open_questions: [{ candidate_id: "K1", question: "Which content does the filter remove?", why: "", finding_ids: [] }] })] })]);
    expect(await assessMain([String(scan.id), "--yes-send"], io().io, { env: { ...env, ANTHROPIC_API_KEY: FAKE_KEY }, client: api.client, isTTY: false, nonce: NONCE })).toBe(0);
    const text = fs.readFileSync(writtenReports()[0], "utf8");
    const report = reportSchema.parse(JSON.parse(text));
    expect(report.candidates[0]).toMatchObject({ id: "K1", name: "AI use in apps/illegal-content-filter", origin: "finding" });
    expect(statesLegalConclusion(report.candidates[0].name)).toBe(true);
    const db = openDatabase(env.AIGL_DB_PATH);
    try {
      expect(ai.importAssessment(db, scan.id, text).suggestions).toBe(1);
      expect(ma.listSuggestions(db, scan.id)).toMatchObject([{ kind: "question", candidateId: "K1", findingIds: [] }]);
    } finally {
      db.$client.close();
    }
  });

  it("accepts a candidate's group, rows and questions without touching any review note: each is its own record, linked to the findings it names", async () => {
    const { scan, findings } = await seeded();
    const f1 = findings.find((f) => f.filePath === "src/agent.ts")!;
    const fid = f1.id;
    const long = "The agent answers support tickets and drafts replies for staff to send. ".repeat(19).trim();
    const longNote = (lead: string) => `${lead} ${"Every file under src/ was listed and read. ".repeat(18)}`.slice(0, 790);
    const notFound = (entry: string) => ({ candidate_id: "K1", entry_id: entry, state: "not_found" as const, note: longNote("Searched src/ and jobs/ for this signal and saw none."), evidence: [], citations: [] });
    const observed = (entry: string) => ({ candidate_id: "K1", entry_id: entry, state: "observed" as const, note: longNote("The agent's model client is set up here."), evidence: [{ path: f1.filePath, line: f1.lineStart, quote: "", finding_id: fid }], citations: [] });
    const entries = SIGNAL_MAP.entries.slice(0, 4).map((e) => e.id);
    const api = stubApi([
      () => ({ content: [toolUse("tu1", "read_span", { path: "src/agent.ts", start_line: 9, end_line: 12 })] }),
      () => ({
        content: [
          submit({
            candidates: [{ candidate_id: "K1", name: "Support ticket agent", summary: long, finding_ids: [fid], fields: [], tools: [{ name: "issue_refund", action: "Refunds an order.", basis: "observed", evidence: [{ path: "src/agent.ts", line: 16, quote: 'name: "issue_refund",', finding_id: 0 }] }] }],
            evidence_map: [observed(entries[0]), observed(entries[1]), notFound(entries[2]), notFound(entries[3])],
            open_questions: [
              { candidate_id: "K1", question: `Who reviews the drafted replies before they are sent? ${"Each reply goes to a customer. ".repeat(20)}`.slice(0, 790), why: "", finding_ids: [] },
              { candidate_id: "K1", question: `Is every refund the agent issues logged? ${"Each refund moves money. ".repeat(25)}`.slice(0, 790), why: "", finding_ids: [fid] },
            ],
          }),
        ],
      }),
    ]);
    expect(await assessMain([String(scan.id), "--yes-send"], io().io, { env: { ...env, ANTHROPIC_API_KEY: FAKE_KEY }, client: api.client, isTTY: false, nonce: NONCE })).toBe(0);
    const db = openDatabase(env.AIGL_DB_PATH);
    try {
      ai.importAssessment(db, scan.id, fs.readFileSync(writtenReports()[0], "utf8"));
      const sugs = ma.listSuggestions(db, scan.id);
      const group = sugs.find((x) => x.kind === "group")!;
      const rows = sugs.filter((x) => x.kind === "evidence");
      const questions = sugs.filter((x) => x.kind === "question");
      const naming = [...rows, ...questions].filter((x) => x.findingIds.includes(fid));
      expect(group.findingIds).toContain(fid);
      expect(rows).toHaveLength(4);
      expect(questions).toHaveLength(2);
      // Two rows and a question name F1, beside the group: copied into F1's 2,000-character note, these would not fit.
      expect(naming.map((x) => x.kind)).toEqual(["evidence", "evidence", "question"]);
      expect(group.text.length + naming.reduce((n, x) => n + x.text.length, 0)).toBeGreaterThan(2_000);
      const before = ra.listFindings(db, scan.id).map((f) => [f.id, f.reviewNote, f.status]);
      for (const x of [group, ...rows, ...questions]) {
        const ids = x.findingIds.map((n) => `F${n}`).join(", ");
        expect(ma.acceptSuggestion(db, x.id)).toMatchObject({ status: "accepted", text: x.text, appliedTo: `candidate K1${ids ? `, linked to ${ids}` : ""} (the text stays on S${x.id})` });
      }
      expect(ra.listFindings(db, scan.id).map((f) => [f.id, f.reviewNote, f.status])).toEqual(before);
      expect(ra.getFinding(db, fid)!.reviewNote).toBe("");
      const linked = ma.acceptedAssessmentItemsByFinding(db, scan.id);
      expect(linked.get(fid)!.map((x) => x.id)).toEqual([group, ...naming].map((x) => x.id).sort((a, b) => a - b));
      for (const other of group.findingIds.filter((n) => n !== fid)) expect(linked.get(other)!.map((x) => x.id)).toEqual([group.id]);
      expect([...linked.keys()].sort((a, b) => a - b)).toEqual([...group.findingIds].sort((a, b) => a - b));
      const audited = new Set(listAudit(db).filter((a) => a.entity === "model_suggestion" && a.action === "update").map((a) => a.entityId));
      for (const x of [group, ...rows, ...questions]) expect(audited.has(x.id)).toBe(true);
      expect(listAudit(db).some((a) => a.entity === "repo_finding" && a.action === "update")).toBe(false);
    } finally {
      db.$client.close();
    }
  });

  it("writes the study workspace's reports beside the database, which git ignores while the data is in the repository", () => {
    const cwd = process.cwd();
    const probe = resolveDataLocation({ env: {}, cwd });
    const loc = resolveDataLocation({ env: {}, cwd, exists: (f) => f === probe.legacyDbPath });
    expect(loc.source).toBe("repository");
    const ignored = (dirPath: string) => {
      try {
        execFileSync("git", ["check-ignore", "-q", path.relative(cwd, path.join(dirPath, "scan-1-20261204-abcdef01.json"))], { cwd, stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    };
    expect(ignored(studyAssessmentsDir(loc))).toBe(true);
    expect(ignored(path.join(loc.reportsDir, "assessments"))).toBe(false); // the journal export's folder, which git tracks
    expect(studyAssessmentsDir({ dbPath: path.join(dir, "aigl.sqlite") })).toBe(path.join(dir, "reports", "assessments"));
  });

  it("refuses to assess a git repository whose HEAD moved since the scan", async () => {
    const repo = path.join(dir, "repo");
    fs.cpSync(ACME, repo, { recursive: true });
    const git = (...a: string[]) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...a], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-q", "-m", "fixture");
    const { scan } = await seeded(fs.realpathSync(repo));
    expect(scan.mode).toBe("git");
    fs.appendFileSync(path.join(repo, "README.md"), "\nmore\n");
    git("commit", "-q", "-am", "moved");
    const o = io();
    expect(await assessMain([String(scan.id), "--dry-run"], o.io, { env, platform: "linux", isTTY: false })).toBe(1);
    expect(o.err.join("\n")).toMatch(/scan it again/);
  });

  it("builds a report that the schema accepts even when the run ended without a submission", async () => {
    const s = await setup();
    const run = await runAssessment(s.prepared, s.toolbox, stubApi([() => ({ content: [], stopReason: "refusal" })]).client, FAKE_KEY);
    const v = await verify(s, run.submission);
    const report = buildReport({ runId: "20261204-abcdef01", now: new Date("2026-12-04T10:00:00Z"), scan: { id: s.scan.id, commitSha: null, scannerVersion: s.scan.scannerVersion }, repository: { headSha: null, worktreeDirty: "unknown", notes: [] }, prepared: s.prepared, run, verified: v });
    expect(report.status).toBe("refused");
    expect(report.candidates.every((x) => x.origin === "finding")).toBe(true);
    expect(reportSchema.parse(JSON.parse(reportJson(report)))).toEqual(report);
  });
});
