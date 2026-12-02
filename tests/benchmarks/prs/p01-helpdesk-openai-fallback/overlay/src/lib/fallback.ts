import OpenAI from "openai";
import { SYSTEM_PROMPT } from "./prompt";
import type { Turn } from "./claude";

const FALLBACK_MODEL = "gpt-4o-mini";
const openai = new OpenAI();

/** Used when the primary model is unavailable. */
export async function fallbackReply(history: Turn[]): Promise<string> {
  const res = await openai.chat.completions.create({ model: FALLBACK_MODEL, messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history] });
  return res.choices[0]?.message?.content ?? "";
}
