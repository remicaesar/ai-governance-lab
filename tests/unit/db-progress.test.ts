import developmentsFile from "@/data/seed/developments.json";
import { describe, expect, it } from "vitest";
import { openDatabase } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { getQuiz } from "@/lib/content/curriculum";
import { listCases } from "@/lib/content/cases";
import * as progress from "@/lib/services/progress";
import { seedReferenceData } from "@/lib/db/seed";
import { memoryDb, tempDbFile } from "./helpers";

describe("migrations and reference seed", () => {
  it("seeds reference data and no learning progress", () => {
    const db = memoryDb();
    expect(db.select().from(s.sources).all().length).toBeGreaterThanOrEqual(40);
    // Only the fictional case packs' systems.
    expect(db.select().from(s.aiSystems).all()).toHaveLength(listCases().reduce((n, c) => n + c.pack.systems.length, 0));
    expect(db.select().from(s.lessonProgress).all()).toHaveLength(0);
    expect(db.select().from(s.quizAttempts).all()).toHaveLength(0);
    expect(db.select().from(s.writtenWork).all()).toHaveLength(0);
    expect(db.select().from(s.journalEntries).all()).toHaveLength(0);
  });
  it("is idempotent and never overwrites user edits", () => {
    const db = memoryDb();
    db.update(s.sources).set({ notes: "my edit" }).run();
    const before = db.select().from(s.sources).all().length;
    seedReferenceData(db);
    seedReferenceData(db);
    expect(db.select().from(s.sources).all().length).toBe(before);
    expect(db.select().from(s.organizations).all()).toHaveLength(listCases().length);
    expect(db.select().from(s.regulatoryDevelopments).all().length).toBe(developmentsFile.developments.length);
    expect(db.select().from(s.sources).all().every((r) => r.notes === "my edit")).toBe(true);
  });
});

describe("learning progress", () => {
  it("stores a graded quiz attempt with per-question results", () => {
    const db = memoryDb();
    const quiz = getQuiz("w1-l1-quiz")!;
    const answers = Object.fromEntries(quiz.questions.map((q) => [q.id, q.correct]));
    answers[quiz.questions[0].id] = "zzz";
    const r = progress.submitQuizAttempt(db, quiz, { ...answers, injected: "x" });
    expect(r.score).toBe(quiz.questions.length - 1);
    const stored = progress.listQuizAttempts(db, quiz.id);
    expect(stored).toHaveLength(1);
    expect(stored[0].answers).not.toHaveProperty("injected");
    expect(stored[0].perQuestion[0].correct).toBe(false);
    expect(progress.getLessonProgress(db, quiz.lessonSlug)?.status).toBe("in_progress");
  });

  it("saves written work, keeps revisions and ignores no-op saves", () => {
    const db = memoryDb();
    const base = { kind: "case_exercise", contextType: "case_study", contextId: "fintech-credit-scoring", exerciseId: "issue-spotting-1", title: "Memo" };
    const a = progress.saveWrittenWork(db, { ...base, body: "first draft words" });
    const b = progress.saveWrittenWork(db, { ...base, body: "first draft words" });
    const c = progress.saveWrittenWork(db, { ...base, body: "second draft with more words" });
    expect(a.id).toBe(b.id);
    expect(b.changed).toBe(false);
    expect(c.changed).toBe(true);
    expect(progress.listRevisions(db, a.id)).toHaveLength(2);
    expect(progress.getWrittenWork(db, a.id)?.wordCount).toBe(5);
  });

  it("completes lessons and study sessions with a journal entry", () => {
    const db = memoryDb();
    progress.setLessonCompleted(db, "w1-l1-ai-system-anatomy", true);
    expect(progress.getLessonProgress(db, "w1-l1-ai-system-anatomy")?.completedAt).toBeTruthy();
    const sess = progress.startSession(db, "Week 1");
    expect(progress.startSession(db, "other").id).toBe(sess.id); // only one open session
    progress.completeSession(db, sess.id, { summary: "done", studied: "Lesson 1", struggles: "Art. 6(3)", nextSteps: "Lesson 2" });
    expect(progress.getOpenSession(db)).toBeNull();
    expect(progress.listJournal(db)[0]).toMatchObject({ studied: "Lesson 1", sessionId: sess.id });
  });

  it("validates self-ratings and keeps them separate from assessed competency", () => {
    const db = memoryDb();
    expect(() => progress.addSelfRating(db, "LEGAL_ANALYSIS", 6, "")).toThrow();
    progress.addSelfRating(db, "LEGAL_ANALYSIS", 4, "");
    const d = progress.dashboardData(db, { 1: ["w1-l1-ai-system-anatomy"] });
    expect(d.selfRatings.LEGAL_ANALYSIS?.rating).toBe(4);
    expect(d.assessed.find((a) => a.competency === "LEGAL_ANALYSIS")?.percent).toBeNull();
  });

  it("persists the whole first-journey record across a close and reopen of the database file (restart)", () => {
    const { file, cleanup } = tempDbFile();
    try {
      const db1 = openDatabase(file);
      const quiz = getQuiz("w1-l2-quiz")!;
      progress.submitQuizAttempt(db1, quiz, { [quiz.questions[0].id]: quiz.questions[0].correct });
      progress.saveWrittenWork(db1, { kind: "case_exercise", contextType: "case_study", contextId: "fintech-credit-scoring", exerciseId: "issue-spotting-1", title: "Memo", body: "persisted answer" });
      const sess = progress.startSession(db1, "Week 1");
      progress.completeSession(db1, sess.id, { summary: "", studied: "x", struggles: "", nextSteps: "" });
      progress.setLessonCompleted(db1, quiz.lessonSlug, true);
      db1.$client.close();

      const db2 = openDatabase(file);
      expect(progress.listQuizAttempts(db2)).toHaveLength(1);
      expect(progress.listWrittenWork(db2)[0].body).toBe("persisted answer");
      expect(progress.listSessions(db2)[0].status).toBe("completed");
      expect(progress.getLessonProgress(db2, quiz.lessonSlug)?.status).toBe("completed");
      db2.$client.close();
    } finally {
      cleanup();
    }
  });
});
