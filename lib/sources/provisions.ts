/**
 * Provision references: parsing, canonical form and coverage.
 *
 * A verification can cover a whole source record or named provisions of it.
 * To decide whether an obligation's cited provision ("Art. 26(1)-(2)",
 * "GDPR Art. 22(1)-(3); CJEU C-634/21", "Art. 6(2) and Annex III point 5(b)")
 * rests on verified text, the citation is split into atomic references in a
 * canonical form ("Art. 26(1)", "Art. 26(2)", ...) and every one of them must
 * fall under a provision check recorded on the source.
 *
 * "Falls under" is a prefix match on whole components: "Art. 26(1)(a)" falls
 * under "Art. 26(1)" and "Art. 26", never under "Art. 2"; "Annex III point
 * 5(b)" falls under "Annex III", never under "Annex I".
 *
 * The parser errs towards strictness. When it cannot expand a range it keeps
 * the less specific parent reference, which a narrower check does not cover;
 * an unknown token is never read as a provision it might not be. An
 * instrument designation immediately before a reference ("GDPR Art. 22(1)",
 * "Reg. (EU) 2026/1744 Art. 1(5)") is part of that reference's identity: it
 * is covered only by a check for the same instrument, or by an unqualified
 * check when it names the source record's own instrument. Other instrument
 * names ("CJEU C-634/21") are skipped. A gloss describing the cited provision
 * ("Art. 1(6) (new AI Act Art. 4a)") and a judgment's "operative part 1" are
 * not references. Text with no recognisable reference at all is compared as a
 * whole, and only an identical check covers it.
 */
import { lowerStatus, VERIFICATION_LABELS, type VerificationStatus } from "@/lib/models/taxonomy";

export type ParsedProvisions = {
  /** Canonical atomic references, in citation order, without duplicates. */
  refs: string[];
  /** False when no provision reference was recognised and `refs` holds the whole text. */
  structured: boolean;
};

const MAX_REFS = 200;
const MAX_RANGE = 60;

// Head words and their canonical form. Order matters only for readability; each pattern is anchored.
const HEADS: [RegExp, string][] = [
  [/(?:articles?|arts?)\b\.?/iy, "Art."],
  [/annex(?:es)?\b/iy, "Annex"],
  [/(?:sections?|secs?)\b\.?|§§?/iy, "Sec."],
  [/recitals?\b/iy, "Recital"],
  [/chapters?\b/iy, "Chapter"],
  [/titles?\b/iy, "Title"],
  [/parts?\b/iy, "Part"],
  [/schedules?\b/iy, "Schedule"],
];

/** Head kinds whose number may be a Roman numeral (Annex III, Chapter IV). */
const ROMAN_HEADS = new Set(["Annex", "Chapter", "Title", "Part", "Schedule"]);

/** A head directly followed by one of these kinds (no punctuation between) is a container of it: "Part 1 §3", "Chapter III Section 2", "Annex I Part II" (the Cyber Resilience Act's Annex I). */
const NESTS: Record<string, string[]> = {
  Annex: ["Part"],
  Part: ["Sec.", "Chapter", "Art."],
  Title: ["Chapter", "Sec.", "Part", "Art."],
  Chapter: ["Sec.", "Art."],
};

const NUM = /([0-9]+(?:\.[0-9]+)*[a-z]{0,2})(?![A-Za-z0-9/])/y;
const ROMAN_NUM = /([IVXLC]+)(?![A-Za-z0-9/])/y;
const GROUP = / ?\(\s*([0-9]+[a-z]{0,2}|[a-z]{1,5})\s*\)/y;
const GROUP_RANGE = /\s*-\s*\(\s*([0-9]+[a-z]{0,2}|[a-z]{1,5})\s*\)/y;
const GROUP_SIBLING = /\s*(?:,|and|or|&)\s*\(\s*([0-9]+[a-z]{0,2}|[a-z]{1,5})\s*\)/y;
const NESTED_POINT = /\s+points?\s+([0-9]+[a-z]{0,2}|\(\s*[0-9a-z]{1,5}\s*\))/iy;
const NESTED_PARAGRAPH = /\s+(?:sub-?)?(?:paragraphs?|paras?\.?)\s*([0-9]+[a-z]{0,2})(?![A-Za-z0-9])/iy;
const HEAD_RANGE = /\s*(?:-|to)\s*([0-9]+)(?![A-Za-z0-9/(])/iy;
const CONTINUATION = /\s*(?:,|;|and|&)\s*(?=[0-9])/iy;
/** A parenthetical that describes the cited provision rather than citing another: "(new AI Act Art. 4a)", "(i.e. Art. 4a)". */
const GLOSS = /\(\s*(?:new|i\.e\.)\s/iy;

const NUMBERED_INSTRUMENT_SRC = String.raw`(?:Regulation|Reg\.?|Directive|Dir\.?)\s*(?:\(\s*(?:EU|EC|EEC)\s*\)\s*|(?:EU|EC|EEC)\s+)?(?:No\.?\s*)?\d{2,4}\/\d{1,4}(?:\/(?:EU|EC|EEC))?(?![A-Za-z0-9/])`;
const QUALIFIER_SRC = String.raw`(?:(?:UK\s+)?GDPR|AI\s+Act)(?![A-Za-z0-9])|${NUMBERED_INSTRUMENT_SRC}`;
const QUALIFIER = new RegExp(QUALIFIER_SRC, "iy");
const QUALIFIED_REF = new RegExp(String.raw`^(${QUALIFIER_SRC}) (?=(?:Art\.|Annex|Sec\.|Recital|Chapter|Title|Part|Schedule) )`, "i");
const LEADING_INSTRUMENT = new RegExp(String.raw`^(?:${NUMBERED_INSTRUMENT_SRC})`, "i");

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi", "xvii", "xviii", "xix", "xx"];

function at(re: RegExp, s: string, i: number): RegExpExecArray | null {
  re.lastIndex = i;
  return re.exec(s);
}

/** Expands "(1)-(3)", "(a)-(c)", "(ba)-(bb)" and "(i)-(iii)"; null when the range cannot be expanded safely. */
export function expandRange(a: string, b: string): string[] | null {
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const x = Number(a);
    const y = Number(b);
    if (y < x || y - x > MAX_RANGE) return null;
    return Array.from({ length: y - x + 1 }, (_, k) => String(x + k));
  }
  // "(i)-(iii)" and "(i)-(v)" are Roman; "(a)-(c)" and "(h)-(j)" are letters.
  const ra = ROMAN.indexOf(a);
  const rb = ROMAN.indexOf(b);
  if (ra >= 0 && rb > ra) return ROMAN.slice(ra, rb + 1);
  if (/^[a-z]$/.test(a) && /^[a-z]$/.test(b) && b >= a) {
    return Array.from({ length: b.charCodeAt(0) - a.charCodeAt(0) + 1 }, (_, k) => String.fromCharCode(a.charCodeAt(0) + k));
  }
  if (/^[a-z]{2}$/.test(a) && /^[a-z]{2}$/.test(b) && a[0] === b[0] && b[1] >= a[1]) {
    return Array.from({ length: b.charCodeAt(1) - a.charCodeAt(1) + 1 }, (_, k) => a[0] + String.fromCharCode(a.charCodeAt(1) + k));
  }
  return null;
}

function matchHead(s: string, i: number): { kind: string; end: number } | null {
  if (i > 0 && /[A-Za-z0-9§]/.test(s[i - 1])) return null;
  for (const [re, kind] of HEADS) {
    const m = at(re, s, i);
    // A judgment's "operative part 1" is a point of its ruling, not Part 1 of an instrument.
    if (m && kind === "Part" && /\boperative\s*$/i.test(s.slice(0, i))) return null;
    if (m) return { kind, end: i + m[0].length };
  }
  return null;
}

/** The index just past the parenthetical opening at `i` (or the end of the text when it is not closed). */
function skipParenthetical(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "(") depth++;
    else if (s[j] === ")" && --depth === 0) return j + 1;
  }
  return s.length;
}

function matchQualifier(s: string, i: number): { text: string; end: number } | null {
  if (i > 0 && /[A-Za-z0-9]/.test(s[i - 1])) return null;
  const m = at(QUALIFIER, s, i);
  return m ? { text: m[0], end: i + m[0].length } : null;
}

/** A comparable identity for an instrument designation: GDPR, "Reg. (EU) 2016/679" and "Regulation 2016/679" are one instrument. */
export function instrumentKey(designation: string): string {
  const t = normaliseCitation(designation).toLowerCase();
  if (t === "gdpr") return "regulation 2016/679";
  if (t === "ai act") return "regulation 2024/1689";
  const m = /^(reg|regulation|dir|directive)\.?\s*(?:\((?:eu|ec|eec)\)\s*|(?:eu|ec|eec)\s+)?(?:no\.?\s*)?(\d{2,4}\/\d{1,4})/.exec(t);
  return m ? `${m[1].startsWith("reg") ? "regulation" : "directive"} ${m[2]}` : t;
}

/** The instrument a source record is, from the numbered designation its title starts with ("Regulation (EU) 2016/679 …", never a short name such as "AI Act"); null when it is not one. */
export function recordInstrument(title: string | null | undefined): string | null {
  const m = LEADING_INSTRUMENT.exec(normaliseCitation(title ?? ""));
  return m ? instrumentKey(m[0]) : null;
}

/** Splits a canonical reference into its instrument designation (if any) and the provision itself. */
export function splitReference(ref: string): { instrument: string | null; provision: string } {
  const m = QUALIFIED_REF.exec(ref);
  return m ? { instrument: m[1], provision: ref.slice(m[0].length) } : { instrument: null, provision: ref };
}

function matchNumber(s: string, i: number, kind: string): { num: string; end: number } | null {
  let j = i;
  while (s[j] === " ") j++;
  const m = at(NUM, s, j) ?? (ROMAN_HEADS.has(kind) ? at(ROMAN_NUM, s, j) : null);
  return m ? { num: m[1], end: j + m[0].length } : null;
}

/**
 * Reads one reference chain starting after a head and its number: groups
 * "(1)(a)", a range at the last level "(1)-(3)", siblings "(1), (2)", and the
 * nested words "point 5" and "paragraph 2".
 */
function readChain(s: string, start: number, base: string): { refs: string[]; end: number } {
  let i = start;
  let prefix = base;
  let level: { parent: string; values: string[] } | null = null;
  for (;;) {
    const g = at(GROUP, s, i);
    if (g) {
      if (level && level.values.length !== 1) break; // cannot nest under a list or a collapsed range
      const parent: string = level ? `${level.parent}(${level.values[0]})` : prefix;
      level = { parent, values: [g[1]] };
      i += g[0].length;
      const r = at(GROUP_RANGE, s, i);
      if (r) {
        i += r[0].length;
        const exp = expandRange(g[1], r[1]);
        if (!exp) {
          level.values = []; // keep only the parent: stricter, never wider
          break;
        }
        level.values = exp;
      }
      for (let sib = at(GROUP_SIBLING, s, i); sib; sib = at(GROUP_SIBLING, s, i)) {
        i += sib[0].length;
        const sr = at(GROUP_RANGE, s, i);
        if (sr) {
          i += sr[0].length;
          const exp = expandRange(sib[1], sr[1]);
          if (!exp) {
            level.values = [];
            break;
          }
          level.values.push(...exp);
        } else level.values.push(sib[1]);
      }
      if (!level.values.length) break;
      continue;
    }
    if (!level || level.values.length === 1) {
      const current: string = level ? `${level.parent}(${level.values[0]})` : prefix;
      const para = at(NESTED_PARAGRAPH, s, i);
      if (para) {
        level = { parent: current, values: [para[1]] };
        i += para[0].length;
        continue;
      }
      const pt = at(NESTED_POINT, s, i);
      if (pt) {
        const v = pt[1].replace(/[()\s]/g, "");
        prefix = /^\(/.test(pt[1]) ? `${current}(${v})` : `${current} point ${v}`;
        level = null;
        i += pt[0].length;
        continue;
      }
    }
    break;
  }
  const refs = level ? (level.values.length ? level.values.map((v) => `${level!.parent}(${v})`) : [level.parent]) : [prefix];
  return { refs, end: i };
}

/** Collapses whitespace and normalises dashes; the input to every comparison. */
export function normaliseCitation(text: string): string {
  return text.replace(/[‐-―−]/g, "-").replace(/\s+/g, " ").trim();
}

/** Splits a cited provision into canonical atomic references. */
export function parseProvisions(text: string): ParsedProvisions {
  const s = normaliseCitation(text);
  const refs: string[] = [];
  let i = 0;
  while (i < s.length && refs.length < MAX_REFS) {
    if (at(GLOSS, s, i)) {
      i = skipParenthetical(s, i);
      continue;
    }
    let qualifier = "";
    const q = matchQualifier(s, i);
    if (q) {
      i = q.end;
      if (!matchHead(s, i + (s[i] === " " ? 1 : 0))) continue;
      i += s[i] === " " ? 1 : 0;
      qualifier = `${q.text} `;
    }
    const head = matchHead(s, i);
    if (!head) {
      i++;
      continue;
    }
    let kind = head.kind;
    let n = matchNumber(s, head.end, kind);
    if (!n) {
      i = head.end;
      continue;
    }
    let base = `${kind} ${n.num}`;
    let j = n.end;
    // A container followed directly by its child kind: "Part 1 §3", "Chapter III Section 2".
    for (let child = matchHead(s, j + (s[j] === " " ? 1 : 0)); child && (NESTS[kind] ?? []).includes(child.kind); child = matchHead(s, j + (s[j] === " " ? 1 : 0))) {
      const cn = matchNumber(s, child.end, child.kind);
      if (!cn) break;
      base = `${base} ${child.kind} ${cn.num}`;
      kind = child.kind;
      j = cn.end;
    }
    // "Arts. 13-15", "Articles 13 to 15": a range of whole heads.
    const hr = /^\d+$/.test(n.num) ? at(HEAD_RANGE, s, j) : null;
    if (hr && base === `${kind} ${n.num}`) {
      const exp = expandRange(n.num, hr[1]);
      if (exp) {
        refs.push(...exp.map((x) => `${qualifier}${kind} ${x}`));
        i = j + hr[0].length;
        continue;
      }
    }
    let chain = readChain(s, j, base);
    refs.push(...chain.refs.map((ref) => qualifier + ref));
    i = chain.end;
    // "Art. 3(3), 3(11)", "Arts. 22 and 99": bare numbers continue the same head kind.
    for (let c = at(CONTINUATION, s, i); c && refs.length < MAX_REFS; c = at(CONTINUATION, s, i)) {
      n = matchNumber(s, i + c[0].length, kind);
      if (!n) break;
      chain = readChain(s, n.end, `${kind} ${n.num}`);
      refs.push(...chain.refs.map((ref) => qualifier + ref));
      i = chain.end;
    }
  }
  const unique = [...new Set(refs)].slice(0, MAX_REFS);
  if (unique.length) return { refs: unique, structured: true };
  return { refs: s ? [s] : [], structured: false };
}

/**
 * True when a check recorded for `checked` covers the cited reference: the
 * same provision of the same instrument, or one of its parts. Both arguments
 * are canonical refs; an unqualified ref belongs to `own`, the instrument of
 * the source record the check is recorded on (null when it is not one).
 */
export function covers(checked: string, cited: string, structured = true, own: string | null = null): boolean {
  if (!structured) return checked.toLowerCase() === cited.toLowerCase();
  const a = splitReference(checked);
  const b = splitReference(cited);
  if ((a.instrument ? instrumentKey(a.instrument) : own) !== (b.instrument ? instrumentKey(b.instrument) : own)) return false;
  const v = a.provision.toLowerCase();
  const c = b.provision.toLowerCase();
  if (c === v) return true;
  if (!c.startsWith(v)) return false;
  const next = c[v.length];
  return next === "(" || next === " ";
}

export type ProvisionCheck = { provision: string; status: string };
export type RefBasis = { ref: string; status: VerificationStatus; checkedAs: string | null };
export type ProvisionBasis = {
  status: VerificationStatus;
  refs: RefBasis[];
  /** One sentence naming what keeps the basis below VERIFIED, or confirming it. */
  reason: string;
};

const asStatus = (v: string): VerificationStatus => (v === "VERIFIED" || v === "REQUIRES_UPDATE" ? v : "UNVERIFIED");
const SOURCE_PHRASE: Record<VerificationStatus, string> = { VERIFIED: "verified", UNVERIFIED: "not verified", REQUIRES_UPDATE: "marked as requiring update" };

/**
 * The verification status a cited provision can claim on a source: the
 * source's own status when it is not VERIFIED; otherwise the lowest status
 * among the cited references, each the lowest status among every check that
 * covers it (broader ones included, so a narrower check cannot lift a weaker
 * one on its parent) and lowered by any weaker check on one of its parts. A
 * reference no check covers is UNVERIFIED; "checked as" names the most
 * specific covering check.
 */
export function deriveProvisionBasis(source: { verificationStatus: string; title?: string | null } | null, checks: ProvisionCheck[], cited: string): ProvisionBasis {
  if (!source) return { status: "UNVERIFIED", refs: [], reason: "No library source is linked." };
  const sourceStatus = asStatus(source.verificationStatus);
  const parsed = parseProvisions(cited);
  if (sourceStatus !== "VERIFIED") {
    return {
      status: sourceStatus,
      refs: parsed.refs.map((ref) => ({ ref, status: sourceStatus, checkedAs: null })),
      reason: `The source itself is ${SOURCE_PHRASE[sourceStatus]}.`,
    };
  }
  if (!parsed.refs.length) return { status: "UNVERIFIED", refs: [], reason: "No provision is cited." };
  const own = recordInstrument(source.title);
  const refs: RefBasis[] = parsed.refs.map((ref) => {
    const covering = checks.filter((k) => covers(k.provision, ref, parsed.structured, own));
    if (!covering.length) return { ref, status: "UNVERIFIED", checkedAs: null };
    let status = covering.reduce<VerificationStatus>((acc, k) => lowerStatus(acc, asStatus(k.status)), "VERIFIED");
    if (parsed.structured) for (const k of checks) if (covers(ref, k.provision, true, own)) status = lowerStatus(status, asStatus(k.status));
    const mostSpecific = covering.reduce((a, b) => (splitReference(b.provision).provision.length > splitReference(a.provision).provision.length ? b : a));
    return { ref, status, checkedAs: mostSpecific.provision };
  });
  const status = refs.reduce<VerificationStatus>((acc, r) => lowerStatus(acc, r.status), "VERIFIED");
  const unchecked = refs.filter((r) => r.status === "UNVERIFIED" && !r.checkedAs).map((r) => r.ref);
  const weak = refs.filter((r) => r.status !== "VERIFIED" && r.checkedAs).map((r) => `${r.ref} (${VERIFICATION_LABELS[r.status].toLowerCase()})`);
  const parts: string[] = [];
  if (unchecked.length) parts.push(`${unchecked.join(", ")} ${unchecked.length === 1 ? "is" : "are"} not recorded as verified on this source`);
  if (weak.length) parts.push(`recorded check${weak.length === 1 ? "" : "s"}: ${weak.join(", ")}`);
  const reason = status === "VERIFIED" ? `Every cited provision (${refs.map((r) => r.ref).join(", ")}) is recorded as verified.` : `${parts.join("; ")}.`.replace(/^./, (ch) => ch.toUpperCase());
  return { status, refs, reason };
}

const LEGISLATIVE_TYPES = new Set(["binding_legislation", "implementing_delegated_measure", "consolidated_text"]);

/**
 * Whether a record is legislation whose citations are badged provision by
 * provision: statutes, regulations, directives, delegated and implementing
 * measures and consolidated texts. Executive orders are recorded as binding
 * legislation but keep their record badge, as do papers, frameworks,
 * guidance and judgments.
 */
export function isLegislativeSource(source: { sourceType: string; title?: string | null }): boolean {
  return LEGISLATIVE_TYPES.has(source.sourceType) && !/^executive order\b/i.test(normaliseCitation(source.title ?? ""));
}
