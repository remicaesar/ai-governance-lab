/**
 * Curriculum content loader. Lessons are human-editable Markdown with YAML
 * front matter (data/curriculum/lessons); quizzes are JSON
 * (data/curriculum/quizzes); the eight-week program and tracks are JSON.
 * Everything is validated with Zod at load time so a malformed edit fails
 * loudly instead of rendering a half-broken lesson.
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { COMPETENCIES } from "@/lib/models/taxonomy";
import { parseProvisions } from "@/lib/sources/provisions";
import weeksFile from "@/data/curriculum/weeks.json";
import tracksFile from "@/data/curriculum/tracks.json";

const CONTENT_DIR = path.join(process.cwd(), "data", "curriculum");

const readingSchema = z.object({ sourceId: z.string(), pinpoint: z.string().default(""), note: z.string().default("") });
/**
 * A provision the lesson relies on. `unverifiedShown` marks a provision cited
 * although its basis is not VERIFIED (for example a paragraph replaced by a
 * later amendment): the lesson shows it with its actual status badge and does
 * not state its content as verified law.
 */
const provisionSchema = z.object({ sourceId: z.string(), pinpoint: z.string(), why: z.string(), unverifiedShown: z.boolean().default(false) });
const exerciseSchema = z.object({ id: z.string(), title: z.string(), prompt: z.string() });

export const lessonFrontmatterSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  week: z.number().int().min(1),
  order: z.number().int().min(1),
  title: z.string(),
  track: z.string(),
  competencies: z.array(z.enum(COMPETENCIES)).min(1),
  estimatedMinutes: z.number().int().positive(),
  prerequisites: z.array(z.string()),
  objectives: z.array(z.string()).min(1),
  primaryReadings: z.array(readingSchema),
  secondaryReadings: z.array(readingSchema).default([]),
  provisions: z.array(provisionSchema).default([]),
  socraticQuestions: z.array(z.string()).default([]),
  exercises: z.array(exerciseSchema).default([]),
  quizId: z.string().optional(),
});
export type LessonMeta = z.infer<typeof lessonFrontmatterSchema>;
export type Lesson = LessonMeta & { body: string };

export const quizSchema = z.object({
  id: z.string(),
  lessonSlug: z.string(),
  title: z.string(),
  passPercent: z.number().min(0).max(100),
  questions: z
    .array(
      z.object({
        id: z.string(),
        competency: z.enum(COMPETENCIES),
        prompt: z.string(),
        options: z.array(z.object({ id: z.string(), text: z.string() })).min(2),
        correct: z.string(),
        explanation: z.string(),
        sourceRef: z.object({ sourceId: z.string(), pinpoint: z.string() }).nullable(),
      }),
    )
    .min(1)
    .superRefine((qs, ctx) => {
      qs.forEach((q, i) => {
        if (!q.options.some((o) => o.id === q.correct)) {
          ctx.addIssue({ code: "custom", path: [i, "correct"], message: `answer key '${q.correct}' is not an option` });
        }
      });
    }),
});
export type Quiz = z.infer<typeof quizSchema>;

const weekSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  status: z.enum(["full", "outline"]),
  tracks: z.array(z.string()),
  objectives: z.array(z.string()),
  topics: z.array(z.string()),
  prerequisites: z.array(z.string()),
  readings: z.array(readingSchema),
  exercises: z.array(z.string()),
  assignment: z.object({
    title: z.string(),
    exerciseRef: z.object({ caseId: z.string(), exerciseId: z.string() }).optional(),
  }),
  selfAssessment: z.array(z.string()),
  deliverable: z.string(),
  lessons: z.array(z.string()),
});
export type Week = z.infer<typeof weekSchema>;

const programSchema = z.object({
  program: z.object({ id: z.string(), title: z.string(), description: z.string() }),
  weeks: z.array(weekSchema).length(8),
});

const tracksSchema = z.object({
  tracks: z.array(
    z.object({
      id: z.string(),
      number: z.number(),
      title: z.string(),
      competency: z.enum(COMPETENCIES),
      topics: z.array(z.string()),
    }),
  ),
});
export type Track = z.infer<typeof tracksSchema>["tracks"][number];

export function getProgram() {
  return programSchema.parse(weeksFile);
}

export function getWeeks(): Week[] {
  return getProgram().weeks;
}

export function getWeek(n: number): Week | undefined {
  return getWeeks().find((w) => w.number === n);
}

export function getTracks(): Track[] {
  return tracksSchema.parse(tracksFile).tracks;
}

export function listLessonSlugs(): string[] {
  return fs
    .readdirSync(path.join(CONTENT_DIR, "lessons"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(/\.md$/, ""))
    .sort();
}

export function getLesson(slug: string): Lesson | undefined {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  const file = path.join(CONTENT_DIR, "lessons", `${slug}.md`);
  if (!fs.existsSync(file)) return undefined;
  const parsed = matter(fs.readFileSync(file, "utf8"));
  const meta = lessonFrontmatterSchema.parse(parsed.data);
  if (meta.slug !== slug) throw new Error(`Lesson file ${slug}.md declares slug ${meta.slug}`);
  return { ...meta, body: parsed.content };
}

export function getAllLessons(): Lesson[] {
  return listLessonSlugs()
    .map((s) => getLesson(s))
    .filter((l): l is Lesson => Boolean(l))
    .sort((a, b) => a.week - b.week || a.order - b.order);
}

export function getQuiz(id: string): Quiz | undefined {
  if (!/^[a-z0-9-]+$/.test(id)) return undefined;
  const file = path.join(CONTENT_DIR, "quizzes", `${id}.json`);
  if (!fs.existsSync(file)) return undefined;
  return quizSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
}

export type LessonCitation = { origin: "provision" | "body" | "quiz"; sourceId: string; pinpoint: string; unverifiedShown: boolean };

/**
 * Every provision a lesson cites: its provisions table, the `[[src:id|label]]`
 * links in its body whose label names a provision ("Art. 2(1)(c)"), and its
 * quiz's source references. Labels and pinpoints that name no provision
 * ("Abstract", "Commission AI Act page") are not provision citations.
 */
export function lessonCitations(lesson: Lesson, quiz?: Quiz): LessonCitation[] {
  const out: LessonCitation[] = lesson.provisions.map((p) => ({ origin: "provision", sourceId: p.sourceId, pinpoint: p.pinpoint, unverifiedShown: p.unverifiedShown }));
  for (const m of lesson.body.matchAll(/\[\[src:([a-z0-9-]+)\|([^\]]+)\]\]/g)) {
    if (parseProvisions(m[2]).structured) out.push({ origin: "body", sourceId: m[1], pinpoint: m[2], unverifiedShown: false });
  }
  for (const q of quiz?.questions ?? []) {
    if (q.sourceRef && parseProvisions(q.sourceRef.pinpoint).structured) out.push({ origin: "quiz", sourceId: q.sourceRef.sourceId, pinpoint: q.sourceRef.pinpoint, unverifiedShown: false });
  }
  return out;
}

/** All source ids referenced anywhere in the curriculum (used by tests and the library's "linked lessons"). */
export function lessonSourceIds(lesson: Lesson): string[] {
  const ids = new Set<string>();
  for (const r of [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions]) ids.add(r.sourceId);
  for (const m of lesson.body.matchAll(/\[\[src:([a-z0-9-]+)\|/g)) ids.add(m[1]);
  return [...ids];
}
