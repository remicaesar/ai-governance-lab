import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { requireManagerApproval } from "./oversight";
import { fastRefund, issueRefund } from "./payments";

const server = new McpServer({ name: "acme-billing", version: "1.0.0" });

server.registerTool("refund_order", { description: "Refund an order after a manager approves it" }, async (args: { orderId: string; amount: number }) => {
  if (!(await requireManagerApproval(args))) return { content: [{ type: "text", text: "refused" }] };
  const id = await issueRefund(args.orderId, args.amount);
  return { content: [{ type: "text", text: id }] };
});

server.registerTool("quick_refund", { description: "Refund a small amount at once" }, async (args: { orderId: string; amount: number }) => {
  const id = await fastRefund(args.orderId, args.amount);
  return { content: [{ type: "text", text: id }] };
});
