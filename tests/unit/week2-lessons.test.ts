import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getCaseExercise, listCases } from "@/lib/content/cases";
import { getAllLessons, getLesson, getQuiz, getWeek, getWeeks, lessonCitations, listLessonSlugs } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const WEEK2 = ["w2-l1-ai-act-architecture-scope", "w2-l2-roles-value-chains", "w2-l3-risk-classification"];
const L3 = "w2-l3-risk-classification";
const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const CONSOLIDATED = "eu-ai-act-consolidated";
const GDPR = "eu-gdpr-2016-679";

/**
 * Week 2 lessons (a), (b) and (c) teach only from verified text: every provision
 * they cite in the provisions table, the lesson body or the quiz, and every
 * provision a reading names, resolves VERIFIED through provisionBasis today.
 * Unverified provisions are named in text with a note (a row flagged
 * `unverifiedShown` would be badged with its own lower status); a paragraph
 * replaced in 2026 is cited as law only through the verified amending
 * provision or the consolidated text. The scope, definition, classification
 * and Chapter V provisions verified on 2026-12-10 are taught from the text,
 * and so, since the follow-up check of the same day, are Art. 53, Annex IV
 * point 2(f), Arts. 78 and 101 and GDPR Art. 4(4).
 */
describe("Week 2 lessons (a), (b) and (c)", () => {
  const db = memoryDb();

  it("are listed in Week 2, parse, and each has a deterministic quiz of at least seven questions", () => {
    expect(getWeek(2)!.lessons).toEqual(WEEK2);
    expect(getWeek(2)!.status).toBe("full");
    for (const slug of WEEK2) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(2);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(7);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
    }
  });

  it("every provision a Week 2 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK2) {
      const lesson = getLesson(slug)!;
      const all = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      for (const c of all.filter((x) => x.unverifiedShown)) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} flagged row ${c.sourceId} ${c.pinpoint} is now verified: drop the flag`).not.toBe("VERIFIED");
      }
      const cites = all.filter((c) => !c.unverifiedShown);
      expect(cites.length, slug).toBeGreaterThan(10);
      const readings = [...lesson.primaryReadings, ...lesson.secondaryReadings].filter((r) => parseProvisions(r.pinpoint).structured);
      for (const c of [...cites, ...readings.map((r) => ({ origin: "reading", ...r }))]) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`).toBe("VERIFIED");
      }
    }
  });

  it("teach the scope, definition and value-chain provisions verified on 2026-12-10 as rows, with no flagged rows left in (a) and (b)", () => {
    const verifiedRows: [string, string, string][] = [
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 2(3)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 2(6)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 2(8)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 2(10)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 2(12)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 3(9)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 3(11)"],
      ["w2-l1-ai-act-architecture-scope", OMNIBUS, "Art. 1(2)"],
      ["w2-l1-ai-act-architecture-scope", OMNIBUS, "Art. 1(3)"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 78"],
      ["w2-l1-ai-act-architecture-scope", AIA, "Art. 101"],
      ["w2-l2-roles-value-chains", AIA, "Art. 3(5)"],
      ["w2-l2-roles-value-chains", AIA, "Art. 3(6)"],
      ["w2-l2-roles-value-chains", AIA, "Art. 3(7)"],
      ["w2-l2-roles-value-chains", AIA, "Art. 3(8)"],
      ["w2-l2-roles-value-chains", AIA, "Art. 3(23)"],
      ["w2-l2-roles-value-chains", CONSOLIDATED, "Art. 25(2)"],
      ["w2-l2-roles-value-chains", CONSOLIDATED, "Art. 25(4)"],
      ["w2-l2-roles-value-chains", CONSOLIDATED, "Art. 99(4)"],
      ["w2-l2-roles-value-chains", AIA, "Annex IV point 2(f)"],
    ];
    for (const [slug, src, p] of verifiedRows) {
      const rows = getLesson(slug)!.provisions.filter((r) => r.sourceId === src && !r.unverifiedShown);
      const refs = rows.flatMap((r) => parseProvisions(r.pinpoint).refs);
      expect(refs, `${slug} ${src} ${p}`).toContain(p);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    for (const slug of WEEK2.slice(0, 2)) {
      expect(getLesson(slug)!.provisions.filter((r) => r.unverifiedShown), slug).toEqual([]);
    }
    // The paragraphs 2026/1744 replaced stay REQUIRES UPDATE on the AI Act record and are never cited there.
    for (const p of ["Art. 2(2)", "Art. 2(7)", "Art. 25(2)", "Art. 25(4)", "Art. 99(4)"]) {
      expect(provisionBasis(db, AIA, p).status, p).toBe("REQUIRES_UPDATE");
      for (const slug of WEEK2) {
        const lesson = getLesson(slug)!;
        const onAia = lessonCitations(lesson, getQuiz(lesson.quizId!)!).filter((c) => c.sourceId === AIA);
        expect(onAia.flatMap((c) => parseProvisions(c.pinpoint).refs), `${slug} cites ${p} on the AI Act record`).not.toContain(p);
      }
    }
  });

  it("cite the replaced AI Act paragraphs through the verified amendments in 2026/1744 and the consolidated text", () => {
    const lesson = getLesson("w2-l2-roles-value-chains")!;
    for (const p of ["Art. 1(12)", "Art. 1(38)(b)"]) {
      const row = lesson.provisions.find((r) => r.sourceId === OMNIBUS && r.pinpoint === p);
      expect(row, p).toBeDefined();
      expect(provisionBasis(db, OMNIBUS, p).status, p).toBe("VERIFIED");
    }
    const a = getLesson("w2-l1-ai-act-architecture-scope")!;
    for (const p of ["Art. 1(2)", "Art. 1(3)"]) expect(a.provisions.some((r) => r.sourceId === OMNIBUS && r.pinpoint === p), p).toBe(true);
    // Art. 3(52) points to the GDPR definition, verified on 2026-12-10 and quoted in lesson (c) from the GDPR record.
    expect(provisionBasis(db, GDPR, "Art. 4(4)").status).toBe("VERIFIED");
    expect(getLesson(L3)!.provisions.some((r) => r.sourceId === GDPR && r.pinpoint === "Art. 4(4)" && !r.unverifiedShown)).toBe(true);
  });

  it("each quiz assesses at least one provision verified on 2026-12-10", () => {
    const expected: Record<string, [string, string][]> = {
      "w2-l1-ai-act-architecture-scope": [[AIA, "Art. 2(6)"], [AIA, "Art. 2(12)"], [OMNIBUS, "Art. 1(2)"], [AIA, "Art. 101(1)"]],
      "w2-l2-roles-value-chains": [[AIA, "Art. 3(23)"], [AIA, "Art. 3(6)"], [CONSOLIDATED, "Art. 99(4)"], [AIA, "Annex IV point 2(f)"]],
      "w2-l3-risk-classification": [[AIA, "Art. 5(1)(f)"], [AIA, "Art. 50(4)"], [AIA, "Art. 51(2)"], [AIA, "Art. 80(7)"], [OMNIBUS, "Art. 1(8)"], [AIA, "Art. 53(1)(c)"], [AIA, "Art. 53(2)"], [GDPR, "Art. 4(4)"]],
    };
    for (const [slug, refs] of Object.entries(expected)) {
      const quiz = getQuiz(getLesson(slug)!.quizId!)!;
      for (const [src, p] of refs) {
        const q = quiz.questions.find((x) => x.sourceRef?.sourceId === src && x.sourceRef.pinpoint === p);
        expect(q, `${slug} quiz on ${src} ${p}`).toBeDefined();
        expect(q!.competency, `${slug} ${p}`).toBeTruthy();
        expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
      }
    }
  });

  it("labels the adopted Art. 111(2) reading as interpretation", () => {
    const body = getLesson("w2-l1-ai-act-architecture-scope")!.body;
    expect(body).toContain("Interpretation, counsel to re-check");
    expect(body).toMatch(/2 December 2027[^.]*Annex III[^.]*2 August 2028[^.]*Annex I/);
  });

  it("lesson (c) teaches the classification and Chapter V provisions verified on 2026-12-10 as rows, Art. 53 and GDPR Art. 4(4) included", () => {
    const lesson = getLesson(L3)!;
    const rowRefs = (src: string) => lesson.provisions.filter((r) => r.sourceId === src && !r.unverifiedShown).flatMap((r) => parseProvisions(r.pinpoint).refs);
    const verified: [string, string][] = [
      [AIA, "Art. 5(1)(d)"],
      [AIA, "Art. 5(1)(h)"],
      [AIA, "Art. 3(52)"],
      [AIA, "Art. 3(63)"],
      [AIA, "Art. 6(5)"],
      [AIA, "Art. 50(3)"],
      [AIA, "Art. 50(4)"],
      [AIA, "Art. 50(6)"],
      [AIA, "Art. 51"],
      [AIA, "Art. 52"],
      [AIA, "Art. 54"],
      [AIA, "Art. 55"],
      [AIA, "Art. 56(1)"],
      [AIA, "Art. 80"],
      [AIA, "Art. 53(1)"],
      [AIA, "Art. 53(2)"],
      [AIA, "Art. 53(4)"],
      [GDPR, "Art. 4(4)"],
      [OMNIBUS, "Art. 1(8)"],
      [OMNIBUS, "Art. 1(20)"],
      [OMNIBUS, "Art. 1(21)"],
      [OMNIBUS, "Art. 1(41)"],
      [CONSOLIDATED, "Annex I"],
      [CONSOLIDATED, "Annex VIII"],
    ];
    for (const [src, p] of verified) {
      expect(rowRefs(src), `${src} ${p}`).toContain(p);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    // Replaced or amended on the AI Act record: cited through 2026/1744 or the consolidated text instead.
    for (const p of ["Art. 50(7)", "Art. 56(6)", "Annex I", "Annex VIII"]) {
      expect(provisionBasis(db, AIA, p).status, p).toBe("REQUIRES_UPDATE");
      expect(rowRefs(AIA), p).not.toContain(p);
    }
    // Art. 53 and the GDPR definition of profiling are quoted in the body from their verified records.
    expect(lesson.body).toContain("|Art. 53(1)]]");
    expect(lesson.body).toContain("|Art. 53(2)]]");
    expect(lesson.body).toContain("[[src:eu-gdpr-2016-679|Art. 4(4)]]");
    expect(lesson.body).toContain("any form of automated processing of personal data consisting of the use of personal data to evaluate certain personal aspects relating to a natural person");
    // No sentence still calls a newly verified provision unverified.
    const sentences = lesson.body.split(/(?<!\bArts?)\.\s+(?=[A-Z*])/);
    for (const named of ["Art. 5(1)(d)-(h)", "Art. 6(1a)-(1c)", "Art. 6(5)", "Art. 3(52)", "Art. 3(63)", "Art. 50(3)", "Arts. 51-56", "Art. 80", "Annex VIII", "Annex I,", "Art. 53", "GDPR"]) {
      const stale = sentences.filter((x) => x.includes(named) && x.includes("not yet verified in the library"));
      expect(stale, named).toEqual([]);
    }
  });

  it("lesson (c) cites the Art. 6(3) derogation, its Art. 49(2) registration and the 2026/1744 Art. 1(42) simplification as verified rows", () => {
    const lesson = getLesson(L3)!;
    for (const [src, p] of [
      [AIA, "Art. 5(1)(a)-(c)"],
      [AIA, "Art. 6(3)"],
      [AIA, "Art. 6(4)"],
      [AIA, "Art. 49(2)"],
      [AIA, "Annex III point 5(b)"],
      [AIA, "Art. 50(1)-(2)"],
      [AIA, "Art. 111(3)"],
      [OMNIBUS, "Art. 1(7)"],
      [OMNIBUS, "Art. 1(42)"],
      ["eu-ai-act-consolidated", "Art. 111(4)"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
  });

  it("lesson (c) dates the Annex III regime, classification included, from Art. 113 point (c), and the Art. 50(2) transition from Art. 111(4)", () => {
    const paragraphs = getLesson(L3)!.body.split(/\n\s*\n/);
    const art113c = paragraphs.find((para) => para.includes("third paragraph, point (c)"))!;
    expect(art113c).toMatch(/2 December 2027[^"]*Article 6\(2\) and Annex III/);
    expect(art113c).toMatch(/2 August 2028[^"]*Article 6\(1\) and Annex I/);
    expect(art113c).not.toMatch(/high-risk now/);
    expect(art113c).toContain("2 December 2027");
    expect(art113c).toContain("*Interpretation:*");
    const art1114 = paragraphs.find((para) => para.includes("|Art. 111(4)]]"))!;
    expect(art1114).toMatch(/placed on the market before 2 August 2026[^"]*comply with Article 50\(2\) by 2 December 2026/);
  });

  it("lesson (c) sends the learner to the Quillmere wizard classification exercise, which has a per-system rubric", () => {
    const lesson = getLesson(L3)!;
    expect(lesson.exercises.some((e) => e.prompt.includes("Exercise 2a"))).toBe(true);
    const ex = getCaseExercise("fintech-credit-scoring", "wizard-classification-2a")!;
    expect(ex, "exercise").toBeTruthy();
    expect(ex.week).toBe(2);
    expect(ex.links.filter((l) => l.target === "wizard").map((l) => l.system).sort()).toEqual(["fraud-screen", "help-assistant", "qpd-engine"]);
    expect(ex.rubric.map((r) => r.id)).toEqual(["qpd-engine", "fraud-screen", "help-assistant", "wizard", "mistakes", "sources"]);
    const byId = Object.fromEntries(ex.rubric.map((r) => [r.id, r.description]));
    expect(byId["qpd-engine"]).toMatch(/Annex III point 5\(b\)[\s\S]*Art\. 6\(3\)[\s\S]*profiling[\s\S]*2 December 2027/);
    expect(byId["fraud-screen"]).toMatch(/detecting financial fraud[\s\S]*Art\. 25\(1\)\(c\)/);
    expect(byId["help-assistant"]).toMatch(/Art\. 50\(1\)[\s\S]*Art\. 50\(2\)[\s\S]*2 December 2026/);
    expect(byId["help-assistant"]).toMatch(/Art\. 3\(63\)[\s\S]*Interpretation[^.]*allocation[\s\S]*Art\. 53\(1\)[\s\S]*Art\. 53\(2\)/);
    expect(byId["qpd-engine"]).toMatch(/GDPR Art\. 4\(4\)[^.]*any form of automated processing of personal data/);
    expect(byId["help-assistant"]).toMatch(/Art\. 50\(3\)-\(4\) are not triggered/);
    expect(byId["sources"]).not.toMatch(/not yet verified \(Art\. 3\(52\)/);
    expect(byId["sources"]).toMatch(/Art\. 53[\s\S]*GDPR Art\. 4\(4\)/);
    for (const r of ex.rubric.slice(0, 3)) expect(r.description, r.id).toMatch(/4 points[\s\S]*2-3 points[\s\S]*0-1/);
  });

  it("no lesson, quiz, reading note or case file still calls Art. 53, Annex IV, Art. 78, Art. 101 or GDPR Art. 4(4) unverified", () => {
    const strings = (value: unknown): string[] =>
      typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
    const lessons = getAllLessons();
    expect(lessons.length).toBe(listLessonSlugs().length);
    const quizIds = lessons.flatMap((l) => (l.quizId ? [l.quizId] : []));
    const cases = listCases();
    expect(cases.map((c) => c.id).sort()).toEqual(readdirSync(path.join(process.cwd(), "data/case-studies"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort());
    const texts: [string, unknown][] = [
      ...lessons.map((l): [string, unknown] => [`lesson ${l.slug}`, l]),
      ...quizIds.map((id): [string, unknown] => {
        const quiz = getQuiz(id);
        expect(quiz, `quiz ${id}`).toBeDefined();
        return [`quiz ${id}`, quiz];
      }),
      ...getWeeks().map((w): [string, unknown] => [`week ${w.number}`, w]),
      ...cases.map((c): [string, unknown] => [`case ${c.id}`, c]),
    ];
    const named = /Art\. 53\b|Annex IV|Art\. 78\b|(?<!\beu-tfeu-competition\|[^\]\n]*|\bTFEU\s+)Art\. 101\b(?!(?:\([^)]*\))*\s+TFEU)|GDPR Art\. 4\(4\)|Article 4, point \(4\)|definition of profiling|GDPR definition|GDPR text/;
    const unverified = /not (yet )?verified|unverified|has not been verified|awaiting the owner|agent proposal/i;
    const stale: string[] = [];
    for (const [where, value] of texts)
      for (const text of strings(value))
        for (const sentence of text.split(/(?<!\bArts?)\.\s+(?=[A-Z*'"])|\n/)) if (named.test(sentence) && unverified.test(sentence)) stale.push(`${where}: ${sentence.slice(0, 160)}`);
    expect(stale).toEqual([]);
  });

  it("collects citations from the provisions table, the body's [[src:…]] links and the quiz", () => {
    const lesson = getLesson("w2-l1-ai-act-architecture-scope")!;
    const origins = new Set(lessonCitations(lesson, getQuiz(lesson.quizId!)!).map((c) => c.origin));
    expect([...origins].sort()).toEqual(["body", "provision", "quiz"]);
  });
});


describe("Week 1 lessons", () => {
  const db = memoryDb();

  it("reference only library records (every reading and provisions source id exists)", () => {
    for (const slug of getWeek(1)!.lessons) {
      const lesson = getLesson(slug)!;
      const ids = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId);
      const records = getSourcesByIds(db, ids);
      for (const id of ids) expect(records.has(id), `${slug} ${id}`).toBe(true);
    }
  });

  it("cite the 2026/1744 insertion of Art. 4a as its verified amending point", () => {
    const lesson = getLesson("w1-l2-failure-modes")!;
    const cites = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].filter((x) => x.sourceId === "eu-ai-omnibus-2026-1744");
    expect(cites.length).toBeGreaterThanOrEqual(2);
    for (const r of cites) {
      expect(r.pinpoint).toBe("Art. 1(6)");
      expect(provisionBasis(db, r.sourceId, r.pinpoint).status).toBe("VERIFIED");
    }
  });
});
