/**
 * Builds data/frameworks/eu-ai-act-structure.json from the official XHTML of
 *   - Regulation (EU) 2024/1689 (AI Act), and
 *   - Regulation (EU) 2026/1744 (Digital Omnibus on AI, amending it).
 *
 * Only headings (chapter/section/article numbers and titles) and the list of
 * amended/inserted articles are extracted. No provision text is copied into
 * the output, so the explorer always links to the authoritative text.
 *
 * Usage (download first; eur-lex.europa.eu blocks scripted requests, the
 * Publications Office content-negotiation endpoint does not):
 *   curl -sL -H 'Accept: application/xhtml+xml' -H 'Accept-Language: en' \
 *     -o /tmp/aiact.xhtml https://publications.europa.eu/resource/celex/32024R1689
 *   curl -sL -H 'Accept: application/xhtml+xml' -H 'Accept-Language: en' \
 *     -o /tmp/omnibus.xhtml https://publications.europa.eu/resource/celex/32026R1744
 *   npx tsx scripts/extract-ai-act-structure.ts /tmp/aiact.xhtml /tmp/omnibus.xhtml
 */
import fs from "node:fs";
import path from "node:path";

const [aiActPath, omnibusPath] = process.argv.slice(2);
if (!aiActPath || !omnibusPath) {
  console.error("usage: tsx scripts/extract-ai-act-structure.ts <ai-act.xhtml> <omnibus.xhtml>");
  process.exit(1);
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

type Article = { number: string; title: string; chapter: string; section: string | null };
type Chapter = { number: string; title: string };

const act = fs.readFileSync(aiActPath, "utf8");
if (!act.includes("2024/1689")) throw new Error("First file does not look like Regulation (EU) 2024/1689");

const re = /<p[^>]*class="(oj-ti-section-1|oj-ti-section-2|oj-ti-art|oj-sti-art)"[^>]*>([\s\S]*?)<\/p>/g;
const chapters: Chapter[] = [];
const articles: Article[] = [];
let currentChapter = "";
let currentSection: string | null = null;
let pendingHeading: { kind: "chapter" | "section"; number: string } | null = null;
let pendingArticle: string | null = null;

for (const m of act.matchAll(re)) {
  const cls = m[1];
  const text = decode(m[2]);
  if (cls === "oj-ti-section-1") {
    if (/^CHAPTER /.test(text)) pendingHeading = { kind: "chapter", number: text.replace("CHAPTER ", "") };
    else if (/^SECTION /.test(text)) pendingHeading = { kind: "section", number: text.replace("SECTION ", "") };
  } else if (cls === "oj-ti-section-2" && pendingHeading) {
    if (pendingHeading.kind === "chapter") {
      currentChapter = pendingHeading.number;
      currentSection = null;
      chapters.push({ number: currentChapter, title: text });
    } else {
      currentSection = `${pendingHeading.number}: ${text}`;
    }
    pendingHeading = null;
  } else if (cls === "oj-ti-art") {
    pendingArticle = text.replace(/^Article\s+/, "");
  } else if (cls === "oj-sti-art" && pendingArticle) {
    articles.push({ number: pendingArticle, title: text, chapter: currentChapter, section: currentSection });
    pendingArticle = null;
  }
}

// --- Omnibus: amended and inserted articles --------------------------------
const omnibus = decode(fs.readFileSync(omnibusPath, "utf8"));
if (!omnibus.includes("2026/1744")) throw new Error("Second file does not look like Regulation (EU) 2026/1744");
const operative = omnibus.slice(omnibus.indexOf("HAVE ADOPTED THIS REGULATION"));
const art1 = operative.slice(0, operative.indexOf("Article 2 Amendments to Regulation"));

const amended = new Map<string, string[]>(); // article -> amending points
for (const m of art1.matchAll(/\((\d+)\) (?:in )?Article (\d+[a-z]?)(?:\(\d+\))?[ ,]/g)) {
  const list = amended.get(m[2]) ?? [];
  list.push(`Art. 1(${m[1]})`);
  amended.set(m[2], list);
}
const inserted: { number: string; title: string }[] = [];
// Inserted articles appear inside quoted replacement text as "Article 4a <Title> 1. ..."
// A title ends where the first paragraph or sentence starts.
for (const a of art1.matchAll(/Article (\d+[a-z]) ([A-Z][a-z][^.]{2,200}?) (?=1\. |The |Where |By |If[ ,])/g)) {
  if (!inserted.some((i) => i.number === a[1])) inserted.push({ number: a[1], title: a[2].trim() });
}

const out = {
  generatedBy: "scripts/extract-ai-act-structure.ts",
  generatedAt: new Date().toISOString().slice(0, 10),
  sources: {
    aiAct: { celex: "32024R1689", sourceId: "eu-ai-act-2024-1689" },
    amendment: { celex: "32026R1744", sourceId: "eu-ai-omnibus-2026-1744" },
  },
  note: "Headings only. Titles are taken verbatim from the Official Journal text. 'amendedBy' lists the points of Article 1 of Regulation (EU) 2026/1744 whose opening words name the article; amendments made inside other points may be missed, so always read the consolidated text.",
  chapters,
  articles: articles.map((a) => ({ ...a, amendedBy: amended.get(a.number) ?? [] })),
  insertedByAmendment: inserted,
};

const target = path.join(process.cwd(), "data/frameworks/eu-ai-act-structure.json");
fs.writeFileSync(target, JSON.stringify(out, null, 2) + "\n");
console.log(`chapters=${chapters.length} articles=${articles.length} amended=${amended.size} inserted=${inserted.length} -> ${target}`);
