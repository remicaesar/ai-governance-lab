import { describe, expect, it } from "vitest";
import { getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const WEEK2 = ["w2-l1-ai-act-architecture-scope", "w2-l2-roles-value-chains", "w2-l3-risk-classification"];
const L3 = "w2-l3-risk-classification";
const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";

/**
 * Week 2 lessons (a), (b) and (c) teach only from verified text: every provision
 * they cite in the provisions table, the lesson body or the quiz, and every
 * provision a reading names, resolves VERIFIED through provisionBasis today.
 * Unverified provisions are named in text with a note, and lessons (a) and (b)
 * also list them as provisions rows flagged `unverifiedShown`, each badged with
 * its own (lower) status; a paragraph replaced in 2026 is cited as law only
 * through the verified amending provision.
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

  it("lists the unverified role and scope provisions as flagged rows, each badged with its own status", () => {
    const expected: [string, string, string][] = [
      ["w2-l1-ai-act-architecture-scope", "Art. 2(2)-(12)", "UNVERIFIED"],
      ["w2-l1-ai-act-architecture-scope", "Art. 3(9)-(11)", "UNVERIFIED"],
      ["w2-l2-roles-value-chains", "Art. 3(5)-(8)", "UNVERIFIED"],
      ["w2-l2-roles-value-chains", "Art. 3(23)", "UNVERIFIED"],
      ["w2-l2-roles-value-chains", "Art. 25(2)", "REQUIRES_UPDATE"],
      ["w2-l2-roles-value-chains", "Art. 25(4)", "REQUIRES_UPDATE"],
      ["w2-l2-roles-value-chains", "Art. 99(4)", "REQUIRES_UPDATE"],
    ];
    for (const [slug, p, status] of expected) {
      const rows = getLesson(slug)!.provisions;
      const i = rows.findIndex((r) => r.sourceId === AIA && r.pinpoint === p);
      expect(i, `${slug} ${p}`).toBeGreaterThanOrEqual(0);
      expect(rows[i].unverifiedShown, p).toBe(true);
      expect(rows[i].why, p).toMatch(/Not yet verified in this library|Replaced by|replaced by|not been re-checked/);
      expect(citationBadges(db, rows, "provision")[i], p).toMatchObject({ status, scope: "provision" });
    }
  });

  it("cites the replaced AI Act paragraphs as law only through the verified amendments in 2026/1744", () => {
    const lesson = getLesson("w2-l2-roles-value-chains")!;
    for (const p of ["Art. 25(2)", "Art. 25(4)", "Art. 99(4)"]) {
      expect(lesson.provisions.filter((r) => r.sourceId === AIA && r.pinpoint === p).every((r) => r.unverifiedShown), p).toBe(true);
    }
    for (const p of ["Art. 1(12)", "Art. 1(38)(b)"]) {
      const row = lesson.provisions.find((r) => r.sourceId === "eu-ai-omnibus-2026-1744" && r.pinpoint === p);
      expect(row, p).toBeDefined();
      expect(provisionBasis(db, "eu-ai-omnibus-2026-1744", p).status, p).toBe("VERIFIED");
    }
  });

  it("labels the adopted Art. 111(2) reading as interpretation", () => {
    const body = getLesson("w2-l1-ai-act-architecture-scope")!.body;
    expect(body).toContain("Interpretation, counsel to re-check");
    expect(body).toMatch(/2 December 2027[^.]*Annex III[^.]*2 August 2028[^.]*Annex I/);
  });

  it("lesson (c) names the unverified classification provisions only in text, with the note, never in a provisions row", () => {
    const lesson = getLesson(L3)!;
    const rows = lesson.provisions.map((r) => `${r.sourceId} ${r.pinpoint}`);
    const unverified: [string, string][] = [
      [AIA, "Art. 5(1)(d)"],
      [AIA, "Art. 6(1a)"],
      [AIA, "Art. 3(52)"],
      [AIA, "Art. 3(63)"],
      [AIA, "Art. 50(3)"],
      [AIA, "Art. 50(4)"],
      [AIA, "Art. 50(7)"],
      [AIA, "Art. 51"],
      [AIA, "Art. 53"],
      [AIA, "Art. 55"],
      [AIA, "Art. 80"],
      [AIA, "Annex III"],
      [OMNIBUS, "Art. 1(8)"],
      [OMNIBUS, "Art. 1(20)"],
    ];
    for (const [src, p] of unverified) {
      expect(rows, p).not.toContain(`${src} ${p}`);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).not.toBe("VERIFIED");
    }
    const paragraphs = lesson.body.split(/\n\s*\n/);
    for (const named of ["Art. 5(1)(d)-(h)", "Art. 6(1a)-(1c)", "Art. 3(52)", "Art. 3(63)", "Art. 50(3)-(7)", "Arts. 51-56", "Art. 80", "Annex VIII"]) {
      expect(paragraphs.some((para) => para.includes(named) && para.includes("not yet verified in the library")), named).toBe(true);
    }
    expect(paragraphs.some((para) => /Art\. 6\b[^.]*paragraph 5[^.]*not yet verified in the library/.test(para)), "Art. 6(5)").toBe(true);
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
    expect(byId["help-assistant"]).toMatch(/Interpretation[^.]*Art\. 3\(63\)[^.]*Arts\. 51-56[^.]*not yet verified in the library[^.]*allocation/);
    for (const r of ex.rubric.slice(0, 3)) expect(r.description, r.id).toMatch(/4 points[\s\S]*2-3 points[\s\S]*0-1/);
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
