import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { recordManualCheckAction, resolveReviewItemAction, updateSourceMetadataAction } from "@/app/actions/library";
import { getDb } from "@/lib/db";
import * as lib from "@/lib/services/library";
import { applySeedRecipes, loadReferenceSeed } from "@/lib/services/reference-data";
import { createReviewItem, listChecks, listReviewItems, sourceFreshness } from "@/lib/services/source-checks";

withTempData();

const result = (o: Awaited<ReturnType<typeof submit>>) => (o.kind === "result" ? o.result : { ok: false, message: `redirect ${o.url}` });

/** Field names the "Edit metadata" form sends (app/library/[id]/page.tsx), filled as the page renders them. */
function metadataForm(id: string, over: Record<string, string> = {}) {
  const r = lib.getSource(getDb(), id)!;
  return {
    id,
    title: r.title,
    authority: r.authority,
    jurisdiction: r.jurisdiction,
    subJurisdiction: r.subJurisdiction ?? "",
    sourceType: r.sourceType,
    legalStatus: r.legalStatus,
    publicationDate: r.publicationDate ?? "",
    effectiveDate: r.effectiveDate ?? "",
    url: r.url ?? "",
    reviewIntervalMonths: String(r.reviewIntervalMonths),
    subjects: r.subjects.join(", "),
    provisions: r.provisions.join("; "),
    fetchRecipe: r.fetchRecipe ?? "",
    fetchTarget: r.fetchTarget ?? "",
    licenceClass: r.licenceClass === "open" ? "open" : "metadata-only",
    ...over,
  };
}

const statusOf = (id: string) => {
  const r = lib.getSource(getDb(), id)!;
  return [r.verificationStatus, r.verificationNotes, r.verifiedBy, r.lastVerifiedDate];
};

describe("source freshness forms with real form data", () => {
  it("records a manual check on a manual source, clearing its reminder without touching the status", async () => {
    const id = "tr-national-ai-strategy";
    const before = statusOf(id);
    expect(sourceFreshness(getDb(), id)!.warnings.map((w) => w.kind)).toContain("manual_check_due");
    const bad = result(await submit(recordManualCheckAction, { sourceId: id, outcome: "unchanged", note: "short", checkedBy: "" }));
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/at least 10 characters/);
    const r = result(await submit(recordManualCheckAction, { sourceId: id, outcome: "unchanged", note: "Opened the strategy page; no new version listed (test).", checkedBy: "Test Owner" }));
    expect(r).toEqual({ ok: true, message: "Manual check recorded (unchanged). Verification status unchanged." });
    expect(listChecks(getDb(), id)[0]).toMatchObject({ origin: "manual", outcome: "unchanged", checkedBy: "Test Owner", recipe: "manual" });
    expect(sourceFreshness(getDb(), id)!.warnings.map((w) => w.kind)).not.toContain("manual_check_due");
    expect(statusOf(id)).toEqual(before);
  });

  it("a manual 'changed' finding opens a review item, which the resolve form closes with a reason", async () => {
    const id = "uk-ico-ai-data-protection";
    const r = result(await submit(recordManualCheckAction, { sourceId: id, outcome: "changed", note: "The guidance page shows a new version banner (test).", checkedBy: "Test Owner" }));
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/A review item was opened/);
    const item = listReviewItems(getDb(), { status: "open", sourceId: id })[0];
    expect(item).toMatchObject({ kind: "content_changed" });
    const before = statusOf(id);

    const missing = result(await submit(resolveReviewItemAction, { id: item.id, reason: "", resolvedBy: "Test Owner" }));
    expect(missing.ok).toBe(false);
    const ok = result(await submit(resolveReviewItemAction, { id: item.id, reason: "Read the new version; nothing this project relies on changed (test).", resolvedBy: "Test Owner" }));
    expect(ok.ok).toBe(true);
    expect(listReviewItems(getDb(), { sourceId: id })[0]).toMatchObject({ status: "resolved", resolvedBy: "Test Owner", resolution: "Read the new version; nothing this project relies on changed (test)." });
    expect(statusOf(id)).toEqual(before);
    const again = result(await submit(resolveReviewItemAction, { id: item.id, reason: "Resolving twice should fail.", resolvedBy: "Test Owner" }));
    expect(again).toEqual({ ok: false, message: "That review item is already resolved." });
  });

  it("resolves a refresh-raised item by id", async () => {
    const item = createReviewItem(getDb(), { sourceId: "tr-kvkk-ai-recommendations", checkId: null, kind: "check_failing", summary: "Check failed: request failed (test)" });
    const ok = result(await submit(resolveReviewItemAction, { id: item.id, reason: "The page moved; a new URL is being looked for (test).", resolvedBy: "Test Owner" }));
    expect(ok.ok).toBe(true);
    expect(result(await submit(resolveReviewItemAction, { id: "abc", reason: "Not a number at all.", resolvedBy: "Test Owner" })).ok).toBe(false);
  });

  it("edits a fetch recipe through the metadata form; the recipe then stays the user's", async () => {
    const id = "tr-kvkk-ai-recommendations";
    const invalid = result(await submit(updateSourceMetadataAction, metadataForm(id, { fetchRecipe: "celex", fetchTarget: "not-a-celex" })));
    expect(invalid.ok).toBe(false);
    expect(invalid.message).toMatch(/fetchTarget: The celex recipe needs a target like "32024R1689"/);

    // Saving the form unchanged records nothing (an unset licence counts as metadata-only).
    expect(result(await submit(updateSourceMetadataAction, metadataForm(id)))).toEqual({ ok: true, message: "No changes to save." });

    const r = result(await submit(updateSourceMetadataAction, metadataForm(id, { fetchRecipe: "manual", fetchTarget: "" })));
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/fetchRecipe/);
    const row = lib.getSource(getDb(), id)!;
    expect(row).toMatchObject({ fetchRecipe: "manual", fetchRecipeOrigin: "user" });
    // Reference data no longer changes a recipe the user set.
    expect(applySeedRecipes(getDb(), loadReferenceSeed())).toBe(0);
    expect(lib.getSource(getDb(), id)!.fetchRecipe).toBe("manual");
  });

  it("a plain metadata edit of a seed record keeps the recipe in step with reference data", async () => {
    const id = "eu-ccd2-2023-2225";
    const r = result(await submit(updateSourceMetadataAction, metadataForm(id, { legalStatus: "In force (test edit)" })));
    expect(r.message).toMatch(/Saved 1 change\(s\): legalStatus/);
    expect(lib.getSource(getDb(), id)).toMatchObject({ fetchRecipe: "celex", fetchTarget: "32023L2225", licenceClass: "open", fetchRecipeOrigin: "seed" });
  });
});
