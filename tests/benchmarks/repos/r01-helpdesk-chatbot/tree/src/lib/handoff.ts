import { logger } from "./logging";

/** Moves the conversation to the human help-desk queue. */
export async function escalateToHuman(conversationId: string, reason: string): Promise<void> {
  logger.info({ conversationId, reason }, "handover requested");
  await fetch("https://queue.example.com/handover", { method: "POST", body: JSON.stringify({ conversationId, reason }) });
}
