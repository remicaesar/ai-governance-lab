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
  it("ignores the issue timestamp while retaining the recorded amendment history", async () => {
    const doc = JSON.parse(fixture("ecfr-title-12-part-1002.json"));
    const before = await hash(doc);
    // Recorded 7 December: latest amendment 21 July, latest issue 30 November.
    // The previous response was not retained; derive a republication from that real response.
    doc.meta.latest_issue_date = "2026-12-07";
    expect(await hash(doc)).toBe(before);
  });

  it.each(["amendment", "version", "removal"])("still detects a real %s change", async (change) => {
    const doc = JSON.parse(fixture("ecfr-title-12-part-1002.json"));
    const before = await hash(doc);
    if (change === "amendment") doc.meta.latest_amendment_date = "2026-12-07";
    if (change === "version") doc.content_versions.push({ ...doc.content_versions[0], date: "2026-12-07" });
    if (change === "removal") doc.content_versions[0].removed = true;
    expect(await hash(doc)).not.toBe(before);
  });
});
