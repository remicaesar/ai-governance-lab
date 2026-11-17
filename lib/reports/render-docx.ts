/**
 * Word (.docx) rendering of a ReportDoc with the `docx` library — generated
 * locally in this process; nothing is sent to a conversion service. The
 * template identity (font, creator, letterhead lines) comes from ./template;
 * it is deliberately neutral, with the confidentiality legend (when the
 * document has one) in every page header.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ISectionOptions,
} from "docx";
import type { Block, ReportDoc } from "./document";
import { TEMPLATE } from "./template";

const FONT = TEMPLATE.font;
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4] as const;

/** One run per line, joined with line breaks, so multi-line values keep their shape. */
function runs(text: string, opts: { bold?: boolean; italics?: boolean; size?: number } = {}): TextRun[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line, i) => new TextRun({ text: line, break: i > 0 ? 1 : undefined, font: FONT, ...opts }));
}

const thin = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
const borders = { top: thin, bottom: thin, left: thin, right: thin, insideHorizontal: thin, insideVertical: thin };

function table(head: string[], rows: string[][]): Table {
  const header = new TableRow({
    tableHeader: true,
    children: head.map((h) => new TableCell({ shading: { type: ShadingType.CLEAR, fill: "E7E6E6", color: "auto" }, children: [new Paragraph({ children: runs(h, { bold: true, size: 18 }) })] })),
  });
  const body = rows.map((r) => new TableRow({ children: r.map((c) => new TableCell({ children: [new Paragraph({ children: runs(c || "—", { size: 18 }) })] })) }));
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders, rows: [header, ...body] });
}

function block(b: Block): (Paragraph | Table)[] {
  switch (b.t) {
    case "h":
      return [new Paragraph({ heading: HEADINGS[b.level - 1], children: runs(b.text) })];
    case "p":
      if (b.style === "legend") return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: runs(b.text, { bold: true }) })];
      if (b.style === "note") return [new Paragraph({ spacing: { after: 160 }, indent: { left: 360 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: "999999", space: 8 } }, children: runs(b.text, { italics: true }) })];
      if (b.style === "small") return [new Paragraph({ spacing: { after: 120 }, children: runs(b.text, { italics: true, size: 18 }) })];
      return [new Paragraph({ spacing: { after: 120 }, children: runs(b.text) })];
    case "kv":
      return b.rows.map(([k, v]) => new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: `${k}: `, bold: true, font: FONT }), ...runs(v)] }));
    case "ul":
      return b.items.map((i) => new Paragraph({ bullet: { level: 0 }, children: runs(i) }));
    case "table":
      return [table(b.head, b.rows), new Paragraph({ children: [] })];
    case "pagebreak":
      return [new Paragraph({ children: [new PageBreak()] })];
  }
}

export async function renderDocx(doc: ReportDoc): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [];
  if (doc.legend) children.push(...block({ t: "p", text: doc.legend, style: "legend" }));
  for (const l of TEMPLATE.letterhead) children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: runs(l, { bold: true }) }));
  children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: runs(doc.title) }));
  for (const b of [...(doc.control ?? []), ...doc.blocks]) children.push(...block(b));

  const section: ISectionOptions = {
    properties: { page: { margin: { top: 1200, bottom: 1200, left: 1200, right: 1200 } } },
    headers: doc.legend ? { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: runs(doc.legend, { bold: true, size: 16 }) })] }) } : undefined,
    footers: {
      default: new Footer({
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: 16, font: FONT })] })],
      }),
    },
    children,
  };
  const file = new Document({
    creator: TEMPLATE.creator,
    title: doc.title,
    description: doc.legend ?? "Draft report",
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    sections: [section],
  });
  return Packer.toBuffer(file);
}
