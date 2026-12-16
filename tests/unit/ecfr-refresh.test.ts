import { describe, expect, it } from "vitest";
import { runRecipe } from "@/lib/sources/fetchers";
import { sha256 } from "@/lib/sources/normalise";
import { fakeHttp, fixture } from "./source-fixtures";

const url = "https://www.ecfr.gov/api/versioner/v1/versions/title-12.json?part=1002";
async function hash(doc: unknown) {
  const result = await runRecipe({ recipe: "ecfr", target: "title-12/part-1002", licence: "open", origin: "seed", derived: false }, fakeHttp({ [url]: { body: JSON.stringify(doc), contentType: "application/json" } }));
  expect(result.problem).toBeNull();
  return sha256(result.text!);
}

describe("eCFR republication", () => {
  it("ignores issue-date and non-substantive content_versions republications, including the 30 Nov Appendix F incident", async () => {
    const dec = JSON.parse(fixture("ecfr-title-12-part-1002.json"));
    const nov = structuredClone(dec);
    nov.meta.latest_issue_date = "2026-07-21";
    nov.content_versions = nov.content_versions.filter(
      (v: { issue_date?: string; identifier?: string; substantive?: boolean }) =>
        !(v.issue_date === "2026-11-30" && v.identifier === "Appendix F to Part 1002" && v.substantive === false),
    );
    expect(nov.content_versions.length).toBe(dec.content_versions.length - 1);

    const decHash = await hash(dec);
    expect(await hash(nov)).toBe(decHash);

    const later = structuredClone(dec);
    later.meta.latest_issue_date = "2026-12-07";
    later.content_versions.push({
      date: "2026-06-30",
      amendment_date: "2026-06-30",
      issue_date: "2026-12-07",
      identifier: "Appendix F to Part 1002",
      name: "Appendix F to Part 1002—Non-substantive republication",
      substantive: false,
      removed: false,
    });
    expect(await hash(later)).toBe(decHash);
  });

  it.each(["amendment", "version", "removal", "non-substantive removal"])("still detects a real %s change", async (change) => {
    const doc = JSON.parse(fixture("ecfr-title-12-part-1002.json"));
    const before = await hash(doc);
    if (change === "amendment") doc.meta.latest_amendment_date = "2026-12-07";
    if (change === "version") doc.content_versions.push({ ...doc.content_versions[0], date: "2026-12-07", substantive: true });
    if (change === "removal") doc.content_versions[0].removed = true;
    if (change === "non-substantive removal") {
      const nonSub = doc.content_versions.find((v: { substantive?: boolean; removed?: boolean }) => v.substantive === false && !v.removed);
      expect(nonSub).toBeDefined();
      nonSub.removed = true;
    }
    expect(await hash(doc)).not.toBe(before);
  });
});
