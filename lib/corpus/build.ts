/**
 * Builds a provision-level corpus file (docs/CORPUS.md) from the cached
 * normalised text of an open-licence record: pure, deterministic, no I/O.
 * scripts/build-corpus.ts reads the cache and writes the result.
 *
 * The text is the source refresh's normalised form (lib/sources/normalise.ts):
 * one block per line. In a consolidated text from the Publications Office,
 * "▼B" and "▼M1" lines say which act the following text comes from (the
 * original act, the first amending act, ...), "▼C1" that a corrigendum
 * corrected it, "▼M1 —————" marks text an amending act deleted, and the
 * "Amended by" and "Corrected by" tables at the top pair each "►M1" with the
 * amending act and each "►C1" with the corrigendum. A "►C1" line elsewhere
 * opens an inline passage that runs to the "◄" closing it. Markers are
 * removed from chunk text and kept as metadata.
 *
 * Units, as the Library verifies them (report §5.2): an article's numbered
 * paragraphs and, one level down, their lettered points; an article without
 * numbered paragraphs is cut into its points, lettered ("(a)") or numbered
 * ("(1)", as a definitions article is); an annex's numbered points and their
 * lettered points, and an annex divided into Parts ("Part I …", the CRA's
 * Annex I) into its Parts, their "(1)" points and those points' lettered
 * points; the words before the first paragraph or point. A point keeps its nested sub-points ("(i)", "(ii)"); a subparagraph
 * after a paragraph's last point stays in the paragraph only. A letter is a
 * point only when it continues the sequence ("(i)" after "(h)" is point (i);
 * after "(a)" it is a nested Roman numeral). Text is never reworded: a chunk
 * is a run of the document's own lines.
 */
import { extractProvision } from "@/lib/sources/excerpt";
import { sha256 } from "@/lib/sources/normalise";
import { CORPUS_FORMAT, corpusFileSchema, type CorpusChunk, type CorpusFile, type CorpusManifestEntry } from "./schema";

export type CorpusReading = { sourceId: string; endpoint: string; checkedAt: string; documentHash: string };
export type CorpusTextInput = {
  /** The cached normalised text. */
  text: string;
  /** The recorded reading whose document hash the text must have. */
  reading: CorpusReading;
  /** The Library record the text belongs to (its fetch recipe gives the CELEX number and the licence class). */
  textRecord: { id: string; fetch?: { recipe?: string; target?: string; licence?: string } };
};

/** A content row: its text, the block marker in force, and the marker of an inline "►C1 … ◄" passage in it, if any. */
type Row = { text: string; marker: string; inline?: string };
export type SegmentedDocument = {
  rows: Row[];
  /** Deletion markers: the content row each one stands before, and its marker. */
  deletions: { before: number; marker: string }[];
  /** "M1" → "Regulation (EU) 2026/1744", from the "Amended by" table. */
  amendingActs: Record<string, string>;
  /** "C1" → "Corrigendum, OJ L 127, 23.5.2018, p. 2", from the "Corrected by" table. */
  corrigenda: Record<string, string>;
};

const MARKER = /^([▼►])\s*(B|M\d+|C\d+)\s*(—+)?\s*$/;
const ACT = /^(REGULATION|DIRECTIVE|DECISION)\s+\((EU|EC|EEC)\)\s+(?:No\s+)?(\d{2,4}\/\d{1,4})\b/;
const CORRIGENDUM = /^(Corrigendum, OJ [^()]*?)\s*(?:\(.*\))?$/;
/** The end of an inline passage, with the space before it ("Article 63. ◄ In" reads "Article 63. In"). */
const INLINE_END = /\s*◄/g;

/** Splits the text into content rows, each with the consolidation marker in force, and collects deletions, amending acts and corrigenda. */
export function segmentDocument(text: string): SegmentedDocument {
  const lines = text.split("\n");
  const rows: Row[] = [];
  const deletions: SegmentedDocument["deletions"] = [];
  const amendingActs: Record<string, string> = {};
  const corrigenda: Record<string, string> = {};
  let state = "B";
  let inline: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const m = MARKER.exec(lines[i]);
    if (!m) {
      const closes = lines[i].includes("◄");
      rows.push(inline ? { text: lines[i].replace(INLINE_END, ""), marker: state, inline } : { text: lines[i], marker: state });
      if (closes) inline = null;
      continue;
    }
    const [, arrow, marker, dash] = m;
    if (arrow === "►") {
      if (marker === "B") continue;
      const next = lines[i + 1] ?? "";
      const act = marker.startsWith("M") ? ACT.exec(next) : null;
      const corr = marker.startsWith("C") ? CORRIGENDUM.exec(next) : null;
      // A table entry pairs the marker with the act on the next line; any other "►" opens an inline passage closed by "◄".
      if (act) amendingActs[marker] = `${act[1][0]}${act[1].slice(1).toLowerCase()} (${act[2]}) ${act[3]}`;
      else if (corr) corrigenda[marker] = corr[1];
      else inline = marker;
      continue;
    }
    if (dash) deletions.push({ before: rows.length, marker });
    else state = marker;
  }
  return { rows, deletions, amendingActs, corrigenda };
}

// ------------------------------------------------------------------ structure

const ARTICLE_HEAD = /^Article (\d+[a-z]{0,2})$/;
const ANNEX_HEAD = /^ANNEX ([IVXLC]+)$/;
const ARTICLE_END = /^(?:Article \d+[a-z]{0,2}|(?:SECTION|Section) \d+|CHAPTER [IVXLC]+|ANNEX [IVXLC]+|Done at .*)$/;
const CHAPTER = /^CHAPTER [IVXLC]+$/;
/** "SECTION 2" (the AI Act) or "Section 2" (the GDPR, the CRA). */
const SECTION = /^(?:SECTION|Section) \d+$/;
const NUMBER_LABEL = /^(\d+[a-z]{0,2})\.(?:\s|$)/;
/** A point numbered in brackets: a definition ("(1) ‘personal data’ means …") or a point of an annex Part. */
const PAREN_NUMBER_LABEL = /^\((\d+[a-z]{0,2})\)(?:\s|$)/;
const LETTER_LABEL = /^\(([a-z]{1,4})\)(?:\s|$)/;
/** A Part of an annex, with its title on the same line: "Part II Vulnerability handling requirements". */
const ANNEX_PART = /^Part ([IVXLC]+)(?:\s.*)?$/;

type Span = { start: number; end: number };
type Unit = Span & { reference: string; parent: string | null; level: CorpusChunk["level"] };

function numberValue(label: string): [number, string] {
  const m = /^(\d+)([a-z]*)$/.exec(label)!;
  return [Number(m[1]), m[2]];
}

/** True when paragraph or point number `next` can follow `prev` ("2" after "1", "1a" after "1", "6" after "4" when 5 was deleted). */
function followsNumber(prev: string | null, next: string): boolean {
  const [b, bs] = numberValue(next);
  if (prev === null) return b === 1 && bs === "";
  const [a, as] = numberValue(prev);
  return (b > a && b <= a + 5 && bs === "") || (b === a && bs > as);
}

const nextChar = (c: string) => String.fromCharCode(c.charCodeAt(0) + 1);

/** True when letter `next` continues a list of points whose last point is `prev` ("b" after "a", "ba" after "b", "c" after "bb"). */
function followsLetter(prev: string | null, next: string): boolean {
  if (prev === null) return next === "a";
  if (prev.length === 1) return next === nextChar(prev) || next === `${prev}a`;
  if (prev.length === 2) return next === `${prev[0]}${nextChar(prev[1])}` || next === nextChar(prev[0]);
  return false;
}

/** The labelled siblings in rows[start, end): their row indices and labels, following the sequence rule. */
function siblings(rows: Row[], start: number, end: number, kind: "number" | "paren-number" | "letter"): { at: number; label: string }[] {
  const out: { at: number; label: string }[] = [];
  const re = kind === "number" ? NUMBER_LABEL : kind === "paren-number" ? PAREN_NUMBER_LABEL : LETTER_LABEL;
  const follows = kind === "letter" ? followsLetter : followsNumber;
  for (let i = start; i < end; i++) {
    const m = re.exec(rows[i].text);
    if (m && follows(out.at(-1)?.label ?? null, m[1])) out.push({ at: i, label: m[1] });
  }
  return out;
}

/** End of a list's last point: its label, its text and any nested labelled items; a plain line after them is the enclosing unit's subparagraph. */
function lastPointEnd(rows: Row[], at: number, end: number): number {
  const inline = (i: number) => rows[i].text.replace(LETTER_LABEL, "").trim().length > 0;
  let j = inline(at) ? at + 1 : at + 2;
  while (j < end && LETTER_LABEL.test(rows[j].text)) j = inline(j) ? j + 1 : j + 2;
  return Math.min(j, end);
}

function points(rows: Row[], span: Span, parent: string, refFor: (label: string) => string): Unit[] {
  const list = siblings(rows, span.start, span.end, "letter");
  return list.map((p, k) => ({
    start: p.at,
    end: k + 1 < list.length ? list[k + 1].at : lastPointEnd(rows, p.at, span.end),
    reference: refFor(p.label),
    parent,
    level: "point" as const,
  }));
}

/** Points numbered "(1)", "(2)" in a span, each with its own lettered points. */
function parenNumberedPoints(rows: Row[], span: Span, parent: string, level: "point" | "annex-point"): Unit[] {
  const list = siblings(rows, span.start, span.end, "paren-number");
  return list.flatMap((p, k) => {
    const unit: Unit = { start: p.at, end: k + 1 < list.length ? list[k + 1].at : span.end, reference: `${parent}(${p.label})`, parent, level };
    return [unit, ...points(rows, { start: p.at + 1, end: unit.end }, unit.reference, (l) => `${unit.reference}(${l})`)];
  });
}

/** The Parts of an annex ("Part I …", "Part II …"): each Part, then its "(1)" points (CRA Annex I). */
function annexParts(rows: Row[], body: Span, top: string): Unit[] | null {
  const parts: { at: number; label: string }[] = [];
  for (let i = body.start; i < body.end; i++) {
    const m = ANNEX_PART.exec(rows[i].text);
    if (m) parts.push({ at: i, label: m[1] });
  }
  if (!parts.length) return null;
  const units: Unit[] = [];
  if (parts[0].at > body.start) units.push({ start: body.start, end: parts[0].at, reference: top, parent: null, level: "introductory-words" });
  parts.forEach((p, k) => {
    const reference = `${top} Part ${p.label}`;
    const span = { start: p.at, end: k + 1 < parts.length ? parts[k + 1].at : body.end };
    units.push({ ...span, reference, parent: null, level: "annex-part" });
    units.push(...parenNumberedPoints(rows, { start: p.at + 1, end: span.end }, reference, "annex-point"));
  });
  return units;
}

/** Units of one article or annex body (rows after its heading and title). */
function unitsOf(rows: Row[], body: Span, top: string, kind: "article" | "annex"): Unit[] {
  const units: Unit[] = [];
  if (kind === "annex") {
    const parts = annexParts(rows, body, top);
    if (parts) return parts;
  }
  const numbered = siblings(rows, body.start, body.end, "number");
  const firstLabelled = numbered.length ? numbered[0].at : body.end;
  const intro: Span = { start: body.start, end: firstLabelled };
  if (!numbered.length) {
    // No numbered paragraphs: the words before the first point, then the points, numbered ("Art. 4(1)", a definitions article) or lettered ("Art. 16(a)").
    const parenNumbered = kind === "article" ? siblings(rows, body.start, body.end, "paren-number") : [];
    if (parenNumbered.length) {
      if (parenNumbered[0].at > body.start) units.push({ start: body.start, end: parenNumbered[0].at, reference: top, parent: null, level: "introductory-words" });
      return [...units, ...parenNumberedPoints(rows, body, top, "point")];
    }
    const pts = points(rows, body, top, (l) => `${top}(${l})`);
    const introEnd = pts.length ? pts[0].start : body.end;
    if (introEnd > body.start) units.push({ start: body.start, end: introEnd, reference: top, parent: null, level: "introductory-words" });
    return [...units, ...pts];
  }
  if (intro.end > intro.start) units.push({ ...intro, reference: top, parent: null, level: "introductory-words" });
  numbered.forEach((n, k) => {
    const span = { start: n.at, end: k + 1 < numbered.length ? numbered[k + 1].at : body.end };
    const reference = kind === "article" ? `${top}(${n.label})` : `${top} point ${n.label}`;
    units.push({ ...span, reference, parent: null, level: kind === "article" ? "paragraph" : "annex-point" });
    units.push(...points(rows, { start: n.at + 1, end: span.end }, reference, (l) => `${reference}(${l})`));
  });
  return units;
}

function deletedReferences(doc: SegmentedDocument, body: Span, top: string, kind: "article" | "annex"): { reference: string; marker: string }[] {
  const numbered = siblings(doc.rows, body.start, body.end, "number");
  const out: { reference: string; marker: string }[] = [];
  for (const d of doc.deletions) {
    if (d.before <= body.start || d.before > body.end) continue;
    const k = numbered.findIndex((n) => n.at === d.before);
    if (k <= 0) continue;
    const [a] = numberValue(numbered[k - 1].label);
    const [b] = numberValue(numbered[k].label);
    for (let x = a + 1; x < b; x++) out.push({ reference: kind === "article" ? `${top}(${x})` : `${top} point ${x}`, marker: d.marker });
  }
  return out;
}

function headingPath(rows: Row[], start: number, kind: "article" | "annex", partAt: number | null = null): string[] {
  const own = `${rows[start].text} — ${rows[start + 1]?.text ?? ""}`.trim();
  if (kind === "annex") return partAt === null ? [own] : [own, rows[partAt].text];
  let chapter = -1;
  let section = -1;
  for (let i = start - 1; i >= 0 && chapter < 0; i--) {
    if (section < 0 && SECTION.test(rows[i].text)) section = i;
    if (CHAPTER.test(rows[i].text)) chapter = i;
  }
  const out: string[] = [];
  if (chapter >= 0) out.push(`${rows[chapter].text} — ${rows[chapter + 1].text}`);
  if (section > chapter && section >= 0) out.push(`${rows[section].text} — ${rows[section + 1].text}`);
  out.push(own);
  return out;
}

function findContainer(rows: Row[], top: string): { kind: "article" | "annex"; start: number; end: number } {
  const art = /^Art\. (\d+[a-z]{0,2})$/.exec(top);
  const annex = /^Annex ([IVXLC]+)$/.exec(top);
  const head = art ? `Article ${art[1]}` : annex ? `ANNEX ${annex[1]}` : null;
  const start = head ? rows.findIndex((r) => r.text === head) : -1;
  if (start < 0) throw new Error(`${top} is not in the text (no "${head ?? top}" heading line).`);
  const endRe = art ? ARTICLE_END : ANNEX_HEAD;
  let end = start + 1;
  while (end < rows.length && !endRe.test(rows[end].text)) end++;
  if (art && !ARTICLE_HEAD.test(rows[start].text)) throw new Error(`${top}: unexpected heading line.`);
  return { kind: art ? "article" : "annex", start, end };
}

// ------------------------------------------------------------------ the file

/** The original text first, then amending acts, then corrigenda, each in number order. */
const MARKER_ORDER = (m: string) => (m === "B" ? 0 : (m[0] === "C" ? 1000 : 0) + Number(m.slice(1)));

function attribution(input: CorpusTextInput): string {
  const fetch = input.textRecord.fetch;
  if (fetch?.recipe !== "celex" || !fetch.target) throw new Error(`${input.textRecord.id}: no attribution rule for a ${fetch?.recipe ?? "missing"} recipe (corpus v1 takes EU texts by CELEX number only).`);
  return [
    `Source: EUR-Lex / Publications Office of the European Union, CELEX ${fetch.target} (https://publications.europa.eu/resource/celex/${fetch.target}). © European Union.`,
    "Reused under Commission Decision 2011/833/EU on the reuse of Commission documents; the text is reproduced verbatim from the normalised official copy.",
    /^0/.test(fetch.target) ? "A consolidated text is a documentation tool without legal effect: cite the Official Journal texts." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Cuts the corpus for one manifest entry from its cached text. Throws when the text is not the reading's, is not open-licence, or lacks a provision. */
/** Whether every non-empty line of `text` is in `excerpt`, so an unchanged excerpt hash means an unchanged chunk. */
const excerptCovers = (excerpt: string, text: string) => text.split("\n").every((l) => !l.trim() || excerpt.includes(l.trim()));

export function buildCorpus(entry: CorpusManifestEntry, input: CorpusTextInput): CorpusFile {
  if (input.textRecord.id !== entry.textFrom || input.reading.sourceId !== entry.textFrom) throw new Error(`The text and reading must be those of ${entry.textFrom}.`);
  if (input.textRecord.fetch?.licence !== "open") throw new Error(`${entry.textFrom} is not an open-licence record: the corpus holds text only from open-licence records.`);
  const documentHash = sha256(input.text);
  if (documentHash !== input.reading.documentHash) throw new Error(`The cached text's hash ${documentHash} is not the reading's document hash ${input.reading.documentHash}.`);

  const doc = segmentDocument(input.text);
  const placed: { chunk: CorpusChunk; at: number; order: number }[] = [];
  const deletions: CorpusFile["deletions"] = [];
  let order = 0;
  for (const { provision, priority } of entry.provisions) {
    const c = findContainer(doc.rows, provision);
    const body = { start: c.start + 2, end: c.end };
    const units = unitsOf(doc.rows, body, provision, c.kind);
    if (!units.length) throw new Error(`${provision}: no paragraph or point found.`);
    for (const u of units) {
      // An annex Part's units carry the Part's line in their heading path.
      let partAt: number | null = null;
      if (c.kind === "annex") for (let i = u.start; i >= body.start && partAt === null; i--) if (ANNEX_PART.test(doc.rows[i].text)) partAt = i;
      const heading = headingPath(doc.rows, c.start, c.kind, partAt);
      const rows = doc.rows.slice(u.start, u.end);
      // A trailing blank line or a deletion at the unit's edge belongs to the next unit; one inside it is the unit's.
      const inner = doc.deletions.filter((d) => d.before > u.start && d.before < u.end).map((d) => d.marker);
      const markers = [...new Set([...rows.flatMap((r) => (r.inline ? [r.marker, r.inline] : [r.marker])), ...inner])].sort((a, b) => MARKER_ORDER(a) - MARKER_ORDER(b));
      const text = rows.map((r) => r.text).join("\n").trim();
      if (!text) throw new Error(`${u.reference}: empty text.`);
      const amendedBy = markers.filter((m) => m.startsWith("M")).map((m) => {
        if (!doc.amendingActs[m]) throw new Error(`${u.reference}: marker ${m} is not in the text's "Amended by" table.`);
        return doc.amendingActs[m];
      });
      const correctedBy = markers.filter((m) => m.startsWith("C")).map((m) => {
        if (!doc.corrigenda[m]) throw new Error(`${u.reference}: marker ${m} is not in the text's "Corrected by" table.`);
        return doc.corrigenda[m];
      });
      const excerpt = extractProvision(input.text, u.reference);
      placed.push({ chunk: { chunkId: `${entry.sourceId}#${u.reference}`, reference: u.reference, parent: u.parent, level: u.level, priority, heading, text, sha256: sha256(text), refreshHash: excerpt && excerptCovers(excerpt.text, text) ? sha256(excerpt.text) : null, markers, amendedBy, correctedBy }, at: u.start, order: order++ });
    }
    for (const d of deletedReferences(doc, body, provision, c.kind)) {
      if (!doc.amendingActs[d.marker]) throw new Error(`${d.reference}: marker ${d.marker} is not in the text's "Amended by" table.`);
      deletions.push({ reference: d.reference, marker: d.marker, amendedBy: doc.amendingActs[d.marker] });
    }
  }
  placed.sort((a, b) => a.at - b.at || a.order - b.order);
  const chunks = placed.map((p) => p.chunk);
  const seen = new Set<string>();
  for (const c of chunks) {
    if (seen.has(c.chunkId)) throw new Error(`Duplicate chunk ${c.chunkId}: a provision is listed twice in the manifest.`);
    seen.add(c.chunkId);
  }

  const fetch = input.textRecord.fetch;
  const celex = fetch?.recipe === "celex" ? (fetch.target ?? null) : null;
  const cons = celex ? /^0\d{4}[A-Z]\d{4}-(\d{4})(\d{2})(\d{2})$/.exec(celex) : null;
  const file: CorpusFile = {
    format: CORPUS_FORMAT,
    generatedBy: "npm run corpus:build (lib/corpus/build.ts) from data/corpus/manifest.json and the source cache; do not edit by hand",
    sourceId: entry.sourceId,
    instrument: entry.instrument,
    citeAs: entry.citeAs,
    textFrom: {
      sourceId: entry.textFrom,
      celex,
      consolidationDate: cons ? `${cons[1]}-${cons[2]}-${cons[3]}` : null,
      endpoint: input.reading.endpoint,
      checkedAt: input.reading.checkedAt,
      documentHash,
    },
    licence: { class: "open", attribution: attribution(input) },
    statusNote: `No verification status is stored here. A chunk's status is the Library's for its reference on ${entry.sourceId} (deriveProvisionBasis), read when the corpus is used.`,
    deletions,
    chunks,
  };
  return corpusFileSchema.parse(file);
}

/** The corpus file's bytes: stable key order (the object's), two-space indent, final newline. */
export function corpusJson(file: CorpusFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}
