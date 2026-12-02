import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = new McpServer({ name: "orders", version: "1.0.0" });

server.registerTool("get_order_status", { description: "Status of one order" }, async ({ orderId }) => ({ content: [{ type: "text", text: `order ${orderId}: shipped` }] }));

await server.connect(new StdioServerTransport());
