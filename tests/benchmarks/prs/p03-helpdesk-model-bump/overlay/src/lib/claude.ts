import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompt";
import { logger } from "./logging";

const MODEL = "claude-sonnet-4-5";
const client = new Anthropic();

export type Turn = { role: "user" | "assistant"; content: string };

export async function reply(history: Turn[]): Promise<string> {
  const res = await client.messages.create({ model: MODEL, max_tokens: 800, system: SYSTEM_PROMPT, messages: history });
  logger.info({ stop: res.stop_reason, usage: res.usage }, "reply");
  const block = res.content.find((b) => b.type === "text");
  return block && block.type === "text" ? block.text : "";
}
