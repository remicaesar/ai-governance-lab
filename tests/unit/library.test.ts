import { describe, expect, it } from "vitest";
import * as lib from "@/lib/services/library";
import { memoryDb } from "./helpers";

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
});
