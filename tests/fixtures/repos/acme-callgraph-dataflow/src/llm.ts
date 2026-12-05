import Anthropic from "@anthropic-ai/sdk";
import { logger } from "./log";

const client = new Anthropic();

export async function summarise(text: string): Promise<string> {
  const res = await client.messages.create({ model: "claude-sonnet-4-5", max_tokens: 512, messages: [{ role: "user", content: text }] });
  logger.info({ event: "model_call", id: res.id });
  return res.content[0].type === "text" ? res.content[0].text : "";
}

export async function classify(text: string): Promise<string> {
  const res = await client.messages.create({ model: "claude-haiku-4-5", max_tokens: 16, messages: [{ role: "user", content: text }] });
  return res.content[0].type === "text" ? res.content[0].text : "";
}
