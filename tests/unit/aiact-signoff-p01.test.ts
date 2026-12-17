import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listProvisionChecks, provisionBasis } from "@/lib/services/provisions";
import { catalogueStatus } from "@/lib/tide/provision-catalogue";
import { getCase } from "@/lib/content/cases";
import sourcesFile from "@/data/seed/sources.json";
import weeks from "@/data/curriculum/weeks.json";
import w7l4 from "@/data/curriculum/quizzes/w7-l4-quiz.json";
import { memoryDb } from "./helpers";

const AIA = "eu-ai-act-2024-1689";
const OMNIBUS = "eu-ai-omnibus-2026-1744";
const CONSOLIDATED = "eu-ai-act-consolidated";
const OWNER = "Emir Murat Sezer";
const DATE = "2026-12-17";

type Entry = string | { provision: string; status?: string; note?: string; verifiedBy?: string; date?: string; deleted?: boolean };
type Rec = { id: string; rev: number; provisions: string[]; notes?: string; verifiedProvisions: Entry[] };
const record = (id: string) => (sourcesFile.sources as unknown as Rec[]).find((s) => s.id === id)!;
const entry = (id: string, provision: string) => {
  const e = record(id).verifiedProvisions.find((x) => typeof x !== "string" && x.provision === provision);
  return e as Exclude<Entry, string> | undefined;
};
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
  const check = (sourceId: string, provision: string) => listProvisionChecks(db, sourceId).find((c) => c.provision === provision);

  it("each pack entry names the owner, the review date and, verbatim, whose agent check was accepted and when", () => {
    for (const [id, provision, st, task, date] of SIGNED) {
      const e = entry(id, provision);
      expect(e, `${id} ${provision}`).toBeDefined();
      expect(e!.status, `${id} ${provision}`).toBe(st);
      expect(e!.verifiedBy, `${id} ${provision}`).toBe(OWNER);
      expect(e!.date, `${id} ${provision}`).toBe(DATE);
      expect(e!.note!.startsWith(prefix(task, date)), `${id} ${provision}: ${e!.note!.slice(0, 160)}`).toBe(true);
      // The independent re-check is named, with the copies it read; the owner accepted it and did not read each text.
      expect(e!.note, `${id} ${provision}`).toMatch(/Independent re-check of 2026-12-17 \(Claude, agent, aigl-signoff-packs\)/);
      expect(e!.note, `${id} ${provision}`).toMatch(/32024R1689|32026R1744|02024R1689-20260727/);
      expect(e!.note, `${id} ${provision}`).not.toMatch(/owner (read|checked|compared)/i);
    }
  });

  it("keeps the agent's evidence after the prefix", () => {
    expect(entry(AIA, "Art. 9(1)-(10)")!.note).toContain("'A risk management system shall be established, implemented, documented and maintained in relation to high-risk AI systems.'");
    expect(entry(AIA, "Art. 73(1)-(11)")!.note).toContain("'not later than 15 days after the provider or, where applicable, the deployer, becomes aware of the serious incident'");
    expect(entry(AIA, "Art. 111(2)")!.note).toContain("Interpretation, counsel to re-check (adopted by the owner on 2026-12-01)");
    expect(entry(AIA, "Art. 72(1)-(2),(4)")!.note).toContain("Observation, counsel to re-check");
    expect(entry(OMNIBUS, "Art. 1(18)")!.note).toContain("the consolidated Art. 42 was not compared");
    expect(entry(CONSOLIDATED, "Art. 113")!.note).toContain("Chapter III Sections 1-3 from 2 December 2027 (Annex III) and 2 August 2028 (Annex I)");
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
    expect(record(AIA).verifiedProvisions.some((e) => (typeof e === "string" ? e : e.provision).includes("4a"))).toBe(false);
    const basis = provisionBasis(db, AIA, "Art. 4a(1)");
    expect(basis.status).toBe("UNVERIFIED");
    expect(basis.refs[0]!.checkedAs).toBeNull();
    // The consolidated record no longer lists Art. 4a(1) as a bare string inherited from the record's agent check.
    expect(record(CONSOLIDATED).verifiedProvisions).not.toContain("Art. 4a(1)");
    expect(record(OMNIBUS).verifiedProvisions).not.toContain("Art. 1(6)");
    for (const [id, p] of [[OMNIBUS, "Art. 1(6)"], [CONSOLIDATED, "Art. 4a(1)-(2)"]]) {
      const n = entry(id, p)!.note!;
      expect(n, `${id} ${p}`).toMatch(/Moved on 2026-12-17 from the eu-ai-act-2024-1689 record/);
      expect(n, `${id} ${p}`).toContain("'This paragraph does not create any obligation to conduct such bias detection and correction.'");
      expect(n, `${id} ${p}`).toMatch(/all ten corpus chunks of Art\. 4a appear word for word in the OJ text of Regulation \(EU\) 2026\/1744/);
    }
    // TIDE can still cite Art. 4a: the corpus files it under the AI Act record, where it stays unverified.
    for (const p of ["Art. 4a", "Art. 4a(1)", "Art. 4a(2)"]) expect(catalogueStatus(p), p).toBe("UNVERIFIED");
  });

  it("strengthens the thin date notes with the text of 2026/1744 Art. 1(39) and 1(40), quoted verbatim", () => {
    const dates = entry(OMNIBUS, "Art. 1(40)")!.note!;
    for (const quote of [
      "'Chapters I and II shall apply from 2 February 2025, with the exception of Article 5(1), first subparagraph, points (ba) and (bb), and Article 5(1a) and (1b) which shall apply from 2 December 2026'",
      "'Chapter III, Sections 1, 2, and 3, with the exception of Article 6(5), shall apply from: (i) 2 December 2027 as regards AI systems classified as high-risk pursuant to Article 6(2) and Annex III; and (ii) 2 August 2028 as regards AI systems classified as high-risk pursuant to Article 6(1) and Annex I'",
      "'Articles 102 to 110 shall apply from 27 July 2026.'",
    ]) {
      expect(dates).toContain(quote);
    }
    expect(dates).toMatch(/word for word in Art\. 113, third paragraph, of the consolidated text 02024R1689-20260727/);
    expect(entry(OMNIBUS, "Art. 1(39)")!.note).toContain(
      "'Providers of AI systems, including general-purpose AI systems, generating synthetic audio, image, video or text content, that have been placed on the market before 2 August 2026 shall take the necessary steps in order to comply with Article 50(2) by 2 December 2026.'",
    );
    // The paraphrased Art. 11(2)-(3) note now quotes both paragraphs.
    const art11 = entry(AIA, "Art. 11(2)-(3)")!.note!;
    expect(art11).toContain("a single set of technical documentation shall be drawn up containing all the information set out in paragraph 1, as well as the information required under those legal acts.'");
    expect(art11).toContain("'The Commission is empowered to adopt delegated acts in accordance with Article 97 in order to amend Annex IV, where necessary");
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
  const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), "data/curriculum", rel), "utf8");
  const line = (rel: string, needle: string) => read(rel).split("\n").find((l) => l.includes(needle))!;

  it("says the owner signed off the checks of Arts. 9-15, 19, 53, 72-73 and Annex IV", () => {
    for (const [rel, needle] of [
      ["lessons/w5-l3-ai-risk-assessment.md", 'pinpoint: "Art. 3(2); Art. 3(12)-(13); Art. 9(1)-(10)"'],
      ["lessons/w5-l3-ai-risk-assessment.md", "AI Act Art. 9 was read verbatim"],
      ["lessons/w6-l2-data-testing-release.md", "Arts. 9-15 were checked by an agent"],
      ["lessons/w6-l1-provisions-to-controls.md", "Several of the provider provisions that matter here"],
      ["lessons/w4-l4-markets-openness-power.md", 'pinpoint: "Art. 2(12); Art. 3(63); Arts. 51-53'],
      ["lessons/w6-l3-procurement-vendors.md", "The Help Assistant runs on a general-purpose model"],
    ]) {
      const l = line(rel, needle);
      expect(l, `${rel}: ${needle}`).toBeDefined();
      expect(l, `${rel}: ${needle}`).toMatch(/signed off by the owner on 17 December 2026|the owner signed off (that check|the checks of Arts\. 9-15 and 19) on 17 December 2026/i);
    }
    expect(line("lessons/w6-l2-data-testing-release.md", "Arts. 9-15 were checked by an agent")).not.toMatch(/Arts\. 9-15 were checked by an agent on 10 December 2026 \(counsel to re-check\)/);
    expect(line("lessons/w5-l3-ai-risk-assessment.md", "AI Act Art. 9 was read verbatim")).not.toContain("counsel to re-check");
    const aia = (w: number) => (weeks as { weeks: { number: number; readings: { sourceId: string; note: string }[] }[] }).weeks.find((x) => x.number === w)!.readings.find((r) => r.sourceId === AIA)!.note;
    expect(aia(6)).toContain("the owner signed off those of Arts. 9-15, 19, 72 and 73 on 2026-12-17");
    expect(aia(6)).toContain("Annex IV and Art. 53 were checked against the Official Journal on 2026-12-10 (agent checks, signed off by the owner on 2026-12-17)");
    expect(aia(4)).toContain("the owner signed off the checks of Arts. 72 and 73 on 2026-12-17");
    const tidewren = getCase("agentic-payments-assistant")!.pack.obligations.find((o) => o.applicabilityRationale.includes("Art. 53(1)(b)"))!;
    expect(tidewren.applicabilityRationale).toContain("signed off by the owner on 2026-12-17");
    expect(tidewren.applicabilityRationale).not.toContain("counsel to re-check");
  });

  it("labels the two readings the text does not settle as interpretation", () => {
    expect(line("lessons/w6-l3-procurement-vendors.md", 'pinpoint: "Art. 10(2)"')).toMatch(/Interpretation, counsel to re-check: .*even when a supplier performs them/);
    const q13 = w7l4.questions.find((q) => q.id === "q13")!;
    expect(q13.prompt).toMatch(/interpretation, counsel to re-check/);
    expect(q13.prompt).toMatch(/Art\. 9\(5\) does not say who judges/);
  });
});
