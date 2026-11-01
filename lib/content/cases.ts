import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import exercisesFile from "@/data/case-studies/fintech-credit-scoring/exercises.json";

const rubricItem = z.object({ id: z.string(), criterion: z.string(), description: z.string(), maxScore: z.number().int().positive() });
export const caseExerciseSchema = z.object({
  id: z.string(),
  title: z.string(),
  week: z.number().int(),
  prompt: z.string(),
  guidance: z.array(z.string()),
  sourceIds: z.array(z.string()),
  rubric: z.array(rubricItem).min(1),
});
export type CaseExercise = z.infer<typeof caseExerciseSchema>;
export type RubricItem = z.infer<typeof rubricItem>;

const CASES = {
  "fintech-credit-scoring": {
    dir: "fintech-credit-scoring",
    exercises: z.object({ caseId: z.string(), exercises: z.array(caseExerciseSchema) }).parse(exercisesFile).exercises,
  },
} as const;
export type CaseId = keyof typeof CASES;

export function getCase(id: string) {
  if (!(id in CASES)) return null;
  const c = CASES[id as CaseId];
  const file = path.join(process.cwd(), "data", "case-studies", c.dir, "scenario.md");
  const parsed = matter(fs.readFileSync(file, "utf8"));
  const meta = z.object({ id: z.string(), title: z.string(), fictional: z.literal(true), asOf: z.string() }).parse(parsed.data);
  return { ...meta, body: parsed.content, exercises: c.exercises };
}

export function getCaseExercise(caseId: string, exerciseId: string) {
  return getCase(caseId)?.exercises.find((e) => e.id === exerciseId) ?? null;
}
