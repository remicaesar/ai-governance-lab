import { describe, expect, it } from "vitest";
import { CONNECT_REPOSITORY_ANCHOR, CONNECT_REPOSITORY_HREF, tideHeaderAction } from "@/lib/tide/nav";

/**
 * The /tide header button. On the hosted copy it was labelled "Repositories in
 * TIDE" and led to the local-folder connect form, where a GitHub owner/repo
 * typed into "Absolute path to the repository" is refused. Hosted, it now leads
 * to TIDE's own "Connect a repository" form; locally, where folders on the Mac
 * can be connected, it says plainly that it is about local folders.
 */
describe("TIDE header action", () => {
  it("hosted: goes to TIDE's own Connect a repository form, not the local-folder form", () => {
    const a = tideHeaderAction(true);
    expect(a.label).toBe("Connect a repository");
    expect(a.href).toBe(CONNECT_REPOSITORY_HREF);
    expect(a.href).toBe(`/tide#${CONNECT_REPOSITORY_ANCHOR}`);
    expect(a.href).not.toContain("/compliance/repositories");
  });

  it("local: still leads to the local-folder form, labelled so it cannot be taken for the GitHub connect form", () => {
    const a = tideHeaderAction(false);
    expect(a.href).toBe("/compliance/repositories?ws=_tide");
    expect(a.label).toBe("Local folders in TIDE");
    expect(a.label).not.toMatch(/^Repositories/);
  });
});
