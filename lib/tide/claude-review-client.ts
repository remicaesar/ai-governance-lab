/**
 * The one network call of TIDE 5's Claude review (docs/TIDE.md): one
 * Messages API request through the official SDK, made by the checker inside
 * the GitHub Action with the repository's own ANTHROPIC_API_KEY secret.
 * Imported only by scripts/tide-check.ts; the import-graph test keeps it, and
 * the Anthropic SDK, out of every page, route, action, component and the
 * proxy, so the lab's server never calls Anthropic.
 *
 * The key and the address are passed explicitly, so the SDK never falls back
 * to environment variables (ANTHROPIC_BASE_URL, a stored profile) for either.
 * One retry, a timeout, and the server-side refusal fallback; nothing logged.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { ReviewClient } from "./model-review";

export const ANTHROPIC_API_URL = "https://api.anthropic.com";

export const anthropicReviewClient: ReviewClient = async (body, apiKey, timeoutMs) => {
  const client = new Anthropic({ apiKey, authToken: null, baseURL: ANTHROPIC_API_URL, maxRetries: 1, timeout: timeoutMs });
  const msg = await client.beta.messages.create({ ...body, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return { model: msg.model, stopReason: msg.stop_reason ?? "", text, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens };
};
