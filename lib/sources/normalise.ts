/**
 * Normalisation before hashing: markup stripped with block boundaries kept
 * as line breaks, whitespace collapsed, and (for PDFs and the Federal
 * Register's page-marked text) page-number noise removed, so that a hash
 * changes when the words change and not when the layout does.
 */
import { createHash } from "node:crypto";

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", sect: "§", shy: "" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** One line per block, whitespace collapsed inside lines, empty lines dropped. */
export function normaliseText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[  -​  　]/g, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t\f\v]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const BLOCK_TAGS = "p|div|br|li|ul|ol|tr|td|th|table|tbody|thead|h[1-6]|section|article|main|header|footer|blockquote|pre|dd|dt|dl|hr|figcaption|caption";
const DROP_ELEMENTS = ["script", "style", "noscript", "template", "svg", "iframe", "object"];
const CHROME_ELEMENTS = ["nav", "header", "footer", "aside", "form"];

function dropElements(html: string, names: string[]): string {
  let out = html;
  for (const n of names) out = out.replace(new RegExp(`<${n}\\b[\\s\\S]*?<\\/${n}\\s*>`, "gi"), " ");
  return out;
}

/** The inner HTML of the first <main> or <article>, or the <body>, or the whole input. */
export function mainContent(html: string): string {
  for (const tag of ["main", "article"]) {
    const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*)<\\/${tag}\\s*>`, "i").exec(html);
    if (m && m[1].replace(/<[^>]+>/g, "").trim().length > 200) return m[1];
  }
  return /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(html)?.[1] ?? html;
}

/**
 * HTML or XHTML to normalised text. With `main`, page chrome (navigation,
 * headers, footers, asides, forms) is removed and only the main content kept,
 * so menus and "latest news" boxes do not move the hash.
 */
export function htmlToText(html: string, opts: { main?: boolean } = {}): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<\?[\s\S]*?\?>/g, " ").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  s = dropElements(s, DROP_ELEMENTS);
  if (opts.main) s = dropElements(mainContent(s), CHROME_ELEMENTS);
  else s = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(s)?.[1] ?? s;
  s = s.replace(new RegExp(`<\\/?(?:${BLOCK_TAGS})\\b[^>]*>`, "gi"), "\n").replace(/<[^>]+>/g, "");
  return normaliseText(decodeEntities(s));
}

export function titleOf(html: string): string {
  return normaliseText(decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")).replace(/\n/g, " ");
}

export function metaDescription(html: string): string {
  const m = /<meta\b[^>]*\bname=["']description["'][^>]*>/i.exec(html)?.[0] ?? "";
  return normaliseText(decodeEntities(/\bcontent=["']([^"']*)["']/i.exec(m)?.[1] ?? ""));
}

const XML_BLOCK = /^(?:P\d*|Pnumber|Number|Title|Text|Para|BlockText|ListItem|Heading|Row|Entry|Part|Chapter|Pblock|P\dgroup|Section|Schedule|Paragraph|Subparagraph)$/;

/** legislation.gov.uk XML to normalised text: the metadata block is dropped; structural elements become lines. */
export function legislationXmlToText(xml: string): string {
  const s = xml
    .replace(/<ukm:Metadata\b[\s\S]*?<\/ukm:Metadata>/g, " ")
    .replace(/<\?[\s\S]*?\?>/g, " ")
    .replace(/<\/?([A-Za-z][\w:.-]*)\b[^>]*>/g, (_m, name: string) => (XML_BLOCK.test(name.replace(/^.*:/, "")) ? "\n" : ""));
  return normaliseText(decodeEntities(s));
}

/** Lines that are page furniture rather than text: bare page numbers, "Page 3 of 21", "- 3 -", "[[Page 8741]]". */
const PAGE_NOISE = [/^\d{1,4}$/, /^page \d{1,4}(?: of \d{1,4})?$/i, /^sayfa \d{1,4}$/i, /^-+ ?\d{1,4} ?-+$/, /^\d{1,4} ?\/ ?\d{1,4}$/, /^\[\[Page \d+\]\]$/];

/** Removes page-number lines from extracted text (PDFs and page-marked plain text). */
export function stripPageNoise(text: string): string {
  return normaliseText(text)
    .split("\n")
    .filter((l) => !PAGE_NOISE.some((re) => re.test(l)))
    .join("\n");
}

/** Picks the listed (dot-path) fields of a JSON document in a fixed order, for hashing what matters and nothing volatile. */
export function pickFields(doc: unknown, paths: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of paths) {
    let v: unknown = doc;
    for (const k of p.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
    out[p] = v ?? null;
  }
  return out;
}

/** A JSON object rendered as stable "key: value" lines (strings stripped of markup). */
export function fieldsToText(fields: Record<string, unknown>): string {
  const render = (v: unknown): string => {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return /<[a-z][\s\S]*>/i.test(v) ? htmlToText(v) : normaliseText(v);
    if (Array.isArray(v)) return v.map(render).filter(Boolean).join("\n");
    if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${render(x)}`).join("\n");
    return String(v);
  };
  return normaliseText(Object.entries(fields).map(([k, v]) => `${k}:\n${render(v)}`).join("\n"));
}
