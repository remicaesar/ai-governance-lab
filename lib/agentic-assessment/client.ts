/**
 * The one network call of the agentic assessment (M10, `npm run assess`): one
 * Messages API request per turn through the official SDK. Imported only by
 * scripts/assess.ts; the import-graph test keeps it, and the Anthropic SDK,
 * out of every page, route, action, component and the proxy, so the lab's
 * server never calls Anthropic.
 *
 * The key and the address are passed explicitly, so the SDK never falls back
 * to environment variables (ANTHROPIC_BASE_URL, a stored profile) for either.
 * No server-side refusal fallback is requested: a refusal ends the run, and
 * the budget is bounded by the requested model's price. Nothing is logged.
 *
 * The SDK never retries on its own (maxRetries 0): a request it re-sent would
 * be billed without the budget meter seeing it. A timeout, a connection
 * error, a 408, a 429 or a 5xx is thrown as a retryable AssessTransportError,
 * and the loop decides whether a retry still fits the budget; any other API
 * error is thrown as not retryable.
 */
import Anthropic from "@anthropic-ai/sdk";
import { AssessTransportError, type AssessClient, type ContentBlock } from "./loop";

export const ANTHROPIC_API_URL = "https://api.anthropic.com";
/** How long one turn may take; the SDK does not retry. */
export const TURN_TIMEOUT_MS = 300_000;

/** The client for one request. `fetch` is a test seam; the command never passes it. */
export const makeAssessClient =
  (fetch?: typeof globalThis.fetch): AssessClient =>
  async (body, apiKey) => {
    const client = new Anthropic({ apiKey, authToken: null, baseURL: ANTHROPIC_API_URL, maxRetries: 0, timeout: TURN_TIMEOUT_MS, ...(fetch ? { fetch } : {}) });
    let msg: Anthropic.Message & { _request_id?: string | null };
    try {
      // The body is built by lib/agentic-assessment/loop.ts in the Messages API's own shape (tools with strict schemas, tool results, cache breakpoints).
      msg = await client.messages.create(body as unknown as Anthropic.MessageCreateParamsNonStreaming);
    } catch (e) {
      if (e instanceof Anthropic.APIConnectionError) throw new AssessTransportError(e.message, true);
      if (e instanceof Anthropic.APIError) throw new AssessTransportError(e.message, e.status === 408 || e.status === 429 || (e.status ?? 0) >= 500);
      throw e;
    }
    const u = msg.usage;
    return {
      model: msg.model,
      stopReason: msg.stop_reason ?? "",
      content: msg.content as unknown as ContentBlock[],
      usage: { inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0 },
      requestId: msg._request_id ?? "",
    };
  };

export const anthropicAssessClient: AssessClient = makeAssessClient();
