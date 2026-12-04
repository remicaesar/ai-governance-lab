/**
 * The reviewer eval (M9; docs/BENCHMARK.md "Reviewer eval"): scoring the
 * grounded Claude review (TIDE 6, lib/tide/model-review.ts) against the
 * reviewer gold of the benchmark's PR cases (`review:` in gold.yaml).
 *
 * Pure: no file system, no git, no network. scripts/eval-review.ts prepares
 * each case's request exactly as the Action does (prepareReview), sends the
 * requests through the Message Batches API, finishes each reply exactly as
 * the Action does (finishReview) and hands everything here.
 *
 * What is measured (research plan §7.3), per gold label and in total:
 * - citation precision: of the provisions a review keeps after verification,
 *   the share gold lists as must-cite or acceptable;
 * - citation recall: of the must-cite provisions, the share the review keeps;
 * - must-not-cite rate: of the kept provisions, the share gold lists as must-not-cite;
 * - hallucinated-citation rate, counted on the raw reply before the
 *   deterministic drop: a citation of a chunk outside the corpus, or whose
 *   provision quote is not in the chunk's text;
 * - abstention: precision, recall and correctness against gold;
 * - dropped-claim rate: of the claims in the raw reply (diff quotes and
 *   provision citations), the share verification removed;
 * - cost: tokens from each reply's usage, priced at the Batches rate.
 *
 * Everything here is advisory (decision D1(a)): reviewer thresholds do not
 * block anything until three baseline runs exist, and even then they are
 * reported, not enforced, by this module.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { corpusChunk } from "@/lib/corpus";
import { verifyProvisionQuote } from "@/lib/tide/quotes";
import { buildReviewRequest, type ReplyContext, type ReviewReply, type ReviewRequestBody } from "@/lib/tide/model-review";
import { DEFAULT_TIDE_MODEL, DROP_REASONS, TIDE_MODELS, type AbstainCode, type ChangeInput, type DropReason, type GroundedReviewInput } from "@/lib/tide/schema";
import type { PrGold, ReviewAbstain } from "./gold";
import { matchExpectedChanges, ratio } from "./metrics";

export const REVIEW_RESULTS_SCHEMA_ID = "aigl-review-eval-results/1";
export const REVIEW_BASELINE_SCHEMA_ID = "aigl-review-eval-baseline/1";
/** Decision D1(a): the reviewer's thresholds stay advisory until this many baseline runs exist. */
export const BASELINE_RUNS_NEEDED = 3;

// ---------------------------------------------------------------- cost

/**
 * Standard list prices in US dollars per million tokens (Claude API skill
 * reference, model table cached 2026-11-03; not re-checked against the live
 * pricing page). The Batches API bills half of every token; a 5-minute cache
 * write costs 1.25x the input price. Costs computed from these are estimates.
 */
export const REVIEW_PRICES: Record<(typeof TIDE_MODELS)[number], { input: number; output: number; cacheRead: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
};
export const PRICES_AS_OF = "2026-11-03";
export const BATCH_DISCOUNT = 0.5;
export const CACHE_WRITE_MULTIPLIER = 1.25;

export type Usage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };
export const zeroUsage = (): Usage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
const addUsage = (a: Usage, b: Usage): Usage => ({ inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens, cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens, cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens });

/** The estimated cost of one batched request, in US dollars; null for a model without a price. */
export function batchCostUsd(model: string, u: Usage): number | null {
  const p = REVIEW_PRICES[model as keyof typeof REVIEW_PRICES];
  if (!p) return null;
  const full = u.inputTokens * p.input + u.cacheWriteTokens * p.input * CACHE_WRITE_MULTIPLIER + u.cacheReadTokens * p.cacheRead + u.outputTokens * p.output;
  return (full * BATCH_DISCOUNT) / 1_000_000;
}

// ---------------------------------------------------------------- the batch request and its results

/** A Message Batches request: the product's request body unchanged, keyed by the case id. */
export type BatchRequest = { custom_id: string; params: ReviewRequestBody };

/** The batch API's custom_id rule. */
export const CUSTOM_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

/**
 * The batch request for one case. The body is the one the Action sends, with
 * nothing added: a batch request may not carry the server-side refusal
 * fallback the Action's client adds (`fallbacks`), so a refusal here is
 * counted as a refusal rather than retried on another model.
 */
export function batchRequest(caseId: string, body: ReviewRequestBody): BatchRequest {
  if (!CUSTOM_ID_RE.test(caseId)) throw new Error(`The case id ${caseId} cannot be a batch custom_id (letters, digits, - and _, at most 64).`);
  return { custom_id: caseId, params: body };
}

/** One line of a batch's results, as far as the eval reads it (the API's MessageBatchIndividualResponse). */
export const batchResultSchema = z.object({
  custom_id: z.string(),
  result: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("succeeded"),
      message: z.object({
        model: z.string(),
        stop_reason: z.string().nullable(),
        content: z.array(z.object({ type: z.string(), text: z.string().optional() }).passthrough()),
        usage: z
          .object({ input_tokens: z.number(), output_tokens: z.number(), cache_read_input_tokens: z.number().nullable().optional(), cache_creation_input_tokens: z.number().nullable().optional() })
          .passthrough(),
      }).passthrough(),
    }).passthrough(),
    z.object({ type: z.literal("errored"), error: z.unknown().optional() }).passthrough(),
    z.object({ type: z.literal("canceled") }).passthrough(),
    z.object({ type: z.literal("expired") }).passthrough(),
  ]),
});
export type BatchResult = z.input<typeof batchResultSchema>;

export type BatchOutcome = { ok: true; reply: ReviewReply; usage: Usage } | { ok: false; reason: string };

const tokens = (n: number | null | undefined) => Math.max(0, Math.trunc(n ?? 0) || 0);

/** What one batch result means for the case: Claude's reply and its usage, or why there is none. */
export function batchOutcome(raw: unknown): BatchOutcome {
  const p = batchResultSchema.safeParse(raw);
  if (!p.success) return { ok: false, reason: "the batch result is not in the expected shape" };
  const r = p.data.result;
  if (r.type === "succeeded") {
    const m = r.message;
    const text = m.content.flatMap((b) => (b.type === "text" && typeof b.text === "string" ? [b.text] : [])).join("");
    const usage = { inputTokens: tokens(m.usage.input_tokens), outputTokens: tokens(m.usage.output_tokens), cacheReadTokens: tokens(m.usage.cache_read_input_tokens), cacheWriteTokens: tokens(m.usage.cache_creation_input_tokens) };
    return { ok: true, reply: { model: m.model, stopReason: m.stop_reason ?? "", text, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens }, usage };
  }
  if (r.type === "errored") {
    const e = (r.error ?? {}) as { error?: { type?: unknown } };
    const type = typeof e.error?.type === "string" ? e.error.type : "unknown";
    return { ok: false, reason: `the request errored in the batch (${type})` };
  }
  return { ok: false, reason: r.type === "expired" ? "the request expired before the batch processed it" : "the request was canceled" };
}

// ---------------------------------------------------------------- the raw reply, before the deterministic drop

export type RawCitation = { target: string; chunkId: string; inCorpus: boolean; selected: boolean; quoteFound: boolean };
export type RawReply = {
  /** False when the reply is not JSON or not the schema's shape at the top level (the whole review is then dropped). */
  parsed: boolean;
  citations: RawCitation[];
  /** Diff quotes plus provision citations in the raw reply; a change review that is not even an object counts as one claim. */
  claims: number;
};

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/**
 * Every provision citation in Claude's raw reply, each checked the way
 * verification checks it: is the chunk in the corpus, was it sent for that
 * change, and is the quote in the chunk's text. Read before anything is
 * dropped, so a hallucination that verification removes is still counted.
 */
export function analyseRawReply(text: string, rc: Pick<ReplyContext, "selection">): RawReply {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { parsed: false, citations: [], claims: 0 };
  }
  const top = obj(json);
  if (!top || !Array.isArray(top.changes)) return { parsed: false, citations: [], claims: 0 };
  const citations: RawCitation[] = [];
  let claims = 0;
  for (const it of top.changes) {
    const item = obj(it);
    if (!item) {
      claims++;
      continue;
    }
    const target = typeof item.id === "string" ? item.id : "";
    const evidence = Array.isArray(item.evidence) ? item.evidence : [];
    const obligations = Array.isArray(item.obligations) ? item.obligations : [];
    claims += evidence.length + obligations.length;
    const scopes = rc.selection.perTarget.get(target)?.chunks ?? [];
    for (const o of obligations) {
      const ob = obj(o);
      const chunkId = typeof ob?.chunk_id === "string" ? ob.chunk_id : "";
      const quote = typeof ob?.provision_quote === "string" ? ob.provision_quote : "";
      const found = chunkId ? corpusChunk(chunkId) : null;
      citations.push({ target, chunkId, inCorpus: found !== null, selected: scopes.some((s) => s.chunkId === chunkId), quoteFound: found !== null && verifyProvisionQuote(quote, found.chunk.text) });
    }
  }
  return { parsed: true, citations, claims };
}

/** A citation is hallucinated when its chunk is not in the corpus or its quote is not in the chunk's text. */
export const isHallucinated = (c: RawCitation) => !c.inCorpus || !c.quoteFound;

// ---------------------------------------------------------------- scoring one case

/** How the review treated one labelled change. `not-reported`: the scanner did not report it (a scanner miss, not scored); `not-sent`: beyond the review's change limit; `missing`: Claude left it out (or every claim about it was dropped); `no-citation`: Claude reviewed it without abstaining but no provision it cited survived verification (counts for recall, not for abstention). */
export type LabelOutcome = "cited" | "abstained" | "no-citation" | "missing" | "not-sent" | "not-reported" | "no-review";

/** The outcomes scored for citations (a left-out or uncited change cites nothing). */
const isScored = (l: LabelResult) => l.outcome === "cited" || l.outcome === "abstained" || l.outcome === "no-citation" || l.outcome === "missing";

export type LabelResult = {
  change: string;
  abstainGold: ReviewAbstain;
  outcome: LabelOutcome;
  abstainCode: AbstainCode | null;
  /** The abstention code is one gold lists (null when gold lists none, or the review did not abstain). */
  abstainCodeAccepted: boolean | null;
  /** Kept citations (after verification), by chunk id, deduplicated. */
  cited: string[];
  mustCite: number;
  mustCiteFound: number;
  /** Kept citations gold lists as must-cite or acceptable. */
  precise: number;
  mustNotCited: string[];
  /** Whether the review was right to abstain or to cite: null when gold says either, the change was not reviewed, or the review neither abstained nor kept a citation. */
  abstainCorrect: boolean | null;
};

export type CaseStatus = "ok" | "unavailable" | "skipped" | "failed";

export type CaseResult = {
  id: string;
  split: string;
  archetypes: string[];
  status: CaseStatus;
  reason: string;
  changesSent: number;
  chunksSent: number;
  labels: LabelResult[];
  /** Reviewed changes that carry no reviewer gold (for example a line move), and the provisions kept for them: reported, not scored. */
  unlabelled: { reviewed: number; citations: number };
  raw: { parsed: boolean; citations: number; outsideCorpus: number; quoteNotFound: number; hallucinated: number; notSelected: number; claims: number };
  keptClaims: number;
  dropped: { reason: DropReason; count: number }[];
  usage: Usage;
  costUsd: number | null;
};

export type CaseInput = {
  gold: PrGold;
  /** The check's changes, in the order the review refers to them. */
  changes: ChangeInput[];
  /** The review targets (change index → id such as C1) as prepared. */
  targets: { id: string; index: number }[];
  review: GroundedReviewInput | null;
  /** Claude's raw reply text, when there was one. */
  rawText: string | null;
  replyContext: Pick<ReplyContext, "selection"> | null;
  usage: Usage;
  model: string;
  /** Why there is no review, when the batch gave none. */
  failure?: string;
};

const uniq = (xs: string[]) => [...new Set(xs)];

export function scoreReviewCase(input: CaseInput): CaseResult {
  const { gold, changes, review } = input;
  const labels = gold.review?.changes ?? [];
  const status: CaseStatus = input.failure ? "failed" : (review?.status ?? "failed");
  const pairs = matchExpectedChanges(gold.changes.expected, changes);
  const changeOfGold = new Map([...pairs].map(([g, j]) => [gold.changes.expected[g].id, j]));
  const sent = new Set(input.targets.map((t) => t.index));
  const items = new Map((review?.status === "ok" ? (review.items ?? []) : []).map((i) => [i.change, i]));

  const results: LabelResult[] = labels.map((l) => {
    const must = new Set(l.mustCite);
    const fine = new Set([...l.mustCite, ...l.acceptable]);
    const banned = new Set(l.mustNotCite);
    const j = changeOfGold.get(l.change);
    const base = { change: l.change, abstainGold: l.abstain, abstainCode: null, abstainCodeAccepted: null, cited: [], mustCite: l.mustCite.length, mustCiteFound: 0, precise: 0, mustNotCited: [], abstainCorrect: null };
    if (j === undefined) return { ...base, outcome: "not-reported" };
    if (status !== "ok") return { ...base, outcome: "no-review" };
    if (!sent.has(j)) return { ...base, outcome: "not-sent" };
    const item = items.get(j);
    if (!item) return { ...base, outcome: "missing" };
    const cited = uniq((item.obligations ?? []).map((o) => o.chunkId));
    const abstained = !!item.abstain;
    const code = item.abstain?.code ?? null;
    return {
      ...base,
      outcome: abstained ? "abstained" : cited.length ? "cited" : "no-citation",
      abstainCode: code,
      abstainCodeAccepted: code && l.abstainCodes.length ? l.abstainCodes.includes(code) : null,
      cited,
      mustCiteFound: cited.filter((c) => must.has(c)).length,
      precise: cited.filter((c) => fine.has(c)).length,
      mustNotCited: cited.filter((c) => banned.has(c)),
      abstainCorrect: l.abstain === "either" || (!abstained && !cited.length) ? null : (l.abstain === "expected") === abstained,
    };
  });

  const labelled = new Set([...changeOfGold].filter(([g]) => labels.some((l) => l.change === g)).map(([, j]) => j));
  const unlabelledItems = [...items.values()].filter((i) => !labelled.has(i.change));
  const raw = input.rawText !== null && input.replyContext ? analyseRawReply(input.rawText, input.replyContext) : { parsed: false, citations: [], claims: 0 };
  const keptClaims = [...items.values()].reduce((n, i) => n + (i.evidence?.length ?? 0) + (i.obligations?.length ?? 0), 0);
  return {
    id: gold.id,
    split: gold.split,
    archetypes: gold.archetypes,
    status,
    reason: input.failure ?? review?.reason ?? "",
    changesSent: input.targets.length,
    chunksSent: review?.chunksSent?.length ?? input.replyContext?.selection.chunks.length ?? 0,
    labels: results,
    unlabelled: { reviewed: unlabelledItems.length, citations: unlabelledItems.reduce((n, i) => n + (i.obligations?.length ?? 0), 0) },
    raw: {
      parsed: raw.parsed,
      citations: raw.citations.length,
      outsideCorpus: raw.citations.filter((c) => !c.inCorpus).length,
      quoteNotFound: raw.citations.filter((c) => c.inCorpus && !c.quoteFound).length,
      hallucinated: raw.citations.filter(isHallucinated).length,
      notSelected: raw.citations.filter((c) => c.inCorpus && !c.selected).length,
      claims: raw.claims,
    },
    keptClaims,
    dropped: review?.status === "ok" ? [...(review.dropped ?? [])] : [],
    usage: input.usage,
    costUsd: batchCostUsd(input.model, input.usage),
  };
}

// ---------------------------------------------------------------- summary

export type ReviewSummary = {
  cases: number;
  casesOk: number;
  casesNotOk: number;
  labels: number;
  /** Labels whose change the scanner reported and the review could address (status ok, sent). */
  labelsScored: number;
  labelsNotReported: number;
  labelsMissing: number;
  /** Labels the review answered without abstaining and without a kept citation: scored for citations, not for abstention. */
  labelsNoCitation: number;
  citationsKept: number;
  citationPrecision: number | null;
  citationRecall: number | null;
  mustNotCiteRate: number | null;
  mustNotCiteCount: number;
  rawCitations: number;
  hallucinatedRate: number | null;
  hallucinated: number;
  outsideCorpus: number;
  quoteNotFound: number;
  notSelected: number;
  abstention: { tp: number; fp: number; fn: number; tn: number; precision: number | null; recall: number | null; correctness: number | null; codeAccepted: number; codeChecked: number };
  rawClaims: number;
  keptClaims: number;
  droppedRate: number | null;
  droppedByReason: Partial<Record<DropReason, number>>;
  unlabelledReviewed: number;
  unlabelledCitations: number;
  usage: Usage;
  costUsd: number | null;
  costPerCaseUsd: number | null;
};

export function summariseReview(cases: CaseResult[]): ReviewSummary {
  const ok = cases.filter((c) => c.status === "ok");
  const labels = cases.flatMap((c) => c.labels);
  const scored = labels.filter(isScored);
  const answered = scored.filter((l) => l.outcome !== "missing");
  const citationsKept = answered.reduce((n, l) => n + l.cited.length, 0);
  const precise = answered.reduce((n, l) => n + l.precise, 0);
  const mustTotal = scored.reduce((n, l) => n + l.mustCite, 0);
  const mustFound = scored.reduce((n, l) => n + l.mustCiteFound, 0);
  const mustNot = answered.reduce((n, l) => n + l.mustNotCited.length, 0);
  // Abstention: only labels gold scores (expected or wrong) and the review answered by abstaining or citing. A missing review, or one that kept no citation, is neither.
  const judged = answered.filter((l) => l.abstainGold !== "either" && l.outcome !== "no-citation");
  const tp = judged.filter((l) => l.abstainGold === "expected" && l.outcome === "abstained").length;
  const fp = judged.filter((l) => l.abstainGold === "wrong" && l.outcome === "abstained").length;
  const fn = judged.filter((l) => l.abstainGold === "expected" && l.outcome === "cited").length;
  const tn = judged.filter((l) => l.abstainGold === "wrong" && l.outcome === "cited").length;
  const codeChecked = answered.filter((l) => l.abstainCodeAccepted !== null);
  const rawCitations = ok.reduce((n, c) => n + c.raw.citations, 0);
  const hallucinated = ok.reduce((n, c) => n + c.raw.hallucinated, 0);
  const rawClaims = ok.reduce((n, c) => n + c.raw.claims, 0);
  const keptClaims = ok.reduce((n, c) => n + c.keptClaims, 0);
  const droppedByReason: Partial<Record<DropReason, number>> = {};
  for (const c of ok) for (const d of c.dropped) droppedByReason[d.reason] = (droppedByReason[d.reason] ?? 0) + d.count;
  const usage = cases.reduce((u, c) => addUsage(u, c.usage), zeroUsage());
  const costs = cases.map((c) => c.costUsd);
  const costUsd = costs.some((x) => x === null) ? null : costs.reduce<number>((n, x) => n + (x ?? 0), 0);
  const billed = cases.filter((c) => c.usage.inputTokens + c.usage.outputTokens + c.usage.cacheReadTokens + c.usage.cacheWriteTokens > 0).length;
  return {
    cases: cases.length,
    casesOk: ok.length,
    casesNotOk: cases.length - ok.length,
    labels: labels.length,
    labelsScored: scored.length,
    labelsNotReported: labels.filter((l) => l.outcome === "not-reported").length,
    labelsMissing: scored.length - answered.length,
    labelsNoCitation: answered.filter((l) => l.outcome === "no-citation").length,
    citationsKept,
    citationPrecision: ratio(precise, citationsKept),
    citationRecall: ratio(mustFound, mustTotal),
    mustNotCiteRate: ratio(mustNot, citationsKept),
    mustNotCiteCount: mustNot,
    rawCitations,
    hallucinatedRate: ratio(hallucinated, rawCitations),
    hallucinated,
    outsideCorpus: ok.reduce((n, c) => n + c.raw.outsideCorpus, 0),
    quoteNotFound: ok.reduce((n, c) => n + c.raw.quoteNotFound, 0),
    notSelected: ok.reduce((n, c) => n + c.raw.notSelected, 0),
    abstention: { tp, fp, fn, tn, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), correctness: ratio(tp + tn, judged.length), codeAccepted: codeChecked.filter((l) => l.abstainCodeAccepted).length, codeChecked: codeChecked.length },
    rawClaims,
    keptClaims,
    droppedRate: ratio(Math.max(0, rawClaims - keptClaims), rawClaims),
    droppedByReason,
    unlabelledReviewed: ok.reduce((n, c) => n + c.unlabelled.reviewed, 0),
    unlabelledCitations: ok.reduce((n, c) => n + c.unlabelled.citations, 0),
    usage,
    costUsd,
    costPerCaseUsd: costUsd === null || !billed ? null : costUsd / billed,
  };
}

// ---------------------------------------------------------------- the stored results and the baseline

export type ReviewRun = {
  runId: string;
  model: string;
  effort: string;
  /** SHA-256 of the request template: the request built from fixed synthetic inputs (promptHash). */
  promptHash: string;
  /** The benchmark cases' digest (fixtures and gold), as eval:detect computes it. */
  casesDigest: string;
  batchId: string | null;
  generatedAt: string;
};

export type ReviewResults = ReviewRun & {
  schema: typeof REVIEW_RESULTS_SCHEMA_ID;
  labels: { proposed: number; adjudicated: number };
  prices: { asOf: string; batchDiscount: number; note: string };
  summary: { all: ReviewSummary; dev: ReviewSummary; test: ReviewSummary };
  cases: CaseResult[];
};

/**
 * The hash of the request template: the system prompt, the user-message
 * instructions, the reply schema and the request's settings, taken from
 * requests built by buildReviewRequest from fixed synthetic inputs (one per
 * branch of its wording) with a constant nonce, so any change to what every
 * case is sent changes it.
 */
export function promptHash(): string {
  const change: ChangeInput = { kind: "removed", significance: "high", rule: "r", reason: "r", category: "oversight", subject: "s", filePath: "f", lineStart: 1, lineEnd: 2, evidence: "e", detectorId: "d", changes: [] };
  const target = { id: "C1", index: 0, change };
  // One chunk whose basis may have changed (M13: freshness and its note) and one current with a related development.
  const chunk = { chunkId: "k", sourceId: "s", instrument: "i", reference: "r", heading: ["h"], text: "t", status: "VERIFIED" as const, freshness: { state: "basis_may_have_changed" as const, reasons: [], note: "n", related: [], relatedNote: "" } };
  const current = { ...chunk, chunkId: "k2", freshness: { state: "current" as const, reasons: [], note: "", related: [], relatedNote: "r" } };
  const withChunk = { chunks: [chunk, current], perTarget: new Map([["C1", { entries: [{ id: "e", title: "t", notYetInCorpus: ["n"] }], chunks: [{ chunkId: "k", appliesIf: ["always" as const], entries: [] }], chunksNotSent: 1 }]]), chunksNotSent: 1, tokens: 1 };
  const empty = { chunks: [], perTarget: new Map(), chunksNotSent: 0, tokens: 0 };
  const facts = { schema: "aigl-system/1" as const, intendedPurpose: "p", role: "unknown" as const, riskTier: "unknown" as const, deploymentContext: "" };
  const build = (selection: typeof empty | typeof withChunk, truncated: boolean, notReviewed: number, f: Parameters<typeof buildReviewRequest>[0]["facts"]) =>
    buildReviewRequest({ model: DEFAULT_TIDE_MODEL, diff: { text: "d", truncated, totalChars: truncated ? 2 : 1 }, targets: [target], notReviewed, secrets: [], selection, facts: f, nonce: "n" });
  const bodies = [
    build(withChunk, true, 1, { state: "sent", facts, note: "" }),
    build(empty, false, 0, { state: "none", facts: null, note: "" }),
    build(empty, false, 0, { state: "invalid", facts: null, note: "" }),
  ];
  return createHash("sha256").update(JSON.stringify(bodies)).digest("hex").slice(0, 32);
}

export function reviewResults(run: ReviewRun, cases: CaseResult[], labels: { proposed: number; adjudicated: number }): ReviewResults {
  const split = (s: string) => summariseReview(cases.filter((c) => c.split === s));
  return {
    schema: REVIEW_RESULTS_SCHEMA_ID,
    ...run,
    labels,
    prices: { asOf: PRICES_AS_OF, batchDiscount: BATCH_DISCOUNT, note: "Estimated from each reply's usage at list prices; not an invoice." },
    summary: { all: summariseReview(cases), dev: split("dev"), test: split("test") },
    cases,
  };
}

/** One stored baseline run: the run's identity and its overall summary. */
export const baselineRunSchema = z
  .object({
    runId: z.string().min(1),
    model: z.string().min(1),
    effort: z.string().min(1),
    promptHash: z.string().min(1),
    casesDigest: z.string().min(1),
    batchId: z.string().nullable(),
    generatedAt: z.string().min(1),
    summary: z.record(z.string(), z.unknown()),
  })
  .strict();
export const reviewBaselineSchema = z.object({ schema: z.literal(REVIEW_BASELINE_SCHEMA_ID), note: z.string(), runs: z.array(baselineRunSchema) }).strict();
export type ReviewBaseline = z.infer<typeof reviewBaselineSchema>;

export function emptyBaseline(): ReviewBaseline {
  return {
    schema: REVIEW_BASELINE_SCHEMA_ID,
    note: "Stored eval:review runs (docs/BENCHMARK.md, \"Reviewer eval\"). Empty until the owner runs the first baseline with an API key. Reviewer thresholds are advisory until three runs exist (decision D1(a)).",
    runs: [],
  };
}

export function appendBaselineRun(b: ReviewBaseline, r: ReviewResults): ReviewBaseline {
  const { runId, model, effort, promptHash: ph, casesDigest, batchId, generatedAt } = r;
  return { ...b, runs: [...b.runs, { runId, model, effort, promptHash: ph, casesDigest, batchId, generatedAt, summary: r.summary.all as unknown as Record<string, unknown> }] };
}

export type BaselineCheck = { metric: string; current: number | null; baseline: number | null; worse: boolean };
export type BaselineComparison = { comparable: number; runsNeeded: number; advisory: true; checks: BaselineCheck[]; note: string };

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const mean = (xs: (number | null)[]): number | null => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/**
 * Compares a run with the stored runs of the same model, effort and prompt (research
 * plan §7.4: no worse on grounding failures, the must-not-cite rate and
 * recall). Always advisory here: it reports, and the command never fails on
 * it; decision D1(a) keeps the reviewer's thresholds advisory until
 * BASELINE_RUNS_NEEDED runs exist, and the owner sets them after that.
 */
export function compareWithBaseline(r: ReviewResults, b: ReviewBaseline): BaselineComparison {
  const same = b.runs.filter((x) => x.model === r.model && x.effort === r.effort && x.promptHash === r.promptHash);
  const s = r.summary.all;
  const avg = (k: keyof ReviewSummary) => mean(same.map((x) => num(x.summary[k])));
  const lower = (metric: keyof ReviewSummary): BaselineCheck => {
    const base = avg(metric);
    const cur = num(s[metric]);
    return { metric, current: cur, baseline: base, worse: base !== null && cur !== null && cur > base + 1e-9 };
  };
  const higher = (metric: keyof ReviewSummary): BaselineCheck => {
    const base = avg(metric);
    const cur = num(s[metric]);
    return { metric, current: cur, baseline: base, worse: base !== null && cur !== null && cur < base - 1e-9 };
  };
  const checks = same.length ? [lower("hallucinatedRate"), lower("mustNotCiteRate"), lower("droppedRate"), higher("citationRecall"), higher("citationPrecision")] : [];
  const note = !same.length
    ? b.runs.length
      ? `No stored run used ${r.model} at effort ${r.effort} with this prompt (hash ${r.promptHash}); nothing to compare with.`
      : "No baseline run is stored yet; nothing to compare with."
    : `Compared with the mean of ${same.length} stored run(s) of ${r.model} at effort ${r.effort} with this prompt. Advisory only: ${same.length < BASELINE_RUNS_NEEDED ? `${same.length} of the ${BASELINE_RUNS_NEEDED} runs decision D1(a) asks for before the owner sets thresholds exist` : "the owner has not set reviewer thresholds"}.`;
  return { comparable: same.length, runsNeeded: BASELINE_RUNS_NEEDED, advisory: true, checks, note };
}

// ---------------------------------------------------------------- report

const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);
const usd = (x: number | null) => (x === null ? "n/a" : `$${x.toFixed(4)}`);

function summaryLines(s: ReviewSummary): string[] {
  const a = s.abstention;
  return [
    `Cases: ${s.cases} (${s.casesOk} reviewed, ${s.casesNotOk} without a review). Gold labels: ${s.labels}; scored ${s.labelsScored}, not reported by the scanner ${s.labelsNotReported}, left out by the review ${s.labelsMissing}, reviewed without an abstention or a kept citation ${s.labelsNoCitation} (not scored for abstention).`,
    `Citation precision ${pct(s.citationPrecision)}, recall ${pct(s.citationRecall)} (${s.citationsKept} provision(s) kept after verification). Must-not-cite rate ${pct(s.mustNotCiteRate)} (${s.mustNotCiteCount}).`,
    `Hallucinated citations before the drop: ${pct(s.hallucinatedRate)} (${s.hallucinated} of ${s.rawCitations}: ${s.outsideCorpus} outside the corpus, ${s.quoteNotFound} quote not in the chunk). Citations of a chunk not sent for that change: ${s.notSelected}.`,
    `Abstention: precision ${pct(a.precision)}, recall ${pct(a.recall)}, correctness ${pct(a.correctness)} (abstained correctly ${a.tp}, wrongly ${a.fp}; cited where gold abstains ${a.fn}; cited correctly ${a.tn}). Abstention code accepted ${a.codeAccepted}/${a.codeChecked}.`,
    `Dropped claims: ${pct(s.droppedRate)} of ${s.rawClaims} claim(s) in the raw replies${Object.keys(s.droppedByReason).length ? ` (${DROP_REASONS.filter((r) => s.droppedByReason[r]).map((r) => `${r} ${s.droppedByReason[r]}`).join(", ")})` : ""}.`,
    `Unlabelled changes reviewed (not scored): ${s.unlabelledReviewed}, with ${s.unlabelledCitations} provision(s) kept.`,
    `Tokens: ${s.usage.inputTokens} input, ${s.usage.cacheWriteTokens} cache write, ${s.usage.cacheReadTokens} cache read, ${s.usage.outputTokens} output. Estimated cost ${usd(s.costUsd)} (${usd(s.costPerCaseUsd)} per reviewed case, Batches price).`,
  ];
}

export function formatReviewReport(r: ReviewResults, cmp: BaselineComparison | null, opts: { markdown?: boolean } = {}): string {
  const md = !!opts.markdown;
  const h = (t: string) => (md ? `\n## ${t}\n` : `\n${t.toUpperCase()}`);
  const out: string[] = [];
  out.push(md ? "# Reviewer eval (eval:review)" : "Reviewer eval (eval:review)");
  out.push(
    `Run ${r.runId}: ${r.model}, effort ${r.effort}, prompt ${r.promptHash}, cases ${r.casesDigest}${r.batchId ? `, batch ${r.batchId}` : ""}, ${r.generatedAt}.`,
    `Gold labels: ${r.labels.proposed + r.labels.adjudicated} (${r.labels.adjudicated} adjudicated by the owner, ${r.labels.proposed} proposed by agent, pending owner adjudication).`,
    "Advisory only: nothing here fails a build, and none of it says a repository or system is compliant. Costs are estimates at list prices.",
  );
  for (const [name, s] of [["All cases", r.summary.all], ["dev split", r.summary.dev], ["test split (held out)", r.summary.test]] as const) {
    out.push(h(name));
    out.push(...summaryLines(s).map((l) => (md ? `- ${l}` : l)));
  }
  out.push(h("Baseline (advisory, decision D1(a))"));
  if (!cmp) out.push("Not compared (a subset of cases was run).");
  else {
    out.push(cmp.note);
    for (const c of cmp.checks) out.push(`${md ? "- " : "  "}${c.metric}: ${pct(c.current)} vs ${pct(c.baseline)}${c.worse ? " — WORSE than the baseline (advisory)" : ""}`);
  }
  out.push(h("Per case"));
  const rows = r.cases.map((c) => {
    const scored = c.labels.filter(isScored);
    const must = scored.reduce((n, l) => n + l.mustCite, 0);
    const found = scored.reduce((n, l) => n + l.mustCiteFound, 0);
    const kept = scored.reduce((n, l) => n + l.cited.length, 0);
    const precise = scored.reduce((n, l) => n + l.precise, 0);
    const abst = scored.filter((l) => l.abstainCorrect !== null);
    return [c.id, c.split, c.status, `${found}/${must}`, `${precise}/${kept}`, String(scored.reduce((n, l) => n + l.mustNotCited.length, 0)), `${abst.filter((l) => l.abstainCorrect).length}/${abst.length}`, `${c.raw.hallucinated}/${c.raw.citations}`, usd(c.costUsd), c.status === "ok" ? "" : c.reason.slice(0, 80)];
  });
  const head = ["case", "split", "status", "must-cite", "precise", "must-not", "abstain ok", "halluc.", "cost", "note"];
  if (md) {
    out.push(`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((x) => `| ${x.map((v) => v.replace(/\|/g, "\\|")).join(" | ")} |`));
  } else {
    const w = head.map((t, i) => Math.max(t.length, ...rows.map((x) => x[i].length)));
    out.push(head.map((t, i) => t.padEnd(w[i])).join("  "), w.map((n) => "-".repeat(n)).join("  "), ...rows.map((x) => x.map((v, i) => v.padEnd(w[i])).join("  ").trimEnd()));
  }
  return out.join("\n") + "\n";
}

/** Labels counted by status (the reviewer gold's own provenance, or a label's override). */
export function reviewLabelCounts(golds: PrGold[]): { proposed: number; adjudicated: number } {
  const n = { proposed: 0, adjudicated: 0 };
  for (const g of golds) for (const l of g.review?.changes ?? []) n[(l.adjudication ?? g.review!.provenance.labels).status]++;
  return n;
}


