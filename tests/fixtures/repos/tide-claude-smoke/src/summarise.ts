// Fictional fixture for a TIDE smoke test. Never executed; nothing imports it.
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

export async function summariseNote(note: string) {
  const res = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 256,
    messages: [{ role: "user", content: `Summarise this fictional note:\n\n${note}` }],
  });
  console.info("auditLog summary generated");
  return res;
}
