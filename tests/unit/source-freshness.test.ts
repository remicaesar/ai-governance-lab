import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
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
const PO = "https://publications.europa.eu/resource/celex/32024R1689";
const check = (checkedAt: string, outcome: string, documentHash: string | null = "a".repeat(64), provisionHashes: Record<string, string | null> = {}, endpoint = PO): CheckLike => ({ id: ++n, checkedAt, outcome, recipe: "celex", endpoint, documentHash, provisionHashes, origin: "refresh" });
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
    const provisions = [{ provision: "Art. 113", status: "VERIFIED", verifiedDate: "2026-11-01" }];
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

  it("changed_since_verified never compares readings from two endpoints", () => {
    const b = "b".repeat(64);
    const p1 = "1".repeat(64);
    const p2 = "2".repeat(64);
    const fallback = "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32024R1689";
    const provisions = [{ provision: "Art. 113", status: "VERIFIED", verifiedDate: "2026-11-01" }];
    const viaFallback = freshness(legislation, provisions, [check("2026-11-10T08:00:00Z", "ok", b, { "Art. 113": p1 }), check("2026-11-16T08:00:00Z", "ok", "c".repeat(64), { "Art. 113": p2 }, fallback)], "2026-11-17");
    expect(viaFallback.documentChanged).toBe(false);
    expect(viaFallback.changedProvisions).toEqual([]);
    const backOnPrimary = freshness(legislation, provisions, [check("2026-11-03T08:00:00Z", "ok", b, { "Art. 113": p1 }), check("2026-11-10T08:00:00Z", "ok", "c".repeat(64), { "Art. 113": p2 }, fallback), check("2026-11-16T08:00:00Z", "ok", b, { "Art. 113": p1 })], "2026-11-17");
    expect(kinds(backOnPrimary)).toEqual([]);
  });

  it("a change seen on one endpoint stays flagged when the next reading comes from the other endpoint", () => {
    const fallback = "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32024R1689";
    const provisions = [{ provision: "Art. 113", status: "VERIFIED", verifiedDate: "2026-11-01" }];
    const t0 = [{ id: ++n, scope: "source", method: "manual", provisions: ["Art. 113"], verifiedDate: "2026-11-01", createdAt: "2026-11-01T10:00:00.000Z" }];
    const checks = [
      check("2026-11-03T09:00:00.000Z", "ok", "1".repeat(64), { "Art. 113": "3".repeat(64) }),
      check("2026-11-10T09:00:00.000Z", "changed", "2".repeat(64), { "Art. 113": "4".repeat(64) }),
      check("2026-11-16T09:00:00.000Z", "ok", "5".repeat(64), { "Art. 113": "6".repeat(64) }, fallback),
    ];
    const f = freshness(legislation, provisions, checks, "2026-11-17", t0);
    expect(f.documentChanged).toBe(true);
    expect(f.changedProvisions).toEqual(["Art. 113"]);
    expect(kinds(f)).toEqual(["changed_since_verified"]);
  });

  it("a verification recorded later on the same day as a changed reading clears changed_since_verified", () => {
    const h1 = "1".repeat(64);
    const h2 = "2".repeat(64);
    const p1 = "3".repeat(64);
    const p2 = "4".repeat(64);
    const checks = [check("2026-11-10T09:00:00.000Z", "ok", h1, { "Art. 113": p1 }), check("2026-11-16T09:00:00.000Z", "unchanged", h1, { "Art. 113": p1 }), check("2026-11-16T15:00:00.000Z", "changed", h2, { "Art. 113": p2 })];
    const verifiedOn16 = { ...legislation, lastVerifiedDate: "2026-11-16" };
    const provisions = [{ provision: "Art. 113", status: "VERIFIED", verifiedDate: "2026-11-16" }];
    const v = (createdAt: string, method = "manual") => ({ id: ++n, scope: "source", method, provisions: ["Art. 113"], verifiedDate: "2026-11-16", createdAt });
    const after = freshness(verifiedOn16, provisions, checks, "2026-11-17", [v("2026-11-01T10:00:00.000Z"), v("2026-11-16T16:00:00.000Z")]);
    expect(after.documentChanged).toBe(false);
    expect(after.changedProvisions).toEqual([]);
    expect(kinds(after)).toEqual([]);
    const between = freshness(verifiedOn16, provisions, checks, "2026-11-17", [v("2026-11-16T08:00:00.000Z")]);
    expect(between.documentChanged).toBe(true);
    expect(between.changedProvisions).toEqual(["Art. 113"]);
    // A seed (build-session) verification has no time of its own: the date decides.
    expect(freshness(verifiedOn16, provisions, checks, "2026-11-17", [v("2026-11-17T08:00:00.000Z", "build-session")]).documentChanged).toBe(true);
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
    raw.sources.find((r: { id: string }) => r.id === "tr-kvkk-ai-recommendations").fetch = { recipe: "manual", licence: "metadata-only" };
    const seed = buildReferenceSeed({ sources: raw, developments: developmentsFile, comparison: comparisonFile });
    expect(applySeedRecipes(db, seed)).toBe(1);
    expect(db.select().from(s.sources).where(eq(s.sources.id, "tr-kvkk-ai-recommendations")).get()!.fetchRecipe).toBe("manual");
    expect(listReferenceChanges(db, "source", "tr-kvkk-ai-recommendations")[0].note).toMatch(/Fetch recipe updated/);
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
  const root = process.cwd();
  const config = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile).config;
  const options = ts.parseJsonConfigFileContent({ ...config, include: [], files: [] }, ts.sys, root).options;
  const fetcherModule = (file: string) => {
    const rel = path.relative(root, file).split(path.sep).join("/");
    return rel.startsWith("lib/sources/fetchers/") || rel === "lib/sources/refresh.ts" || rel === "lib/sources/pdf.ts" || rel === "lib/monitoring/discover.ts" || rel.startsWith("lib/repo-fetch/") || rel.startsWith("lib/model-assist/") || rel === "lib/tide/claude-review-client.ts" || rel === "lib/benchmark/review-batch-client.ts" || rel === "lib/agentic-assessment/client.ts" || /(^|\/)node_modules\/(unpdf|@anthropic-ai)\//.test(rel);
  };

  /** Every module reachable from the entry files through static and dynamic imports, resolved as TypeScript resolves them. */
  const reachable = (entries: string[]) => {
    const seen = new Set<string>();
    const queue = [...entries];
    while (queue.length) {
      const file = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      if (file.includes(`${path.sep}node_modules${path.sep}`) || !/\.(ts|tsx|mts|js|jsx|mjs)$/.test(file)) continue;
      for (const ref of ts.preProcessFile(fs.readFileSync(file, "utf8"), true, true).importedFiles) {
        const resolved = ts.resolveModuleName(ref.fileName, file, options, ts.sys).resolvedModule?.resolvedFileName;
        if (resolved) queue.push(path.resolve(resolved));
      }
    }
    return [...seen];
  };

  const sourceFiles = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? sourceFiles(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : [];
    });

  it("follows imports far enough to find the fetchers and unpdf from the refresh CLI", () => {
    const fromCli = reachable([path.join(root, "scripts", "refresh-sources.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/sources/refresh.ts", "lib/sources/pdf.ts", "lib/sources/fetchers/index.ts"]));
    expect(fromCli.some((f) => f.includes("node_modules/unpdf/"))).toBe(true);
  });

  it("follows imports far enough to find the fetchers and the discovery run from the discover CLI", () => {
    const fromCli = reachable([path.join(root, "scripts", "discover.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/monitoring/discover.ts", "lib/sources/fetchers/http.ts"]));
  });

  it("follows imports far enough to find the GitHub fetcher from the repo:fetch CLI", () => {
    const fromCli = reachable([path.join(root, "scripts", "repo-fetch.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/repo-fetch/github.ts", "lib/repo-fetch/github-api.ts", "lib/repo-fetch/token.ts"]));
  });

  it("follows imports far enough to find the keychain token from the repo:token CLI", () => {
    const fromCli = reachable([path.join(root, "scripts", "repo-token.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/repo-fetch/token.ts"]));
  });

  it("follows imports far enough to find the Claude client, the Anthropic SDK and the API key from the assist CLIs", () => {
    const fromCli = reachable([path.join(root, "scripts", "assist.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/model-assist/client.ts", "lib/model-assist/key.ts"]));
    expect(fromCli.some((f) => f.includes("node_modules/@anthropic-ai/sdk/"))).toBe(true);
    const fromKey = reachable([path.join(root, "scripts", "assist-key.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromKey).toEqual(expect.arrayContaining(["lib/model-assist/key.ts"]));
  });

  it("follows imports far enough to find TIDE 5's Claude review client and the Anthropic SDK from the Action's checker", () => {
    const fromChecker = reachable([path.join(root, "scripts", "tide-check.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromChecker).toContain("lib/tide/claude-review-client.ts");
    expect(fromChecker.some((f) => f.includes("node_modules/@anthropic-ai/sdk/"))).toBe(true);
    // The checker runs in the GitHub Action: it reaches no keychain, no GitHub fetcher and no source fetcher.
    expect(fromChecker.filter((f) => !f.startsWith("node_modules/") && !f.includes("/node_modules/") && f !== "lib/tide/claude-review-client.ts")).toEqual([]);
  });

  it("follows imports far enough to find the reviewer eval's batch client and the Anthropic SDK from the eval:review CLI", () => {
    const fromCli = reachable([path.join(root, "scripts", "eval-review.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/benchmark/review-batch-client.ts", "lib/model-assist/key.ts"]));
    expect(fromCli.some((f) => f.includes("node_modules/@anthropic-ai/sdk/"))).toBe(true);
  });

  it("follows imports far enough to find the agentic assessment's client, the Anthropic SDK and the API key from the assess CLI", () => {
    const fromCli = reachable([path.join(root, "scripts", "assess.ts")]).filter(fetcherModule).map((f) => path.relative(root, f).split(path.sep).join("/"));
    expect(fromCli).toEqual(expect.arrayContaining(["lib/agentic-assessment/client.ts", "lib/model-assist/key.ts"]));
    expect(fromCli.some((f) => f.includes("node_modules/@anthropic-ai/sdk/"))).toBe(true);
  });

  it("no page, route, action, component or the proxy reaches the fetchers, the refresh, the discovery run, the GitHub fetcher, the GitHub token or API check, the PDF reader, unpdf, the Claude clients (model assist, TIDE 5's review, the reviewer eval's batches and the agentic assessment), the Anthropic SDK or the API key", () => {
    // proxy.ts is the hosted demo's login gate; it runs on every request, so it is held to the same rule.
    const entries = [...["app", "components"].flatMap((d) => sourceFiles(path.join(root, d))), path.join(root, "proxy.ts")];
    expect(entries.length).toBeGreaterThan(1);
    expect(fs.existsSync(path.join(root, "proxy.ts"))).toBe(true);
    expect(reachable(entries).filter(fetcherModule).map((f) => path.relative(root, f))).toEqual([]);
  });
});
