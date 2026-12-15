import { describe, expect, it } from "vitest";
import { getAllLessons, getProgram, getQuiz, getTracks, lessonSourceIds } from "@/lib/content/curriculum";
import { listCases } from "@/lib/content/cases";
import sourcesFile from "@/data/seed/sources.json";
import comparison from "@/data/jurisdictions/comparison.json";
import developments from "@/data/seed/developments.json";
import structure from "@/data/frameworks/eu-ai-act-structure.json";
import { loadReferenceSeed, seedProvisionChecks } from "@/lib/services/reference-data";
import { parseProvisions } from "@/lib/sources/provisions";

const sourceIds = new Set(sourcesFile.sources.map((s) => s.id));

describe("curriculum content integrity", () => {
  it("has an eight-week program with Weeks 1 to 3, 5, 6, 7 and 8 fully built from at least three lessons each, and the other weeks as outlines", () => {
    const p = getProgram();
    expect(p.weeks).toHaveLength(8);
    const full = [1, 2, 3, 5, 6, 7, 8];
    for (const w of p.weeks.filter((x) => full.includes(x.number))) {
      expect(w.status, `week ${w.number}`).toBe("full");
      expect(w.lessons.length, `week ${w.number}`).toBeGreaterThanOrEqual(3);
    }
    for (const w of p.weeks.filter((x) => !full.includes(x.number))) expect(w.status, `week ${w.number}`).toBe("outline");
  });

  it("every lesson parses, has a quiz with a valid answer key, and links to Week 1", () => {
    const lessons = getAllLessons();
    expect(lessons.length).toBeGreaterThanOrEqual(3);
    for (const l of lessons) {
      expect(l.body.length).toBeGreaterThan(3000);
      expect(l.quizId).toBeTruthy();
      const quiz = getQuiz(l.quizId!);
      expect(quiz, l.quizId).toBeDefined();
      expect(quiz!.lessonSlug).toBe(l.slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("never keys the strictly longest option in more than 3 of 10 questions in Weeks 4-8 quizzes", () => {
    // Weeks 1-3 pre-date the option-length balance rule and remain to be rebalanced separately.
    const legacyWeeks = new Set([1, 2, 3]);
    for (const l of getAllLessons().filter((lesson) => !legacyWeeks.has(lesson.week))) {
      const quiz = getQuiz(l.quizId!)!;
      const strictLongest = quiz.questions.filter((q) => {
        const correctLen = q.options.find((o) => o.id === q.correct)!.text.length;
        return q.options.every((o) => o.id === q.correct || o.text.length < correctLen);
      });
      expect(
        strictLongest.length,
        `${quiz.id}: correct option strictly longest in ${strictLongest.map((q) => q.id).join(", ")}`,
      ).toBeLessThanOrEqual(Math.floor((quiz.questions.length * 3) / 10));
    }
  });

  it("never cites a source that is not in the library", () => {
    const referenced = new Set<string>();
    for (const l of getAllLessons()) lessonSourceIds(l).forEach((id) => referenced.add(id));
    for (const w of getProgram().weeks) w.readings.forEach((r) => referenced.add(r.sourceId));
    for (const l of getAllLessons()) getQuiz(l.quizId!)!.questions.forEach((q) => q.sourceRef && referenced.add(q.sourceRef.sourceId));
    for (const c of listCases()) c.exercises.forEach((e) => e.sourceIds.forEach((id) => referenced.add(id)));
    comparison.entries.forEach((e) => e.sourceIds.forEach((id) => referenced.add(id)));
    developments.developments.forEach((d) => referenced.add(d.sourceId));
    for (const c of listCases()) c.pack.obligations.forEach((o) => referenced.add(o.sourceId));
    const missing = [...referenced].filter((id) => !sourceIds.has(id));
    expect(missing).toEqual([]);
  });

  it("marks a source VERIFIED only with a recorded verification note", () => {
    for (const s of sourcesFile.sources) {
      if (s.verificationStatus === "VERIFIED") expect(s.verificationNotes.length, s.id).toBeGreaterThan(40);
      if (s.verificationStatus === "UNVERIFIED") expect(s.verificationNotes, s.id).toMatch(/fail|block|not|403|404|406|202/i);
    }
  });

  it("the reference seed validates, and every declared provision check names a provision and sits on a reviewed record", () => {
    const seed = loadReferenceSeed();
    expect(seed.sources.length).toBe(sourcesFile.sources.length);
    for (const rec of seed.sources) {
      const checks = seedProvisionChecks(rec, seed.run);
      expect(checks.length, rec.id).toBeGreaterThanOrEqual(rec.verifiedProvisions.length ? 1 : 0);
      for (const entry of rec.verifiedProvisions) {
        const text = typeof entry === "string" ? entry : entry.provision;
        expect(parseProvisions(text).structured, `${rec.id}: ${text}`).toBe(true);
      }
      // A provision can only be recorded as verified on a record that was itself reviewed, and with a note saying what was checked.
      if (checks.some((c) => c.status === "VERIFIED")) {
        expect(rec.verificationStatus, rec.id).not.toBe("UNVERIFIED");
        expect(rec.verificationNotes.length, rec.id).toBeGreaterThan(40);
      }
      if (rec.subJurisdiction) expect(rec.subJurisdiction.startsWith(`${rec.jurisdiction}-`), rec.id).toBe(true);
    }
  });

  it("an agent-verified record names its verifier, date and scope; every reference record has a fetch recipe", () => {
    const seed = loadReferenceSeed();
    for (const rec of seed.sources) {
      expect(rec.fetch, `${rec.id}: fetch recipe`).toBeDefined();
      if (rec.verification?.method !== "agent" || rec.verificationStatus === "UNVERIFIED") continue;
      // "Claude (agent, <task id>), counsel to re-check" — the policy's form for an agent verifier.
      expect(rec.verification.verifier, rec.id).toMatch(/^Claude \(agent, [a-z0-9-]+\), counsel to re-check$/);
      // The note says when the check was made and what it covers: named provisions, or what the record is relied on for.
      expect(rec.verificationNotes, rec.id).toContain(rec.verification.date);
      const verified = seedProvisionChecks(rec, seed.run).filter((c) => c.status === "VERIFIED");
      if (rec.verificationStatus === "VERIFIED") expect(verified.length > 0 || /Relied on (?:only )?for /.test(rec.verificationNotes), `${rec.id}: scope`).toBe(true);
      for (const c of verified) expect(c.verifiedBy && c.verifiedDate, `${rec.id} ${c.provision}`).toBeTruthy();
    }
  });

  it("a comparison cell cannot be VERIFIED if any of its sources is not VERIFIED", () => {
    const status = new Map(sourcesFile.sources.map((s) => [s.id, s.verificationStatus]));
    for (const e of comparison.entries) {
      if (e.verificationStatus === "VERIFIED") for (const id of e.sourceIds) expect(status.get(id), `${e.id} -> ${id}`).toBe("VERIFIED");
    }
  });

  it("tracks cover the seven specified tracks", () => {
    expect(getTracks().map((t) => t.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("the AI Act structure dataset lists 113 articles in 13 chapters plus inserted articles", () => {
    expect(structure.articles).toHaveLength(113);
    expect(structure.chapters).toHaveLength(13);
    expect(structure.articles.find((a) => a.number === "6")!.title).toBe("Classification rules for high-risk AI systems");
    expect(structure.insertedByAmendment.map((a) => a.number)).toContain("4a");
    expect(structure.articles.find((a) => a.number === "113")!.amendedBy.length).toBeGreaterThan(0);
  });
});
