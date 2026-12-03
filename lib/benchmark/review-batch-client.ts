/**
 * The one network client of the reviewer eval (M9, `npm run eval:review`):
 * the Message Batches API through the official SDK, which bills every token
 * at half the standard price. Imported only by scripts/eval-review.ts; the
 * import-graph test keeps it, and the Anthropic SDK, out of every page,
 * route, action, component and the proxy, so the lab's server never calls
 * Anthropic.
 *
 * The key and the address are passed explicitly, so the SDK never falls back
 * to environment variables (ANTHROPIC_BASE_URL, a stored profile) for either.
 * Nothing is logged.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { BatchRequest } from "./review-eval";

export const ANTHROPIC_API_URL = "https://api.anthropic.com";

export type BatchStatus = { id: string; processingStatus: string; counts: { processing: number; succeeded: number; errored: number; canceled: number; expired: number } };

/** What the eval needs from the Batches API; a test passes its own. */
export type BatchClient = {
  create(requests: BatchRequest[]): Promise<BatchStatus>;
  retrieve(batchId: string): Promise<BatchStatus>;
  /** Every result line of an ended batch, in any order (key them by custom_id). */
  results(batchId: string): AsyncIterable<unknown>;
};

type SdkBatch = { id: string; processing_status: string; request_counts: { processing: number; succeeded: number; errored: number; canceled: number; expired: number } };
const status = (b: SdkBatch): BatchStatus => ({ id: b.id, processingStatus: b.processing_status, counts: { ...b.request_counts } });

export function anthropicBatchClient(apiKey: string): BatchClient {
  const client = new Anthropic({ apiKey, authToken: null, baseURL: ANTHROPIC_API_URL, maxRetries: 2, timeout: 120_000 });
  return {
    // The bodies are the Action's own request bodies (lib/tide/model-review.ts ReviewRequestBody), which the SDK's params type describes.
    create: async (requests) => status(await client.messages.batches.create({ requests: requests as unknown as Anthropic.Messages.BatchCreateParams["requests"] })),
    retrieve: async (id) => status(await client.messages.batches.retrieve(id)),
    results: async function* (id) {
      for await (const line of await client.messages.batches.results(id)) yield line;
    },
  };
}
