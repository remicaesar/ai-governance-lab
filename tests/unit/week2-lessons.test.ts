import { describe, expect, it } from "vitest";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { provisionBasis, withProvisionBasis, withReadingBasis } from "@/lib/services/provisions";
import { memoryDb } from "./helpers";

const WEEK2 = ["w2-l1-ai-act-architecture-scope", "w2-l2-roles-value-chains"];

/**
 * Week 2 lessons (a) and (b) teach only from verified text: every provision
 * they cite in the provisions table, the lesson body or the quiz resolves
 * VERIFIED through provisionBasis today. A provision that is not verified may
 * appear only in the provisions table, flagged `unverifiedShown`, where the
 * lesson page shows its actual status badge; a paragraph replaced in 2026 is
 * cited only through the verified amending provision.
 */
describe("Week 2 lessons (a) and (b)", () => {
  const db = memoryDb();

  it("are listed in Week 2, parse, and each has a deterministic quiz of at least seven questions", () => {
    expect(getWeek(2)!.lessons.slice(0, 2)).toEqual(WEEK2);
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

  it("every provision a Week 2 lesson cites resolves VERIFIED, unless it is flagged in the provisions table", () => {
    for (const slug of WEEK2) {
      const lesson = getLesson(slug)!;
      const cites = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      expect(cites.length, slug).toBeGreaterThan(10);
      for (const c of cites) {
        const where = `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`;
        if (c.unverifiedShown) {
          // Only a provisions-table row may carry the flag; the page shows its real status badge.
          expect(c.origin, where).toBe("provision");
          continue;
        }
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, where).toBe("VERIFIED");
      }
    }
  });

  it("cites the replaced AI Act paragraphs only through the verified amendments in 2026/1744", () => {
    const lesson = getLesson("w2-l2-roles-value-chains")!;
    for (const p of ["Art. 25(2)", "Art. 25(4)", "Art. 99(4)"]) {
      expect(lesson.provisions.some((r) => r.sourceId === "eu-ai-act-2024-1689" && r.pinpoint === p), p).toBe(false);
    }
    for (const p of ["Art. 1(12)", "Art. 1(38)(b)"]) {
      const row = lesson.provisions.find((r) => r.sourceId === "eu-ai-omnibus-2026-1744" && r.pinpoint === p);
      expect(row, p).toBeDefined();
      expect(row!.unverifiedShown, p).toBe(false);
      expect(provisionBasis(db, "eu-ai-omnibus-2026-1744", p).status, p).toBe("VERIFIED");
    }
  });

  it("labels the adopted Art. 111(2) reading as interpretation", () => {
    const body = getLesson("w2-l1-ai-act-architecture-scope")!.body;
    expect(body).toContain("Interpretation, counsel to re-check");
    expect(body).toMatch(/2 December 2027[^.]*Annex III[^.]*2 August 2028[^.]*Annex I/);
  });

  it("collects citations from the provisions table, the body's [[src:…]] links and the quiz", () => {
    const lesson = getLesson("w2-l1-ai-act-architecture-scope")!;
    const origins = new Set(lessonCitations(lesson, getQuiz(lesson.quizId!)!).map((c) => c.origin));
    expect([...origins].sort()).toEqual(["body", "provision", "quiz"]);
  });
});

describe("lesson provisions table status", () => {
  const db = memoryDb();
  const statusOf = (slug: string, sourceId: string, pinpoint: string) =>
    withProvisionBasis(db, getLesson(slug)!.provisions).find((r) => r.sourceId === sourceId && r.pinpoint === pinpoint)!.basis.status;

  it("shows each row's provision basis, not the source record's status", () => {
    expect(statusOf("w2-l2-roles-value-chains", "eu-ai-act-2024-1689", "Art. 16")).toBe("VERIFIED");
    expect(statusOf("w2-l2-roles-value-chains", "eu-ai-omnibus-2026-1744", "Art. 1(12)")).toBe("VERIFIED");
    expect(statusOf("w2-l2-roles-value-chains", "eu-ai-act-2024-1689", "Art. 3(23)")).toBe("UNVERIFIED");
    // Week 1 rows get the same treatment: Art. 3(11) has no verified check on a VERIFIED record.
    expect(statusOf("w1-l1-ai-system-anatomy", "eu-ai-act-2024-1689", "Art. 3(11)")).toBe("UNVERIFIED");
  });

  it("a row whose source is missing from the library is UNVERIFIED", () => {
    expect(withProvisionBasis(db, [{ sourceId: "no-such-source", pinpoint: "Art. 1" }])[0].basis.status).toBe("UNVERIFIED");
  });
});

describe("lesson reading status", () => {
  const db = memoryDb();
  const statusOf = (sourceId: string, pinpoint: string) => withReadingBasis(db, [{ sourceId, pinpoint }])[0].basis.status;

  it("a reading whose pinpoint mixes verified and replaced provisions is not badged Verified", () => {
    // The w2-l2 primary reading on a VERIFIED record: Art. 3(5)-(8) and (23) have no check, and no check covers Art. 25 as a whole.
    const reading = getLesson("w2-l2-roles-value-chains")!.primaryReadings.find((r) => r.sourceId === "eu-ai-act-2024-1689")!;
    expect(reading.pinpoint).toBe("Art. 2(1); Art. 3(3)-(8), (23); Art. 16; Art. 25; Art. 43(4)");
    expect(statusOf(reading.sourceId, reading.pinpoint)).toBe("UNVERIFIED");
    expect(statusOf("eu-ai-act-2024-1689", "Art. 3(5)-(8), (23)")).toBe("UNVERIFIED");
    // A pinpoint naming a replaced paragraph reads at its recorded status.
    expect(statusOf("eu-ai-act-2024-1689", "Art. 16; Art. 25(2)")).toBe("REQUIRES_UPDATE");
  });

  it("a reading of only verified provisions is badged Verified", () => {
    expect(statusOf("eu-ai-omnibus-2026-1744", "Art. 1(12); Art. 1(38)(b)")).toBe("VERIFIED");
    expect(statusOf("eu-ai-act-2024-1689", "Art. 16; Art. 25(1)")).toBe("VERIFIED");
  });

  it("a pinpoint that names no provision keeps the record's own status", () => {
    expect(statusOf("ec-ai-act-policy-page", "Timeline")).toBe("VERIFIED");
    expect(statusOf("ec-guidelines-ai-system-definition", "Whole document")).toBe("VERIFIED");
    // The provisions table, by contrast, never treats free text as verified.
    expect(withProvisionBasis(db, [{ sourceId: "ec-ai-act-policy-page", pinpoint: "Timeline" }])[0].basis.status).toBe("UNVERIFIED");
  });

  it("Week 1 reading badges are unchanged, except the AI Act reading that names the unchecked Art. 3(11)", () => {
    const unverifiedOnPurpose = "w1-l1-ai-system-anatomy eu-ai-act-2024-1689 Art. 3(1), (3), (4), (11); Art. 2(1)";
    const records = new Map(getSourcesByIds(db, getWeek(1)!.lessons.flatMap((slug) => [...getLesson(slug)!.primaryReadings, ...getLesson(slug)!.secondaryReadings].map((r) => r.sourceId))));
    for (const slug of getWeek(1)!.lessons) {
      const lesson = getLesson(slug)!;
      for (const r of withReadingBasis(db, [...lesson.primaryReadings, ...lesson.secondaryReadings])) {
        const where = `${slug} ${r.sourceId} ${r.pinpoint}`;
        expect(r.basis.status, where).toBe(where === unverifiedOnPurpose ? "UNVERIFIED" : records.get(r.sourceId)!.verificationStatus);
      }
    }
  });

  it("papers, frameworks and executive orders keep the record badge even for a section pinpoint", () => {
    expect(statusOf("vaswani-2017-attention", "Abstract; Section 1")).toBe("VERIFIED");
    expect(statusOf("nist-ai-rmf-1-0", "Part 1, Section 3")).toBe("VERIFIED");
    expect(statusOf("us-eo-14179", "Secs. 1-5")).toBe("VERIFIED");
  });

  it("a reading whose source is missing from the library is UNVERIFIED", () => {
    expect(statusOf("no-such-source", "Whole document")).toBe("UNVERIFIED");
  });
});
