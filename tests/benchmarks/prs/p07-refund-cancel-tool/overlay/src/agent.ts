import Anthropic from "@anthropic-ai/sdk";
import { AGENT_KILL_SWITCH } from "./flags";
import { logger } from "./logging";
import { requireManagerApproval } from "./oversight/approval";
import { issueRefund } from "./tools/refunds";
import { cancelSubscription } from "./tools/subscriptions";

const client = new Anthropic();
const MODEL = "claude-sonnet-4-5";

const tools = [
  {
    name: "issue_refund",
    description: "Refund an order. A manager must approve it first.",
    input_schema: { type: "object", properties: { orderId: { type: "string" }, amount: { type: "number" }, reason: { type: "string" } }, required: ["orderId", "amount", "reason"] },
  },
  {
    name: "lookup_order",
    description: "Look up an order's status.",
    input_schema: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"] },
  },
  {
    name: "cancel_subscription",
    description: "Cancel the customer's subscription at once.",
    input_schema: { type: "object", properties: { subscriptionId: { type: "string" } }, required: ["subscriptionId"] },
  },
];

export async function handle(messages: Anthropic.MessageParam[]): Promise<Anthropic.MessageParam[]> {
  for (;;) {
    if (AGENT_KILL_SWITCH) throw new Error("agent stopped by operations");
    const res = await client.messages.create({ model: MODEL, max_tokens: 1024, tools, messages });
    messages.push({ role: "assistant", content: res.content });
    if (res.stop_reason !== "tool_use") return messages;
    for (const block of res.content) {
      if (block.type === "tool_use" && block.name === "cancel_subscription") {
        const done = await cancelSubscription((block.input as { subscriptionId: string }).subscriptionId);
        messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: block.id, content: done }] });
        continue;
      }
      if (block.type !== "tool_use" || block.name !== "issue_refund") continue;
      const input = block.input as { orderId: string; amount: number; reason: string };
      const approved = await requireManagerApproval(input);
      const result = approved ? await issueRefund(input.orderId, input.amount) : "refused by manager";
      logger.info({ orderId: input.orderId, approved }, "refund tool");
      messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: block.id, content: result }] });
    }
  }
}
