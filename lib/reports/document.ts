/**
 * A small document model shared by every report export. Builders produce
 * blocks once; the Markdown and Word renderers turn the same blocks into
 * files, so the two formats cannot drift apart. All text is plain text: user
 * content is never interpreted as markup by either renderer.
 */
import { TEMPLATE } from "./template";

export type Block =
  | { t: "h"; level: 1 | 2 | 3 | 4; text: string }
  | { t: "p"; text: string; style?: "legend" | "note" | "small" }
  /** Label/value pairs; values may be long and multi-line, and are never truncated. */
  /** `code`: labels whose values are untrusted verbatim text, rendered as inert code spans in Markdown. */
  | { t: "kv"; rows: [string, string][]; code?: string[] }
  | { t: "ul"; items: string[] }
  /** `code`: column indexes whose cells are untrusted, verbatim text (e.g. repository snippets); Markdown renders them as inert code spans. */
  | { t: "table"; head: string[]; rows: string[][]; code?: number[] }
  | { t: "pagebreak" };

export type ReportDoc = {
  title: string;
  /** Confidentiality legend printed at the top and in every page header, or null. */
  legend: string | null;
  /**
   * The document-control block (version, status, review and version history),
   * printed right after the title. It is kept apart from the body so the body
   * can be fingerprinted on its own (lib/services/report-issues.ts).
   */
  control?: Block[];
  blocks: Block[];
};

/** The neutral legend for client-matter exports (no firm name or letterhead); defined in ./template. */
export const CONFIDENTIALITY_LEGEND = TEMPLATE.legend;

export const NOT_RECORDED = "not recorded";

export const orNot = (v: string | null | undefined) => (v && v.trim() ? v : NOT_RECORDED);

/** Shifts every heading by `by` levels (capped at 4), for embedding one report body inside another. */
export function shiftHeadings(blocks: Block[], by: number): Block[] {
  return blocks.map((b) => (b.t === "h" ? { ...b, level: Math.min(4, b.level + by) as 1 | 2 | 3 | 4 } : b));
}

/** Every piece of text in a document, in order — used by tests to prove nothing is dropped. */
export function documentText(doc: ReportDoc): string {
  const out: string[] = [doc.title, doc.legend ?? ""];
  for (const b of [...(doc.control ?? []), ...doc.blocks]) {
    if (b.t === "h" || b.t === "p") out.push(b.text);
    else if (b.t === "kv") for (const [k, v] of b.rows) out.push(k, v);
    else if (b.t === "ul") out.push(...b.items);
    else if (b.t === "table") out.push(...b.head, ...b.rows.flat());
  }
  return out.join("\n");
}
