import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as s from "@/lib/db/schema";
import sourcesFile from "@/data/seed/sources.json";
import sourceChecksFile from "@/data/seed/source-checks.json";
import { freshness, type CheckLike, type SourceLike } from "@/lib/sources/freshness";
import { effectiveRecipe, endpointsFor, recipeInputSchema } from "@/lib/sources/recipes";
import { renderSchedule, readTemplate } from "@/lib/sources/schedule";
import { applySeedRecipes, buildReferenceSeed, loadReferenceSeed } from "@/lib/services/reference-data";
import { listReferenceChanges } from "@/lib/services/library";
import { sourceChecksFileSchema } from "@/lib/validation/source-checks";
import { parseArgs } from "@/scripts/refresh-sources";
import developmentsFile from "@/data/seed/developments.json";
import comparisonFile from "@/data/jurisdictions/comparison.json";
import { memoryDb } from "./helpers";

const legislation: SourceLike = { sourceType: "binding_legislation", url: "https://example.org/act", verificationStatus: "VERIFIED", lastVerifiedDate: "2026-11-01", reviewIntervalMonths: 12, fetchRecipe: "celex", fetchTarget: "32024R1689", licenceClass: "open", fetchRecipeOrigin: "seed" };
let n = 0;
const check = (checkedAt: string, outcome: string, documentHash: string | null = "a".repeat(64), provisionHashes: Record<string, string | null> = {}): CheckLike => ({ id: ++n, checkedAt, outcome, recipe: "celex", documentHash, provisionHashes, origin: "refresh" });
const kinds = (f: ReturnType<typeof freshness>) => f.warnings.map((w) => w.kind);

describe("freshness warnings", () => {
  it("check_overdue: never checked, or past the weekly cadence for legislation", () => {
    expect(kinds(freshness(legislation, [], [], "2026-11-17"))).toEqual(["check_overdue"]);
    expect(kinds(freshness(legislation, [], [check("2026-11-12T08:00:00Z", "ok")], "2026-11-17"))).toEqual([]);
    const f = freshness(legislation, [], [check("2026-11-10T08:00:00Z", "ok")], "2026-11-17");
    expect(kinds(f)).toEqual(["check_overdue"]);
    expect(f.nextDue).toBe("2026-11-17");
  });

  it("uses the cadence of the source type (scholarship twice a year)", () => {
    const paper = { ...legislation, sourceType: "academic_scholarship", fetchRecipe: "html" };
    expect(kinds(freshness(paper, [], [check("2026-06-01T08:00:00Z", "ok")], "2026-11-17"))).toEqual([]);
    expect(freshness(paper, [], [check("2026-06-01T08:00:00Z", "ok")], "2026-11-17").cadenceDays).toBe(180);
  });

  it("manual_check_due for a manual source never checked or past its reminder (at least 30 days)", () => {
    const manual = { ...legislation, fetchRecipe: "manual", fetchTarget: null };
    expect(kinds(freshness(manual, [], [], "2026-11-17"))).toEqual(["manual_check_due"]);
    expect(kinds(freshness(manual, [], [{ ...check("2026-11-01T08:00:00Z", "unchanged"), origin: "manual", documentHash: null }], "2026-11-17"))).toEqual([]);
    expect(kinds(freshness(manual, [], [{ ...check("2026-10-01T08:00:00Z", "unchanged"), origin: "manual", documentHash: null }], "2026-11-17"))).toEqual(["manual_check_due"]);
  });

  it("check_failing after two blocked or failed checks in a row, not after one", () => {
    expect(kinds(freshness(legislation, [], [check("2026-11-15T08:00:00Z", "ok"), check("2026-11-16T08:00:00Z", "blocked", null)], "2026-11-17"))).toEqual([]);
    expect(kinds(freshness(legislation, [], [check("2026-11-15T08:00:00Z", "failed", null), check("2026-11-16T08:00:00Z", "blocked", null)], "2026-11-17"))).toEqual(["check_failing"]);
  });

  it("changed_since_verified compares with the first reading after the verification, for the document and each verified provision", () => {
    const b = "b".repeat(64);
    const p1 = "1".repeat(64);
    const p2 = "2".repeat(64);
    const provisions = [{ provision: "Art. 113", status: "VERIFIED", verifiedDate: "2026-11-01", excerptHash: null }];
    const same = freshness(legislation, provisions, [check("2026-11-10T08:00:00Z", "ok", b, { "Art. 113": p1 }), check("2026-11-16T08:00:00Z", "unchanged", b, { "Art. 113": p1 })], "2026-11-17");
    expect(kinds(same)).toEqual([]);
    const changed = freshness(legislation, provisions, [check("2026-11-10T08:00:00Z", "ok", b, { "Art. 113": p1 }), check("2026-11-16T08:00:00Z", "changed", "c".repeat(64), { "Art. 113": p2 })], "2026-11-17");
    expect(changed.changedProvisions).toEqual(["Art. 113"]);
    expect(changed.documentChanged).toBe(true);
    expect(kinds(changed)).toEqual(["changed_since_verified"]);
    // A newer verification moves the baseline forward.
    const reverified = freshness({ ...legislation, lastVerifiedDate: "2026-11-16" }, [{ ...provisions[0], verifiedDate: "2026-11-16" }], [check("2026-11-10T08:00:00Z", "ok", b, { "Art. 113": p1 }), check("2026-11-16T08:00:00Z", "changed", "c".repeat(64), { "Art. 113": p2 })], "2026-11-17");
    expect(kinds(reverified)).toEqual([]);
    // An unverified record has no baseline to differ from.
    expect(freshness({ ...legislation, verificationStatus: "UNVERIFIED", lastVerifiedDate: null }, [], [check("2026-11-10T08:00:00Z", "ok", b), check("2026-11-16T08:00:00Z", "changed", "c".repeat(64))], "2026-11-17").documentChanged).toBe(false);
  });
});

describe("fetch recipes", () => {
  it("derives a recipe from the URL when none is set, never caching text", () => {
    const base = { url: null as string | null, fetchRecipe: null, fetchTarget: null, licenceClass: null, fetchRecipeOrigin: "default" };
    expect(effectiveRecipe(base)).toMatchObject({ recipe: "manual", derived: true });
    expect(effectiveRecipe({ ...base, url: "https://example.org/a.pdf" })).toMatchObject({ recipe: "pdf", licence: "metadata-only" });
    expect(effectiveRecipe({ ...base, url: "https://example.org/a" })).toMatchObject({ recipe: "html", target: "https://example.org/a" });
    expect(effectiveRecipe({ ...base, url: "https://example.org/a", fetchRecipe: "metadata-only", licenceClass: "open" }).licence).toBe("metadata-only");
  });

  it("builds the endpoints in order: Publications Office first, EUR-Lex fallback; the Federal Register API, never the HTML page", () => {
    expect(endpointsFor(effectiveRecipe({ url: null, fetchRecipe: "celex", fetchTarget: "32024R1689", licenceClass: "open", fetchRecipeOrigin: "seed" }))).toEqual([
      "https://publications.europa.eu/resource/celex/32024R1689",
      "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32024R1689",
    ]);
    expect(endpointsFor(effectiveRecipe({ url: null, fetchRecipe: "federal-register", fetchTarget: "2025-02172", licenceClass: "open", fetchRecipeOrigin: "seed" }))).toEqual(["https://www.federalregister.gov/api/v1/documents/2025-02172.json"]);
    expect(endpointsFor(effectiveRecipe({ url: null, fetchRecipe: "mevzuat-pdf", fetchTarget: "1.5.6698", licenceClass: "open", fetchRecipeOrigin: "seed" }))).toEqual(["https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6698.pdf"]);
  });

  it("validates targets per recipe", () => {
    expect(recipeInputSchema.safeParse({ recipe: "celex", target: "32024R1689", licence: "open" }).success).toBe(true);
    expect(recipeInputSchema.safeParse({ recipe: "celex", target: "AI Act", licence: "open" }).success).toBe(false);
    expect(recipeInputSchema.safeParse({ recipe: "html", target: "javascript:alert(1)" }).success).toBe(false);
    expect(recipeInputSchema.safeParse({ recipe: "manual" }).success).toBe(true);
  });
});

describe("reference data: recipes and shipped checks", () => {
  it("every seed record declares a fetch recipe", () => {
    expect((sourcesFile.sources as { id: string; fetch?: unknown }[]).filter((r) => !r.fetch).map((r) => r.id)).toEqual([]);
  });

  it("data/seed/source-checks.json is valid and names only seed sources", () => {
    const file = sourceChecksFileSchema.parse(sourceChecksFile);
    const ids = new Set(sourcesFile.sources.map((r) => r.id));
    expect(file.checks.filter((c) => !ids.has(c.sourceId))).toEqual([]);
  });

  it("fills recipes from the seed, follows a changed seed recipe with a history note, and leaves user recipes alone", () => {
    const db = memoryDb();
    expect(db.select().from(s.sources).where(eq(s.sources.id, "eu-ai-act-2024-1689")).get()).toMatchObject({ fetchRecipe: "celex", fetchTarget: "32024R1689", licenceClass: "open", fetchRecipeOrigin: "seed" });
    const raw = JSON.parse(JSON.stringify(sourcesFile));
    raw.sources.find((r: { id: string }) => r.id === "tr-national-ai-strategy").fetch = { recipe: "manual", licence: "metadata-only" };
    const seed = buildReferenceSeed({ sources: raw, developments: developmentsFile, comparison: comparisonFile });
    expect(applySeedRecipes(db, seed)).toBe(1);
    expect(db.select().from(s.sources).where(eq(s.sources.id, "tr-national-ai-strategy")).get()!.fetchRecipe).toBe("manual");
    expect(listReferenceChanges(db, "source", "tr-national-ai-strategy")[0].note).toMatch(/Fetch recipe updated/);
    expect(applySeedRecipes(db, seed)).toBe(0);
    expect(applySeedRecipes(db, loadReferenceSeed())).toBe(1);
  });

  it("a database from before recipes gets them on the next start without counting as edited", () => {
    const db = memoryDb();
    db.update(s.sources).set({ fetchRecipe: null, fetchTarget: null, licenceClass: null, fetchRecipeOrigin: "default" }).run();
    expect(applySeedRecipes(db, loadReferenceSeed())).toBe(sourcesFile.sources.length);
    expect(listReferenceChanges(db, "source", "eu-ai-act-2024-1689")).toEqual([]);
  });
});

describe("CLI and schedule", () => {
  it("parses the refresh options", () => {
    expect(parseArgs(["--due-only", "--ids", "a,b", "--report"])).toEqual({ ids: ["a", "b"], match: "", dueOnly: true, report: true, reachabilityOnly: false });
    expect(parseArgs(["--reachability-only", "eu-ai"])).toMatchObject({ reachabilityOnly: true, match: "eu-ai" });
    expect(() => parseArgs(["--yes"])).toThrow(/Unknown option/);
  });

  it("renders the launchd job from the template (not installed by any test)", () => {
    const plist = renderSchedule(readTemplate(process.cwd()), { repoDir: "/tmp/repo", npm: "/usr/local/bin/npm", path: "/usr/bin:/bin", log: "/tmp/data/reports/sources/launchd.log", env: { AIGL_DATA_DIR: "/tmp/data" } });
    expect(plist).toContain("<string>sources:refresh</string>");
    expect(plist).toContain("<string>--due-only</string>");
    expect(plist).toContain("<key>AIGL_DATA_DIR</key>");
    expect(plist).not.toMatch(/\{\{/);
    expect(() => renderSchedule("x", { repoDir: "relative", npm: "/n", path: "", log: "/l" })).toThrow(/absolute/);
  });
});

describe("no network from the Next.js server", () => {
  it("no page, route, action or component imports the fetchers or the refresh", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && /lib\/sources\/(fetchers|refresh|pdf)|from "unpdf"/.test(fs.readFileSync(p, "utf8"))) offenders.push(p);
      }
    };
    for (const d of ["app", "components"]) walk(path.join(process.cwd(), d));
    expect(offenders).toEqual([]);
  });
});
