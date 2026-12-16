import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as s from "@/lib/db/schema";
import type { DB } from "@/lib/db/open";
import { createSource, getSource, recordVerification, updateSourceMetadata } from "@/lib/services/library";
import {
  changedCitedProvisions,
  exportSourceChecks,
  importSourceChecks,
  insertCheck,
  listChecks,
  listReviewItems,
  readCheckDiff,
  sourceFreshness,
} from "@/lib/services/source-checks";
import { refreshSources, runReportMarkdown, writeRunReport } from "@/lib/sources/refresh";
import { seedReferenceData } from "@/lib/db/seed";
import { sourceChecksFileSchema } from "@/lib/validation/source-checks";
import { fakeHttp, fixture } from "./source-fixtures";
import { memoryDb, metadataOf } from "./helpers";

const OJ = "https://publications.europa.eu/resource/celex/32024R1689";
const EURLEX = "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32024R1689";
const FR_PAGE = "https://www.federalregister.gov/documents/2025/01/31/2025-02172/removing-barriers-to-american-leadership-in-artificial-intelligence";
const XHTML = "application/xhtml+xml;charset=UTF-8";

const dirs: string[] = [];
function tempDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-refresh-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const at = (iso: string) => () => new Date(iso);

/** A fictional test copy of the AI Act record, read by CELEX, verified for Art. 113 and Annex III point 5(b) on 2026-11-01. */
function addActCopy(db: DB) {
  createSource(db, { id: "test-act-copy", title: "Regulation (EU) 2024/1689 (test copy)", authority: "Test", jurisdiction: "EU", sourceType: "binding_legislation", url: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj" });
  updateSourceMetadata(db, "test-act-copy", metadataOf(getSource(db, "test-act-copy")!, { fetchRecipe: "celex", fetchTarget: "32024R1689", licenceClass: "open" }));
  recordVerification(
    db,
    "test-act-copy",
    { verificationStatus: "VERIFIED", verificationNotes: "Test check of Art. 113 and Annex III point 5(b) against the OJ XHTML fixture.", verifiedBy: "Test verifier", scope: "source", provisions: "Art. 113; Annex III point 5(b)", method: "manual" },
    "2026-11-01",
  );
  db.update(s.sourceVerifications).set({ createdAt: "2026-11-01T12:00:00.000Z" }).where(eq(s.sourceVerifications.sourceId, "test-act-copy")).run();
}

/** The fixture with Article 113's text edited (a different application date). */
function changedArt113(): string {
  const x = fixture("celex-32024R1689-excerpt.xhtml");
  const start = x.indexOf('id="art_113"');
  const end = x.indexOf('id="anx_III"');
  const art = x.slice(start, end);
  expect(art).toMatch(/apply from\s+2\s+August\s+2026/);
  return x.slice(0, start) + art.replace(/apply from\s+2\s+August\s+2026/, "apply from 2 December 2027") + x.slice(end);
}

/** The fixture with a word changed in Annex III point 1 (outside the verified provisions). */
function changedAnnexPoint1(): string {
  const x = fixture("celex-32024R1689-excerpt.xhtml");
  expect(x).toMatch(/remote\s+biometric\s+identification\s+systems/);
  return x.replace(/remote\s+biometric\s+identification\s+systems/, "remote biometric identification system");
}

function statusSnapshot(db: DB) {
  return {
    sources: db
      .select({ id: s.sources.id, st: s.sources.verificationStatus, n: s.sources.verificationNotes, by: s.sources.verifiedBy, d: s.sources.lastVerifiedDate, u: s.sources.updatedAt })
      .from(s.sources)
      .orderBy(s.sources.id)
      .all(),
    provisions: db.select({ id: s.sourceProvisions.id, st: s.sourceProvisions.status, n: s.sourceProvisions.note, by: s.sourceProvisions.verifiedBy, d: s.sourceProvisions.verifiedDate }).from(s.sourceProvisions).orderBy(s.sourceProvisions.id).all(),
    history: db.select().from(s.sourceVerifications).all().length,
  };
}

describe("sources:refresh", () => {
  it("records ok, then unchanged without a review item, then a provision-level change with a review item and a diff", async () => {
    const db = memoryDb();
    addActCopy(db);
    const cacheDir = tempDir();
    let body = fixture("celex-32024R1689-excerpt.xhtml");
    const http = fakeHttp({ [OJ]: () => ({ body, contentType: XHTML }) });

    const r1 = (await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir, now: at("2026-11-10T09:00:00Z") })).results[0];
    expect(r1.outcome).toBe("ok");
    expect(Object.keys(r1.provisionHashes).sort()).toEqual(["Annex III point 5(b)", "Art. 113"]);
    expect(Object.values(r1.provisionHashes).every((h) => typeof h === "string")).toBe(true);
    expect(listReviewItems(db)).toHaveLength(0);

    const r2 = (await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir, now: at("2026-11-17T09:00:00Z") })).results[0];
    expect(r2.outcome).toBe("unchanged");
    expect(r2.reviewItemId).toBeNull();
    expect(listReviewItems(db)).toHaveLength(0);
    expect(sourceFreshness(db, "test-act-copy", "2026-11-17")!.warnings.map((w) => w.kind)).toEqual([]);

    body = changedArt113();
    const r3 = (await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir, now: at("2026-11-24T09:00:00Z") })).results[0];
    expect(r3.outcome).toBe("changed");
    expect(r3.changedProvisions).toEqual(["Art. 113"]);
    expect(r3.provisionHashes["Annex III point 5(b)"]).toBe(r1.provisionHashes["Annex III point 5(b)"]);
    const items = listReviewItems(db, { status: "open" });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "provision_changed", sourceId: "test-act-copy", checkId: r3.checkId });
    expect(items[0].summary).toMatch(/Art\. 113/);
    const checks = listChecks(db, "test-act-copy");
    const diff = readCheckDiff(cacheDir, "test-act-copy", checks.find((c) => c.id === r3.checkId)!, checks);
    expect(diff).toContain("-");
    expect(diff).toContain("2 December 2027");

    const f = sourceFreshness(db, "test-act-copy", "2026-11-24")!;
    expect(f.changedProvisions).toEqual(["Art. 113"]);
    expect(f.warnings.find((w) => w.kind === "changed_since_verified")!.message).toMatch(/Art\. 113/);
    // An obligation citing a part of Art. 113 shows "basis may have changed"; one citing Annex III does not.
    expect(changedCitedProvisions(db, "test-act-copy", "Art. 113(c)", "2026-11-24")).toEqual(["Art. 113"]);
    expect(changedCitedProvisions(db, "test-act-copy", "Annex III point 5(b)", "2026-11-24")).toEqual([]);
  });

  it("two databases sharing one cache directory each read their own diff, even for the same check id", async () => {
    const cacheDir = tempDir();
    const changedIn = async (changed: string) => {
      const db = memoryDb();
      addActCopy(db);
      let body = fixture("celex-32024R1689-excerpt.xhtml");
      const http = fakeHttp({ [OJ]: () => ({ body, contentType: XHTML }) });
      await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir, now: at("2026-11-10T09:00:00Z") });
      body = changed;
      const r = (await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir, now: at("2026-11-17T09:00:00Z") })).results[0];
      expect(r.outcome).toBe("changed");
      return { db, checkId: r.checkId! };
    };
    const a = await changedIn(changedArt113());
    const b = await changedIn(changedAnnexPoint1());
    expect(b.checkId).toBe(a.checkId);
    const diffOf = ({ db, checkId }: { db: DB; checkId: number }) => {
      const checks = listChecks(db, "test-act-copy");
      return readCheckDiff(cacheDir, "test-act-copy", checks.find((c) => c.id === checkId)!, checks);
    };
    const diffA = diffOf(a);
    const diffB = diffOf(b);
    expect(diffA).toContain("2 December 2027");
    expect(diffB).toMatch(/\+.*remote biometric identification system\b(?!s)/);
    expect(diffB).not.toContain("2 December 2027");
  });

  it("flags a document change outside the verified provisions as content changed, not provision changed", async () => {
    const db = memoryDb();
    addActCopy(db);
    let body = fixture("celex-32024R1689-excerpt.xhtml");
    const http = fakeHttp({ [OJ]: () => ({ body, contentType: XHTML }) });
    await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir: null, now: at("2026-11-10T09:00:00Z") });
    body = changedAnnexPoint1();
    const r = (await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir: null, now: at("2026-11-17T09:00:00Z") })).results[0];
    expect(r.outcome).toBe("changed");
    expect(r.changedProvisions).toEqual([]);
    expect(listReviewItems(db, { status: "open" }).map((i) => i.kind)).toEqual(["content_changed"]);
    expect(r.diffSummary).toMatch(/no cached copy/);
    expect(sourceFreshness(db, "test-act-copy", "2026-11-17")!.documentChanged).toBe(true);
  });

  it("compares a reading only with an earlier reading from the same endpoint: the EUR-Lex fallback is a first reading, not a change", async () => {
    const db = memoryDb();
    addActCopy(db);
    const xhtml = fixture("celex-32024R1689-excerpt.xhtml");
    const fallbackHtml = xhtml.replace(/<body([^>]*)>/, "<body$1><p>EUR-Lex HTML rendition of document 32024R1689, with its own navigation text.</p>");
    let primaryUp = true;
    const http = fakeHttp({
      [OJ]: () => (primaryUp ? { body: xhtml, contentType: XHTML } : { status: 503, body: "<html><head><title>Service unavailable</title></head><body>down</body></html>" }),
      [EURLEX]: { body: fallbackHtml },
    });
    const outcome = async (iso: string) => (await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir: null, now: at(iso) })).results[0];

    const r1 = await outcome("2026-11-10T09:00:00Z");
    expect(r1).toMatchObject({ outcome: "ok", endpoint: OJ });
    primaryUp = false;
    const r2 = await outcome("2026-11-17T09:00:00Z");
    expect(r2).toMatchObject({ outcome: "ok", endpoint: EURLEX, changedProvisions: [], reviewItemId: null });
    expect(r2.documentHash).not.toBe(r1.documentHash);
    expect(r2.detail).toMatch(/first reading from https:\/\/eur-lex/);
    expect(sourceFreshness(db, "test-act-copy", "2026-11-17")!.warnings.map((w) => w.kind)).toEqual([]);
    primaryUp = true;
    expect((await outcome("2026-11-24T09:00:00Z")).outcome).toBe("unchanged");
    primaryUp = false;
    expect((await outcome("2026-12-01T09:00:00Z")).outcome).toBe("unchanged");
    expect(listReviewItems(db)).toEqual([]);
    expect(sourceFreshness(db, "test-act-copy", "2026-12-01")!.warnings.map((w) => w.kind)).toEqual([]);
  });

  it("a verification recorded after a changed reading clears changed_since_verified at once, on the same day", async () => {
    const db = memoryDb();
    addActCopy(db);
    let body = fixture("celex-32024R1689-excerpt.xhtml");
    const http = fakeHttp({ [OJ]: () => ({ body, contentType: XHTML }) });
    await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir: null, now: at("2026-11-16T09:00:00Z") });
    body = changedArt113();
    await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir: null, now: at("2026-11-16T15:00:00Z") });
    expect(sourceFreshness(db, "test-act-copy", "2026-11-16")!.warnings.map((w) => w.kind)).toContain("changed_since_verified");
    recordVerification(
      db,
      "test-act-copy",
      { verificationStatus: "VERIFIED", verificationNotes: "Re-read Art. 113 and Annex III point 5(b) after the change.", verifiedBy: "Test verifier", scope: "source", provisions: "Art. 113; Annex III point 5(b)", method: "manual" },
      "2026-11-16",
    );
    db.update(s.sourceVerifications).set({ createdAt: "2026-11-16T16:00:00.000Z" }).where(eq(s.sourceVerifications.note, "Re-read Art. 113 and Annex III point 5(b) after the change.")).run();
    const f = sourceFreshness(db, "test-act-copy", "2026-11-16")!;
    expect(f.documentChanged).toBe(false);
    expect(f.changedProvisions).toEqual([]);
    expect(f.warnings.map((w) => w.kind)).toEqual([]);
  });

  it("records the Federal Register block page as blocked (never ok) with one check-failing item, and warns after two failures", async () => {
    const db = memoryDb();
    createSource(db, { id: "test-fr-page", title: "Executive Order (test copy, HTML page)", authority: "Test", jurisdiction: "US", sourceType: "binding_legislation", url: FR_PAGE });
    const http = fakeHttp({ [FR_PAGE]: { body: fixture("federal-register-request-access.html") } });
    const r1 = (await refreshSources(db, { http, ids: ["test-fr-page"], cacheDir: null, now: at("2026-11-10T09:00:00Z") })).results[0];
    expect(r1.outcome).toBe("blocked");
    expect(r1.documentHash).toBeNull();
    expect(r1.detail).toMatch(/Request Access/);
    await refreshSources(db, { http, ids: ["test-fr-page"], cacheDir: null, now: at("2026-11-11T09:00:00Z") });
    expect(listChecks(db, "test-fr-page").map((c) => c.outcome)).toEqual(["blocked", "blocked"]);
    expect(listReviewItems(db, { status: "open" }).map((i) => i.kind)).toEqual(["check_failing"]);
    expect(sourceFreshness(db, "test-fr-page", "2026-11-11")!.warnings.map((w) => w.kind)).toContain("check_failing");
  });

  it("reads a Federal Register document through the API and its full text, not the HTML page", async () => {
    const db = memoryDb();
    createSource(db, { id: "test-fr-api", title: "Executive Order 14179 (test copy)", authority: "Test", jurisdiction: "US", sourceType: "binding_legislation", url: FR_PAGE });
    updateSourceMetadata(db, "test-fr-api", metadataOf(getSource(db, "test-fr-api")!, { fetchRecipe: "federal-register", fetchTarget: "2025-02172", licenceClass: "open" }));
    recordVerification(db, "test-fr-api", { verificationStatus: "VERIFIED", verificationNotes: "Test check of Sec. 2 against the Federal Register fixture.", verifiedBy: "Test verifier", scope: "source", provisions: "Sec. 2", method: "manual" }, "2026-11-01");
    const http = fakeHttp({
      "https://www.federalregister.gov/api/v1/documents/2025-02172.json": { body: fixture("federal-register-2025-02172.json"), contentType: "application/json" },
      "https://www.federalregister.gov/documents/full_text/text/2025/01/31/2025-02172.txt": { body: fixture("federal-register-2025-02172.txt"), contentType: "text/plain" },
      [FR_PAGE]: { body: fixture("federal-register-request-access.html") },
    });
    const r = (await refreshSources(db, { http, ids: ["test-fr-api"], cacheDir: null, now: at("2026-11-10T09:00:00Z") })).results[0];
    expect(r.outcome).toBe("ok");
    expect(typeof r.provisionHashes["Sec. 2"]).toBe("string");
    expect(http.calls).not.toContain(FR_PAGE);
  });

  it("never changes a verification status, note, verifier or date across a run over the whole seed registry", async () => {
    const db = memoryDb();
    addActCopy(db);
    const before = statusSnapshot(db);
    let body = fixture("celex-32024R1689-excerpt.xhtml");
    const http = fakeHttp({
      [OJ]: () => ({ body, contentType: XHTML }),
      "https://www.unesco.org/en/artificial-intelligence/recommendation-ethics": { body: fixture("unesco-request-rejected.html") },
      "https://www.gov.uk/api/content/government/publications/ai-opportunities-action-plan": { body: fixture("govuk-ai-opportunities-action-plan.json"), contentType: "application/json" },
    });
    const cacheDir = tempDir();
    await refreshSources(db, { http, cacheDir, now: at("2026-11-10T09:00:00Z") });
    body = changedArt113();
    const run = await refreshSources(db, { http, cacheDir, now: at("2026-11-24T09:00:00Z") });
    expect(run.results.length).toBeGreaterThan(30);
    expect(new Set(run.results.map((r) => r.outcome))).toEqual(new Set(["changed", "unchanged", "failed"]));
    expect(statusSnapshot(db)).toEqual(before);
  });

  it.each([
    ["2026-12-12T21:00:00Z", false],
    ["2026-12-13T00:00:00Z", true],
    ["2026-12-14T21:00:00Z", true],
  ])("allows one UTC day of due-only tolerance at %s", async (time, expected) => {
    const db = memoryDb();
    addActCopy(db);
    const http = fakeHttp({ [OJ]: { body: fixture("celex-32024R1689-excerpt.xhtml"), contentType: XHTML } });
    await refreshSources(db, { http, ids: ["test-act-copy"], cacheDir: null, now: at("2026-12-07T22:45:00Z") });
    http.calls.length = 0;
    const run = await refreshSources(db, { http, ids: ["test-act-copy"], dueOnly: true, cacheDir: null, now: at(time) });
    expect(run.results.length).toBe(expected ? 1 : 0);
    expect(http.calls.length).toBe(expected ? 1 : 0);
    expect(run.notDue).toEqual(expected ? [] : ["test-act-copy"]);
  });

  it("never fetches a manual source, and --due-only skips records checked within their cadence", async () => {
    const db = memoryDb();
    addActCopy(db);
    const http = fakeHttp({ [OJ]: { body: fixture("celex-32024R1689-excerpt.xhtml"), contentType: XHTML } });
    const run = await refreshSources(db, { http, cacheDir: null, now: at("2026-11-10T09:00:00Z") });
    expect(http.calls.some((u) => u.includes("leg.colorado.gov"))).toBe(false);
    expect(run.manual.map((m) => m.sourceId)).toContain("us-colorado-sb24-205");
    http.calls.length = 0;
    const due = await refreshSources(db, { http, dueOnly: true, cacheDir: null, now: at("2026-11-12T09:00:00Z") });
    expect(due.results).toEqual([]);
    expect(due.notDue).toContain("test-act-copy");
    expect(http.calls).toEqual([]);
    const later = await refreshSources(db, { http, ids: ["test-act-copy"], dueOnly: true, cacheDir: null, now: at("2026-11-17T09:00:00Z") });
    expect(later.results.map((r) => r.outcome)).toEqual(["unchanged"]);
  });

  it("--reachability-only fetches and classifies but records nothing", async () => {
    const db = memoryDb();
    addActCopy(db);
    const cacheDir = tempDir();
    const before = db.select().from(s.sourceChecks).all().length;
    const run = await refreshSources(db, { http: fakeHttp({ [OJ]: { body: fixture("celex-32024R1689-excerpt.xhtml"), contentType: XHTML } }), ids: ["test-act-copy"], reachabilityOnly: true, cacheDir, now: at("2026-11-10T09:00:00Z") });
    expect(run.results[0]).toMatchObject({ outcome: "ok", checkId: null });
    expect(db.select().from(s.sourceChecks).all().length).toBe(before);
    expect(listReviewItems(db)).toEqual([]);
    expect(fs.readdirSync(cacheDir)).toEqual([]);
  });

  it("stores text only for open-licence records", async () => {
    const db = memoryDb();
    addActCopy(db);
    createSource(db, { id: "test-closed-page", title: "A page under copyright (test)", authority: "Test", jurisdiction: "INTL", sourceType: "nonbinding_framework", url: "https://example.org/framework" });
    const cacheDir = tempDir();
    const http = fakeHttp({
      [OJ]: { body: fixture("celex-32024R1689-excerpt.xhtml"), contentType: XHTML },
      "https://example.org/framework": { body: `<html><head><title>Framework</title></head><body><main>${"<p>Principle text that is long enough to count as content.</p>".repeat(10)}</main></body></html>` },
    });
    const run = await refreshSources(db, { http, ids: ["test-act-copy", "test-closed-page"], cacheDir, now: at("2026-11-10T09:00:00Z") });
    expect(run.results.map((r) => [r.sourceId, r.outcome, r.licence])).toEqual([["test-act-copy", "ok", "open"], ["test-closed-page", "ok", "metadata-only"]]);
    expect(fs.readdirSync(path.join(cacheDir, "sources"))).toEqual(["test-act-copy"]);
  });

  it("writes a Markdown and JSON run report", async () => {
    const db = memoryDb();
    addActCopy(db);
    const run = await refreshSources(db, { http: fakeHttp({ [OJ]: { body: fixture("celex-32024R1689-excerpt.xhtml"), contentType: XHTML } }), ids: ["test-act-copy"], cacheDir: null, now: at("2026-11-10T09:00:00Z") });
    const folder = writeRunReport(tempDir(), run);
    expect(fs.readFileSync(path.join(folder, "report.md"), "utf8")).toContain("| test-act-copy | celex |");
    expect(JSON.parse(fs.readFileSync(path.join(folder, "report.json"), "utf8")).results[0].outcome).toBe("ok");
    expect(runReportMarkdown(run)).toMatch(/never changes a verification status/);
  });
});

describe("data/seed/source-checks.json", () => {
  async function checkedDb(iso: string) {
    const db = memoryDb();
    const http = fakeHttp({ "https://www.gov.uk/api/content/government/publications/ai-opportunities-action-plan": { body: fixture("govuk-ai-opportunities-action-plan.json"), contentType: "application/json" } });
    await refreshSources(db, { http, ids: ["uk-ai-opportunities-action-plan", "ec-ai-office"], cacheDir: null, now: at(iso) });
    return db;
  }

  it("round-trips the newest check per reference source, and importing is idempotent", async () => {
    const a = await checkedDb("2099-01-10T09:00:00Z");
    const file = JSON.parse(JSON.stringify(exportSourceChecks(a)));
    const exported = file.checks.filter((c: { checkedAt: string }) => c.checkedAt.startsWith("2099"));
    // "ok" or "unchanged": a shipped check of the same page (data/seed/source-checks.json) may already be its baseline.
    expect(exported.map((c: { sourceId: string; outcome: string }) => [c.sourceId, c.outcome === "unchanged" ? "ok" : c.outcome])).toEqual([
      ["ec-ai-office", "failed"],
      ["uk-ai-opportunities-action-plan", "ok"],
    ]);
    const b = memoryDb();
    expect(importSourceChecks(b, file).imported).toBeGreaterThanOrEqual(2);
    const imported = listChecks(b, "uk-ai-opportunities-action-plan")[0];
    expect(imported).toMatchObject({ origin: "reference", outcome: exported[1].outcome, checkedAt: "2099-01-10T09:00:00.000Z", documentHash: exported[1].documentHash });
    expect(importSourceChecks(b, file).imported).toBe(0);
    // Checks carried in are not exported again as new evidence.
    expect(exportSourceChecks(b).checks.some((c) => c.checkedAt.startsWith("2099"))).toBe(false);
  });

  it("never overwrites or outranks a newer local check", async () => {
    const older = exportSourceChecks(await checkedDb("2099-01-10T09:00:00Z"));
    const b = await checkedDb("2099-02-01T09:00:00Z");
    const localBefore = listChecks(b, "uk-ai-opportunities-action-plan");
    const r = importSourceChecks(b, older);
    expect(r.imported).toBe(0);
    expect(listChecks(b, "uk-ai-opportunities-action-plan")).toEqual(localBefore);
  });

  it("exports only schema-valid entries: over-long text is cut to the limit and over-long provision keys are dropped", () => {
    const a = memoryDb();
    const longKey = `Art. ${"9".repeat(400)}`;
    insertCheck(a, {
      sourceId: "eu-ai-act-2024-1689",
      runId: "2099-03-01T09:00:00.000Z",
      checkedAt: "2099-03-01T09:00:00.000Z",
      origin: "refresh",
      recipe: "celex",
      endpoint: `${OJ}?${"q".repeat(3000)}`,
      outcome: "changed",
      documentHash: "d".repeat(64),
      provisionHashes: { "Art. 113": "e".repeat(64), [longKey]: "f".repeat(64) },
      diffSummary: `12 lines changed; provisions changed: ${Array.from({ length: 400 }, (_, i) => `Art. ${i + 1}`).join(", ")}`,
      detail: "x".repeat(5000),
    });
    const file = JSON.parse(JSON.stringify(exportSourceChecks(a)));
    expect(sourceChecksFileSchema.safeParse(file).success).toBe(true);
    const entry = file.checks.find((c: { sourceId: string }) => c.sourceId === "eu-ai-act-2024-1689");
    expect(entry.diffSummary).toHaveLength(2000);
    expect(entry.endpoint).toHaveLength(2000);
    expect(entry.detail).toHaveLength(2000);
    expect(Object.keys(entry.provisionHashes)).toEqual(["Art. 113"]);
    const b = memoryDb();
    expect(importSourceChecks(b, file)).toMatchObject({ imported: expect.any(Number), invalid: false });
    expect(listChecks(b, "eu-ai-act-2024-1689")[0]).toMatchObject({ origin: "reference", checkedAt: "2099-03-01T09:00:00.000Z", diffSummary: entry.diffSummary });
  });

  it("imports nothing from a malformed file, and a malformed file does not stop the database from opening", () => {
    const db = memoryDb();
    const before = db.select().from(s.sourceChecks).all().length;
    expect(importSourceChecks(db, { format: "something-else", checks: [] })).toEqual({ imported: 0, skipped: 0, invalid: true });
    const tooLong = { format: "ai-governance-lab/source-checks@1", exportedAt: "2099-01-01T00:00:00.000Z", checks: [{ sourceId: "eu-ai-act-2024-1689", checkedAt: "2099-01-01T00:00:00.000Z", recipe: "celex", outcome: "changed", diffSummary: "y".repeat(2001) }] };
    expect(() => seedReferenceData(db, undefined, tooLong)).not.toThrow();
    expect(db.select().from(s.sourceChecks).all().length).toBe(before);
  });
});
