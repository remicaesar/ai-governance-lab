import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { requireManagerApproval } from "./oversight";
import { checkWithSupervisor } from "./policy";
import { refundPayment } from "./payments";
import { sendText } from "./messaging";

const server = new McpServer({ name: "acme-collections", version: "1.0.0" });

server.registerTool("refund_order", { description: "Refund an order once the duty supervisor agrees" }, async (args: { orderId: string; amount: number }) => {
  if (!(await checkWithSupervisor(args.orderId, args.amount))) return { content: [{ type: "text", text: "refused" }] };
  const id = await refundPayment(args.orderId, args.amount);
  return { content: [{ type: "text", text: id }] };
});

server.registerTool("text_customer", { description: "Text the customer once a manager approves" }, async (args: { orderId: string; amount: number; phone: string; body: string }) => {
  if (!(await requireManagerApproval(args))) return { content: [{ type: "text", text: "refused" }] };
  await sendText(args.phone, args.body);
  return { content: [{ type: "text", text: "sent" }] };
});
