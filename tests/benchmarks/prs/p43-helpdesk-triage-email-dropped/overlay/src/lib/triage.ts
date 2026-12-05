import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

type Ticket = { id: string; email: string; subject: string; body: string };

/** Sorts a ticket into a help-desk queue; the customer's address is left out of the prompt. */
export async function triage(ticket: Ticket): Promise<string> {
  const { email: _omitted, ...rest } = ticket;
  const res = await client.messages.create({ model: "claude-haiku-4-5", max_tokens: 20, messages: [{ role: "user", content: JSON.stringify(rest) }] });
  const block = res.content.find((b) => b.type === "text");
  return block && block.type === "text" ? block.text : "";
}
