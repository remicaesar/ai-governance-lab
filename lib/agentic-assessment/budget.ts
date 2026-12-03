/**
 * The per-run budget of the agentic assessment (decision D5(a)): a token and
 * cost meter with a hard stop. Pure.
 *
 * The meter prices each reply from the usage the API reports (input, cache
 * writes at 1.25x, cache reads, output) at the standard list prices the
 * reviewer eval keeps (REVIEW_PRICES; the Claude API skill reference's table,
 * not re-checked against the live pricing page). The run asks for no
 * server-side refusal fallback, so every reply comes from the requested
 * model; a reply reporting a model without a price is still priced at the
 * dearest listed model, so the meter never under-counts.
 *
 * The stop is enforced before each request, not after: `plan` bounds the
 * request's worst case (every input token billed as a cache write, the full
 * `max_tokens` of output) and lowers `max_tokens` to fit what is left. When
 * not even MIN_TURN_OUTPUT fits, the run stops without sending. The input
 * bound is the previous reply's exact input count plus that reply's output
 * plus the new text at two characters a token (code and JSON tokenise at
 * three to four; two is the conservative side). So the spend can never pass
 * the limit, provided the API bills what its usage reports.
 */
import { CACHE_WRITE_MULTIPLIER, PRICES_AS_OF, REVIEW_PRICES } from "@/lib/benchmark/review-eval";
import type { Usage } from "./schema";

export { PRICES_AS_OF };

type Price = { input: number; output: number; cacheRead: number };
const DEAREST: Price = Object.values(REVIEW_PRICES).reduce((a, b) => ({ input: Math.max(a.input, b.input), output: Math.max(a.output, b.output), cacheRead: Math.max(a.cacheRead, b.cacheRead) }));

export const priceOf = (model: string): Price => REVIEW_PRICES[model as keyof typeof REVIEW_PRICES] ?? DEAREST;

/** The cost of one reply, in US dollars, at standard (not batch) prices. */
export function replyCostUsd(model: string, u: Usage): number {
  const p = priceOf(model);
  return (u.inputTokens * p.input + u.cacheWriteTokens * p.input * CACHE_WRITE_MULTIPLIER + u.cacheReadTokens * p.cacheRead + u.outputTokens * p.output) / 1_000_000;
}

/** A conservative token count for text not yet seen by the API: two characters a token. */
export const upperTokens = (chars: number) => Math.ceil(chars / 2);

/** Output tokens a normal turn may use. */
export const TURN_OUTPUT_TOKENS = 16_000;
/** Below this, a turn is not worth sending: the run stops. */
export const MIN_TURN_OUTPUT = 2_048;
/** Kept back for the final turn that submits the report. */
export const FINAL_OUTPUT_TOKENS = 12_000;
/** The most tool-result characters one turn may add to the conversation: the final turn's reserve assumes no more. */
export const TURN_RESULT_CHARS = 80_000;

export type TurnPlan = { send: true; maxTokens: number; worstCaseUsd: number } | { send: false; reason: string };

export class BudgetMeter {
  readonly limitUsd: number;
  readonly model: string;
  spentUsd = 0;
  usage: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  /** Input tokens of the last request plus its output: the exact size of the conversation so far, as the API counted it. */
  private knownTokens = 0;
  /** Characters appended since the last reply (tool results, nudges), not yet counted by the API. */
  private pendingChars = 0;

  constructor(limitUsd: number, model: string) {
    if (!(limitUsd > 0)) throw new Error("The budget must be more than $0.");
    this.limitUsd = limitUsd;
    this.model = model;
  }

  get remainingUsd(): number {
    return Math.max(0, this.limitUsd - this.spentUsd);
  }

  /** The first request's size, before any reply: everything is new text. */
  start(chars: number): void {
    this.knownTokens = 0;
    this.pendingChars = chars;
  }

  /** Text appended to the conversation after the last reply. */
  append(chars: number): void {
    this.pendingChars += chars;
  }

  /** The worst-case input tokens of the next request. */
  inputBound(): number {
    return this.knownTokens + upperTokens(this.pendingChars);
  }

  /** The worst-case cost of a request with this input bound and `maxTokens` of output. */
  worstCaseUsd(inputTokens: number, maxTokens: number): number {
    const p = priceOf(this.model);
    return (inputTokens * p.input * CACHE_WRITE_MULTIPLIER + maxTokens * p.output) / 1_000_000;
  }

  /** Whether a normal turn still fits beside the reserve for a final turn. */
  roomForNormalTurn(): boolean {
    const input = this.inputBound();
    const normal = this.worstCaseUsd(input, TURN_OUTPUT_TOKENS);
    // The final turn's input will hold this turn's output and its tool results too: reserve for both.
    const reserve = this.worstCaseUsd(input + TURN_OUTPUT_TOKENS + upperTokens(TURN_RESULT_CHARS), FINAL_OUTPUT_TOKENS);
    return this.spentUsd + normal + reserve <= this.limitUsd;
  }

  /** The next request's `max_tokens`, cut to what the budget allows, or a refusal to send. */
  plan(wanted: number): TurnPlan {
    const input = this.inputBound();
    const inputCost = this.worstCaseUsd(input, 0);
    const left = this.limitUsd - this.spentUsd - inputCost;
    const perOutput = this.worstCaseUsd(0, 1);
    const fits = Math.floor(left / perOutput);
    const maxTokens = Math.min(wanted, fits);
    if (maxTokens < MIN_TURN_OUTPUT)
      return { send: false, reason: `the next request could cost up to $${(inputCost + this.worstCaseUsd(0, MIN_TURN_OUTPUT)).toFixed(4)} and $${this.remainingUsd.toFixed(4)} of the $${this.limitUsd.toFixed(2)} budget is left` };
    return { send: true, maxTokens, worstCaseUsd: inputCost + this.worstCaseUsd(0, maxTokens) };
  }

  /** Counts a request that failed without reporting usage as spent at its worst case: it may have been billed. */
  chargeUnreported(maxTokens: number): number {
    const cost = this.worstCaseUsd(this.inputBound(), maxTokens);
    this.spentUsd += cost;
    return cost;
  }

  /** Records a reply's usage. */
  record(model: string, u: Usage): number {
    const cost = replyCostUsd(model, u);
    this.spentUsd += cost;
    this.usage = { inputTokens: this.usage.inputTokens + u.inputTokens, outputTokens: this.usage.outputTokens + u.outputTokens, cacheReadTokens: this.usage.cacheReadTokens + u.cacheReadTokens, cacheWriteTokens: this.usage.cacheWriteTokens + u.cacheWriteTokens };
    this.knownTokens = u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens + u.outputTokens;
    this.pendingChars = 0;
    return cost;
  }
}
