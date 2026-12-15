import { describe, expect, it } from "vitest";
import { getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const L1 = "w8-l1-research-methods";
const L2 = "w8-l2-question-literature-map";
const L3 = "w8-l3-argument-review-defence";
const WEEK8 = [L1, L2, L3];
const NOTE = "not yet verified in the library";
const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const QUILLMERE = "fintech-credit-scoring";
/** GDPR Art. 4(4) as published in the Official Journal (OJ L 119, 4.5.2016), the text Art. 3(52) of the AI Act adopts. */
const PROFILING = "any form of automated processing of personal data consisting of the use of personal data to evaluate certain personal aspects relating to a natural person";
const BANDS = /4 points[\s\S]*2-3 points[\s\S]*0-1/;

const paragraphs = (slug: string) => getLesson(slug)!.body.split(/\n\s*\n/);
/** True when some paragraph of the lesson names `named` and carries the not-yet-verified note. */
const namedAsUnverified = (slug: string, named: string) => paragraphs(slug).some((p) => p.includes(named) && p.includes(NOTE));

/**
 * Week 8 is the supervised capstone (research methods; question, proposal and
 * literature map; argument, review, defence and the portfolio self-audit),
 * written under the Week 2 rule: a lesson states as law only provisions
 * recorded VERIFIED in the library. Every provision cited in a provisions
 * table, a `[[src:…]]` body link or a quiz `sourceRef`, and every provision a
 * reading names, resolves VERIFIED through provisionBasis, except provisions
 * rows flagged `unverifiedShown`, which are badged with their own (lower)
 * status and must not resolve VERIFIED. The methods literature is verified for
 * identification and abstract only, and the lessons cite it for no more.
 */
describe("Week 8 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 8, which is full, and each parses with diagnostic questions, exercises and a quiz of ten questions, each with a sourceRef", () => {
    const week = getWeek(8)!;
    expect(week.lessons).toEqual(WEEK8);
    expect(week.status).toBe("full");
    for (const slug of WEEK8) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(8);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      expect(lesson!.exercises.length, slug).toBeGreaterThanOrEqual(3);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(10);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
      expect(quiz!.questions.filter((q) => q.sourceRef).length, `${slug}: every question has a sourceRef`).toBe(quiz!.questions.length);
      for (const q of quiz!.questions) expect(q.options.some((o) => o.id === q.correct), `${slug} ${q.id}`).toBe(true);
    }
  });

  it("meet the week's quiz blueprint, spread the answer key, and do not make the correct option the longest in more than three questions per quiz", () => {
    const questions = WEEK8.flatMap((slug) => getQuiz(getLesson(slug)!.quizId!)!.questions);
    const share = (c: string) => questions.filter((q) => q.competency === c).length / questions.length;
    expect(share("RESEARCH_METHODOLOGY")).toBeGreaterThanOrEqual(0.4);
    expect(share("POLICY_ANALYSIS")).toBeGreaterThanOrEqual(0.2);
    expect(share("LEGAL_ANALYSIS")).toBeGreaterThanOrEqual(0.2);
    expect(share("GOVERNANCE_DESIGN")).toBeGreaterThanOrEqual(0.1);
    for (const slug of WEEK8) {
      const qs = getQuiz(getLesson(slug)!.quizId!)!.questions;
      // Every quiz assesses at least three competencies, so no single answer swings a competency on its own.
      expect(new Set(qs.map((q) => q.competency)).size, slug).toBeGreaterThanOrEqual(3);
      // Every letter is the answer at least twice, and none more than three times in ten.
      for (const letter of ["a", "b", "c", "d"]) {
        const n = qs.filter((q) => q.correct === letter).length;
        expect(n, `${slug} ${letter}`).toBeGreaterThanOrEqual(2);
        expect(n, `${slug} ${letter}`).toBeLessThanOrEqual(3);
      }
      const longest = qs.filter((q) => {
        const len = (id: string) => q.options.find((o) => o.id === id)!.text.length;
        return q.options.every((o) => o.id === q.correct || len(o.id) < len(q.correct));
      }).length;
      expect(longest, `${slug}: correct option strictly longest`).toBeLessThanOrEqual(3);
    }
  });

  it("state the date of the law they rely on", () => {
    for (const slug of WEEK8) expect(getLesson(slug)!.body, slug).toContain("as of 10 December 2026");
  });

  it("every provision a Week 8 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK8) {
      const lesson = getLesson(slug)!;
      const all = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      for (const c of all.filter((x) => x.unverifiedShown)) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} flagged row ${c.sourceId} ${c.pinpoint} is now verified: drop the flag`).not.toBe("VERIFIED");
      }
      const cites = all.filter((c) => !c.unverifiedShown);
      expect(cites.length, slug).toBeGreaterThan(12);
      const readings = [...lesson.primaryReadings, ...lesson.secondaryReadings].filter((r) => parseProvisions(r.pinpoint).structured);
      for (const c of [...cites, ...readings.map((r) => ({ origin: "reading", ...r }))]) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`).toBe("VERIFIED");
      }
      const ids = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId);
      const records = getSourcesByIds(db, ids);
      for (const id of ids) expect(records.has(id), `${slug} ${id}`).toBe(true);
      // A reading note never calls a VERIFIED record unverified.
      for (const r of [...lesson.primaryReadings, ...lesson.secondaryReadings]) {
        if (/UNVERIFIED/.test(r.note)) expect(records.get(r.sourceId)!.verificationStatus, `${slug} ${r.sourceId}`).not.toBe("VERIFIED");
      }
    }
  });

  it("lists the provisions held unverified as flagged rows badged with their own status", () => {
    const expected: [string, string, string, "UNVERIFIED" | "REQUIRES_UPDATE"][] = [
      [L1, "tr-law-4054", "Art. 4", "UNVERIFIED"],
      [L2, "tr-law-6698", "Art. 9", "UNVERIFIED"],
      [L2, "eu-pld-2024-2853", "Art. 10", "UNVERIFIED"],
    ];
    for (const [slug, src, p, status] of expected) {
      const rows = getLesson(slug)!.provisions;
      const i = rows.findIndex((r) => r.sourceId === src && r.pinpoint === p);
      expect(i, `${slug} ${src} ${p}`).toBeGreaterThanOrEqual(0);
      expect(rows[i].unverifiedShown, p).toBe(true);
      expect(rows[i].why, `${src} ${p}`).toMatch(/Not yet verified in this library/);
      expect(citationBadges(db, rows, "provision")[i], `${src} ${p}`).toMatchObject({ status, scope: "provision" });
    }
  });

  const cited = (slug: string, pairs: readonly (readonly [string, string])[]) => {
    const lesson = getLesson(slug)!;
    for (const [src, p] of pairs) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p && !r.unverifiedShown), `${slug} ${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
  };

  it("lesson (a) sets six methods side by side, reads the Commission's impact assessment as a researcher, and teaches Art. 112 from verified text", () => {
    cited(L1, [
      [AIA, "Art. 6(3)"],
      [AIA, "Art. 6(4)"],
      [AIA, "Art. 80(1)"],
      [AIA, "Art. 80(7)"],
      [AIA, "Art. 99(3)"],
      [AIA, "Art. 112(1)"],
      [AIA, "Art. 112(2)"],
      [AIA, "Art. 112(3)"],
      [AIA, "Art. 112(4)"],
      [AIA, "Art. 112(11)"],
      ["eu-gdpr-2016-679", "Art. 22(1)"],
      ["tr-law-6698", "Art. 11(1)(g)"],
      ["cjeu-c-634-21", "GDPR Art. 22(1)"],
      [OMNIBUS, "Art. 1(40)"],
      ["eu-gdpr-2016-679", "Art. 4(4)"],
    ]);
    const body = getLesson(L1)!.body;
    for (const method of ["Doctrinal", "Comparative functional", "Socio-legal and empirical", "Law and economics", "Normative", "Computational"]) expect(body, method).toContain(method);
    // Art. 112 quoted from the text, with its dates.
    expect(body).toContain("shall assess the need for amendment of the list set out in Annex III");
    expect(body).toContain("the number of undertakings that enter the market after the entry into application of this Regulation, and how many of them are SMEs");
    for (const date of ["2 August 2028", "2 August 2029"]) expect(body, date).toContain(date);
    // The impact assessment: options, criteria and preferred option, cited without a provision label.
    expect(body).toContain("[[src:ec-ai-act-impact-assessment-2021|");
    expect(body).toContain("the preferred option is option 3+, a regulatory framework for high-risk AI applications");
    expect(body).toContain("cost-benefit ratio of each policy options");
    // Methods scholarship is cited for its abstract only.
    for (const paper of ["epstein-king-2002-rules-of-inference", "michaels-2006-functional-method", "schrepel-2021-computational-antitrust", "kleinberg-2016-tradeoffs"]) expect(body, paper).toContain(`[[src:${paper}|Abstract]]`);
    expect(body).toContain("a weak tool for evaluating and unifying laws");
    expect(namedAsUnverified(L1, "Hutchinson and Duncan"), "blocked doctrinal reading").toBe(true);
    expect(namedAsUnverified(L1, "Law No. 4054"), "Law No. 4054").toBe(true);
    expect(paragraphs(L1).some((p) => p.includes("*Interpretation:*") && p.includes("Art. 80(7)")), "deterrence reading labelled").toBe(true);
  });

  it("lesson (b) tests the candidate topics, teaches the proposal and the literature map, and handles blocked, paywalled and partly verified sources", () => {
    cited(L2, [
      [AIA, "Art. 6(3)"],
      [AIA, "Art. 6(4)"],
      [AIA, "Art. 49(2)"],
      [AIA, "Annex III point 5(b)"],
      [AIA, "Art. 50(1)"],
      [OMNIBUS, "Art. 1(40)"],
      [OMNIBUS, "Art. 1(42)"],
      ["cjeu-c-634-21", "GDPR Art. 22(1)"],
      ["eu-gdpr-2016-679", "Art. 22(1)-(4)"],
      ["eu-ccd2-2023-2225", "Art. 18(3)"],
      ["tr-law-6698", "Art. 11(1)(g)"],
      ["eu-pld-2024-2853", "Art. 4(1)"],
      ["eu-pld-2024-2853", "Art. 2(1)"],
      ["us-reg-e-12-cfr-1005", "Sec. 1005.11(a)(1)"],
      ["eu-ai-act-consolidated", "Art. 113"],
    ]);
    const body = getLesson(L2)!.body;
    for (const test of ["Contestable", "Not a lookup", "Answerable", "Significant", "Bounded"]) expect(body, test).toContain(`**${test}`);
    for (const topic of ["Art. 6(3) self-assessment", "C-634/21", "Law 6698", "Algorithmic collusion", "agentic payments"]) expect(body, topic).toContain(topic);
    expect(body).toContain("27 July 2026");
    expect(body).toContain("[[src:page-2021-prisma-2020|Abstract]]");
    expect(body).toContain("for its identification and for the abstract only");
    expect(body).toMatch(/Unofficial translation/);
    expect(namedAsUnverified(L2, "Law No. 6698 Art. 9"), "Law No. 6698 Art. 9").toBe(true);
    expect(paragraphs(L2).some((p) => p.includes("PLD Arts. 8 and 10") && p.includes(NOTE)), "PLD liability rules").toBe(true);
    expect(getLesson(L2)!.exercises.some((e) => e.prompt.includes("Exercise 6")), "links the gate-1 proposal").toBe(true);
  });

  it("lesson (c) teaches the argument, the steelman from verified text, review, the defence rubric and the self-audit by BoK code only", () => {
    cited(L3, [
      [AIA, "Art. 6(3)"],
      [AIA, "Art. 6(4)"],
      [AIA, "Art. 80(1)"],
      [AIA, "Art. 80(7)"],
      [AIA, "Art. 112(3)"],
      [AIA, "Art. 112(13)"],
      [AIA, "Art. 3(52)"],
      [OMNIBUS, "Art. 1(42)"],
      [OMNIBUS, "Art. 1(40)"],
      ["eu-gdpr-2016-679", "Art. 4(4)"],
    ]);
    const body = getLesson(L3)!.body;
    expect(body).toContain("Section-by-section outline with the claim each section establishes and its sources.");
    expect(body).toMatch(/strongest objection/i);
    expect(body).toContain("Claude (view, not a grade)");
    expect(body).toContain("model grading is not offered");
    // The defence rubric and the self-audit criteria are written out, with bands.
    expect(body).toMatch(/\| Criterion \| 4 points \| 2-3 points \| 0-1 point \|/);
    for (const c of ["Mapped", "Evidenced", "Honest about thin evidence", "Gaps named", "Planned"]) expect(body, c).toContain(`**${c}.**`);
    expect(body).toContain("fewer than six quiz items");
    // The BoK is cited by code only, with its status.
    expect(body).toMatch(/I\.A to IV\.C/);
    expect(body).toMatch(/performance indicators/);
    // GDPR Art. 4(4) was verified on 2026-12-10 (agent check, counsel to re-check): the profiling
    // definition is quoted from the official text, and no paragraph or quiz calls it unverified.
    expect(body).toContain(PROFILING);
    expect(namedAsUnverified(L3, "Law No. 4054"), "unverified-dependency example").toBe(true);
    expect(getLesson(L3)!.exercises.some((e) => e.prompt.includes("Exercise 7")), "links the capstone exercise").toBe(true);
  });

  it("teach the GDPR definition of profiling (Art. 4(4)) as verified law and never call it unverified", () => {
    expect(provisionBasis(db, "eu-gdpr-2016-679", "Art. 4(4)").status).toBe("VERIFIED");
    expect(getLesson(L1)!.body).toContain(PROFILING);
    for (const slug of WEEK8) {
      for (const s of getLesson(slug)!.body.split(/(?<=[.:;])\s+/)) expect(/profiling/i.test(s) && /not yet verified|unverified/i.test(s), `${slug}: ${s.slice(0, 80)}`).toBe(false);
      for (const row of getLesson(slug)!.provisions.filter((r) => r.sourceId === "eu-gdpr-2016-679")) expect(row.pinpoint, slug).not.toBe("Art. 4");
      for (const q of getQuiz(getLesson(slug)!.quizId!)!.questions) {
        const text = [q.prompt, q.explanation, ...q.options.map((o) => o.text)].join(" ");
        expect(/profiling/i.test(text) && /not (yet )?verified/.test(text), `${slug} ${q.id}`).toBe(false);
      }
    }
    for (const id of ["capstone-proposal-8", "capstone-paper-8"]) {
      const ex = getCaseExercise(QUILLMERE, id)!;
      expect(ex.rubric.map((r) => r.description).join(" "), id).not.toMatch(/GDPR definition of profiling/);
    }
  });

  it("the week's assignment is the capstone paper, and the proposal and the paper each have a marking-guide rubric", () => {
    const week = getWeek(8)!;
    expect(week.assignment.exerciseRef).toEqual({ caseId: QUILLMERE, exerciseId: "capstone-paper-8" });

    const proposal = getCaseExercise(QUILLMERE, "capstone-proposal-8")!;
    expect(proposal.week).toBe(8);
    expect(proposal.rubric.map((r) => r.id)).toEqual(["question", "knowledge", "gap", "method", "feasibility", "mistakes", "sources"]);
    for (const r of proposal.rubric.slice(0, 5)) expect(r.description, r.id).toMatch(BANDS);
    expect(proposal.rubric.find((r) => r.id === "question")!.description).toMatch(/lookup[\s\S]*2 December 2027/);

    const paper = getCaseExercise(QUILLMERE, "capstone-paper-8")!;
    expect(paper.week).toBe(8);
    expect(paper.rubric.map((r) => r.id)).toEqual(["contribution", "method", "law", "argument", "steelman", "form", "defence", "mistakes", "sources"]);
    for (const r of paper.rubric.slice(0, 7)) expect(r.description, r.id).toMatch(BANDS);
    expect(paper.rubric.find((r) => r.id === "steelman")!.description).toMatch(/Art\. 6\(4\)[\s\S]*Art\. 80\(1\)[\s\S]*Art\. 80\(7\)/);
    expect(paper.prompt).toMatch(/named human reviewer/);
    expect(paper.prompt).toMatch(/the app produces no grade/);

    for (const ex of [proposal, paper]) {
      expect(ex.prompt, ex.id).toMatch(/before you read the rubric/);
      expect(ex.rubric.find((r) => r.id === "sources")!.description, ex.id).toMatch(/not yet verified/);
      expect(ex.rubric.find((r) => r.id === "mistakes")!.description, ex.id).toMatch(/^Start at 4/);
    }
  });

  it("the week's reading notes never call a VERIFIED record unverified, and the new methods records are verified for identification and abstract only", () => {
    const week = getWeek(8)!;
    const records = getSourcesByIds(db, week.readings.map((r) => r.sourceId));
    for (const r of week.readings) {
      const status = records.get(r.sourceId)!.verificationStatus;
      if (/UNVERIFIED/.test(r.note)) expect(status, r.sourceId).not.toBe("VERIFIED");
    }
    for (const id of ["epstein-king-2002-rules-of-inference", "michaels-2006-functional-method", "schrepel-2021-computational-antitrust", "page-2021-prisma-2020"]) {
      const rec = records.get(id)!;
      expect(rec.verificationStatus, id).toBe("VERIFIED");
      expect(rec.verificationNotes, id).toMatch(/Relied on for identification and for the abstract only/);
    }
    expect(records.get("hutchinson-duncan-2012-doctrinal")!.verificationStatus).toBe("UNVERIFIED");
    expect(records.get("ec-ai-act-impact-assessment-2021")!.verificationNotes).toMatch(/no cost figure or estimate in the document is relied on/);
  });
});
