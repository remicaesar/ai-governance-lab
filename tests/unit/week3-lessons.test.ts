import { describe, expect, it } from "vitest";
import { getCaseExercise } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek, lessonCitations } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, provisionBasis } from "@/lib/services/provisions";
import { parseProvisions } from "@/lib/sources/provisions";
import { memoryDb } from "./helpers";

const L1 = "w3-l1-comparative-method";
const L2 = "w3-l2-uk-us-models";
const L3 = "w3-l3-turkiye-synthesis";
const WEEK3 = [L1, L2, L3];
const NOTE = "not yet verified in the library";

const paragraphs = (slug: string) => getLesson(slug)!.body.split(/\n\s*\n/);
/** True when some paragraph of the lesson names `named` and carries the not-yet-verified note. */
const namedAsUnverified = (slug: string, named: string) => paragraphs(slug).some((p) => p.includes(named) && p.includes(NOTE));

/**
 * Week 3 compares the EU, the UK, the US and Türkiye under the same rule as
 * Week 2: a lesson states as law only provisions recorded VERIFIED in the
 * library. Every provision cited in a provisions table, a `[[src:…]]` body
 * link or a quiz `sourceRef`, and every provision a reading names, resolves
 * VERIFIED through provisionBasis, except provisions rows flagged
 * `unverifiedShown`, which are badged with their own (lower) status and must
 * not resolve VERIFIED. Instruments read for this week but not yet signed off
 * (agent proposals) are named in the text with the not-yet-verified note.
 */
describe("Week 3 lessons", () => {
  const db = memoryDb();

  it("are listed in Week 3, which is full, and each parses with diagnostic questions, exercises and a quiz of at least seven questions", () => {
    const week = getWeek(3)!;
    expect(week.lessons).toEqual(WEEK3);
    expect(week.status).toBe("full");
    for (const slug of WEEK3) {
      const lesson = getLesson(slug);
      expect(lesson, slug).toBeDefined();
      expect(lesson!.week).toBe(3);
      expect(lesson!.socraticQuestions.length, slug).toBeGreaterThanOrEqual(4);
      expect(lesson!.exercises.length, slug).toBeGreaterThanOrEqual(3);
      const quiz = getQuiz(lesson!.quizId!);
      expect(quiz, slug).toBeDefined();
      expect(quiz!.lessonSlug).toBe(slug);
      expect(quiz!.questions.length).toBeGreaterThanOrEqual(7);
      expect(new Set(quiz!.questions.map((q) => q.id)).size).toBe(quiz!.questions.length);
      expect(quiz!.questions.filter((q) => q.sourceRef).length, `${slug}: every question has a sourceRef`).toBe(quiz!.questions.length);
    }
  });

  it("do not make the correct option the longest in more than a third of each quiz's questions", () => {
    for (const slug of WEEK3) {
      const qs = getQuiz(getLesson(slug)!.quizId!)!.questions;
      const longest = qs.filter((q) => {
        const len = (id: string) => q.options.find((o) => o.id === id)!.text.length;
        return q.options.every((o) => len(q.correct) >= o.text.length);
      });
      expect(longest.length, `${slug}: correct option longest in ${longest.map((q) => q.id).join(", ")}`).toBeLessThanOrEqual(Math.ceil(qs.length / 3));
    }
  });

  it("state the date of the law they rely on", () => {
    for (const slug of WEEK3) expect(getLesson(slug)!.body, slug).toContain("as of 10 December 2026");
  });

  it("every provision a Week 3 lesson cites, and every provision its readings name, resolves VERIFIED, except rows flagged as shown unverified", () => {
    for (const slug of WEEK3) {
      const lesson = getLesson(slug)!;
      const all = lessonCitations(lesson, getQuiz(lesson.quizId!)!);
      for (const c of all.filter((x) => x.unverifiedShown)) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} flagged row ${c.sourceId} ${c.pinpoint} is now verified: drop the flag`).not.toBe("VERIFIED");
      }
      const cites = all.filter((c) => !c.unverifiedShown);
      expect(cites.length, slug).toBeGreaterThan(8);
      const readings = [...lesson.primaryReadings, ...lesson.secondaryReadings].filter((r) => parseProvisions(r.pinpoint).structured);
      for (const c of [...cites, ...readings.map((r) => ({ origin: "reading", ...r }))]) {
        expect(provisionBasis(db, c.sourceId, c.pinpoint).status, `${slug} ${c.origin}: ${c.sourceId} ${c.pinpoint}`).toBe("VERIFIED");
      }
      const ids = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId);
      const records = getSourcesByIds(db, ids);
      for (const id of ids) expect(records.has(id), `${slug} ${id}`).toBe(true);
    }
  });

  it("lists the instruments read this week but not signed off, and the superseded Colorado act, as flagged rows badged with their own status", () => {
    const expected: [string, string, string, "VERIFIED" | "UNVERIFIED" | "REQUIRES_UPDATE", "provision" | "record"][] = [
      [L1, "coe-framework-convention-ai", "Signature, ratification and entry into force", "UNVERIFIED", "provision"],
      [L2, "uk-data-use-and-access-act-2025", "Sec. 80", "UNVERIFIED", "provision"],
      [L2, "uk-gdpr", "Arts. 22A-22D", "UNVERIFIED", "provision"],
      [L2, "us-eo-14365", "Sec. 3", "UNVERIFIED", "record"],
      [L2, "us-eo-14365", "Sec. 8", "UNVERIFIED", "record"],
      [L2, "us-colorado-sb24-205", "C.R.S. 6-1-1701 et seq. as enacted in 2024", "REQUIRES_UPDATE", "provision"],
      [L3, "tr-law-6698", "Art. 9", "UNVERIFIED", "provision"],
      [L3, "tr-law-6698", "Art. 10", "UNVERIFIED", "provision"],
      [L3, "tr-law-4054", "Art. 4", "UNVERIFIED", "provision"],
      [L3, "tr-law-4054", "Art. 6", "UNVERIFIED", "provision"],
    ];
    for (const [slug, src, p, status, scope] of expected) {
      const rows = getLesson(slug)!.provisions;
      const i = rows.findIndex((r) => r.sourceId === src && r.pinpoint === p);
      expect(i, `${slug} ${src} ${p}`).toBeGreaterThanOrEqual(0);
      expect(rows[i].unverifiedShown, p).toBe(true);
      expect(rows[i].why, `${src} ${p}`).toMatch(/Not yet verified in this library|Requires update/);
      expect(citationBadges(db, rows, "provision")[i], `${src} ${p}`).toMatchObject({ status, scope });
    }
  });

  it("lesson (a) compares the OECD definition with AI Act Art. 3(1) from verified text and treats the Council of Europe convention as unverified", () => {
    const lesson = getLesson(L1)!;
    for (const [src, p] of [
      ["eu-ai-act-2024-1689", "Art. 3(1)"],
      ["eu-ai-act-2024-1689", "Art. 2(1)(c)"],
      ["eu-ai-act-2024-1689", "Annex III point 5(b)"],
      ["eu-ai-act-2024-1689", "Art. 99(3)"],
      ["eu-ai-omnibus-2026-1744", "Art. 1(40)"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    const body = lesson.body;
    expect(body).toContain("[[src:oecd-ai-principles|");
    expect(body).toContain("infers, from the input it receives, how to generate outputs");
    expect(namedAsUnverified(L1, "CETS No. 225"), "Council of Europe convention").toBe(true);
    for (const nature of ["law", "proposal", "guidance", "interpretation"]) expect(body, nature).toContain(`**${nature}**`);
  });

  it("lesson (b) separates UK policy from UK law, and US executive policy from statute, naming every unsigned instrument as not yet verified", () => {
    const lesson = getLesson(L2)!;
    for (const [src, p] of [
      ["us-ecoa-15-usc-1691", "Sec. 1691(d)(2)"],
      ["us-reg-b-12-cfr-1002", "Sec. 1002.9(b)(2)"],
      ["us-fcra-15-usc-1681", "Sec. 1681m(a)"],
      ["us-ftc-act-s5", "Sec. 45(a)(1)"],
      ["us-eo-14148", "Sec. 2"],
      ["us-colorado-sb26-189", "Sec. 1"],
      ["us-colorado-sb26-189", "Sec. 5"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    const ps = paragraphs(L2);
    expect(ps.some((p) => p.includes("five") && p.includes("[[src:uk-ai-regulation-response-2024|") && /not legislation/.test(p)), "UK principles labelled as policy").toBe(true);
    for (const named of ["Data (Use and Access) Act 2025", "Executive Order 14365", "Executive Order 14409", "SB 53", "RAISE Act", "Suppression of Accuracy"]) {
      expect(namedAsUnverified(L2, named), named).toBe(true);
    }
    const colorado = ps.find((p) => p.includes("|Sec. 5]]") && p.includes("us-colorado-sb26-189"))!;
    expect(colorado, "SB26-189 timing paragraph").toBeDefined();
    expect(colorado).toContain("1 January 2027");
    expect(ps.some((p) => p.includes("SB24-205") && /requires update/i.test(p)), "SB24-205 badged requires update").toBe(true);
    expect(ps.some((p) => p.includes("Executive Order 14365") && p.includes("*Interpretation") && /preempt/.test(p)), "preemption labelled interpretation").toBe(true);
    expect(lesson.exercises.some((e) => e.prompt.includes("Exercise 2") && e.prompt.includes("employment screening")), "reuses the employment case's Week 3 exercise").toBe(true);
    expect(getCaseExercise("employment-screening", "us-comparative")!.week).toBe(3);
  });

  it("lesson (c) teaches Law No. 6698 from its verified articles, quotes Art. 11(1)(g) in Turkish with a labelled translation, and records what could not be verified", () => {
    const lesson = getLesson(L3)!;
    for (const [src, p] of [
      ["tr-law-6698", "Art. 3"],
      ["tr-law-6698", "Art. 4"],
      ["tr-law-6698", "Art. 5"],
      ["tr-law-6698", "Art. 6"],
      ["tr-law-6698", "Art. 11(1)(g)"],
      ["eu-gdpr-2016-679", "Art. 22(1)-(4)"],
    ] as const) {
      expect(lesson.provisions.some((r) => r.sourceId === src && r.pinpoint === p), `${src} ${p}`).toBe(true);
      expect(provisionBasis(db, src, p).status, `${src} ${p}`).toBe("VERIFIED");
    }
    const body = lesson.body;
    expect(body).toContain("münhasıran otomatik sistemler vasıtasıyla analiz edilmesi");
    expect(body).toMatch(/[Uu]nofficial translation/);
    expect(namedAsUnverified(L3, "Art. 9"), "Art. 9").toBe(true);
    expect(namedAsUnverified(L3, "Law No. 4054"), "Law No. 4054").toBe(true);
    expect(namedAsUnverified(L3, "Art. 22A"), "UK Art. 22A").toBe(true);
    const bill = paragraphs(L3).find((p) => p.includes("[[src:tr-ai-bill-proposal|"))!;
    expect(bill).toMatch(/committee/);
    expect(bill).toContain("10 December 2026");
    expect(body).toMatch(/What could not be verified/);
  });

  it("the week's assignment is the Quillmere comparative note, with a marking guide per jurisdiction", () => {
    const week = getWeek(3)!;
    expect(week.assignment.exerciseRef).toEqual({ caseId: "fintech-credit-scoring", exerciseId: "comparative-note-2c" });
    const ex = getCaseExercise("fintech-credit-scoring", "comparative-note-2c")!;
    expect(ex, "exercise").toBeTruthy();
    expect(ex.week).toBe(3);
    expect(ex.links.some((l) => l.target === "wizard" && l.system === "qpd-engine")).toBe(true);
    expect(ex.rubric.map((r) => r.id)).toEqual(["eu", "uk", "us", "tr", "method", "mistakes", "sources"]);
    const byId = Object.fromEntries(ex.rubric.map((r) => [r.id, r.description]));
    expect(byId.eu).toMatch(/Annex III point 5\(b\)[\s\S]*Art\. 6\(3\)[\s\S]*2 December 2027[\s\S]*GDPR Art\. 22/);
    expect(byId.uk).toMatch(/five[\s\S]*principles[\s\S]*Art\. 22A[\s\S]*not yet verified in the library/);
    expect(byId.us).toMatch(/1691\(d\)\(2\)[\s\S]*1002\.9\(b\)\(2\)[\s\S]*SB26-189[\s\S]*1 January 2027[\s\S]*Executive Order 14365/);
    expect(byId.tr).toMatch(/11\(1\)\(g\)[\s\S]*Art\. 9[\s\S]*2\/2234/);
    for (const r of ex.rubric.slice(0, 4)) expect(r.description, r.id).toMatch(/4 points[\s\S]*2-3 points[\s\S]*0-1/);
    const lesson = getLesson(L3)!;
    expect(lesson.exercises.some((e) => e.prompt.includes("Exercise 2c"))).toBe(true);
  });

  it("the week's reading notes never call a VERIFIED record unverified", () => {
    const week = getWeek(3)!;
    const records = getSourcesByIds(db, week.readings.map((r) => r.sourceId));
    for (const r of week.readings) {
      const status = records.get(r.sourceId)!.verificationStatus;
      if (/UNVERIFIED/.test(r.note)) expect(status, r.sourceId).not.toBe("VERIFIED");
    }
  });
});
