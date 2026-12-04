import { describe, expect, it } from "vitest";
import * as lib from "@/lib/services/library";
import { memoryDb, metadataOf } from "./helpers";

describe("library rules", () => {
  it("new user sources always start UNVERIFIED, whatever is submitted", () => {
    const db = memoryDb();
    lib.createSource(db, { id: "my-source", title: "T", authority: "A", jurisdiction: "EU", sourceType: "commentary", verificationStatus: "VERIFIED" } as never);
    expect(lib.getSource(db, "my-source")?.verificationStatus).toBe("UNVERIFIED");
    expect(() => lib.createSource(db, { id: "my-source", title: "T", authority: "A", jurisdiction: "EU", sourceType: "commentary" })).toThrow(/exists/);
  });

  it("rejects non-http URLs and malformed dates", () => {
    const db = memoryDb();
    expect(() => lib.createSource(db, { id: "bad-url", title: "T", authority: "A", jurisdiction: "EU", sourceType: "commentary", url: "javascript:alert(1)" })).toThrow();
    expect(() => lib.createSource(db, { id: "bad-date", title: "T", authority: "A", jurisdiction: "EU", sourceType: "commentary", publicationDate: "1 May 2024" })).toThrow();
  });

  it("VERIFIED requires a note describing the check and a verifier", () => {
    const db = memoryDb();
    expect(() => lib.setVerification(db, "eurlex-index", { verificationStatus: "VERIFIED", verificationNotes: "ok", verifiedBy: "me" })).toThrow();
    lib.setVerification(db, "eurlex-index", { verificationStatus: "VERIFIED", verificationNotes: "Opened EUR-Lex home page in a browser and confirmed it loads.", verifiedBy: "Me" }, "2026-11-02");
    expect(lib.getSource(db, "eurlex-index")).toMatchObject({ verificationStatus: "VERIFIED", lastVerifiedDate: "2026-11-02", verifiedBy: "Me" });
  });

  it("imports are stored UNVERIFIED with provenance and never overwrite existing ids", () => {
    const db = memoryDb();
    const doc = JSON.stringify({
      sources: [
        { id: "imported-one", title: "Imported", authority: "X", jurisdiction: "UK", sourceType: "commentary", verificationStatus: "VERIFIED", verificationNotes: "claimed" },
        { id: "eu-ai-act-2024-1689", title: "Overwrite attempt", authority: "X", jurisdiction: "EU", sourceType: "commentary" },
      ],
    });
    expect(lib.importSources(db, doc, "file.json")).toEqual({ imported: 1, skipped: 1 });
    const imp = lib.getSource(db, "imported-one")!;
    expect(imp.verificationStatus).toBe("UNVERIFIED");
    expect(imp.provenance).toMatch(/file\.json.*VERIFIED/);
    expect(lib.getSource(db, "eu-ai-act-2024-1689")?.title).not.toBe("Overwrite attempt");
    expect(() => lib.importSources(db, "not json", "x")).toThrow(/valid JSON/);
    expect(() => lib.importSources(db, "x".repeat(lib.MAX_IMPORT_BYTES + 1), "x")).toThrow(/1 MB/);
  });

  it("derives outdated-source warnings only from recorded metadata", () => {
    expect(lib.stalenessWarnings({ verificationStatus: "VERIFIED", lastVerifiedDate: "2026-01-01", reviewIntervalMonths: 3 }, "2026-11-01")[0].kind).toBe("review_overdue");
    expect(lib.stalenessWarnings({ verificationStatus: "VERIFIED", lastVerifiedDate: "2026-10-01", reviewIntervalMonths: 3 }, "2026-11-01")).toEqual([]);
    expect(lib.stalenessWarnings({ verificationStatus: "REQUIRES_UPDATE", lastVerifiedDate: "2026-10-01", reviewIntervalMonths: 6 }, "2026-11-01")[0].kind).toBe("requires_update");
    expect(lib.stalenessWarnings({ verificationStatus: "UNVERIFIED", lastVerifiedDate: null, reviewIntervalMonths: 6 })).toEqual([]);
  });

  it("searches and filters", () => {
    const db = memoryDb();
    expect(lib.listSources(db, { q: "Omnibus" }).map((s) => s.id)).toContain("eu-ai-omnibus-2026-1744");
    expect(lib.listSources(db, { jurisdiction: "TR" }).every((s) => s.jurisdiction === "TR")).toBe(true);
    expect(lib.listSources(db, { subject: "credit-scoring" }).length).toBeGreaterThan(0);
    expect(lib.listSources(db, { q: "%" }).length).toBeGreaterThan(0); // wildcard characters are stripped, not injected
  });

  it("filters by sub-jurisdiction as well as jurisdiction", () => {
    const db = memoryDb();
    expect(lib.listSources(db, { subJurisdiction: "US-CO" }).map((s) => s.id)).toEqual(["us-colorado-sb24-205", "us-colorado-sb26-189"]);
    expect(lib.listSources(db, { subJurisdiction: "us-co" }).map((s) => s.id)).toEqual(["us-colorado-sb24-205", "us-colorado-sb26-189"]);
    const us = lib.listSources(db, { jurisdiction: "US" }).map((s) => s.id);
    expect(us).toContain("us-colorado-sb24-205");
    expect(us).toContain("nist-ai-rmf-1-0");
    expect(lib.allSubJurisdictions(db)).toEqual(["US-CA", "US-CO", "US-NY", "US-TX", "US-WA"]);
    expect(lib.listSources(db, { jurisdiction: "US", subJurisdiction: "US-CA" }).map((s) => s.id)).toEqual(["us-ca-cppa-admt-regulations", "us-ca-sb53-tfaia"]);
    expect(lib.listSources(db, { jurisdiction: "US", subJurisdiction: "US-IL" })).toEqual([]);
  });

  it("validates sub-jurisdictions against the record's jurisdiction and accepts the new source types", () => {
    const db = memoryDb();
    lib.createSource(db, { id: "fictional-uniform-act", title: "Fictional Uniform Act", authority: "Fictional Commission", jurisdiction: "US", subJurisdiction: "us-ca", sourceType: "uniform_model_law" });
    expect(lib.getSource(db, "fictional-uniform-act")).toMatchObject({ subJurisdiction: "US-CA", sourceType: "uniform_model_law" });
    expect(() => lib.createSource(db, { id: "bad-sub", title: "T", authority: "A", jurisdiction: "EU", subJurisdiction: "US-CO", sourceType: "private_rulebook" })).toThrow(/sub-jurisdiction of EU must start with/);
    expect(() => lib.createSource(db, { id: "bad-sub-2", title: "T", authority: "A", jurisdiction: "US", subJurisdiction: "Colorado", sourceType: "consolidated_text" })).toThrow();
  });

  it("keeps every verification decision; the latest whole-record decision drives the status", () => {
    const db = memoryDb();
    const id = "eurlex-index";
    lib.recordVerification(db, id, { verificationStatus: "VERIFIED", verificationNotes: "Opened the EUR-Lex home page in a browser; it loads.", verifiedBy: "Reviewer One" }, "2026-11-02");
    lib.recordVerification(db, id, { verificationStatus: "REQUIRES_UPDATE", verificationNotes: "Home page moved; the recorded URL redirects.", verifiedBy: "Reviewer Two" }, "2026-11-03");
    const history = lib.listVerificationHistory(db, id);
    expect(history.map((h) => [h.status, h.verifiedBy, h.verifiedDate])).toEqual([
      ["REQUIRES_UPDATE", "Reviewer Two", "2026-11-03"],
      ["VERIFIED", "Reviewer One", "2026-11-02"],
    ]);
    expect(lib.getSource(db, id)).toMatchObject({ verificationStatus: "REQUIRES_UPDATE", verifiedBy: "Reviewer Two", verificationNotes: "Home page moved; the recorded URL redirects." });
  });

  it("records provision-only checks without changing the record's status", () => {
    const db = memoryDb();
    const id = "eu-gdpr-2016-679";
    expect(() => lib.recordVerification(db, id, { verificationStatus: "VERIFIED", verificationNotes: "Read Art. 14 in the OJ text on EUR-Lex.", verifiedBy: "Reviewer", scope: "provisions" })).toThrow(/Name the provisions/);
    const r = lib.recordVerification(db, id, { verificationStatus: "VERIFIED", verificationNotes: "Read Art. 14(1)-(2) in the OJ text on EUR-Lex.", verifiedBy: "Reviewer", scope: "provisions", provisions: "Art. 14(1)-(2)" }, "2026-11-05");
    expect(r.provisions).toEqual(["Art. 14(1)", "Art. 14(2)"]);
    expect(lib.getSource(db, id)).toMatchObject({ verificationStatus: "VERIFIED", lastVerifiedDate: "2026-11-17" });
    expect(lib.listVerificationHistory(db, id)[0]).toMatchObject({ scope: "provisions", provisions: ["Art. 14(1)", "Art. 14(2)"], method: "manual" });
  });

  it("edits metadata with a recorded history and never changes the verification status", () => {
    const db = memoryDb();
    const id = "eu-ccd2-2023-2225";
    const before = lib.getSource(db, id)!;
    const changes = lib.updateSourceMetadata(db, id, metadataOf(before, { legalStatus: "In force; national measures apply from 20 November 2026 (edited)", reviewIntervalMonths: 3 }));
    expect(changes.map((c) => c.field).sort()).toEqual(["legalStatus", "reviewIntervalMonths"]);
    const after = lib.getSource(db, id)!;
    expect(after).toMatchObject({ reviewIntervalMonths: 3, verificationStatus: before.verificationStatus, verificationNotes: before.verificationNotes, verifiedBy: before.verifiedBy });
    const h = lib.listReferenceChanges(db, "source", id);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ action: "edit", actor: "owner" });
    expect(lib.updateSourceMetadata(db, id, metadataOf(after))).toEqual([]);
    expect(lib.listReferenceChanges(db, "source", id)).toHaveLength(1);
    expect(() => lib.updateSourceMetadata(db, id, metadataOf(after, { title: "" }))).toThrow();
  });
});
