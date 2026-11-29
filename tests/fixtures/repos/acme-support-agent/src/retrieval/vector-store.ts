import pgvector from "pgvector/pg";
import { Pool } from "pg";

const pool = new Pool();

export async function searchKnowledgeBase(query: string): Promise<string> {
  await pgvector.registerType(await pool.connect());
  const rows = await pool.query("SELECT body FROM kb_chunks ORDER BY embedding <-> $1 LIMIT 5", [query]);
  return rows.rows.map((r) => r.body).join("\n");
}
