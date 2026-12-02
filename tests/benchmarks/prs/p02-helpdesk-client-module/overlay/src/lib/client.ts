import Anthropic from "@anthropic-ai/sdk";

/** One client for the whole app, so retries and timeouts are configured in one place. */
export const client = new Anthropic({ maxRetries: 2, timeout: 30_000 });
