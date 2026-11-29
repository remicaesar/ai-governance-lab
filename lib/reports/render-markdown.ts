import type { Block, ReportDoc } from "./document";
import { TEMPLATE } from "./template";

const nl = (s: string) => s.replace(/\r\n?/g, "\n");

/** Table cells: escape pipes and keep line breaks inside the cell. Nothing is shortened. */
const cell = (s: string) => nl(s).replace(/\|/g, "\\|").replace(/\n/g, "<br>") || "—";

/**
 * A cell holding untrusted verbatim text (repository paths and snippets): an
 * inline code span, so no link, image, HTML or emphasis in it is rendered.
 * The fence is one backtick longer than the longest backtick run inside.
 */
export const codeCell = (s: string) => {
  const flat = nl(s).replace(/\n/g, " · ");
  if (!flat.trim()) return "—";
  const fence = "`".repeat(Math.max(0, ...(flat.match(/`+/g) ?? []).map((m) => m.length)) + 1);
  const pad = fence.length > 1 || flat.startsWith("`") || flat.endsWith("`") ? " " : "";
  return `${fence}${pad}${flat.replace(/\|/g, "\\|")}${pad}${fence}`;
};

function block(b: Block): string[] {
  switch (b.t) {
    case "h":
      return [`${"#".repeat(b.level)} ${nl(b.text).replace(/\n/g, " ")}`, ""];
    case "p":
      if (b.style === "legend") return [`> **${nl(b.text)}**`, ""];
      if (b.style === "note") return [...nl(b.text).split("\n").map((l) => `> ${l}`), ""];
      if (b.style === "small") return [`_${nl(b.text)}_`, ""];
      return [nl(b.text), ""];
    case "kv":
      return b.rows.flatMap(([k, v]) => {
        if (b.code?.includes(k)) return [`**${k}:** ${codeCell(v)}`, ""];
        const value = nl(v);
        return value.includes("\n") ? [`**${k}:**`, "", value, ""] : [`**${k}:** ${value}`, ""];
      });
    case "ul":
      return [...b.items.map((i) => `- ${nl(i).replace(/\n/g, "\n  ")}`), ""];
    case "table":
      return [`| ${b.head.map(cell).join(" | ")} |`, `|${b.head.map(() => "---").join("|")}|`, ...b.rows.map((r) => `| ${r.map((v, i) => (b.code?.includes(i) ? codeCell(v) : cell(v))).join(" | ")} |`), ""];
    case "pagebreak":
      return ["---", ""];
  }
}

export function renderMarkdown(doc: ReportDoc): string {
  const lines: string[] = [];
  if (doc.legend) lines.push(`> **${doc.legend}**`, "");
  for (const l of TEMPLATE.letterhead) lines.push(`**${l}**`, "");
  lines.push(`# ${doc.title}`, "");
  for (const b of [...(doc.control ?? []), ...doc.blocks]) lines.push(...block(b));
  if (doc.legend) lines.push("---", `_${doc.legend}_`, "");
  return lines.join("\n");
}
