import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/content/frameworks", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/content/frameworks")>();
  const shifted = real.KEY_DATES.map((d) => ({ ...d, date: `${Number(d.date.slice(0, 4)) + 10}${d.date.slice(4)}` }));
  const findKeyDate = (key: string | null | undefined, dates: readonly (typeof shifted)[number][] = shifted) => real.findKeyDate(key, dates);
  const keyDate = (key: string) => {
    const d = findKeyDate(key);
    if (!d) throw new Error(`Unknown key date ${key}`);
    return d;
  };
  return { ...real, KEY_DATES: shifted, findKeyDate, keyDate };
});

import { QUESTIONS, screen } from "@/lib/assessment/classification";
import { findKeyDate, formatLegalDate } from "@/lib/content/frameworks";

const date = (key: string) => findKeyDate(key)!.date;

describe("the screening ruleset follows the key dates it is given", () => {
  it("uses the injected dates, not dates of its own", () => {
    expect(date("eu-aia-annex-iii-high-risk-application")).toBe("2037-12-02");
    const r = screen({
      nx_placed_in_eu: "no",
      nx_deployer_in_eu: "yes",
      is_ai_system: "yes",
      excluded_scope: "no",
      role_provider: "yes",
      role_deployer: "yes",
      hr_annex_i: "no",
      hr_annex_iii_area: "5",
      hr_annex_iii_listed: "yes",
      hr_profiling: "yes",
      t_synthetic: "yes",
      s_consumer_credit: "yes",
    });
    expect(r.highRisk.applicationDate).toBe(date("eu-aia-annex-iii-high-risk-application"));
    expect(QUESTIONS.find((q) => q.id === "p_intimate_csam")!.help).toContain(formatLegalDate(date("eu-aia-art5-new-points-application")));
    const art50 = r.transparency.find((t) => t.ref.startsWith("Art. 50(2)"))!.text;
    expect(art50).toContain(formatLegalDate(date("eu-aia-general-application")));
    expect(art50).toContain(formatLegalDate(date("eu-aia-art50-2-existing-systems")));
    expect(r.sectoral.find((x) => x.ref === "CCD2 Art. 18")!.text).toContain(formatLegalDate(date("eu-ccd2-application")));
  });
});
