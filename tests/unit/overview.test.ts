import { describe, expect, it } from "vitest";
import { freshnessIndex, needsAttention } from "@/lib/services/source-checks";
import { listSources } from "@/lib/services/library";
import { IMPLEMENTATION_STATUSES } from "@/lib/services/compliance";
import { KEY_DATES, type KeyDate } from "@/lib/content/frameworks";
import { FRESHNESS_STATES, complianceOverview, freshnessOverview, instrumentName, keyDateRows, libraryCoverage, passedDeadlines, workspaceRecords } from "@/lib/services/overview";
import { memoryDb } from "./helpers";

const DAY = "2026-11-17";

describe("dashboard overview figures", () => {
  it("counts each library record once, and the attention states are exactly the records that need attention", () => {
    const db = memoryDb();
    const f = freshnessOverview(db, DAY);
    const total = FRESHNESS_STATES.reduce((n, st) => n + f.byState[st], 0);
    expect(total).toBe(listSources(db).length);
    expect(f.total).toBe(total);
    const expected = [...freshnessIndex(db, DAY).values()].filter(needsAttention).length;
    expect(f.attention).toBe(expected);
    expect(f.byState.failing + f.byState.changed + f.byState.overdue + f.byState.other).toBe(expected);
    expect(f.attentionRows).toHaveLength(expected);
  });

  it("splits the workspace's obligations and controls by status without losing any", () => {
    const db = memoryDb();
    const c = complianceOverview(db);
    const { obligations, controls } = workspaceRecords(db);
    expect(IMPLEMENTATION_STATUSES.reduce((n, st) => n + c.obligations.byStatus[st], 0)).toBe(obligations.length);
    expect(c.obligations.total).toBe(obligations.length);
    expect(Object.values(c.controls.byStatus).reduce((n, v) => n + v, 0)).toBe(controls.length);
    expect(c.gaps.bySystem).toHaveLength(c.systems);
  });

  it("library coverage adds up to the library", () => {
    const db = memoryDb();
    const rows = libraryCoverage(db);
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(listSources(db).length);
    for (const r of rows) expect(r.VERIFIED + r.UNVERIFIED + r.REQUIRES_UPDATE).toBe(r.total);
  });

  it("passed deadlines are those before today on obligations not implemented or not applicable", () => {
    const d = [
      { date: "2026-08-02", status: "not_started", keyDateKey: null },
      { date: "2026-08-02", status: "implemented", keyDateKey: null },
      { date: "2026-08-02", status: "not_applicable", keyDateKey: null },
      { date: "2026-11-17", status: "not_started", keyDateKey: null },
    ];
    expect(passedDeadlines(d, DAY)).toEqual([d[0]]);
  });

  it("puts a hand-entered deadline on one key date even when two key dates share its date", () => {
    const two: KeyDate[] = [
      { ...KEY_DATES[0], key: "a-first", date: "2026-12-02" },
      { ...KEY_DATES[0], key: "b-second", date: "2026-12-02" },
    ];
    const rows = keyDateRows([{ date: "2026-12-02", status: "not_started", keyDateKey: null }, { date: "2026-12-02", status: "implemented", keyDateKey: "b-second" }], DAY, two);
    expect(rows.map((r) => [r.key, r.obligations, r.open, r.daysFromToday])).toEqual([
      ["a-first", 1, 1, 15],
      ["b-second", 1, 0, 15],
    ]);
  });

  it("names instruments briefly", () => {
    expect(instrumentName("AI Act (Regulation (EU) 2024/1689)")).toBe("AI Act");
    expect(instrumentName("GDPR (Regulation (EU) 2016/679)")).toBe("GDPR");
    expect(instrumentName("Regulation (EU) 2026/1744 (Digital Omnibus on AI)")).toBe("Digital Omnibus on AI");
    expect(instrumentName("Consumer Credit Directive (Directive (EU) 2023/2225)")).toBe("Consumer Credit Directive");
  });
});
