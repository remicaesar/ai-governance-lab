import { describe, expect, it, vi } from "vitest";
import { submit, withTempData } from "./harness";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);

import { saveWrittenWorkAction } from "@/app/actions/learning";
import { getDb } from "@/lib/db";
import { listCases } from "@/lib/content/cases";
import * as progress from "@/lib/services/progress";

withTempData();

/** The fields the case page's WrittenWorkEditor form sends (components/learning/WrittenWorkEditor.tsx). */
const editorForm = (contextId: string, exerciseId: string, body: string) => ({ contextType: "case_study", contextId, exerciseId, body });

describe("saving written work on a case exercise", () => {
  it("saves each case's answer against that case and exercise", async () => {
    for (const c of listCases()) {
      const ex = c.exercises[c.exercises.length - 1];
      const out = await submit(saveWrittenWorkAction, editorForm(c.id, ex.id, `ANSWER FOR ${c.id}`));
      expect(out.kind === "result" && out.result.ok, c.id).toBe(true);
      const saved = progress.findWrittenWork(getDb(), "case_study", c.id, ex.id)!;
      expect(saved.body).toBe(`ANSWER FOR ${c.id}`);
      expect(saved.title).toBe(ex.title);
      expect(saved.kind).toBe("case_exercise");
    }
  });

  it("refuses an exercise id that belongs to another case", async () => {
    const out = await submit(saveWrittenWorkAction, editorForm("employment-screening", "issue-spotting-1", "x"));
    expect(out).toEqual({ kind: "result", result: { ok: false, message: "Unknown case exercise." } });
    expect(progress.findWrittenWork(getDb(), "case_study", "employment-screening", "issue-spotting-1")).toBeNull();
  });
});
