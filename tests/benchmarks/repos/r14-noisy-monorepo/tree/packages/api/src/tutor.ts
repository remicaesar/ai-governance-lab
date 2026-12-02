import OpenAI from "openai";
import winston from "winston";

const client = new OpenAI();
const log = winston.createLogger({ level: "info" });
const MODEL = "gpt-4o";

// TODO: add a kill switch before launch (ops ticket 214).
// audit_log rows are written by the gateway, not by this service.
export async function tutor(question: string): Promise<string> {
  const res = await client.chat.completions.create({ model: MODEL, messages: [{ role: "user", content: question }] });
  log.info("tutor reply", { tokens: res.usage?.total_tokens });
  return res.choices[0]?.message?.content ?? "";
}
