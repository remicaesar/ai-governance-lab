import { describe, expect, it } from "vitest";
import { getCase } from "@/lib/content/cases";
import { getLesson, getQuiz, getWeek } from "@/lib/content/curriculum";
import { listProvisionChecks, provisionBasis, provisionRefs } from "@/lib/services/provisions";
import { loadReferenceSeed } from "@/lib/services/reference-data";
import { catalogueStatus } from "@/lib/tide/provision-catalogue";
import { memoryDb } from "./helpers";

const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const CONSOLIDATED = "eu-ai-act-consolidated";
const OWNER = "Emir Murat Sezer";
const DATE = "2026-12-17";

const seed = loadReferenceSeed();
const record = (id: string) => seed.sources.find((s) => s.id === id)!;
const prefix = (task: string, date: string) => `Owner sign-off 2026-12-17 (accepting the independent re-check of 2026-12-17) of the agent check by Claude (agent, ${task}) on ${date}: `;

/**
 * Every entry of sign-off packs 1-3 (AI Act Arts. 9-15 and 4a; Arts. 19, 53, 72-73 and Annex IV; the application dates), as the
 * seed records it after the owner's sign-off of 2026-12-17: record, provision as written in the seed, status, the agent task
 * whose check the owner accepted and that check's date.
 */
const SIGNED: [string, string, "VERIFIED" | "REQUIRES_UPDATE", string, string][] = [
  // Pack 1
  [AIA, "Art. 9(1)-(10)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 10(1)", "REQUIRES_UPDATE", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 10(2)-(4)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 10(5)", "REQUIRES_UPDATE", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 10(6)", "REQUIRES_UPDATE", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 11(1)", "REQUIRES_UPDATE", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 11(2)-(3)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 12(1)-(3)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 13(1)-(3)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 14(1)-(5)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 15(1)-(5)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [OMNIBUS, "Art. 1(6)", "VERIFIED", "aigl-m6-corpus-v1", "2026-12-03"],
  [OMNIBUS, "Art. 1(9)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [OMNIBUS, "Art. 1(10)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [OMNIBUS, "Art. 1(18)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [CONSOLIDATED, "Art. 4a(1)-(2)", "VERIFIED", "aigl-m6-corpus-v1", "2026-12-03"],
  [CONSOLIDATED, "Art. 9; Art. 12; Art. 13; Art. 14; Art. 15; Art. 19; Art. 73", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [CONSOLIDATED, "Art. 10", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [CONSOLIDATED, "Art. 11", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  // Pack 2
  [AIA, "Art. 19(1)-(2)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 53; Art. 53(1)-(7)", "VERIFIED", "aigl-edu-art53-verify", "2026-12-10"],
  [AIA, "Art. 72(1)-(2),(4)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 72(3)", "REQUIRES_UPDATE", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Art. 73(1)-(11)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [AIA, "Annex IV; Annex IV point 1; Annex IV point 2; Annex IV point 3; Annex IV point 4; Annex IV point 5; Annex IV point 6; Annex IV point 7; Annex IV point 8; Annex IV point 9", "VERIFIED", "aigl-edu-art53-verify", "2026-12-10"],
  [OMNIBUS, "Art. 1(30)", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  [CONSOLIDATED, "Art. 53", "VERIFIED", "aigl-edu-art53-verify", "2026-12-10"],
  [CONSOLIDATED, "Annex IV", "VERIFIED", "aigl-edu-art53-verify", "2026-12-10"],
  [CONSOLIDATED, "Art. 72", "VERIFIED", "aigl-edu-aiact-core", "2026-12-10"],
  // Pack 3
  [AIA, "Art. 111(2)", "REQUIRES_UPDATE", "aigl-aiact-reverify", "2026-11-30"],
  [OMNIBUS, "Art. 1(39)", "VERIFIED", "aigl-r1-20261124", "2026-11-24"],
  [OMNIBUS, "Art. 1(40)", "VERIFIED", "aigl-r1-20261124", "2026-11-24"],
  [CONSOLIDATED, "Art. 111(1)-(3)", "VERIFIED", "aigl-aiact-reverify", "2026-11-30"],
  [CONSOLIDATED, "Art. 111(4)", "VERIFIED", "aigl-m6-coverage", "2026-11-17"],
  [CONSOLIDATED, "Art. 113", "VERIFIED", "aigl-m6-coverage", "2026-11-17"],
];

/** The owner's sign-off on 2026-12-17 of the agent checks in sign-off packs 1-3 (report of the scout `aigl-signoff-packs`). */
describe("AI Act sign-off of 2026-12-17 (packs 1-3)", () => {
  const db = memoryDb();
  const status = (sourceId: string, provision: string) => provisionBasis(db, sourceId, provision).status;
  const checksBySource = new Map(
    [AIA, OMNIBUS, CONSOLIDATED].map((id) => [id, new Map(listProvisionChecks(db, id).map((c) => [c.provision.toLowerCase(), c]))]),
  );
  const check = (sourceId: string, provision: string) => checksBySource.get(sourceId)?.get(provision.toLowerCase());

  it("each pack entry seeds with the owner, the review date and, verbatim, whose agent check was accepted and when", () => {
    for (const [id, provision, st, task, date] of SIGNED) {
      const refs = provisionRefs(provision);
      expect(refs.length, `${id} ${provision}`).toBeGreaterThan(0);
      for (const ref of refs) {
        const c = check(id, ref);
        expect(c, `${id} ${ref}`).toBeDefined();
        expect(c!.status, `${id} ${ref}`).toBe(st);
        expect(c!.verifiedBy, `${id} ${ref}`).toBe(OWNER);
        expect(c!.verifiedDate, `${id} ${ref}`).toBe(DATE);
        expect(c!.note.startsWith(prefix(task, date)), `${id} ${ref}: ${c!.note.slice(0, 160)}`).toBe(true);
        // The independent re-check is named, with the copies it read; the owner accepted it and did not read each text.
        expect(c!.note, `${id} ${ref}`).toMatch(/Independent re-check of 2026-12-17 \(Claude, agent, aigl-signoff-packs\)/);
        expect(c!.note, `${id} ${ref}`).toMatch(/32024R1689|32026R1744|02024R1689-20260727/);
        expect(c!.note, `${id} ${ref}`).not.toMatch(/owner (read|checked|compared)/i);
      }
    }
  });

  it("keeps the agent's evidence after the prefix", () => {
    expect(check(AIA, "Art. 9(1)")!.note).toContain("'A risk management system shall be established, implemented, documented and maintained in relation to high-risk AI systems.'");
    expect(check(AIA, "Art. 73(1)")!.note).toContain("'not later than 15 days after the provider or, where applicable, the deployer, becomes aware of the serious incident'");
    expect(check(AIA, "Art. 111(2)")!.note).toContain("Interpretation, counsel to re-check (adopted by the owner on 2026-12-01)");
    expect(check(AIA, "Art. 72(1)")!.note).toContain("Observation, counsel to re-check");
    expect(check(OMNIBUS, "Art. 1(18)")!.note).toContain("the consolidated Art. 42 was not compared");
    expect(check(CONSOLIDATED, "Art. 113")!.note).toContain("Chapter III Sections 1-3 from 2 December 2027 (Annex III) and 2 August 2028 (Annex I)");
  });

  it("the signed checks resolve with the owner's name: VERIFIED where 2026/1744 left the text alone, REQUIRES UPDATE where it replaced it", () => {
    for (const p of ["Art. 9(5)", "Art. 10(2)(f)", "Art. 11(2)", "Art. 11(3)", "Art. 12(1)", "Art. 13(3)(b)", "Art. 14(4)(e)", "Art. 15(5)", "Art. 19(1)", "Art. 53(1)", "Art. 53(2)", "Art. 72(1)", "Art. 72(4)", "Art. 73(2)", "Annex IV point 2(g)"]) {
      expect(status(AIA, p), p).toBe("VERIFIED");
    }
    for (const p of ["Art. 10(1)", "Art. 10(5)", "Art. 10(6)", "Art. 11(1)", "Art. 72(3)", "Art. 111(2)"]) expect(status(AIA, p), p).toBe("REQUIRES_UPDATE");
    for (const p of ["Art. 1(6)", "Art. 1(9)", "Art. 1(10)", "Art. 1(18)", "Art. 1(30)", "Art. 1(39)", "Art. 1(39)(b)", "Art. 1(40)"]) expect(status(OMNIBUS, p), p).toBe("VERIFIED");
    for (const p of ["Art. 4a(1)", "Art. 4a(1)(e)", "Art. 4a(2)", "Art. 9(2)", "Art. 10(1)", "Art. 11(1)", "Art. 13", "Art. 19", "Art. 53(4)", "Art. 72(3)", "Art. 73(4)", "Annex IV point 9", "Art. 111(2)", "Art. 111(4)", "Art. 113"]) {
      expect(status(CONSOLIDATED, p), p).toBe("VERIFIED");
    }
    for (const [id, p] of [[AIA, "Art. 10(1)"], [AIA, "Art. 111(2)"], [AIA, "Art. 13(1)"], [OMNIBUS, "Art. 1(40)"], [CONSOLIDATED, "Art. 113"], [CONSOLIDATED, "Art. 4a(2)"]]) {
      expect(check(id, p)?.verifiedBy, `${id} ${p}`).toBe(OWNER);
      expect(check(id, p)?.verifiedDate, `${id} ${p}`).toBe(DATE);
    }
  });

  it("moves the Art. 4a check off the record of the original text, which does not contain Art. 4a", () => {
    expect(listProvisionChecks(db, AIA).some((c) => c.provision.includes("4a"))).toBe(false);
    expect(record(AIA).verifiedProvisions.some((e) => (typeof e === "string" ? e : e.provision).includes("4a"))).toBe(false);
    const basis = provisionBasis(db, AIA, "Art. 4a(1)");
    expect(basis.status).toBe("UNVERIFIED");
    expect(basis.refs[0]!.checkedAs).toBeNull();
    // The consolidated and amending records no longer list bare build-session strings for Art. 4a(1) or Art. 1(6).
    expect(record(CONSOLIDATED).verifiedProvisions).not.toContain("Art. 4a(1)");
    expect(record(OMNIBUS).verifiedProvisions).not.toContain("Art. 1(6)");
    for (const [id, p] of [[OMNIBUS, "Art. 1(6)"], [CONSOLIDATED, "Art. 4a(1)"], [CONSOLIDATED, "Art. 4a(2)"]]) {
      const n = check(id, p)!.note;
      expect(n, `${id} ${p}`).toMatch(/Moved on 2026-12-17 from the eu-ai-act-2024-1689 record/);
      expect(n, `${id} ${p}`).toContain("'This paragraph does not create any obligation to conduct such bias detection and correction.'");
      expect(n, `${id} ${p}`).toMatch(/all ten corpus chunks of Art\. 4a appear word for word in the OJ text of Regulation \(EU\) 2026\/1744/);
    }
    // TIDE can still cite Art. 4a: the corpus files it under the AI Act record, where it stays unverified.
    for (const p of ["Art. 4a", "Art. 4a(1)", "Art. 4a(2)"]) expect(catalogueStatus(p), p).toBe("UNVERIFIED");
  });

  it("strengthens the thin date notes with the text of 2026/1744 Art. 1(39) and 1(40), quoted verbatim", () => {
    const dates = check(OMNIBUS, "Art. 1(40)")!.note;
    for (const quote of [
      "'Chapters I and II shall apply from 2 February 2025, with the exception of Article 5(1), first subparagraph, points (ba) and (bb), and Article 5(1a) and (1b) which shall apply from 2 December 2026'",
      "'Chapter III, Sections 1, 2, and 3, with the exception of Article 6(5), shall apply from: (i) 2 December 2027 as regards AI systems classified as high-risk pursuant to Article 6(2) and Annex III; and (ii) 2 August 2028 as regards AI systems classified as high-risk pursuant to Article 6(1) and Annex I'",
      "'Articles 102 to 110 shall apply from 27 July 2026.'",
    ]) {
      expect(dates).toContain(quote);
    }
    expect(dates).toMatch(/word for word in Art\. 113, third paragraph, of the consolidated text 02024R1689-20260727/);
    expect(check(OMNIBUS, "Art. 1(39)")!.note).toContain(
      "'Providers of AI systems, including general-purpose AI systems, generating synthetic audio, image, video or text content, that have been placed on the market before 2 August 2026 shall take the necessary steps in order to comply with Article 50(2) by 2 December 2026.'",
    );
    // The paraphrased Art. 11(2)-(3) note now quotes both paragraphs.
    for (const p of ["Art. 11(2)", "Art. 11(3)"]) {
      const art11 = check(AIA, p)!.note;
      expect(art11, p).toContain("a single set of technical documentation shall be drawn up containing all the information set out in paragraph 1, as well as the information required under those legal acts.'");
      expect(art11, p).toContain("'The Commission is empowered to adopt delegated acts in accordance with Article 97 in order to amend Annex IV, where necessary");
    }
  });

  it("leaves everything outside packs 1-3 as it was", () => {
    // The 2026-12-01 sign-off keeps its date.
    expect(check(OMNIBUS, "Art. 1(39)(a)")?.verifiedDate).toBe("2026-12-01");
    expect(check(AIA, "Art. 16")?.verifiedDate).toBe("2026-12-01");
    // Agent checks in later packs keep the agent's name.
    for (const [id, p] of [[AIA, "Art. 99(4)"], [AIA, "Art. 17(2)"], [AIA, "Art. 101"], [CONSOLIDATED, "Art. 16"], [CONSOLIDATED, "Art. 25(2)"], [CONSOLIDATED, "Art. 4"], [OMNIBUS, "Art. 1(7)"]]) {
      expect(check(id, p)?.verifiedBy, `${id} ${p}`).toMatch(/^(Claude|claude-code)/);
    }
    expect(status(CONSOLIDATED, "Art. 16")).toBe("UNVERIFIED");
  });

  it("bumps the revision of each touched record and case pack", () => {
    expect(record(AIA).rev).toBe(14);
    expect(record(OMNIBUS).rev).toBe(9);
    expect(record(CONSOLIDATED).rev).toBe(7);
    expect(getCase("agentic-payments-assistant")!.pack.rev).toBe(3);
  });
});

describe("teaching that names the agent label for these provisions", () => {
  const bodyParagraph = (slug: string, needle: string) =>
    getLesson(slug)!.body.split(/\n\s*\n/).find((p) => p.includes(needle));
  const primaryReading = (slug: string, sourceId: string) =>
    getLesson(slug)!.primaryReadings.find((r) => r.sourceId === sourceId);
  const weekAiaNote = (weekNumber: number) =>
    getWeek(weekNumber)!.readings.find((r) => r.sourceId === AIA)!.note;

  it("says the owner signed off the checks of Arts. 9-15, 19, 53, 72-73, Annex IV and consolidated Art. 111(1)-(3)", () => {
    const w5l3Reading = primaryReading("w5-l3-ai-risk-assessment", AIA);
    expect(w5l3Reading?.pinpoint).toBe("Art. 3(2); Art. 3(12)-(13); Art. 9(1)-(10)");
    expect(w5l3Reading?.note).toContain("signed off by the owner on 17 December 2026");

    const w5l3Body = bodyParagraph("w5-l3-ai-risk-assessment", "AI Act Art. 9 was read verbatim");
    expect(w5l3Body).toContain("the owner signed off that check on 17 December 2026");
    expect(w5l3Body).not.toContain("counsel to re-check");

    const w6l2Body = bodyParagraph("w6-l2-data-testing-release", "Arts. 9-15 were checked by an agent");
    expect(w6l2Body).toContain("signed off by the owner on 17 December 2026");
    expect(w6l2Body).not.toMatch(/Arts\. 9-15 were checked by an agent on 10 December 2026 \(counsel to re-check\)/);

    const w6l1Body = bodyParagraph("w6-l1-provisions-to-controls", "Several of the provider provisions that matter here");
    expect(w6l1Body).toContain("The owner signed off the checks of Arts. 9-15 and 19 on 17 December 2026");

    const w4l3Body = bodyParagraph("w4-l3-enforcement-architecture", "Chapter VII (Governance) and Chapter IX");
    expect(w4l3Body).toContain("the owner signed off the checks of Arts. 72 and 73 on 17 December 2026");

    const w4l4Reading = primaryReading("w4-l4-markets-openness-power", AIA);
    expect(w4l4Reading?.note).toContain("Art. 53 was also verified on 10 December 2026 by an agent check, signed off by the owner on 17 December 2026");

    const w6l3Body = bodyParagraph("w6-l3-procurement-vendors", "The Help Assistant runs on a general-purpose model");
    expect(w6l3Body).toContain("signed off by the owner on 17 December 2026");

    const w7l2Body = bodyParagraph("w7-l2-auditing-ai", "Annex IV (technical documentation)");
    expect(w7l2Body).toContain("Annex IV (technical documentation) is verified (an agent check of 10 December 2026, signed off by the owner on 17 December 2026)");
    expect(w7l2Body).toContain("Art. 78 (confidentiality) is verified by an agent check (counsel to re-check)");

    const w2l1Consolidated = primaryReading("w2-l1-ai-act-architecture-scope", CONSOLIDATED);
    expect(w2l1Consolidated?.note).toContain("The consolidated Art. 111(1)-(3) is verified (agent check of 2026-11-30, signed off by the owner on 2026-12-17)");
    expect(w2l1Consolidated?.note).not.toContain("not yet verified");

    const w2l3Body = bodyParagraph("w2-l3-risk-classification", "The remaining prohibitions");
    expect(w2l3Body).toContain("the owner signed off the check of Art. 53 on 2026-12-17");
    expect(w2l3Body).not.toContain("Two gaps remain");

    expect(weekAiaNote(4)).toContain("the owner signed off the checks of Arts. 72 and 73 on 2026-12-17");
    expect(weekAiaNote(6)).toContain("the owner signed off those of Arts. 9-15, 19, 72 and 73 on 2026-12-17");
    expect(weekAiaNote(6)).toContain("Annex IV and Art. 53 were checked against the Official Journal on 2026-12-10 (agent checks, signed off by the owner on 2026-12-17)");
    expect(weekAiaNote(7)).toContain("Annex IV is verified (agent check of 2026-12-10, signed off by the owner on 2026-12-17)");
    expect(weekAiaNote(7)).toContain("Art. 78 is verified by an agent check (counsel to re-check)");

    const tidewren = getCase("agentic-payments-assistant")!.pack.obligations.find((o) => o.provision === "Art. 53(1)(b)")!;
    expect(tidewren.applicabilityRationale).toContain("signed off by the owner on 2026-12-17");
    expect(tidewren.applicabilityRationale).not.toContain("counsel to re-check");
  });

  it("labels the two readings the text does not settle as interpretation", () => {
    const art10Row = getLesson("w6-l3-procurement-vendors")!.provisions.find((p) => p.sourceId === AIA && p.pinpoint === "Art. 10(2)");
    expect(art10Row?.why).toMatch(/Interpretation, counsel to re-check: .*even when a supplier performs them/);
    const q13 = getQuiz("w7-l4-quiz")!.questions.find((q) => q.id === "q13")!;
    expect(q13.prompt).toMatch(/interpretation, counsel to re-check/);
    expect(q13.prompt).toMatch(/Art\. 9\(5\) does not say who judges/);
    expect(q13.explanation).toMatch(/interpretation, counsel to re-check/);
  });
});
