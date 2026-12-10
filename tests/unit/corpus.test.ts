/**
 * Corpus v1 (docs/CORPUS.md): provision-level chunks of the AI Act cut from
 * the cached open-licence text by `npm run corpus:build`.
 *
 * - segmentation and determinism are tested on a small fixture in the
 *   Publications Office's consolidated format (one block per line, ▼B / ▼M1
 *   markers);
 * - the committed corpus is checked for integrity (each chunk's hash, the
 *   reading it was cut from, its licence) against the repository alone;
 * - the corpus is rebuilt from the snapshot of the cached text it was cut
 *   from (tests/fixtures/corpus/, written by the build), whose hash must be
 *   the reading's, and must match the committed file byte for byte;
 * - nothing in the corpus, and nothing the corpus milestone added to the
 *   Library, is VERIFIED: statuses are read live from the Library. The
 *   agent re-check of 2026-12-10 (aigl-edu-aiact-core) has since recorded
 *   most corpus v1 provisions as VERIFIED (tests/unit/aiact-core-verify.test.ts);
 *   the statuses below follow it.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import sourcesFile from "@/data/seed/sources.json";
import sourceChecks from "@/data/seed/source-checks.json";
import manifest from "@/data/corpus/manifest.json";
import { buildCorpus, corpusJson, segmentDocument, type CorpusTextInput } from "@/lib/corpus/build";
import type { ShippedCheck } from "@/lib/corpus/manifest";
import { corpusFileSchema, corpusManifestSchema } from "@/lib/corpus/schema";
import { CORPORA, corpusReading, corpusWithStatus, TIER1_AI_ACT } from "@/lib/corpus";
import { replyJsonSchema } from "@/lib/tide/model-review";
import { seedChecks, seedRecord } from "@/lib/sources/seed-basis";
import { selectProvisions } from "@/lib/tide/grounding";
import { SIGNAL_MAP } from "@/lib/signal-map";
import { corpusChunksWithStatus } from "@/lib/services/corpus";
import { sha256 } from "@/lib/sources/normalise";
import { parseProvisions } from "@/lib/sources/provisions";
import { catalogueStatus, PROVISION_CATALOGUE } from "@/lib/tide/provision-catalogue";
import { memoryDb } from "./helpers";

const TASK_VERIFIER = "Claude (agent, aigl-m6-corpus-v1), counsel to re-check";
const V2_VERIFIER = "Claude (agent, aigl-m12-corpus-v2), counsel to re-check";

// A small document in the consolidated text's normalised form: one block per line, consolidation markers on their own lines.
const FIXTURE = [
  "02024R1689 — EN — 27.07.2026 — 001.001",
  "►B",
  "REGULATION (EU) 2024/1689 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL",
  "Amended by:",
  "►M1",
  "REGULATION (EU) 2026/1744 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL",
  "▼B",
  "CHAPTER III",
  "HIGH-RISK AI SYSTEMS",
  "SECTION 2",
  "Requirements for high-risk AI systems",
  "Article 10",
  "Data and data governance",
  "▼M1",
  "1.",
  "Amended paragraph one.",
  "▼B",
  "2.",
  "Paragraph two opens:",
  "(a)",
  "point a;",
  "(b)",
  "point b, including:",
  "(i)",
  "sub-point one;",
  "(ii)",
  "sub-point two;",
  "(c)",
  "point c.",
  "A closing subparagraph of paragraph two.",
  "▼M1 —————",
  "▼M1",
  "4.",
  "Paragraph four.",
  "▼B",
  "Article 11",
  "Technical documentation",
  "1.",
  "Only paragraph.",
  "SECTION 3",
  "Obligations",
  "Article 16",
  "Obligations of providers",
  "Providers shall:",
  "(a)",
  "do a;",
  "(i)",
  "nested sub-point i.",
  "ANNEX IV",
  "Technical documentation referred to in Article 11(1)",
  "The technical documentation shall contain:",
  "1.",
  "A general description including:",
  "(a)",
  "its intended purpose;",
  "2.",
  "A detailed description.",
  "ANNEX V",
  "Declaration",
].join("\n");

const fixtureInput = (text = FIXTURE): CorpusTextInput => ({
  text,
  reading: { sourceId: "fixture-consolidated", endpoint: "https://example.invalid/celex/02024R1689-20260727", checkedAt: "2026-12-01T00:00:00.000Z", documentHash: sha256(text) },
  textRecord: { id: "fixture-consolidated", fetch: { recipe: "celex", target: "02024R1689-20260727", licence: "open" } },
});

const fixtureEntry = {
  sourceId: "eu-ai-act-2024-1689",
  instrument: "AI Act",
  textFrom: "fixture-consolidated",
  citeAs: ["eu-ai-act-2024-1689", "eu-ai-omnibus-2026-1744"],
  provisions: [
    { provision: "Art. 10", priority: 1 },
    { provision: "Art. 11", priority: 1 },
    { provision: "Art. 16", priority: 2 },
    { provision: "Annex IV", priority: 1 },
  ],
};

describe("corpus segmentation (fixture)", () => {
  const corpus = buildCorpus(fixtureEntry, fixtureInput());
  const byRef = new Map(corpus.chunks.map((c) => [c.reference, c]));

  it("cuts articles into paragraphs and points, and annexes into points, in document order", () => {
    expect(corpus.chunks.map((c) => c.reference)).toEqual([
      "Art. 10(1)",
      "Art. 10(2)",
      "Art. 10(2)(a)",
      "Art. 10(2)(b)",
      "Art. 10(2)(c)",
      "Art. 10(4)",
      "Art. 11(1)",
      "Art. 16",
      "Art. 16(a)",
      "Annex IV",
      "Annex IV point 1",
      "Annex IV point 1(a)",
      "Annex IV point 2",
    ]);
    expect(byRef.get("Art. 10(2)")!.level).toBe("paragraph");
    expect(byRef.get("Art. 10(2)(b)")).toMatchObject({ level: "point", parent: "Art. 10(2)" });
    expect(byRef.get("Annex IV")!.level).toBe("introductory-words");
    expect(byRef.get("Annex IV point 1")!.level).toBe("annex-point");
    expect(byRef.get("Art. 16")!.level).toBe("introductory-words");
  });

  it("keeps the verbatim lines, drops consolidation markers, and keeps nested sub-points inside their point", () => {
    expect(byRef.get("Art. 10(1)")!.text).toBe("1.\nAmended paragraph one.");
    expect(byRef.get("Art. 10(2)(b)")!.text).toBe("(b)\npoint b, including:\n(i)\nsub-point one;\n(ii)\nsub-point two;");
    // The closing subparagraph belongs to the paragraph, not to its last point.
    expect(byRef.get("Art. 10(2)(c)")!.text).toBe("(c)\npoint c.");
    expect(byRef.get("Art. 10(2)")!.text).toMatch(/A closing subparagraph of paragraph two\.$/);
    for (const c of corpus.chunks) expect(c.text, c.reference).not.toMatch(/[▼►]/);
    // An article ends at the next section heading, not only at the next article.
    expect(byRef.get("Art. 11(1)")!.text).toBe("1.\nOnly paragraph.");
    // "(i)" after "(a)" in a list of letters that has no point (b) is a nested Roman numeral, not point (i).
    expect(byRef.get("Art. 16(i)")).toBeUndefined();
    expect(byRef.get("Art. 16(a)")!.text).toBe("(a)\ndo a;\n(i)\nnested sub-point i.");
  });

  it("records which consolidation markers cover each chunk, the amending act they stand for, and deleted paragraphs", () => {
    expect(byRef.get("Art. 10(1)")).toMatchObject({ markers: ["M1"], amendedBy: ["Regulation (EU) 2026/1744"] });
    expect(byRef.get("Art. 10(2)")).toMatchObject({ markers: ["B"], amendedBy: [] });
    expect(byRef.get("Art. 10(4)")).toMatchObject({ markers: ["M1"], amendedBy: ["Regulation (EU) 2026/1744"] });
    expect(corpus.deletions).toEqual([{ reference: "Art. 10(3)", marker: "M1", amendedBy: "Regulation (EU) 2026/1744" }]);
  });

  it("gives each chunk its heading path, a hash of its text and the priority of its Tier 1 group", () => {
    expect(byRef.get("Art. 10(2)(a)")!.heading).toEqual(["CHAPTER III — HIGH-RISK AI SYSTEMS", "SECTION 2 — Requirements for high-risk AI systems", "Article 10 — Data and data governance"]);
    expect(byRef.get("Annex IV point 2")!.heading).toEqual(["ANNEX IV — Technical documentation referred to in Article 11(1)"]);
    for (const c of corpus.chunks) {
      expect(c.sha256).toBe(sha256(c.text));
      expect(c.chunkId).toBe(`eu-ai-act-2024-1689#${c.reference}`);
    }
    expect(byRef.get("Art. 16(a)")!.priority).toBe(2);
  });

  it("records the reading it was cut from and the consolidation date; it never carries a status", () => {
    expect(corpus.textFrom).toMatchObject({ sourceId: "fixture-consolidated", celex: "02024R1689-20260727", consolidationDate: "2026-07-27", documentHash: sha256(FIXTURE) });
    expect(JSON.stringify(corpus)).not.toMatch(/"status"|VERIFIED/);
    expect(corpusFileSchema.safeParse(corpus).success).toBe(true);
  });

  it("is deterministic: the same text gives the same bytes", () => {
    expect(corpusJson(buildCorpus(fixtureEntry, fixtureInput()))).toBe(corpusJson(corpus));
  });

  it("refuses text whose hash is not the reading's, a metadata-only licence, and a provision it cannot find", () => {
    expect(() => buildCorpus(fixtureEntry, { ...fixtureInput(), text: FIXTURE + "\nchanged" })).toThrow(/hash/);
    const closed = fixtureInput();
    closed.textRecord.fetch = { recipe: "celex", target: "02024R1689-20260727", licence: "metadata-only" };
    expect(() => buildCorpus(fixtureEntry, closed)).toThrow(/open-licence/);
    expect(() => buildCorpus({ ...fixtureEntry, provisions: [{ provision: "Art. 12", priority: 1 }] }, fixtureInput())).toThrow(/Art\. 12/);
  });

  it("gives the same chunks, in document order, and the same bytes whatever the order of the manifest", () => {
    const reversed = buildCorpus({ ...fixtureEntry, provisions: [...fixtureEntry.provisions].reverse() }, fixtureInput());
    expect(reversed.chunks.map((c) => c.reference)).toEqual(corpus.chunks.map((c) => c.reference));
    expect(corpusJson(reversed)).toBe(corpusJson(corpus));
    expect(segmentDocument(FIXTURE).amendingActs).toEqual({ M1: "Regulation (EU) 2026/1744" });
  });
});

// Corpus v2 (M12): a consolidated text that corrigenda corrected ("Corrected by:", ▼C1, an inline ►C2 … ◄), with
// GDPR-style "Section 1" headings, a definitions article numbered "(1)", "(2)" and an annex divided into Parts (CRA Annex I).
const FIXTURE_V2 = [
  "02024R2847 — EN — 20.11.2024 — 000.003",
  "►B",
  "►C1",
  "REGULATION (EU) 2024/2847 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL",
  "on horizontal cybersecurity requirements (Cyber Resilience Act) ◄",
  "Corrected by:",
  "►C1",
  "Corrigendum, OJ L 90780, 5.12.2024, p. 1 (2024/2847)",
  "►C2",
  "Corrigendum, OJ L 90555, 2.7.2025, p. 1 (2024/2847)",
  "▼B",
  "CHAPTER I",
  "GENERAL PROVISIONS",
  "Article 3",
  "Definitions",
  "For the purposes of this Regulation, the following definitions apply:",
  "(1)",
  "‘product with digital elements’ means a software or hardware product;",
  "(2)",
  "‘remote data processing’ means data processing at a distance:",
  "(a)",
  "point a;",
  "(b)",
  "point b;",
  "(3)",
  "‘software bill of materials’ means a formal record;",
  "CHAPTER II",
  "OBLIGATIONS OF ECONOMIC OPERATORS",
  "Section 1",
  "General obligations",
  "Article 12",
  "High-risk AI systems",
  "▼C2",
  "1.",
  "Corrected paragraph one.",
  "▼B",
  "2.",
  "Paragraph two reads:",
  "►C2",
  "corrected words ◄ and original words.",
  "Section 2",
  "Other obligations",
  "Article 13",
  "Obligations of manufacturers",
  "1.",
  "Not cut.",
  "ANNEX I",
  "ESSENTIAL CYBERSECURITY REQUIREMENTS",
  "Part I Cybersecurity requirements relating to the properties of products",
  "(1)",
  "Products shall be designed to ensure cybersecurity;",
  "(2)",
  "Products shall:",
  "(a)",
  "have no known vulnerabilities;",
  "(b)",
  "be secure by default;",
  "Part II Vulnerability handling requirements",
  "Manufacturers shall:",
  "(1)",
  "identify and document vulnerabilities, including by drawing up a software bill of materials;",
  "(2)",
  "remediate vulnerabilities without delay;",
  "ANNEX II",
  "INFORMATION AND INSTRUCTIONS",
].join("\n");

describe("corpus segmentation of a corrected consolidated text (fixture, corpus v2)", () => {
  const input: CorpusTextInput = {
    text: FIXTURE_V2,
    reading: { sourceId: "fixture-cra-consolidated", endpoint: "https://example.invalid/celex/02024R2847-20241120", checkedAt: "2026-12-04T00:00:00.000Z", documentHash: sha256(FIXTURE_V2) },
    textRecord: { id: "fixture-cra-consolidated", fetch: { recipe: "celex", target: "02024R2847-20241120", licence: "open" } },
  };
  const entry = { sourceId: "eu-cra-2024-2847", instrument: "CRA", textFrom: "fixture-cra-consolidated", citeAs: ["eu-cra-2024-2847"], provisions: [{ provision: "Art. 3", priority: 1 }, { provision: "Art. 12", priority: 1 }, { provision: "Annex I", priority: 1 }] };
  const corpus = buildCorpus(entry, input);
  const byRef = new Map(corpus.chunks.map((c) => [c.reference, c]));

  it("cuts definitions numbered (1), (2) into points, and an annex into its Parts and their points", () => {
    expect(corpus.chunks.map((c) => c.reference)).toEqual([
      "Art. 3",
      "Art. 3(1)",
      "Art. 3(2)",
      "Art. 3(2)(a)",
      "Art. 3(2)(b)",
      "Art. 3(3)",
      "Art. 12(1)",
      "Art. 12(2)",
      "Annex I Part I",
      "Annex I Part I(1)",
      "Annex I Part I(2)",
      "Annex I Part I(2)(a)",
      "Annex I Part I(2)(b)",
      "Annex I Part II",
      "Annex I Part II(1)",
      "Annex I Part II(2)",
    ]);
    expect(byRef.get("Art. 3(2)")).toMatchObject({ level: "point", parent: "Art. 3", text: "(2)\n‘remote data processing’ means data processing at a distance:\n(a)\npoint a;\n(b)\npoint b;" });
    expect(byRef.get("Art. 3(2)(b)")).toMatchObject({ level: "point", parent: "Art. 3(2)" });
    expect(byRef.get("Annex I Part II")).toMatchObject({ level: "annex-part", parent: null });
    expect(byRef.get("Annex I Part II")!.text).toMatch(/^Part II Vulnerability handling requirements\nManufacturers shall:\n\(1\)/);
    expect(byRef.get("Annex I Part II(1)")).toMatchObject({ level: "annex-point", parent: "Annex I Part II", text: "(1)\nidentify and document vulnerabilities, including by drawing up a software bill of materials;" });
    expect(byRef.get("Annex I Part I(2)(a)")).toMatchObject({ level: "point", parent: "Annex I Part I(2)" });
    expect(byRef.get("Annex I Part I(2)")!.heading).toEqual(["ANNEX I — ESSENTIAL CYBERSECURITY REQUIREMENTS", "Part I Cybersecurity requirements relating to the properties of products"]);
    for (const c of corpus.chunks) expect(parseProvisions(c.reference), c.reference).toEqual({ refs: [c.reference], structured: true });
  });

  it("reads a 'Section 1' heading as a section: it ends the article before it and enters the heading path", () => {
    expect(byRef.get("Art. 12(2)")!.text).not.toMatch(/Section 2|Article 13/);
    expect(byRef.get("Art. 12(1)")!.heading).toEqual(["CHAPTER II — OBLIGATIONS OF ECONOMIC OPERATORS", "Section 1 — General obligations", "Article 12 — High-risk AI systems"]);
    expect(byRef.get("Art. 3(1)")!.heading).toEqual(["CHAPTER I — GENERAL PROVISIONS", "Article 3 — Definitions"]);
  });

  it("records the corrigenda that corrected a chunk, from a ▼C block or an inline ►C … ◄ passage, and removes the markers from the text", () => {
    expect(segmentDocument(FIXTURE_V2).corrigenda).toEqual({ C1: "Corrigendum, OJ L 90780, 5.12.2024, p. 1", C2: "Corrigendum, OJ L 90555, 2.7.2025, p. 1" });
    expect(segmentDocument(FIXTURE_V2).amendingActs).toEqual({});
    expect(byRef.get("Art. 12(1)")).toMatchObject({ markers: ["C2"], amendedBy: [], correctedBy: ["Corrigendum, OJ L 90555, 2.7.2025, p. 1"], text: "1.\nCorrected paragraph one." });
    expect(byRef.get("Art. 12(2)")).toMatchObject({ markers: ["B", "C2"], correctedBy: ["Corrigendum, OJ L 90555, 2.7.2025, p. 1"], text: "2.\nParagraph two reads:\ncorrected words and original words." });
    expect(byRef.get("Art. 3(1)")).toMatchObject({ markers: ["B"], amendedBy: [], correctedBy: [] });
    for (const c of corpus.chunks) expect(c.text, c.reference).not.toMatch(/[▼►◄]/);
  });
});

describe("which reading a corpus is cut from", () => {
  const recorded = { sourceId: "fixture-consolidated", endpoint: "https://example.invalid/celex/02024R1689-20260727", checkedAt: "2026-11-29T22:16:18.237Z", documentHash: "a".repeat(64) };
  const check = (over: Partial<ShippedCheck>): ShippedCheck => ({ sourceId: recorded.sourceId, endpoint: recorded.endpoint, checkedAt: "2026-12-10T00:00:00.000Z", outcome: "unchanged", documentHash: recorded.documentHash, ...over });

  it("stays on the recorded reading when a newer reading has the same text", () => {
    expect(corpusReading(recorded.sourceId, recorded, [check({ outcome: "unchanged" })])).toEqual(recorded);
  });

  it("stays on the recorded reading when the newest shipped check failed or was blocked", () => {
    for (const outcome of ["blocked", "failed"]) expect(corpusReading(recorded.sourceId, recorded, [check({ outcome, documentHash: null })]), outcome).toEqual(recorded);
  });

  it("moves to a newer successful reading whose text differs", () => {
    const changed = check({ outcome: "changed", documentHash: "b".repeat(64) });
    expect(corpusReading(recorded.sourceId, recorded, [changed])).toEqual({ sourceId: recorded.sourceId, endpoint: changed.endpoint, checkedAt: changed.checkedAt, documentHash: changed.documentHash });
    expect(corpusReading(recorded.sourceId, recorded, [check({ outcome: "changed", documentHash: "b".repeat(64), checkedAt: "2026-11-01T00:00:00.000Z" })])).toEqual(recorded);
  });

  it("takes the newest successful shipped reading when no corpus records one, and none when none is shipped", () => {
    expect(corpusReading(recorded.sourceId, null, [check({})])!.documentHash).toBe(recorded.documentHash);
    expect(corpusReading(recorded.sourceId, null, [check({ outcome: "blocked", documentHash: null })])).toBeNull();
  });
});

describe("corpus v1 (committed files)", () => {
  it("has a valid manifest whose AI Act entry is the Tier 1 list in the owner's order (D2(a)), then Art. 4a", () => {
    const m = corpusManifestSchema.parse(manifest);
    const aia = m.corpora.find((c) => c.sourceId === "eu-ai-act-2024-1689")!;
    expect(aia.provisions.map((p) => [p.provision, p.priority])).toEqual([
      ["Art. 12", 1],
      ["Art. 14", 1],
      ["Art. 15", 1],
      ["Art. 9", 1],
      ["Art. 10", 1],
      ["Art. 11", 1],
      ["Annex IV", 1],
      ["Art. 13", 2],
      ["Art. 19", 2],
      ["Art. 72", 2],
      ["Art. 73", 2],
      ["Art. 53", 3],
      ["Art. 4a", 1],
    ]);
    expect(aia.provisions.slice(0, TIER1_AI_ACT.length).map((p) => p.provision)).toEqual(TIER1_AI_ACT);
  });

  it("every chunk parses as a provision, hashes to its own text and cites a Library record", () => {
    const ids = new Set(sourcesFile.sources.map((s) => s.id));
    for (const corpus of CORPORA) {
      expect(corpusFileSchema.safeParse(corpus).success, corpus.sourceId).toBe(true);
      for (const id of [corpus.sourceId, corpus.textFrom.sourceId, ...corpus.citeAs]) expect(ids.has(id), id).toBe(true);
      const seen = new Set<string>();
      for (const c of corpus.chunks) {
        expect(seen.has(c.chunkId), c.chunkId).toBe(false);
        seen.add(c.chunkId);
        expect(c.sha256, c.chunkId).toBe(sha256(c.text));
        expect(parseProvisions(c.reference), c.reference).toEqual({ refs: [c.reference], structured: true });
        expect(c.text.length, c.chunkId).toBeGreaterThan(0);
      }
    }
  });

  it("covers every Tier 1 provision, paragraph by paragraph", () => {
    const aia = CORPORA.find((c) => c.sourceId === "eu-ai-act-2024-1689")!;
    const refs = aia.chunks.map((c) => c.reference);
    for (const p of TIER1_AI_ACT) expect(refs.some((r) => r === p || r.startsWith(`${p}(`) || r.startsWith(`${p} point`)), p).toBe(true);
    // Spot checks of the units the obligation-to-signal map needs (report §5.3).
    for (const r of ["Art. 12(1)", "Art. 12(2)", "Art. 14(4)", "Art. 14(4)(e)", "Art. 15(5)", "Art. 19(1)", "Art. 72(3)", "Art. 73(1)", "Art. 53(1)(c)", "Annex IV point 2", "Annex IV point 2(a)", "Annex IV point 9"]) expect(refs, r).toContain(r);
    expect(aia.chunks.find((c) => c.reference === "Art. 14(4)(e)")!.text).toContain("‘stop’ button");
    expect(aia.chunks.find((c) => c.reference === "Art. 19(1)")!.text).toContain("of at least six months");
  });

  it("takes the amended wording from the consolidated text of Regulation (EU) 2026/1744's amendments", () => {
    const aia = CORPORA.find((c) => c.sourceId === "eu-ai-act-2024-1689")!;
    expect(aia.textFrom).toMatchObject({ sourceId: "eu-ai-act-consolidated", celex: "02024R1689-20260727", consolidationDate: "2026-07-27" });
    expect(aia.citeAs).toEqual(["eu-ai-act-2024-1689", "eu-ai-omnibus-2026-1744"]);
    const chunk = (r: string) => aia.chunks.find((c) => c.reference === r)!;
    for (const r of ["Art. 10(1)", "Art. 10(6)", "Art. 11(1)", "Art. 72(3)", "Art. 4a(1)", "Art. 4a(2)"]) expect(chunk(r).amendedBy, r).toEqual(["Regulation (EU) 2026/1744"]);
    expect(chunk("Art. 4a(2)").text).toContain("This paragraph does not create any obligation to conduct such bias detection and correction.");
    expect(chunk("Art. 10(1)").text).toContain("in Article 4a(1) whenever such data sets are used");
    expect(chunk("Art. 11(1)").text).toContain("SMEs, including start-ups, and SMCs, may provide the elements of the technical documentation specified in Annex IV in a simplified manner");
    expect(chunk("Art. 72(3)").text).toContain("by 2 September 2027");
    expect(aia.deletions).toEqual([{ reference: "Art. 10(5)", marker: "M1", amendedBy: "Regulation (EU) 2026/1744" }]);
    for (const r of ["Art. 12(1)", "Art. 14(4)", "Art. 15(5)", "Art. 13(3)", "Art. 19(1)", "Art. 53(1)", "Art. 73(2)", "Annex IV point 2"]) expect(chunk(r).amendedBy, r).toEqual([]);
  });

  it("is cut from the current text: no newer shipped reading of its text record (data/seed/source-checks.json) has a different text", () => {
    for (const corpus of CORPORA) {
      const reading = corpusReading(corpus.textFrom.sourceId, corpus.textFrom);
      expect(reading?.documentHash, corpus.textFrom.sourceId).toBe(corpus.textFrom.documentHash);
    }
    expect((sourceChecks as { checks: unknown[] }).checks.length).toBeGreaterThan(0);
  });

  it("holds text only from open-licence records, with the reuse attribution", () => {
    for (const corpus of CORPORA) {
      const rec = sourcesFile.sources.find((s) => s.id === corpus.textFrom.sourceId) as { fetch?: { licence?: string } };
      expect(rec.fetch?.licence, corpus.textFrom.sourceId).toBe("open");
      expect(corpus.licence.class).toBe("open");
      expect(corpus.licence.attribution).toMatch(/European Union/);
      expect(corpus.licence.attribution).toMatch(/2011\/833\/EU/);
    }
  });

  it("rebuilds byte for byte from the snapshot of the cached source text, whose hash is the reading's", () => {
    for (const corpus of CORPORA) {
      // The exact text corpus:build cut the corpus from (tests/fixtures/corpus/<text record>.txt.gz, written by the build).
      const snapshot = path.join(process.cwd(), "tests", "fixtures", "corpus", `${corpus.textFrom.sourceId}.txt.gz`);
      const text = zlib.gunzipSync(fs.readFileSync(snapshot)).toString("utf8");
      expect(sha256(text), "the snapshot is not the text of the reading the corpus records: run npm run corpus:build").toBe(corpus.textFrom.documentHash);
      const entry = corpusManifestSchema.parse(manifest).corpora.find((c) => c.sourceId === corpus.sourceId)!;
      const { sourceId, endpoint, checkedAt, documentHash } = corpus.textFrom;
      const rebuilt = buildCorpus(entry, {
        text,
        reading: { sourceId, endpoint, checkedAt, documentHash },
        textRecord: sourcesFile.sources.find((s) => s.id === corpus.textFrom.sourceId) as CorpusTextInput["textRecord"],
      });
      expect(corpusJson(rebuilt)).toBe(fs.readFileSync(path.join(process.cwd(), "data", "corpus", `${corpus.sourceId}.json`), "utf8"));
    }
  });
});

describe("corpus statuses are the Library's, never VERIFIED by this milestone", () => {
  it("reads each chunk's status live from the seed Library record: VERIFIED only where a later check says so", () => {
    const withStatus = corpusWithStatus(CORPORA.find((c) => c.sourceId === "eu-ai-act-2024-1689")!);
    expect(withStatus.chunks.length).toBeGreaterThan(100);
    const s = (r: string) => withStatus.chunks.find((c) => c.reference === r)!.status;
    // The 2026-12-10 re-check (aigl-edu-aiact-core) verified the unchanged text; Art. 53 and Annex IV still hold their corpus v1 proposals.
    expect(s("Art. 12(2)")).toBe("VERIFIED");
    expect(s("Art. 53(1)")).toBe("UNVERIFIED");
    for (const r of ["Annex IV", "Annex IV point 2", "Annex IV point 2(a)", "Annex IV point 9"]) expect(s(r), r).toBe("UNVERIFIED");
    // Paragraphs Regulation (EU) 2026/1744 replaced stay REQUIRES UPDATE on the record of the original text.
    for (const r of ["Art. 10(1)", "Art. 10(6)", "Art. 11(1)", "Art. 72(3)"]) expect(s(r), r).toBe("REQUIRES_UPDATE");
    expect(s("Art. 4a(1)")).toBe("UNVERIFIED");
  });

  it("reads the same statuses from a study database, so a later sign-off in the app is picked up", () => {
    const db = memoryDb();
    const chunks = corpusChunksWithStatus(db, "eu-ai-act-2024-1689");
    expect(chunks.find((c) => c.reference === "Art. 14(4)(e)")!.status).toBe("VERIFIED");
    expect(chunks.find((c) => c.reference === "Art. 53(2)")!.status).toBe("UNVERIFIED");
    expect(chunks.find((c) => c.reference === "Art. 11(1)")!.status).toBe("REQUIRES_UPDATE");
  });

  it("records the new provision checks as agent proposals, never VERIFIED; those still standing are Arts. 4a and 53 and Annex IV", () => {
    type Entry = string | { provision: string; status?: string; note?: string; verifiedBy?: string; date?: string };
    const mine: { id: string; e: Exclude<Entry, string> }[] = [];
    for (const rec of sourcesFile.sources as { id: string; verifiedProvisions?: Entry[] }[]) {
      for (const e of rec.verifiedProvisions ?? []) if (typeof e !== "string" && e.verifiedBy === TASK_VERIFIER) mine.push({ id: rec.id, e });
    }
    for (const { id, e } of mine) {
      expect(e.status, `${id} ${e.provision}`).toMatch(/^(UNVERIFIED|REQUIRES_UPDATE)$/);
      expect(e.date, `${id} ${e.provision}`).toBe("2026-12-03");
      expect(e.note, `${id} ${e.provision}`).toMatch(/^Agent proposal, owner to sign off/);
    }
    // The 2026-12-10 re-check (aigl-edu-aiact-core) replaced the others with its own checks.
    expect(mine.map((m) => `${m.id} ${m.e.provision}`).sort()).toEqual([
      "eu-ai-act-2024-1689 Annex IV point 1; Annex IV point 2; Annex IV point 3; Annex IV point 4; Annex IV point 5; Annex IV point 6; Annex IV point 7; Annex IV point 8; Annex IV point 9",
      "eu-ai-act-2024-1689 Art. 4a(1)-(2)",
      "eu-ai-act-2024-1689 Art. 53(1)-(7)",
      "eu-ai-act-consolidated Annex IV",
      "eu-ai-act-consolidated Art. 53",
    ]);
  });
});

describe("TIDE review catalogue", () => {
  it("can cite every Tier 1 provision, each with the Library's status", () => {
    for (const p of TIER1_AI_ACT) expect(catalogueStatus(p), p).not.toBeNull();
    for (const p of ["Art. 12(1)", "Art. 12(2)", "Art. 14(4)", "Art. 15(5)", "Art. 19(1)", "Art. 72(1)", "Art. 73(1)"]) expect(catalogueStatus(p), p).toBe("VERIFIED");
    for (const p of ["Art. 53(1)", "Annex IV point 2", "Annex IV point 9"]) expect(catalogueStatus(p), p).toBe("UNVERIFIED");
    for (const p of ["Art. 10(1)", "Art. 10(6)", "Art. 11(1)", "Art. 72(3)", "Art. 25(2)", "Art. 43(3)"]) expect(catalogueStatus(p), p).toBe("REQUIRES_UPDATE");
    for (const p of ["Art. 4a", "Art. 4a(1)", "Art. 4a(2)"]) expect(catalogueStatus(p), p).toBe("UNVERIFIED");
    // Every paragraph-level chunk of the corpus is a provision the review may cite.
    const aia = CORPORA.find((c) => c.sourceId === "eu-ai-act-2024-1689")!;
    for (const c of aia.chunks.filter((x) => x.level === "paragraph" || x.level === "annex-point")) expect(catalogueStatus(c.reference), c.reference).not.toBeNull();
    // The catalogue only grew: what it offered before is still there.
    for (const p of ["Art. 16", "Art. 26(2)", "Art. 50(1)", "Annex III point 5(b)", "Art. 113"]) expect(PROVISION_CATALOGUE.map((x) => x.provision)).toContain(p);
  });

  it("never offers a provision an amending act deleted, although the Library keeps its check", () => {
    const deleted = CORPORA.flatMap((c) => c.deletions.map((d) => d.reference));
    expect(deleted).toContain("Art. 10(5)");
    // Corpus v2 records no deletion: no act amends the corpus provisions of the GDPR, the CRA or the PLD.
    expect(CORPORA.filter((c) => c.sourceId !== "eu-ai-act-2024-1689").flatMap((c) => c.deletions)).toEqual([]);
    // M8: the grounded review offers only the chunks it sends; send every chunk the signal map can select.
    const everything = selectProvisions(SIGNAL_MAP.entries.flatMap((e, i) => e.signals.map((sig, j) => ({ id: `C${i}-${j}`, change: { category: sig.category, subject: sig.subject.replace(/\*$/, "x") } }))), { budgetTokens: Number.MAX_SAFE_INTEGER });
    const schema = replyJsonSchema(everything.chunks.map((c) => c.chunkId)) as { properties: { changes: { items: { properties: { obligations: { items: { properties: { chunk_id: { enum: string[] } } } } } } } } };
    const offered = schema.properties.changes.items.properties.obligations.items.properties.chunk_id.enum.filter((id) => id.startsWith("eu-ai-act-2024-1689#")).map((id) => id.slice(id.indexOf("#") + 1));
    expect(offered.length).toBeGreaterThan(50);
    for (const r of deleted) {
      expect(catalogueStatus(r), r).toBeNull();
      expect(offered, r).not.toContain(r);
    }
    const rec = sourcesFile.sources.find((s) => s.id === "eu-ai-act-2024-1689") as { verifiedProvisions: (string | { provision: string; deleted?: boolean })[] };
    expect(rec.verifiedProvisions).toContainEqual(expect.objectContaining({ provision: "Art. 10(5)", deleted: true }));
  });
});

/** Corpus v2 (M12): the GDPR, the Cyber Resilience Act and the Product Liability Directive (plan §5.1, Tier 1). */
const V2 = [
  { sourceId: "eu-gdpr-2016-679", textFrom: "eu-gdpr-consolidated", celex: "02016R0679-20160504", provisions: ["Art. 4", "Art. 5", "Art. 6", "Art. 9", "Art. 13", "Art. 14", "Art. 15", "Art. 22", "Art. 25", "Art. 28", "Art. 30", "Art. 32", "Art. 35", "Art. 44", "Art. 45", "Art. 46", "Art. 47", "Art. 48", "Art. 49"] },
  { sourceId: "eu-cra-2024-2847", textFrom: "eu-cra-consolidated", celex: "02024R2847-20241120", provisions: ["Art. 3", "Art. 12", "Art. 14", "Art. 71", "Annex I"] },
  { sourceId: "eu-pld-2024-2853", textFrom: "eu-pld-consolidated", celex: "02024L2853-20241118", provisions: ["Art. 2", "Art. 4", "Art. 7", "Art. 8", "Art. 9", "Art. 10"] },
] as const;
const v2 = (sourceId: string) => CORPORA.find((c) => c.sourceId === sourceId)!;
const v2chunk = (sourceId: string, ref: string) => v2(sourceId).chunks.find((c) => c.reference === ref)!;

describe("corpus v2 (committed files)", () => {
  it("cuts each instrument from the Publications Office's consolidated text, which carries the English corrigenda, and cites the OJ text", () => {
    for (const x of V2) {
      const c = v2(x.sourceId);
      expect(c.textFrom, x.sourceId).toMatchObject({ sourceId: x.textFrom, celex: x.celex });
      expect(c.citeAs).toEqual([x.sourceId]);
      const refs = c.chunks.map((ch) => ch.reference);
      for (const p of x.provisions) expect(refs.some((r) => r === p || r.startsWith(`${p}(`) || r.startsWith(`${p} Part`)), `${x.sourceId} ${p}`).toBe(true);
      const entry = corpusManifestSchema.parse(manifest).corpora.find((m) => m.sourceId === x.sourceId)!;
      expect(entry.provisions.map((p) => p.provision).sort()).toEqual([...x.provisions].sort());
    }
  });

  it("holds the units the signal map cites, with their verbatim text", () => {
    expect(v2chunk("eu-gdpr-2016-679", "Art. 5(1)(e)").text).toContain("for no longer than is necessary for the purposes for which the personal data are processed");
    expect(v2chunk("eu-gdpr-2016-679", "Art. 22(1)").text).toContain("based solely on automated processing, including profiling");
    expect(v2chunk("eu-gdpr-2016-679", "Art. 28(3)").level).toBe("paragraph");
    expect(v2chunk("eu-gdpr-2016-679", "Art. 44").level).toBe("introductory-words");
    expect(v2chunk("eu-gdpr-2016-679", "Art. 4(4)").text).toContain("‘profiling’ means");
    expect(v2chunk("eu-cra-2024-2847", "Art. 3(39)").text).toContain("‘software bill of materials’");
    expect(v2chunk("eu-cra-2024-2847", "Art. 12(1)").text).toContain("shall be deemed to comply with the cybersecurity requirements set out in Article 15");
    expect(v2chunk("eu-cra-2024-2847", "Annex I Part II(1)")).toMatchObject({ level: "annex-point", parent: "Annex I Part II" });
    expect(v2chunk("eu-cra-2024-2847", "Annex I Part II(1)").text).toContain("covering at the very least the top-level dependencies");
    expect(v2chunk("eu-pld-2024-2853", "Art. 4(1)").text).toContain("software");
  });

  it("takes the corrected wording: PLD Art. 2(1) as the corrigendum of 7 May 2026 reads, the rest as the OJ text", () => {
    expect(v2chunk("eu-pld-2024-2853", "Art. 2(1)")).toMatchObject({ markers: ["C1"], amendedBy: [], correctedBy: ["Corrigendum, OJ L 90364, 7.5.2026, p. 1"] });
    expect(v2chunk("eu-pld-2024-2853", "Art. 2(1)").text).toContain("after 8 December 2026");
    expect(v2chunk("eu-pld-2024-2853", "Art. 2(1)").text).not.toContain("after 9 December 2026");
    // No other v2 chunk is corrected or amended (the GDPR and CRA corrigenda touch other articles).
    for (const x of V2) for (const c of v2(x.sourceId).chunks) if (c.chunkId !== "eu-pld-2024-2853#Art. 2(1)") expect(c, c.chunkId).toMatchObject({ markers: ["B"], amendedBy: [], correctedBy: [] });
  });

  it("shows VERIFIED only where a check recorded before M12 says so; every corpus v2 check is an agent proposal", () => {
    for (const x of V2) {
      const rec = seedRecord(x.sourceId);
      const before = seedChecks({ ...rec, verifiedProvisions: (rec.verifiedProvisions ?? []).filter((e) => typeof e === "string" || (e as { verifiedBy?: string }).verifiedBy !== V2_VERIFIER) });
      for (const c of corpusWithStatus(v2(x.sourceId)).chunks) {
        if (c.status !== "VERIFIED") continue;
        expect(before.some((k) => k.status === "VERIFIED" && (c.reference === k.provision || c.reference.startsWith(`${k.provision}(`) || c.reference.startsWith(`${k.provision} `))), `${c.chunkId} is VERIFIED without an earlier check`).toBe(true);
      }
    }
    const s = (id: string, ref: string) => corpusWithStatus(v2(id)).chunks.find((c) => c.reference === ref)!.status;
    expect(s("eu-gdpr-2016-679", "Art. 22(1)")).toBe("VERIFIED"); // the 2026-11-01 check of Art. 22(1)-(4)
    expect(s("eu-gdpr-2016-679", "Art. 5(1)(e)")).toBe("VERIFIED"); // the Week 6 agent check of 2026-12-10 (aigl-edu-week6)
    expect(s("eu-gdpr-2016-679", "Art. 13(1)")).toBe("UNVERIFIED");
    expect(s("eu-gdpr-2016-679", "Art. 35(2)")).toBe("UNVERIFIED");
    expect(s("eu-cra-2024-2847", "Art. 12(1)")).toBe("UNVERIFIED");
    expect(s("eu-cra-2024-2847", "Art. 71(2)")).toBe("VERIFIED");
    expect(s("eu-pld-2024-2853", "Art. 2(1)")).toBe("VERIFIED"); // checked "as corrected" on 2026-11-24
    expect(s("eu-pld-2024-2853", "Art. 10(5)")).toBe("UNVERIFIED");
  });

  it("records the corpus v2 Library work as agent proposals: never VERIFIED, dated, on the expected records", () => {
    type Entry = string | { provision: string; status?: string; note?: string; verifiedBy?: string; date?: string };
    const mine: { id: string; e: Exclude<Entry, string> }[] = [];
    const recs = sourcesFile.sources as { id: string; verificationStatus: string; verification?: { verifier: string }; verifiedProvisions?: Entry[] }[];
    for (const rec of recs) for (const e of rec.verifiedProvisions ?? []) if (typeof e !== "string" && e.verifiedBy === V2_VERIFIER) mine.push({ id: rec.id, e });
    expect(mine.length).toBeGreaterThan(20);
    for (const { id, e } of mine) {
      expect(e.status, `${id} ${e.provision}`).toBe("UNVERIFIED");
      expect(e.date, `${id} ${e.provision}`).toBe("2026-12-04");
      expect(e.note, `${id} ${e.provision}`).toMatch(/^Agent proposal, owner to sign off/);
    }
    expect(new Set(mine.map((m) => m.id))).toEqual(new Set(["eu-gdpr-2016-679", "eu-cra-2024-2847", "eu-pld-2024-2853", "eu-gdpr-consolidated", "eu-cra-consolidated", "eu-pld-consolidated", "kr-ai-basic-act", "us-ca-cppa-admt-regulations"]));
    // Every record M12 created is UNVERIFIED: an agent read it; the owner has not signed it off.
    const created = recs.filter((r) => r.verification?.verifier === V2_VERIFIER).map((r) => r.id).sort();
    expect(created).toEqual(["cn-ai-generated-content-labelling-measures", "eu-cra-consolidated", "eu-gdpr-consolidated", "eu-pld-consolidated", "kr-ai-basic-act", "kr-ai-basic-act-enforcement-decree", "mitre-atlas-2026-11", "owasp-agentic-top10-2026", "owasp-llm-top10-2025", "owasp-llm-top10-2026", "us-ca-sb53-tfaia", "us-ny-raise-act"]);
    for (const id of created) expect(recs.find((r) => r.id === id)!.verificationStatus, id).toBe("UNVERIFIED");
  });

  it("keeps non-EU statutes out of the corpus: their records are metadata-only, whatever their licence", () => {
    for (const id of ["us-colorado-sb26-189", "us-ca-sb53-tfaia", "us-ny-raise-act", "kr-ai-basic-act", "kr-ai-basic-act-enforcement-decree", "cn-ai-generated-content-labelling-measures"]) {
      const rec = sourcesFile.sources.find((r) => r.id === id) as { fetch?: { licence?: string } };
      expect(rec.fetch?.licence, id).toBe("metadata-only");
      expect(CORPORA.some((c) => c.sourceId === id || c.textFrom.sourceId === id), id).toBe(false);
    }
  });
});
