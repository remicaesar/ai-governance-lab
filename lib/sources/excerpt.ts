/**
 * Locates the text of one provision ("Art. 113", "Art. 26(1)", "Annex III
 * point 5(b)", "Sec. 2") in a normalised document (one block per line), so
 * that a refresh can hash it and notice when that provision, rather than the
 * page around it, changes.
 *
 * The container (article, annex, section, chapter) is found by its heading
 * line; quoted headings inside amending acts ("‘Article 4") are not
 * containers. The excerpt is then narrowed one component at a time: a
 * paragraph ("1." or "(1)"), a point ("(a)", "(ba)", "(i)") or a numbered
 * annex point ("5."). When a component cannot be located the excerpt stays
 * at the last level that was found and is marked inexact, so a change
 * anywhere in that wider text still counts as a change to the provision.
 * A reference qualified by another instrument ("AI Act Art. 4" on an
 * amending regulation) is not located.
 */
import { splitReference } from "./provisions";

export type Excerpt = {
  text: string;
  /** The part of the reference that was located ("Art. 26" when "(1)" could not be). */
  located: string;
  exact: boolean;
};

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi", "xvii", "xviii", "xix", "xx"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Container = { start: RegExp; end: (RegExp | ((line: string) => boolean))[] };

/**
 * True for the heading of the article that follows article `num` in the
 * document's own sequence: the next numbers (allowing a few repealed ones),
 * or the same number with a later letter ("Article 4a" after "Article 4").
 * Headings of other numbers are articles quoted inside an amendment
 * ("Article 75b" inserted by an amending act), not the end of this one.
 */
function nextArticle(num: string): (line: string) => boolean {
  const own = /^(\d+)([a-z]*)$/.exec(num);
  return (line) => {
    const m = /^(?:Article|Art\.) (\d+)([a-z]*)\.?$/i.exec(line) ?? /^(?:GEÇİCİ |EK )?MADDE (\d+)([a-z]*)\b/i.exec(line);
    if (!m || !own) return Boolean(m);
    const a = Number(own[1]);
    const b = Number(m[1]);
    return (b > a && b <= a + 5) || (b === a && m[2] > own[2]);
  };
}

function containerFor(kind: string, num: string): Container | null {
  const n = esc(num);
  switch (kind) {
    case "Art.":
      return {
        start: new RegExp(`^(?:Article ${n}\\.?|Art\\. ${n}\\.?|MADDE ${n}\\s*[-–—].*|MADDE ${n})$`, "i"),
        end: [nextArticle(num), /^ANNEX\b/, /^Done at /, /^GEÇİCİ MADDE\b/, /^EK-?\s?\d/],
      };
    case "Annex":
      return { start: new RegExp(`^ANNEX ${n}\\.?$`, "i"), end: [/^ANNEX [IVXLC0-9]+\.?$/i] };
    case "Sec.":
      return { start: new RegExp(`^(?:Sec\\.|Section|§) ?${n}(?:\\.|\\b)`, "i"), end: [/^(?:Sec\.|Section|§) ?\d+/i] };
    case "Chapter":
    case "Title":
    case "Part":
    case "Schedule":
      return { start: new RegExp(`^${kind} ${n}\\.?$`, "i"), end: [new RegExp(`^${kind} [IVXLC0-9]+\\.?$`, "i"), /^ANNEX\b/] };
    default:
      return null;
  }
}

type Component = { kind: "number" | "letter"; value: string };

/** Splits "Art. 26(1)(a)" into head "Art.", number "26" and components (1), (a); "Annex III point 5(b)" into point 5, (b). */
function parseRef(provision: string): { kind: string; num: string; parts: Component[] } | null {
  const m = /^(Art\.|Annex|Sec\.|Recital|Chapter|Title|Part|Schedule) ([0-9IVXLC]+[a-z]{0,2}(?:\.[0-9]+)*)(.*)$/.exec(provision.trim());
  if (!m) return null;
  const parts: Component[] = [];
  const rest = m[3];
  const re = /\(([0-9]+[a-z]{0,2}|[a-z]{1,5})\)| point ([0-9]+[a-z]{0,2})/gy;
  let i = 0;
  while (i < rest.length) {
    re.lastIndex = i;
    const t = re.exec(rest);
    if (!t) return { kind: m[1], num: m[2], parts }; // unrecognised tail: locate what we can
    const v = t[1] ?? t[2];
    parts.push({ kind: /^[0-9]/.test(v) ? "number" : "letter", value: v });
    i = re.lastIndex;
  }
  return { kind: m[1], num: m[2], parts };
}

function numberStart(line: string, v: string): "dot" | "paren" | null {
  if (new RegExp(`^${esc(v)}\\.(?:\\s|$)`).test(line)) return "dot";
  if (new RegExp(`^\\(${esc(v)}\\)(?:\\s|$)`).test(line)) return "paren";
  return null;
}

function numberAfter(line: string, style: "dot" | "paren", v: string): boolean {
  const m = style === "dot" ? /^(\d+)([a-z]{0,2})\.(?:\s|$)/.exec(line) : /^\((\d+)([a-z]{0,2})\)(?:\s|$)/.exec(line);
  if (!m) return false;
  const a = /^(\d+)([a-z]*)$/.exec(v)!;
  const na = Number(a[1]);
  const nb = Number(m[1]);
  return nb > na || (nb === na && m[2] > a[2]);
}

function letterOrder(v: string): number {
  const r = ROMAN.indexOf(v);
  return r >= 0 ? r : -1;
}

function letterAfter(line: string, v: string): boolean {
  const m = /^\(([a-z]{1,5})\)(?:\s|$)/.exec(line);
  if (!m || m[1] === v) return false;
  const ra = letterOrder(v);
  const rb = letterOrder(m[1]);
  if (ra >= 0 && rb >= 0 && v.length > 1) return rb > ra; // both clearly Roman ("ii", "iv")
  return m[1] > v;
}

/** Narrows `lines` (excluding the container heading) to one component; null when it is not found. */
function narrow(lines: string[], c: Component): string[] | null {
  if (c.kind === "number") {
    for (let i = 0; i < lines.length; i++) {
      const style = numberStart(lines[i], c.value);
      if (!style) continue;
      let j = i + 1;
      while (j < lines.length && !numberAfter(lines[j], style, c.value)) j++;
      return lines.slice(i, j);
    }
    return null;
  }
  const start = new RegExp(`^\\(${esc(c.value)}\\)(?:\\s|$)`);
  for (let i = 0; i < lines.length; i++) {
    if (!start.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !letterAfter(lines[j], c.value)) j++;
    return lines.slice(i, j);
  }
  return null;
}

function describe(kind: string, num: string, parts: Component[]): string {
  let out = `${kind} ${num}`;
  parts.forEach((p, k) => {
    out += kind === "Annex" && k === 0 && p.kind === "number" ? ` point ${p.value}` : `(${p.value})`;
  });
  return out;
}

/** The excerpt of `provision` in `text`, or null when its container is not in the document. */
export function extractProvision(text: string, provision: string): Excerpt | null {
  const { instrument, provision: bare } = splitReference(provision);
  if (instrument) return null;
  const ref = parseRef(bare);
  if (!ref) return null;
  const container = containerFor(ref.kind, ref.num);
  if (!container) return null;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => container.start.test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !container.end.some((e) => (typeof e === "function" ? e(lines[end]) : e.test(lines[end])))) end++;
  let body = lines.slice(start + 1, end);
  let excerpt = lines.slice(start, end);
  const found: Component[] = [];
  for (const part of ref.parts) {
    const next = narrow(body, part);
    if (!next) break;
    found.push(part);
    excerpt = next;
    body = next;
  }
  return { text: excerpt.join("\n"), located: describe(ref.kind, ref.num, found), exact: found.length === ref.parts.length };
}
