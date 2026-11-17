/**
 * Fetch recipes: how `npm run sources:refresh` reads each library record, and
 * how often it should. Pure: no network and no database. The fetchers that
 * act on a recipe live in lib/sources/fetchers and are used only by the CLI
 * (the Next.js server never fetches anything).
 *
 * Each recipe names the stable machine-readable endpoint first, then a
 * fallback, and every response passes block-page detection
 * (lib/sources/blockpage.ts): an HTTP status alone is not evidence.
 */
import { z } from "zod";
import type { SourceType } from "@/lib/models/taxonomy";

export const FETCH_RECIPES = [
  "celex",
  "ecfr",
  "federal-register",
  "govuk-content",
  "legislation-gov-uk",
  "mevzuat-pdf",
  "html",
  "pdf",
  "metadata-only",
  "manual",
] as const;
export type FetchRecipe = (typeof FETCH_RECIPES)[number];

export const FETCH_RECIPE_LABELS: Record<FetchRecipe, string> = {
  celex: "EU legal act by CELEX number (Publications Office XHTML, EUR-Lex HTML fallback)",
  ecfr: "US eCFR part (versioner API: amendment dates)",
  "federal-register": "US Federal Register document (API metadata and full text, never the HTML page)",
  "govuk-content": "GOV.UK page (Content API)",
  "legislation-gov-uk": "UK legislation (legislation.gov.uk data.xml)",
  "mevzuat-pdf": "Turkish legislation (mevzuat.gov.tr PDF text)",
  html: "Web page (main content text)",
  pdf: "PDF document (text)",
  "metadata-only": "Page title and description only (no text kept)",
  manual: "Checked by hand (scripted access is blocked or unsuitable)",
};

/** Placeholder text for the target field of each recipe. */
export const FETCH_TARGET_HINTS: Record<FetchRecipe, string> = {
  celex: "CELEX number, e.g. 32024R1689 (a consolidated version: 02024R1689-20260727)",
  ecfr: "title-12/part-1005",
  "federal-register": "document number, e.g. 2025-02172",
  "govuk-content": "path, e.g. /government/publications/ai-opportunities-action-plan",
  "legislation-gov-uk": "type/year/number, e.g. ukpga/2018/12",
  "mevzuat-pdf": "tertip.type.number, e.g. 1.5.6698",
  html: "URL (empty: the record's URL)",
  pdf: "URL (empty: the record's URL)",
  "metadata-only": "URL (empty: the record's URL)",
  manual: "not used",
};

export const LICENCE_CLASSES = ["open", "metadata-only"] as const;
export type LicenceClass = (typeof LICENCE_CLASSES)[number];
export const LICENCE_LABELS: Record<LicenceClass, string> = {
  open: "Open licence (official text may be cached locally with excerpts and diffs)",
  "metadata-only": "Metadata only (hashes kept; no text is stored)",
};

/** Where the recipe on a record came from. */
export const RECIPE_ORIGINS = ["default", "seed", "user"] as const;
export type RecipeOrigin = (typeof RECIPE_ORIGINS)[number];

const TARGET_PATTERNS: Partial<Record<FetchRecipe, { re: RegExp; example: string }>> = {
  celex: { re: /^[0-9CE][0-9]{4}[A-Z]{1,2}[0-9]{4}(?:\([0-9]{1,3}\))?(?:-[0-9]{8})?$/, example: "32024R1689" },
  ecfr: { re: /^title-[0-9]{1,2}\/part-[0-9]{1,5}$/, example: "title-12/part-1005" },
  "federal-register": { re: /^[0-9]{4}-[0-9]{4,6}$/, example: "2025-02172" },
  "govuk-content": { re: /^\/[a-z0-9][a-z0-9\-/]*$/, example: "/government/publications/ai-opportunities-action-plan" },
  "legislation-gov-uk": { re: /^[a-z]{2,8}\/[0-9]{4}\/[0-9]{1,5}$/, example: "ukpga/2018/12" },
  "mevzuat-pdf": { re: /^[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{1,6}$/, example: "1.5.6698" },
};

/** A recipe as stored on a record (or declared in the seed): kind, target and licence. */
export const recipeInputSchema = z
  .object({
    recipe: z.enum(FETCH_RECIPES),
    target: z
      .string()
      .trim()
      .max(500)
      .nullish()
      .transform((v) => v || null),
    licence: z.enum(LICENCE_CLASSES).default("metadata-only"),
  })
  .superRefine((v, ctx) => {
    const pattern = TARGET_PATTERNS[v.recipe];
    if (pattern && !(v.target && pattern.re.test(v.target))) {
      ctx.addIssue({ code: "custom", path: ["target"], message: `The ${v.recipe} recipe needs a target like "${pattern.example}".` });
    }
    if ((v.recipe === "html" || v.recipe === "pdf" || v.recipe === "metadata-only") && v.target && !/^https?:\/\/[^\s]+$/i.test(v.target)) {
      ctx.addIssue({ code: "custom", path: ["target"], message: "The target of this recipe must be an http(s) URL, or empty to use the record's URL." });
    }
  });
export type RecipeInput = z.output<typeof recipeInputSchema>;

/** The recipe a refresh applies to a record. */
export type EffectiveRecipe = {
  recipe: FetchRecipe;
  /** CELEX number, document number, path, or the URL to fetch; null for manual. */
  target: string | null;
  /** Whether fetched text may be stored locally (forced to metadata-only where no text is fetched). */
  licence: LicenceClass;
  origin: RecipeOrigin;
  /** True when no recipe was set and one was derived from the URL. */
  derived: boolean;
};

type RecipeFields = { url: string | null; fetchRecipe: string | null; fetchTarget: string | null; licenceClass: string | null; fetchRecipeOrigin: string };

const asRecipe = (v: string | null): FetchRecipe | null => ((FETCH_RECIPES as readonly string[]).includes(v ?? "") ? (v as FetchRecipe) : null);
const asOrigin = (v: string): RecipeOrigin => ((RECIPE_ORIGINS as readonly string[]).includes(v) ? (v as RecipeOrigin) : "default");

/**
 * The recipe for a record: the stored one, else one derived from its URL
 * (a .pdf URL is read as a PDF, any other URL as a web page, no URL means a
 * manual check). A derived recipe never caches text (metadata-only licence).
 */
export function effectiveRecipe(row: RecipeFields): EffectiveRecipe {
  const stored = asRecipe(row.fetchRecipe);
  const origin = asOrigin(row.fetchRecipeOrigin);
  if (!stored) {
    const recipe: FetchRecipe = !row.url ? "manual" : /\.pdf(?:$|[?#])/i.test(row.url) ? "pdf" : "html";
    return { recipe, target: recipe === "manual" ? null : row.url, licence: "metadata-only", origin, derived: true };
  }
  const urlRecipe = stored === "html" || stored === "pdf" || stored === "metadata-only";
  const target = stored === "manual" ? null : urlRecipe ? row.fetchTarget || row.url : row.fetchTarget;
  const licence: LicenceClass = stored === "manual" || stored === "metadata-only" || row.licenceClass !== "open" ? "metadata-only" : "open";
  return { recipe: stored, target, licence, origin, derived: false };
}

/** Recipes the refresh can run unattended (everything except manual). */
export function isAutomatic(r: EffectiveRecipe): boolean {
  return r.recipe !== "manual";
}

// ---------------------------------------------------------------- cadence

/**
 * Days between checks, by source type: legislation and consolidated texts
 * weekly, regulator guidance and policy documents fortnightly, frameworks,
 * standards and judgments monthly, scholarship twice a year.
 */
export const CHECK_CADENCE_DAYS: Record<SourceType, number> = {
  binding_legislation: 7,
  implementing_delegated_measure: 7,
  consolidated_text: 7,
  uniform_model_law: 7,
  private_rulebook: 7,
  regulatory_guidance: 14,
  policy_consultation: 14,
  official_index: 14,
  nonbinding_framework: 30,
  technical_standard: 30,
  judicial_decision: 30,
  academic_scholarship: 180,
  commentary: 180,
  internal_research: 180,
};

/** A manual source is due again after its type's cadence, but no sooner than this. */
export const MANUAL_MIN_DAYS = 30;

export function cadenceDays(sourceType: string, recipe: FetchRecipe): number {
  const base = CHECK_CADENCE_DAYS[sourceType as SourceType] ?? 30;
  return recipe === "manual" ? Math.max(base, MANUAL_MIN_DAYS) : base;
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- endpoints

/** The URLs a recipe requests, primary first, then fallbacks. */
export function endpointsFor(r: EffectiveRecipe): string[] {
  const t = r.target ?? "";
  switch (r.recipe) {
    case "celex":
      return [`https://publications.europa.eu/resource/celex/${t}`, `https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:${t}`];
    case "ecfr": {
      const m = /^title-(\d+)\/part-(\d+)$/.exec(t);
      return m ? [`https://www.ecfr.gov/api/versioner/v1/versions/title-${m[1]}.json?part=${m[2]}`] : [];
    }
    case "federal-register":
      return [`https://www.federalregister.gov/api/v1/documents/${t}.json`];
    case "govuk-content":
      return [`https://www.gov.uk/api/content${t}`];
    case "legislation-gov-uk":
      return [`https://www.legislation.gov.uk/${t}/data.xml`];
    case "mevzuat-pdf":
      return [`https://www.mevzuat.gov.tr/MevzuatMetin/${t}.pdf`];
    case "html":
    case "pdf":
    case "metadata-only":
      return t ? [t] : [];
    case "manual":
      return [];
  }
}
