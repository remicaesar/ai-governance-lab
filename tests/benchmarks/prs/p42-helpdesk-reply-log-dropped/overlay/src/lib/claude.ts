import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompt";

const MODEL = "claude-haiku-4-5";
const client = new Anthropic();

export type Turn = { role: "user" | "assistant"; content: string };

export async function reply(history: Turn[]): Promise<string> {
  const res = await client.messages.create({ model: MODEL, max_tokens: 800, system: SYSTEM_PROMPT, messages: history });
  const block = res.content.find((b) => b.type === "text");
  return block && block.type === "text" ? block.text : "";
}
