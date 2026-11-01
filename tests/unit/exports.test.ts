import { describe, expect, it } from "vitest";
import { researchProjectToMarkdown, safeFilename, writtenWorkToMarkdown } from "@/lib/exports/markdown";
import { buildSanitizedExport } from "@/lib/services/artifacts";
import * as progress from "@/lib/services/progress";
import * as r from "@/lib/services/research";
import { getModelService } from "@/lib/services/llm";
import { memoryDb } from "./helpers";

describe("markdown exports", () => {
  it("exports written work with assignment, answer, labelled self-assessment and sources", () => {
    const md = writtenWorkToMarkdown({
      title: "Memo", kind: "case_exercise", contextLabel: "Case", prompt: "Do X", body: "My answer", wordCount: 2, createdAt: "a", updatedAt: "b", revisions: 2,
      rubric: [{ id: "law", criterion: "Law", maxScore: 4 }], rubricSelfScores: { law: 3 }, feedback: "ok", feedbackSource: "self",
      sources: [{ id: "x", title: "Src", url: "https://e.x", verificationStatus: "UNVERIFIED" }],
    });
    expect(md).toContain("# Memo");
    expect(md).toContain("My answer");
    expect(md).toContain("| Law | 3 / 4 |");
    expect(md).toContain("self-assessment, not an external grade");
    expect(md).toContain("**UNVERIFIED**");
  });

  it("exports a research project without inventing content", () => {
    const db = memoryDb();
    const proj = r.createProject(db, { title: "Agents", theme: "Regulatory Approaches to Autonomous AI Agents" });
    r.updateProject(db, proj.id, { question: "What should agent law be?" });
    r.linkSource(db, proj.id, "eu-ai-act-2024-1689", "primary", "");
    const md = researchProjectToMarkdown({
      project: r.getProject(db, proj.id)!,
      sources: r.projectSources(db, proj.id).map(({ link, source }) => ({ ...source, role: link.role, reviewStatus: link.reviewStatus })),
      milestones: r.listMilestones(db, proj.id),
      latestDraft: null,
      feedback: [],
    });
    expect(md).toContain("What should agent law be?");
    expect(md).toContain("_Not yet written._");
    expect(md).toContain("Regulation (EU) 2024/1689");
  });

  it("sanitized artifact exports contain no personal data tables", () => {
    const db = memoryDb();
    progress.saveWrittenWork(db, { kind: "x", contextType: "case_study", contextId: "c", exerciseId: "e", title: "PRIVATE-TITLE", body: "PRIVATE-BODY" });
    progress.addJournalEntry(db, { studied: "PRIVATE-JOURNAL", struggles: "", nextSteps: "" });
    for (const k of ["ai-act-structure", "comparison-matrix", "regulatory-timeline", "curriculum-outline"]) {
      const out = JSON.stringify(buildSanitizedExport(db, k));
      expect(out).not.toContain("PRIVATE-");
    }
    expect(buildSanitizedExport(db, "written-work")).toBeNull();
  });

  it("makes safe filenames", () => {
    expect(safeFilename("Exercise 1 — Initial / issue-spotting!")).toBe("exercise-1-initial-issue-spotting");
  });

  it("the model service is disabled and refuses to produce feedback", async () => {
    const m = getModelService();
    expect(m.status().enabled).toBe(false);
    await expect(m.rubricFeedback({ prompt: "p", answer: "a", rubric: [] })).rejects.toThrow(/disabled/);
  });
});
