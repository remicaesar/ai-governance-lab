/**
 * The one place the project calls Claude (M11.5). Imported only by
 * scripts/assist.ts; the import-graph test keeps it, and the Anthropic SDK,
 * out of every page, route, action and component.
 *
 * It sends the request body it is given, unchanged, through the official SDK
 * (non-streaming Messages API; the body is built and printed by
 * lib/services/model-assist.ts), with the key passed explicitly so the SDK
 * never falls back to environment variables or a stored profile.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { AssistRequestBody } from "@/lib/services/model-assist";

export type ModelReply = { model: string; stopReason: string; text: string; requestId: string };
export type ModelClient = (body: AssistRequestBody, apiKey: string) => Promise<ModelReply>;

export const anthropicClient: ModelClient = async (body, apiKey) => {
  const client = new Anthropic({ apiKey, authToken: null, maxRetries: 2, timeout: 5 * 60 * 1000 });
  const msg = await client.messages.create(body);
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return { model: msg.model, stopReason: msg.stop_reason ?? "", text, requestId: msg._request_id ?? "" };
};
