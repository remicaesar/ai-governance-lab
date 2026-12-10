import { describe, expect, it } from "vitest";
import { getAllLessons } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges } from "@/lib/services/provisions";
import { isLegislativeSource } from "@/lib/sources/provisions";
import type { VerificationStatus } from "@/lib/models/taxonomy";
import { memoryDb } from "./helpers";

const RANK: Record<VerificationStatus, number> = { REQUIRES_UPDATE: 0, UNVERIFIED: 1, VERIFIED: 2 };

/**
 * Lesson pages badge a citation of legislation by the cited provision's own
 * recorded check, and every other source (papers, frameworks, guidance,
 * executive orders, judgments) by its record's status.
 */
describe("lesson citation badges", () => {
  const db = memoryDb();
  const one = (sourceId: string, pinpoint: string, kind: "provision" | "reading" = "provision") => citationBadges(db, [{ sourceId, pinpoint }], kind)[0];

  it("treats statutes, regulations, directives, delegated measures and consolidated texts as legislation, but not executive orders", () => {
    expect(isLegislativeSource({ sourceType: "binding_legislation", title: "Regulation (EU) 2016/679 (General Data Protection Regulation)" })).toBe(true);
    expect(isLegislativeSource({ sourceType: "implementing_delegated_measure", title: "Regulation B (Equal Credit Opportunity), 12 CFR Part 1002" })).toBe(true);
    expect(isLegislativeSource({ sourceType: "consolidated_text", title: "Regulation (EU) 2024/1689 (AI Act) — consolidated text" })).toBe(true);
    expect(isLegislativeSource({ sourceType: "binding_legislation", title: "Executive Order 14179 of January 23, 2025 — Removing Barriers" })).toBe(false);
    for (const t of ["judicial_decision", "regulatory_guidance", "nonbinding_framework", "academic_scholarship", "policy_consultation", "technical_standard", "commentary"]) {
      expect(isLegislativeSource({ sourceType: t, title: "Regulation (EU) 2024/1689 guidance" }), t).toBe(false);
    }
  });

  it("badges a legislative citation by the cited provision's own check, which can be lower than the record's", () => {
    expect(getSourcesByIds(db, ["eu-gdpr-2016-679"]).get("eu-gdpr-2016-679")!.verificationStatus).toBe("VERIFIED");
    expect(one("eu-gdpr-2016-679", "Art. 22")).toMatchObject({ status: "UNVERIFIED", scope: "provision" });
    expect(one("eu-gdpr-2016-679", "Art. 22(1)")).toMatchObject({ status: "VERIFIED", scope: "provision" });
    expect(one("eu-ai-act-2024-1689", "Art. 4")).toMatchObject({ status: "REQUIRES_UPDATE", scope: "provision" });
    expect(one("eu-ai-act-2024-1689", "Art. 113")).toMatchObject({ status: "REQUIRES_UPDATE", scope: "provision" });
    expect(one("eu-ai-act-2024-1689", "Art. 3(3), 3(12)", "reading")).toMatchObject({ status: "UNVERIFIED", scope: "provision" });
    expect(one("eu-ai-act-2024-1689", "Art. 3(12)", "reading")!.reason).toMatch(/Art\. 3\(12\) is not recorded as verified/);
    // Art. 3(11) has been a VERIFIED agent check since 2026-12-10, so the Week 1 reading that names it is badged Verified.
    expect(one("eu-ai-act-2024-1689", "Art. 3(3), 3(11)", "reading")).toMatchObject({ status: "VERIFIED", scope: "provision" });
    expect(one("eu-ai-act-consolidated", "Art. 111(4)")).toMatchObject({ status: "VERIFIED", scope: "provision" });
  });

  it("reads a gloss on a legislative pinpoint as description, not as a second provision", () => {
    expect(one("eu-ai-omnibus-2026-1744", "Art. 1(6) (new AI Act Art. 4a)", "reading")).toMatchObject({ status: "VERIFIED", scope: "provision" });
  });

  it("keeps the record badge for judgments, frameworks, guidance, papers and executive orders", () => {
    expect(one("cjeu-c-203-22", "Operative part 1")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("nist-ai-rmf-1-0", "Part 1, Section 3 (trustworthiness characteristics)", "reading")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("ec-guidelines-ai-system-definition", "Whole document", "reading")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("vaswani-2017-attention", "Section 3", "reading")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("us-eo-14179", "Sec. 2", "reading")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("coe-framework-convention-ai", "Art. 1", "reading")).toMatchObject({ status: "UNVERIFIED" });
  });

  it("keeps the record badge for a reading of legislation that names no provision, but never for a provisions row", () => {
    expect(one("eu-ai-act-2024-1689", "Whole regulation", "reading")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("eu-ai-act-2024-1689", "", "reading")).toMatchObject({ status: "VERIFIED", scope: "record" });
    expect(one("eu-ai-act-2024-1689", "Whole regulation", "provision")).toMatchObject({ status: "UNVERIFIED", scope: "provision" });
  });

  it("returns null for a source that is not in the library", () => {
    expect(one("no-such-source", "Art. 1")).toBeNull();
  });

  it("never shows a lesson citation as more verified than its source record", () => {
    for (const lesson of getAllLessons()) {
      const rows: [string, { sourceId: string; pinpoint: string }[], "provision" | "reading"][] = [
        ["provisions", lesson.provisions, "provision"],
        ["readings", [...lesson.primaryReadings, ...lesson.secondaryReadings], "reading"],
      ];
      for (const [where, list, kind] of rows) {
        const records = getSourcesByIds(db, list.map((r) => r.sourceId));
        citationBadges(db, list, kind).forEach((b, i) => {
          const record = records.get(list[i].sourceId)!;
          expect(RANK[b!.status], `${lesson.slug} ${where} ${list[i].sourceId} ${list[i].pinpoint}`).toBeLessThanOrEqual(RANK[record.verificationStatus as VerificationStatus]);
        });
      }
    }
  });
});
