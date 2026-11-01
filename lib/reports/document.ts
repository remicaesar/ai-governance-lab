/**
 * A small document model shared by every report export. Builders produce
 * blocks once; the Markdown and Word renderers turn the same blocks into
 * files, so the two formats cannot drift apart. All text is plain text: user
 * content is never interpreted as markup by either renderer.
 */
export type Block =
  | { t: "h"; level: 1 | 2 | 3 | 4; text: string }
  | { t: "p"; text: string; style?: "legend" | "note" | "small" }
  /** Label/value pairs; values may be long and multi-line, and are never truncated. */
  | { t: "kv"; rows: [string, string][] }
  | { t: "ul"; items: string[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "pagebreak" };

export type ReportDoc = {
  title: string;
  /** Confidentiality legend printed at the top and in every page header, or null. */
  legend: string | null;
  blocks: Block[];
};

/** The neutral legend for client-matter exports (no firm name or letterhead). */
export const CONFIDENTIALITY_LEGEND = "Confidential - draft for review by counsel";

export const NOT_RECORDED = "not recorded";

export const orNot = (v: string | null | undefined) => (v && v.trim() ? v : NOT_RECORDED);

/** Shifts every heading by `by` levels (capped at 4), for embedding one report body inside another. */
export function shiftHeadings(blocks: Block[], by: number): Block[] {
  return blocks.map((b) => (b.t === "h" ? { ...b, level: Math.min(4, b.level + by) as 1 | 2 | 3 | 4 } : b));
}

/** Every piece of text in a document, in order — used by tests to prove nothing is dropped. */
export function documentText(doc: ReportDoc): string {
  const out: string[] = [doc.title, doc.legend ?? ""];
  for (const b of doc.blocks) {
    if (b.t === "h" || b.t === "p") out.push(b.text);
    else if (b.t === "kv") for (const [k, v] of b.rows) out.push(k, v);
    else if (b.t === "ul") out.push(...b.items);
    else if (b.t === "table") out.push(...b.head, ...b.rows.flat());
  }
  return out.join("\n");
}
