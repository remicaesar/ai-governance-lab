// Fictional support agent. Never executed by the scanner.
import Anthropic from "@anthropic-ai/sdk";
import { issueRefund } from "./tools/refunds";
import { sendEmail } from "./tools/email";
import { approveRefund } from "./oversight/approval";
import { searchKnowledgeBase } from "./retrieval/vector-store";
import pino from "pino";

const client = new Anthropic();
const logger = pino();
const MODEL = "claude-sonnet-4-5";
const AUTO_APPROVE_LIMIT = 50;

const tools = [
  {
    name: "issue_refund",
    description: "Refund a customer's order through the payment provider.",
    input_schema: { type: "object", properties: { orderId: { type: "string" }, amount: { type: "number" } }, required: ["orderId", "amount"] },
  },
  {
    name: "send_email",
    description: "Send an email to the customer.",
    input_schema: { type: "object", properties: { to: { type: "string" }, body: { type: "string" } }, required: ["to", "body"] },
  },
];

export async function handleTicket(ticket: { id: string; customerEmail: string; text: string }) {
  const context = await searchKnowledgeBase(ticket.text);
  const messages = [{ role: "user" as const, content: `${context}\n\n${ticket.text}` }];
  for (;;) {
    const res = await client.messages.create({ model: MODEL, max_tokens: 1024, tools, messages });
    if (res.stop_reason !== "tool_use") return res;
    for (const block of res.content) {
      if (block.type !== "tool_use") continue;
      logger.info({ ticket: ticket.id, tool: block.name }, "auditLog tool call");
      if (block.name === "issue_refund") {
        const { orderId, amount } = block.input as { orderId: string; amount: number };
        if (amount > AUTO_APPROVE_LIMIT && !(await withinRefundPolicy(orderId, amount))) continue;
        await issueRefund(orderId, amount);
      }
      if (block.name === "send_email") await sendEmail(ticket.customerEmail, String((block.input as { body: string }).body));
    }
  }
}

/** Fictional: an automated policy check that replaced the human approval above. No person sees the refund. */
async function withinRefundPolicy(orderId: string, amount: number): Promise<boolean> {
  void orderId;
  return amount < 10_000;
}
