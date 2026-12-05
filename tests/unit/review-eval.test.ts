/**
 * The reviewer eval (M9, docs/BENCHMARK.md "Reviewer eval"): the reviewer
 * gold's schema and the committed gold, the metric arithmetic on a
 * hand-computed case, the Message Batches request and result handling, the
 * cost estimate, the advisory baseline, and the eval:review command end to
 * end with a mocked batch client. No test makes a network request.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { corpusChunk } from "@/lib/corpus";
import { GOLD_SCHEMA_ID, PROPOSED_NOTE, prGoldSchema, type PrGold } from "@/lib/benchmark/gold";
import { diffPrCase, loadCases } from "@/lib/benchmark/run";
import { matchExpectedChanges } from "@/lib/benchmark/metrics";
import {
  analyseRawReply,
  appendBaselineRun,
  batchCostUsd,
  batchOutcome,
  batchRequest,
  compareWithBaseline,
  emptyBaseline,
  formatReviewReport,
  reviewBaselineSchema,
  reviewResults,
  scoreReviewCase,
  summariseReview,
  zeroUsage,
  type BatchRequest,
} from "@/lib/benchmark/review-eval";
import type { BatchClient } from "@/lib/benchmark/review-batch-client";
import { selectProvisions } from "@/lib/tide/grounding";
import type { ReviewRequestBody } from "@/lib/tide/model-review";
import type { ChangeInput, GroundedReviewInput } from "@/lib/tide/schema";
import { DEFAULT_REVIEW_BASELINE, main, parseArgs } from "@/scripts/eval-review";

const A = (ref: string) => `eu-ai-act-2024-1689#${ref}`;
/** A verbatim passage of a chunk, long enough to pass the quote check. */
const quoteOf = (id: string) => corpusChunk(id)!.chunk.text.replace(/\s+/g, " ").trim().slice(3, 60);
const provenance = { author: "test", created: "2026-12-04", labels: { status: "proposed", note: PROPOSED_NOTE, by: null, on: null } };

function prGold(review: unknown, expected?: unknown[]): unknown {
  return {
    schema: GOLD_SCHEMA_ID,
    kind: "pr",
    id: "p-x",
    title: "t",
    split: "dev",
    archetypes: ["a"],
    description: "d",
    provenance,
    base: { repo: "r-x" },
    changes: {
      expected: expected ?? [
        { id: "a", kind: "added", category: "provider", subject: "openai", file: "src/a.ts", line: 1, significance: "high", rule: "provider-new" },
        { id: "b", kind: "removed", category: "oversight", subject: "approval-call:x", file: "src/b.ts", line: 5, significance: "high", rule: "approval-gate-bypassed" },
        { id: "c", kind: "added", category: "biometric", subject: "biometric:deepface", file: "src/c.py", line: 2, significance: "high", rule: "biometric-new" },
        { id: "d", kind: "added", category: "provider", subject: "google", file: "src/d.ts", line: 3, significance: "high", rule: "provider-new" },
      ],
    },
    review,
  };
}

const LABELS = [
  { change: "a", abstain: "wrong", mustCite: [A("Annex IV point 2(a)")], acceptable: [A("Annex IV point 1(b)")], mustNotCite: [A("Annex IV point 1(c)")] },
  { change: "b", abstain: "wrong", mustCite: [A("Art. 14(1)"), A("Art. 14(4)(d)")], acceptable: [A("Art. 14(3)")] },
  { change: "c", abstain: "expected", abstainCodes: ["no_recorded_provision"] },
  { change: "d", abstain: "wrong", mustCite: [A("Annex IV point 2(a)")] },
];

describe("reviewer gold schema", () => {
  const parse = (labels: unknown[]) => prGoldSchema.safeParse(prGold({ provenance, changes: labels }));

  it("accepts reviewer gold and fills the optional lists", () => {
    const r = parse(LABELS);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.review!.changes[2]).toMatchObject({ mustCite: [], acceptable: [], mustNotCite: [], abstainCodes: ["no_recorded_provision"] });
  });

  it.each([
    ["a chunk id the corpus does not hold", [{ change: "a", abstain: "wrong", mustCite: [A("Art. 99(1)")] }]],
    ["a chunk listed twice", [{ change: "a", abstain: "wrong", mustCite: [A("Art. 14(1)")], mustNotCite: [A("Art. 14(1)")] }]],
    ["a cite label without a must-cite chunk", [{ change: "a", abstain: "wrong", acceptable: [A("Art. 14(1)")] }]],
    ["an abstain label with a must-cite chunk", [{ change: "a", abstain: "expected", mustCite: [A("Art. 14(1)")] }]],
    ["abstention codes on a cite label", [{ change: "a", abstain: "wrong", mustCite: [A("Art. 14(1)")], abstainCodes: ["not_applicable"] }]],
    ["an unknown abstention code", [{ change: "a", abstain: "expected", abstainCodes: ["not_sure"] }]],
    ["a label for a change that is not expected", [{ change: "zz", abstain: "expected" }]],
    ["two labels for one change", [{ change: "c", abstain: "expected" }, { change: "c", abstain: "either" }]],
    ["no label at all", []],
    ["an unknown field", [{ change: "c", abstain: "expected", why: "x" }]],
  ])("rejects %s", (_name, labels) => {
    expect(parse(labels).success).toBe(false);
  });
});

describe("the committed reviewer gold", () => {
  const loaded = loadCases();
  const withGold = loaded.prs.filter((c) => c.gold.review);

  it("loads without errors and covers most PR cases", () => {
    expect(loaded.errors).toEqual([]);
    expect(withGold.length).toBeGreaterThanOrEqual(30);
  });

  it("is proposed by an agent, pending the owner's adjudication", () => {
    for (const c of withGold) expect(c.gold.review!.provenance.labels).toEqual({ status: "proposed", note: PROPOSED_NOTE, by: null, on: null });
  });

  it("asks only for provisions the signal map sends for that change (a must-cite chunk the review is never sent could never be found)", async () => {
    const unreachable: string[] = [];
    for (const c of withGold) {
      // The map selects by the scanner's category, which can differ from the gold's (a model artefact is "model" in gold, "provider" in the scanner).
      const changes = await diffPrCase(c);
      const pairs = matchExpectedChanges(c.gold.changes.expected, changes);
      for (const l of c.gold.review!.changes) {
        const i = c.gold.changes.expected.findIndex((x) => x.id === l.change);
        const j = pairs.get(i);
        const e = j === undefined ? c.gold.changes.expected[i] : changes[j];
        const sent = selectProvisions([{ id: "C1", change: { category: e.category, subject: e.subject } }], { budgetTokens: 1e9 }).perTarget.get("C1")!.chunks.map((s) => s.chunkId);
        for (const m of [...l.mustCite, ...l.acceptable]) if (!sent.includes(m)) unreachable.push(`${c.gold.id}/${l.change}: ${m}`);
        if (l.abstain === "expected" && l.abstainCodes.includes("no_recorded_provision")) expect(sent, `${c.gold.id}/${l.change} abstains for want of a provision but chunks are sent`).toEqual([]);
      }
    }
    expect(unreachable).toEqual([]);
  }, 60_000);

  it("stores an empty baseline until the owner's first run", () => {
    const b = reviewBaselineSchema.parse(JSON.parse(fs.readFileSync(DEFAULT_REVIEW_BASELINE, "utf8")));
    expect(b).toEqual(emptyBaseline());
  });
});

// ---------------------------------------------------------------- scoring

const change = (over: Partial<ChangeInput>): ChangeInput => ({ kind: "added", significance: "high", rule: null, reason: "", category: "provider", subject: "openai", filePath: "src/a.ts", lineStart: 1, lineEnd: 1, evidence: "", detectorId: "", changes: [], ...over });
const CHANGES: ChangeInput[] = [
  change({}),
  change({ kind: "removed", category: "oversight", subject: "approval-call:x", filePath: "src/b.ts", lineStart: 5, lineEnd: 5 }),
  change({ category: "biometric", subject: "biometric:deepface", filePath: "src/c.py", lineStart: 2, lineEnd: 2 }),
  change({ kind: "changed", significance: "low", category: "provider", subject: "model:gpt-x", filePath: "src/e.ts", lineStart: 9, lineEnd: 9, changes: ["line"] }),
];
const TARGETS = CHANGES.map((_, i) => ({ id: `C${i + 1}`, index: i }));
const SELECTION = selectProvisions(TARGETS.map((t) => ({ id: t.id, change: CHANGES[t.index] })), { budgetTokens: 1e9 });

const ev = (file: string, line: number) => ({ file, line, side: "new" as const, quote: "x", withheld: false });
const ob = (id: string) => ({ chunkId: id, appliesIf: "high_risk" as const, quote: quoteOf(id), why: "" });
const REVIEW: GroundedReviewInput = {
  format: "aigl-grounded-review/1",
  generatedBy: "model",
  model: "claude-sonnet-5-5",
  requestedModel: "claude-sonnet-5-5",
  generatedAt: "2026-12-04T00:00:00.000Z",
  status: "ok",
  dropped: [{ reason: "provision_quote_not_found", count: 1 }],
  items: [
    { change: 0, evidence: [ev("src/a.ts", 1)], obligations: [ob(A("Annex IV point 2(a)")), ob(A("Annex IV point 1(c)"))], abstain: null, explanation: "e", confidence: "medium" },
    { change: 1, evidence: [ev("src/b.ts", 5)], obligations: [ob(A("Art. 14(1)"))], abstain: null, explanation: "e", confidence: "medium" },
    { change: 2, evidence: [], obligations: [], abstain: { code: "no_recorded_provision", note: "" }, explanation: "e", confidence: "low" },
    { change: 3, evidence: [ev("src/e.ts", 9)], obligations: [ob(A("Art. 15(1)"))], abstain: null, explanation: "e", confidence: "low" },
  ],
};
const rawOb = (id: string, quote = quoteOf(id)) => ({ chunk_id: id, provision_quote: quote, applies_if: "high_risk", why: "w" });
const rawEv = { file: "f", line: 1, quote: "q" };
const RAW = JSON.stringify({
  summary: "s",
  changes: [
    { id: "C1", evidence: [rawEv], obligations: [rawOb(A("Annex IV point 2(a)")), rawOb(A("Annex IV point 1(c)")), rawOb(A("Annex IV point 1(b)"), "words that are not in this chunk at all")] },
    { id: "C2", evidence: [rawEv], obligations: [rawOb(A("Art. 14(1)")), rawOb("eu-ai-act-2024-1689#Art. 99(1)", "anything at all here")] },
    { id: "C3", evidence: [], obligations: [], abstain: { code: "no_recorded_provision", note: "" } },
    { id: "C4", evidence: [rawEv], obligations: [rawOb(A("Art. 15(1)"))] },
  ],
});

function scored() {
  const gold = prGoldSchema.parse(prGold({ provenance, changes: LABELS })) as PrGold;
  return scoreReviewCase({ gold, changes: CHANGES, targets: TARGETS, review: REVIEW, rawText: RAW, replyContext: { selection: SELECTION }, usage: { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 }, model: "claude-sonnet-5-5" });
}

describe("scoring one case (hand-computed)", () => {
  it("scores each label against the kept citations", () => {
    const r = scored();
    const by = Object.fromEntries(r.labels.map((l) => [l.change, l]));
    expect(by.a).toMatchObject({ outcome: "cited", cited: [A("Annex IV point 2(a)"), A("Annex IV point 1(c)")], mustCite: 1, mustCiteFound: 1, precise: 1, mustNotCited: [A("Annex IV point 1(c)")], abstainCorrect: true });
    expect(by.b).toMatchObject({ outcome: "cited", mustCite: 2, mustCiteFound: 1, precise: 1, mustNotCited: [], abstainCorrect: true });
    expect(by.c).toMatchObject({ outcome: "abstained", abstainCode: "no_recorded_provision", abstainCodeAccepted: true, cited: [], abstainCorrect: true });
    expect(by.d).toMatchObject({ outcome: "not-reported", mustCite: 1, mustCiteFound: 0 });
    expect(r.unlabelled).toEqual({ reviewed: 1, citations: 1 });
  });

  it("counts hallucinated citations on the raw reply, before anything is dropped", () => {
    expect(scored().raw).toEqual({ parsed: true, citations: 6, outsideCorpus: 1, quoteNotFound: 1, hallucinated: 2, notSelected: 0, claims: 9 });
    expect(scored().keptClaims).toBe(7);
  });

  it("summarises: precision 2/3, recall 2/3, must-not-cite 1/3, hallucinated 2/6, dropped 2/9, abstention all correct", () => {
    const s = summariseReview([scored()]);
    expect(s).toMatchObject({ cases: 1, casesOk: 1, labels: 4, labelsScored: 3, labelsNotReported: 1, labelsMissing: 0, citationsKept: 3, mustNotCiteCount: 1, rawCitations: 6, hallucinated: 2, outsideCorpus: 1, quoteNotFound: 1, rawClaims: 9, keptClaims: 7, unlabelledReviewed: 1, unlabelledCitations: 1 });
    expect(s.citationPrecision).toBeCloseTo(2 / 3);
    expect(s.citationRecall).toBeCloseTo(2 / 3);
    expect(s.mustNotCiteRate).toBeCloseTo(1 / 3);
    expect(s.hallucinatedRate).toBeCloseTo(2 / 6);
    expect(s.droppedRate).toBeCloseTo(2 / 9);
    expect(s.droppedByReason).toEqual({ provision_quote_not_found: 1 });
    expect(s.abstention).toEqual({ tp: 1, fp: 0, fn: 0, tn: 2, precision: 1, recall: 1, correctness: 1, codeAccepted: 1, codeChecked: 1 });
    expect(s.costUsd).toBeCloseTo((1000 * 2 + 500 * 10) * 0.5 / 1e6);
  });

  it("scores a wrong abstention, a citation where gold abstains, a missing review and an either label", () => {
    const gold = prGoldSchema.parse(prGold({ provenance, changes: [LABELS[0], LABELS[1], { change: "c", abstain: "expected" }, { change: "d", abstain: "either" }] })) as PrGold;
    const changes = [...CHANGES.slice(0, 3), change({ subject: "google", filePath: "src/d.ts", lineStart: 3, lineEnd: 3 })];
    const review: GroundedReviewInput = {
      ...REVIEW,
      items: [
        { change: 0, evidence: [], obligations: [], abstain: { code: "needs_system_facts", note: "" }, explanation: "e", confidence: "low" },
        { change: 2, evidence: [ev("src/c.py", 2)], obligations: [ob(A("Art. 14(1)"))], abstain: null, explanation: "e", confidence: "low" },
        { change: 3, evidence: [], obligations: [], abstain: { code: "not_governance_relevant", note: "" }, explanation: "e", confidence: "low" },
      ],
    };
    const r = scoreReviewCase({ gold, changes, targets: changes.map((_, i) => ({ id: `C${i + 1}`, index: i })), review, rawText: null, replyContext: null, usage: zeroUsage(), model: "claude-sonnet-5-5" });
    expect(r.labels.map((l) => [l.change, l.outcome, l.abstainCorrect])).toEqual([["a", "abstained", false], ["b", "missing", null], ["c", "cited", false], ["d", "abstained", null]]);
    const s = summariseReview([r]);
    expect(s.abstention).toMatchObject({ tp: 0, fp: 1, fn: 1, tn: 0, precision: 0, recall: 0, correctness: 0 });
    // b was left out: its two must-cites count against recall; nothing it cited counts for precision.
    expect(s).toMatchObject({ labelsMissing: 1, citationsKept: 1 });
    expect(s.citationRecall).toBe(0);
    expect(s.citationPrecision).toBe(0);
  });

  it("scores a reply that neither abstains nor keeps a citation as no-citation: counted for recall, not for abstention, in both gold directions", () => {
    const gold = prGoldSchema.parse(prGold({ provenance, changes: [LABELS[1], { change: "c", abstain: "expected" }] })) as PrGold;
    const review: GroundedReviewInput = {
      ...REVIEW,
      items: [
        { change: 1, evidence: [ev("src/b.ts", 5)], obligations: [], abstain: null, explanation: "e", confidence: "low" },
        { change: 2, evidence: [ev("src/c.py", 2)], obligations: [], abstain: null, explanation: "e", confidence: "low" },
      ],
    };
    const r = scoreReviewCase({ gold, changes: CHANGES.slice(0, 3), targets: TARGETS.slice(0, 3), review, rawText: null, replyContext: null, usage: zeroUsage(), model: "claude-sonnet-5-5" });
    expect(r.labels.map((l) => [l.change, l.abstainGold, l.outcome, l.abstainCorrect])).toEqual([["b", "wrong", "no-citation", null], ["c", "expected", "no-citation", null]]);
    const s = summariseReview([r]);
    // Neither label is a correct citation (tn) nor a citation where gold abstains (fn).
    expect(s.abstention).toMatchObject({ tp: 0, fp: 0, fn: 0, tn: 0, precision: null, recall: null, correctness: null });
    expect(s).toMatchObject({ labelsScored: 2, labelsMissing: 0, labelsNoCitation: 2, citationsKept: 0 });
    // b's two must-cites were not cited.
    expect(s.citationRecall).toBe(0);
    const report = formatReviewReport(reviewResults({ runId: "r", model: "claude-sonnet-5-5", effort: "medium", promptHash: "h", casesDigest: "d", batchId: null, generatedAt: "t" }, [r], { proposed: 2, adjudicated: 0 }), null);
    expect(report).toMatch(/reviewed without an abstention or a kept citation 2/);
    expect(report).toMatch(/p-x\s+dev\s+ok\s+0\/2\s+0\/0\s+0\s+0\/0/);
  });

  it("scores nothing for a case whose batch request failed", () => {
    const gold = prGoldSchema.parse(prGold({ provenance, changes: LABELS })) as PrGold;
    const r = scoreReviewCase({ gold, changes: CHANGES, targets: TARGETS, review: null, rawText: null, replyContext: { selection: SELECTION }, usage: zeroUsage(), model: "claude-sonnet-5-5", failure: "the request expired before the batch processed it" });
    expect(r.status).toBe("failed");
    expect(r.labels.map((l) => l.outcome)).toEqual(["no-review", "no-review", "no-review", "not-reported"]);
    expect(summariseReview([r])).toMatchObject({ casesOk: 0, casesNotOk: 1, labelsScored: 0, citationPrecision: null, citationRecall: null });
  });
});

describe("the raw reply", () => {
  it("is unparsed when it is not JSON or not the schema's top level", () => {
    expect(analyseRawReply("not json", { selection: SELECTION })).toEqual({ parsed: false, citations: [], claims: 0 });
    expect(analyseRawReply(JSON.stringify({ changes: "x" }), { selection: SELECTION })).toEqual({ parsed: false, citations: [], claims: 0 });
  });

  it("marks a corpus chunk cited for a change it was not sent for", () => {
    const r = analyseRawReply(JSON.stringify({ changes: [{ id: "C1", evidence: [], obligations: [rawOb(A("Art. 14(1)"))] }, 7] }), { selection: SELECTION });
    expect(r.citations).toEqual([{ target: "C1", chunkId: A("Art. 14(1)"), inCorpus: true, selected: false, quoteFound: true }]);
    expect(r.claims).toBe(2);
  });
});

// ---------------------------------------------------------------- batches and cost

const body = { model: "claude-sonnet-5-5", max_tokens: 16000, output_config: { effort: "medium", format: { type: "json_schema", schema: {} } }, system: [{ type: "text", text: "s" }], messages: [{ role: "user", content: [{ type: "text", text: "u" }] }] } as ReviewRequestBody;

describe("Message Batches requests and results", () => {
  it("sends the Action's request body unchanged, keyed by the case id, with no refusal fallback (a batch request may not carry one)", () => {
    const r = batchRequest("p08-refund-gate-call-dropped", body);
    expect(r).toEqual({ custom_id: "p08-refund-gate-call-dropped", params: body });
    expect(r.params).not.toHaveProperty("fallbacks");
    expect(r.params).not.toHaveProperty("betas");
    expect(() => batchRequest("p 08", body)).toThrow(/custom_id/);
    expect(() => batchRequest("p".repeat(65), body)).toThrow(/custom_id/);
  });

  it("reads a succeeded result: the text blocks joined, usage with cache tokens", () => {
    const o = batchOutcome({
      custom_id: "p08",
      result: { type: "succeeded", message: { id: "m", model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"a":' }, { type: "text", text: "1}" }], usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: null } } },
    });
    expect(o).toEqual({ ok: true, reply: { model: "claude-sonnet-5-5", stopReason: "end_turn", text: '{"a":1}', inputTokens: 10, outputTokens: 20 }, usage: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 0 } });
  });

  it.each([
    [{ custom_id: "x", result: { type: "errored", error: { type: "error", error: { type: "invalid_request_error", message: "m" } } } }, "the request errored in the batch (invalid_request_error)"],
    [{ custom_id: "x", result: { type: "expired" } }, "the request expired before the batch processed it"],
    [{ custom_id: "x", result: { type: "canceled" } }, "the request was canceled"],
    [{ custom_id: "x", result: { type: "mystery" } }, "the batch result is not in the expected shape"],
  ])("reads a result without a reply: %j", (line, reason) => {
    expect(batchOutcome(line)).toEqual({ ok: false, reason });
  });

  it("prices a batched request at half the list price, cache writes at 1.25x input", () => {
    // Sonnet 5.5: $2 input, $10 output, $0.10 cache read per million tokens.
    expect(batchCostUsd("claude-sonnet-5-5", { inputTokens: 1000, cacheWriteTokens: 2000, cacheReadTokens: 3000, outputTokens: 500 })).toBeCloseTo((2000 + 5000 + 300 + 5000) * 0.5 / 1e6);
    // Opus 5.5: $4 input, $20 output, $0.20 cache read.
    expect(batchCostUsd("claude-opus-5-5", { inputTokens: 1000, cacheWriteTokens: 0, cacheReadTokens: 1000, outputTokens: 1000 })).toBeCloseTo((4000 + 200 + 20000) * 0.5 / 1e6);
    expect(batchCostUsd("claude-unknown", zeroUsage())).toBeNull();
  });
});

// ---------------------------------------------------------------- baseline

describe("the advisory baseline", () => {
  const run = { runId: "r1", model: "claude-sonnet-5-5", effort: "medium", promptHash: "h", casesDigest: "d", batchId: "b", generatedAt: "2026-12-04T00:00:00Z" };
  const results = () => reviewResults(run, [scored()], { proposed: 4, adjudicated: 0 });

  it("says there is nothing to compare with until a run is stored", () => {
    expect(compareWithBaseline(results(), emptyBaseline())).toMatchObject({ comparable: 0, checks: [], advisory: true, note: expect.stringMatching(/No baseline run/) });
  });

  it("compares with stored runs of the same model and prompt, flags what got worse, and stays advisory below three runs", () => {
    const b = appendBaselineRun(emptyBaseline(), results());
    expect(reviewBaselineSchema.safeParse(b).success).toBe(true);
    const worse = results();
    worse.summary.all = { ...worse.summary.all, hallucinatedRate: 0.5, citationRecall: 0.5 };
    const cmp = compareWithBaseline(worse, b);
    expect(cmp.comparable).toBe(1);
    expect(cmp.note).toMatch(/1 of the 3 runs/);
    expect(cmp.checks.filter((c) => c.worse).map((c) => c.metric).sort()).toEqual(["citationRecall", "hallucinatedRate"]);
    expect(compareWithBaseline({ ...results(), model: "claude-opus-5-5" }, b).comparable).toBe(0);
    expect(compareWithBaseline({ ...results(), promptHash: "other" }, b).note).toMatch(/No stored run used/);
    expect(compareWithBaseline({ ...results(), effort: "high" }, b)).toMatchObject({ comparable: 0, note: expect.stringMatching(/at effort high/) });
  });

  it("writes a report that labels the numbers advisory and the gold proposed", () => {
    const text = formatReviewReport(results(), null);
    expect(text).toMatch(/Advisory only/);
    expect(text).toMatch(/4 proposed by agent, pending owner adjudication/);
    expect(text).toMatch(/Citation precision 66\.7%, recall 66\.7%/);
    expect(formatReviewReport(results(), null, { markdown: true })).toMatch(/^# Reviewer eval/);
  });
});

// ---------------------------------------------------------------- the prompt hash

describe("the prompt hash", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/tide/model-review");
    vi.resetModules();
  });

  async function hashWith(alter: ((b: ReviewRequestBody) => unknown) | null): Promise<string> {
    vi.resetModules();
    if (alter)
      vi.doMock("@/lib/tide/model-review", async (orig) => {
        const actual = await orig<typeof import("@/lib/tide/model-review")>();
        return { ...actual, buildReviewRequest: (o: Parameters<typeof actual.buildReviewRequest>[0]) => alter(actual.buildReviewRequest(o)) as ReviewRequestBody };
      });
    return (await import("@/lib/benchmark/review-eval")).promptHash();
  }

  it("is stable, and changes with the user-message instructions or the request's effort, not only the system prompt", async () => {
    const base = await hashWith(null);
    expect(await hashWith(null)).toBe(base);
    const userText = await hashWith((b) => ({ ...b, messages: b.messages.map((m) => ({ ...m, content: m.content.map((c, i) => (i === 1 ? { ...c, text: c.text.replace("condition every obligation with applies_if", "cite freely") } : c)) })) }));
    expect(userText).not.toBe(base);
    const effort = await hashWith((b) => ({ ...b, output_config: { ...b.output_config, effort: "high" } }));
    expect(effort).not.toBe(base);
  });
});

// ---------------------------------------------------------------- the command

describe("eval:review", () => {
  let tmp: string;
  let out: string[];
  let err: string[];
  const io = () => ({ out: (s: string) => out.push(s), err: (s: string) => err.push(s) });
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eval-review-test-"));
    out = [];
    err = [];
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("parses its arguments and refuses what does not fit", () => {
    expect(parseArgs([])).toMatchObject({ model: "claude-sonnet-5-5", cases: [], dryRun: false, pollSeconds: 60, maxWaitMinutes: 330 });
    expect(parseArgs(["--model", "claude-opus-5-5", "--case", "a", "--case", "b"])).toMatchObject({ model: "claude-opus-5-5", cases: ["a", "b"] });
    expect(parseArgs(["--model", "gpt-5"])).toMatch(/--model must be one of/);
    expect(parseArgs(["--api-key", "sk-ant-x"])).toMatch(/never given on the command line/);
    expect(parseArgs(["--update-baseline", "--case", "a"])).toMatch(/every case/);
    expect(parseArgs(["--update-baseline", "--dry-run"])).toMatch(/real run/);
    expect(parseArgs(["--resume", "d", "--case", "a"])).toMatch(/--resume/);
    expect(parseArgs(["--poll-seconds", "0"])).toMatch(/positive whole number/);
    expect(parseArgs(["--results", "r.json"])).toMatch(/Unknown argument --results/);
  });

  it("without a key, says so and sends nothing (exit 0)", async () => {
    let made = 0;
    const code = await main(["--case", "p08-refund-gate-call-dropped"], io(), { env: {}, platform: "linux", batchClient: () => (made++, {} as BatchClient) });
    expect(code).toBe(0);
    expect(made).toBe(0);
    expect(out.join("\n")).toMatch(/needs an Anthropic API key.*Nothing was sent/);
  });

  it("does not read the keychain in CI", async () => {
    let asked = 0;
    const keyStore = { where: "k", get: async () => (asked++, "sk-ant-api03-x"), set: async () => {}, clear: async () => false };
    expect(await main(["--case", "p08-refund-gate-call-dropped"], io(), { env: { CI: "true" }, platform: "darwin", keyStore })).toBe(0);
    expect(asked).toBe(0);
  });

  it("with --dry-run, writes the requests it would send and needs no key", async () => {
    const code = await main(["--dry-run", "--case", "p08-refund-gate-call-dropped", "--case", "p05-helpdesk-disclosure-removed", "--out", tmp], io(), { env: {}, platform: "linux" });
    expect(code).toBe(0);
    const reqs = fs.readFileSync(path.join(tmp, "requests.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as BatchRequest);
    expect(reqs.map((r) => r.custom_id).sort()).toEqual(["p05-helpdesk-disclosure-removed", "p08-refund-gate-call-dropped"]);
    expect(reqs[0].params.output_config.effort).toBe("medium");
    expect(out.join("\n")).toMatch(/Dry run: nothing was sent/);
  });

  it("refuses an unknown case (exit 2)", async () => {
    expect(await main(["--dry-run", "--case", "p99-nothing"], io(), { env: {}, platform: "linux" })).toBe(2);
  });

  it("sends one batch, polls until it ends, verifies and scores the replies, and stores the run", async () => {
    const sent: BatchRequest[][] = [];
    let polls = 0;
    const replyFor = (r: BatchRequest) => {
      const user = r.params.messages[0].content.map((b) => b.text).join("\n");
      if (r.custom_id === "p08-refund-gate-call-dropped") {
        expect(user).toContain("requireManagerApproval");
        // The dropped call's change id (since M11a the call graph's ungated tool path is also listed, and may come first).
        const bypassId = /"id": "(C\d+)",[^{}]*"subject": "approval-call:requireManagerApproval"/.exec(user)?.[1];
        expect(bypassId).toBeDefined();
        return {
          summary: "s",
          changes: [
            {
              id: bypassId!,
              evidence: [{ file: "src/agent.ts", line: 32, quote: "await requireManagerApproval(input)" }],
              obligations: [
                { chunk_id: A("Art. 14(1)"), provision_quote: "can be effectively overseen by natural persons", applies_if: "high_risk", why: "w" },
                { chunk_id: A("Art. 14(4)(d)"), provision_quote: "a quote that the provision does not contain", applies_if: "high_risk", why: "w" },
              ],
              abstain: null,
              explanation: "The refund no longer waits for a manager.",
              controls: [],
              remediation: "r",
              accept_rationale: "a",
              confidence: "high",
            },
          ],
        };
      }
      return { summary: "s", changes: [{ id: "C1", evidence: [], obligations: [], abstain: { code: "no_recorded_provision", note: "Art. 50(1) is not in the corpus." }, explanation: "The AI notice is removed.", controls: [], remediation: "r", accept_rationale: "a", confidence: "medium" }] };
    };
    const client: BatchClient = {
      create: async (requests) => {
        sent.push(requests);
        return { id: "msgbatch_test", processingStatus: "in_progress", counts: { processing: requests.length, succeeded: 0, errored: 0, canceled: 0, expired: 0 } };
      },
      retrieve: async () => ({ id: "msgbatch_test", processingStatus: ++polls >= 2 ? "ended" : "in_progress", counts: { processing: 0, succeeded: 2, errored: 0, canceled: 0, expired: 0 } }),
      results: async function* () {
        for (const r of sent[0]) yield { custom_id: r.custom_id, result: { type: "succeeded", message: { id: "m", model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(replyFor(r)) }], usage: { input_tokens: 3000, output_tokens: 800, cache_read_input_tokens: 0, cache_creation_input_tokens: 1000 } } } };
      },
    };
    let slept = 0;
    let usedKey = "";
    const code = await main(["--case", "p08-refund-gate-call-dropped", "--case", "p05-helpdesk-disclosure-removed", "--out", tmp, "--poll-seconds", "5"], io(), {
      env: { ANTHROPIC_API_KEY: "sk-ant-api03-testkeytestkeytestkey" },
      batchClient: (k) => ((usedKey = k), client),
      sleep: async (ms) => void (slept += ms),
    });
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(usedKey).toBe("sk-ant-api03-testkeytestkeytestkey");
    expect(sent).toHaveLength(1);
    expect(sent[0].map((r) => r.custom_id).sort()).toEqual(["p05-helpdesk-disclosure-removed", "p08-refund-gate-call-dropped"]);
    expect(JSON.stringify(sent)).not.toContain("sk-ant-api03-testkey");
    expect(slept).toBe(5000);
    const results = JSON.parse(fs.readFileSync(path.join(tmp, "results.json"), "utf8"));
    const p08 = results.cases.find((c: { id: string }) => c.id === "p08-refund-gate-call-dropped");
    expect(p08.status).toBe("ok");
    expect(p08.labels[0]).toMatchObject({ change: "bypass", outcome: "cited", cited: [A("Art. 14(1)")], mustCiteFound: 1, precise: 1 });
    expect(p08.raw).toMatchObject({ citations: 2, hallucinated: 1, quoteNotFound: 1 });
    expect(p08.dropped).toEqual([{ reason: "provision_quote_not_found", count: 1 }]);
    const p05 = results.cases.find((c: { id: string }) => c.id === "p05-helpdesk-disclosure-removed");
    expect(p05.labels[0]).toMatchObject({ change: "disclosure-removed", outcome: "abstained", abstainCorrect: true, abstainCodeAccepted: true });
    expect(results.summary.all).toMatchObject({ casesOk: 2, hallucinated: 1, rawCitations: 2 });
    expect(results.summary.all.citationRecall).toBe(1);
    for (const f of ["state.json", "requests.jsonl", "results.jsonl", "results.json", "report.md"]) expect(fs.existsSync(path.join(tmp, f))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(tmp, "state.json"), "utf8"))).toMatchObject({ batchId: "msgbatch_test", model: "claude-sonnet-5-5" });
    expect(out.join("\n")).toMatch(/Not compared \(a subset of cases was run\)/);
  });

  it("stops waiting after --max-wait-minutes and resumes the same batch from the run directory", async () => {
    let created = 0;
    let ended = false;
    let clock = 0;
    const client: BatchClient = {
      create: async () => (created++, { id: "msgbatch_slow", processingStatus: "in_progress", counts: { processing: 1, succeeded: 0, errored: 0, canceled: 0, expired: 0 } }),
      retrieve: async () => ({ id: "msgbatch_slow", processingStatus: ended ? "ended" : "in_progress", counts: { processing: ended ? 0 : 1, succeeded: 0, errored: 0, canceled: 0, expired: ended ? 1 : 0 } }),
      results: async function* () {
        yield { custom_id: "p08-refund-gate-call-dropped", result: { type: "expired" } };
      },
    };
    const deps = { env: { ANTHROPIC_API_KEY: "sk-ant-api03-testkeytestkeytestkey" }, batchClient: () => client, sleep: async (ms: number) => void (clock += ms), now: () => new Date(Date.UTC(2026, 11, 4) + clock) };
    expect(await main(["--case", "p08-refund-gate-call-dropped", "--out", tmp, "--max-wait-minutes", "1"], io(), deps)).toBe(3);
    expect(out.join("\n")).toMatch(/--resume/);
    ended = true;
    expect(await main(["--resume", tmp], io(), deps)).toBe(0);
    expect(created).toBe(1);
    const results = JSON.parse(fs.readFileSync(path.join(tmp, "results.json"), "utf8"));
    expect(results.cases[0]).toMatchObject({ status: "failed", reason: "the request expired before the batch processed it" });
  });

  it("refuses to resume when the requests it rebuilds differ from the stored requests", async () => {
    let fetched = 0;
    const client: BatchClient = {
      create: async () => ({ id: "msgbatch_slow", processingStatus: "in_progress", counts: { processing: 1, succeeded: 0, errored: 0, canceled: 0, expired: 0 } }),
      retrieve: async () => ({ id: "msgbatch_slow", processingStatus: "in_progress", counts: { processing: 1, succeeded: 0, errored: 0, canceled: 0, expired: 0 } }),
      results: async function* () {
        fetched++;
        yield { custom_id: "p08-refund-gate-call-dropped", result: { type: "expired" } };
      },
    };
    let clock = 0;
    const deps = { env: { ANTHROPIC_API_KEY: "sk-ant-api03-testkeytestkeytestkey" }, batchClient: () => client, sleep: async (ms: number) => void (clock += ms), now: () => new Date(Date.UTC(2026, 11, 4) + clock) };
    expect(await main(["--case", "p08-refund-gate-call-dropped", "--out", tmp, "--max-wait-minutes", "1"], io(), deps)).toBe(3);
    const stored = path.join(tmp, "requests.jsonl");
    // As if the signal map had sent a different chunk when the batch was submitted.
    fs.writeFileSync(stored, fs.readFileSync(stored, "utf8").replace("Art. 14(1)", "Art. 14(2)"));
    expect(await main(["--resume", tmp], io(), deps)).toBe(1);
    expect(err.join("\n")).toMatch(/differ from its stored requests\.jsonl/);
    expect(fetched).toBe(0);
    expect(fs.existsSync(path.join(tmp, "results.json"))).toBe(false);
  });
});
