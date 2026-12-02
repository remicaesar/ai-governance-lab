import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { deleteNote, readNote, writeNote } from "./vault";

const server = new McpServer({ name: "penrose-notes", version: "0.3.0" });

server.registerTool("read_note", { description: "Read one note, given its path relative to the vault root", inputSchema: { path: z.string() } }, async ({ path }) => ({ content: [{ type: "text", text: await readNote(path) }] }));

server.registerTool("write_note", { description: "Create or overwrite a note", inputSchema: { path: z.string(), text: z.string() } }, async ({ path, text }) => {
  await writeNote(path, text);
  return { content: [{ type: "text", text: `saved ${path}` }] };
});

server.registerTool("delete_note", { description: "Delete a note", inputSchema: { path: z.string() } }, async ({ path }) => {
  await deleteNote(path);
  return { content: [{ type: "text", text: `deleted ${path}` }] };
});

await server.connect(new StdioServerTransport());
