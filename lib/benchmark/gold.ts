/**
 * The gold.yaml contract of the detection benchmark (docs/BENCHMARK.md).
 *
 * Every case under tests/benchmarks/ has one gold.yaml next to the tree the
 * scanner reads (never inside it, so the gold file is not scanned). A repo case
 * records what an ideal scanner should find in a fictional repository; a PR
 * case records the changes an ideal scanner and significance table should
 * report for a fictional pull request (a base tree plus an overlay of changed
 * files and a list of deleted files).
 *
 * Gold describes the ideal, not today's scanner: categories, subjects and
 * significance rules the scanner does not have yet are allowed (the PROPOSED_*
 * lists below, from the research plan's milestones M2 to M4; M4 emptied the
 * rule list), and today's
 * misses are recorded as failing must-finds. Every label carries an
 * adjudication status; labels written by an agent are "proposed" until the
 * owner adjudicates them.
 */
import { z } from "zod";
import { SIGNIFICANCE_RULES, SIGNIFICANCES } from "@/lib/repo-scan/diff";
import { FINDING_CATEGORIES } from "@/lib/repo-scan/types";
import { corpusChunk } from "@/lib/corpus";
import { ABSTAIN_CODES } from "@/lib/tide/schema";

export const GOLD_SCHEMA_ID = "aigl-benchmark-gold/1";

/**
 * Categories the scanner does not report; gold may use them. The M3 categories
 * (model, prompt, evaluation, guardrail, monitoring, provenance, biometric,
 * disclosure, infrastructure) are the scanner's own since repo-scan-0.5.0; the
 * gold's `documentation` (model cards) has no scanner category: the scanner
 * files a model card under `model` (decision D7(a) lists no documentation
 * category), and a must-find is matched by subject, not category.
 */
export const PROPOSED_CATEGORIES = ["documentation"] as const;
export const BENCHMARK_CATEGORIES = [...FINDING_CATEGORIES, ...PROPOSED_CATEGORIES] as const;
export type BenchmarkCategory = (typeof BENCHMARK_CATEGORIES)[number];

/**
 * Significance rules gold may name that the table does not have yet. Empty
 * since M4 (repo-scan-0.6.0), which added the eleven the research plan
 * proposed (§6.1.4): decision-changed, ml-model-new, biometric-new,
 * logging-removed, retention-changed, prompt-changed, disclosure-removed,
 * provenance-removed, eval-removed, remote-code-model-new, vector-store-new.
 */
export const PROPOSED_RULES: readonly string[] = [];
export const CURRENT_RULES = SIGNIFICANCE_RULES.map((r) => r.id);
export const KNOWN_RULES: readonly string[] = [...CURRENT_RULES, ...PROPOSED_RULES, "other"];

export const SPLITS = ["dev", "test"] as const;
export type Split = (typeof SPLITS)[number];

export const LABEL_STATUSES = ["proposed", "adjudicated"] as const;
export type LabelStatus = (typeof LABEL_STATUSES)[number];
/** The wording every agent-written label carries until the owner adjudicates it. */
export const PROPOSED_NOTE = "proposed by agent, pending owner adjudication";

/** A root-relative POSIX path inside a case's tree: no leading slash, no "..", no backslash. */
const relPath = z
  .string()
  .min(1)
  .max(300)
  .refine((p) => !p.startsWith("/") && !p.includes("\\") && !p.split("/").some((s) => s === ".." || s === "." || s === ""), "must be a relative POSIX path inside the case tree");
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, "lower-case letters, digits and hyphens");
const line = z.number().int().positive();
const note = z.string().min(1).max(600);

const adjudication = z
  .object({
    status: z.enum(LABEL_STATUSES),
    note: z.string().max(600).optional(),
    by: z.string().min(1).max(120).nullable(),
    on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  })
  .strict()
  .superRefine((a, ctx) => {
    if (a.status === "adjudicated" && (!a.by || !a.on)) ctx.addIssue({ code: "custom", message: "an adjudicated label needs by and on" });
    if (a.status === "proposed" && (a.by || a.on)) ctx.addIssue({ code: "custom", message: "a proposed label has no adjudicator yet (by and on are null)" });
  });
export type Adjudication = z.infer<typeof adjudication>;

/** File-level provenance: who drafted the labels and the default status of every label in the file. */
const provenance = z
  .object({
    author: z.string().min(1).max(200),
    created: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    labels: adjudication,
  })
  .strict();

/** A line, or an inclusive line range, a label applies to; absent means anywhere in the file. */
const where = { line: line.optional(), lineTo: line.optional() };
const checkRange = (x: { line?: number; lineTo?: number }, ctx: z.RefinementCtx) => {
  if (x.lineTo !== undefined && (x.line === undefined || x.lineTo < x.line)) ctx.addIssue({ code: "custom", message: "lineTo needs line and must not be before it" });
};

export const mustFindSchema = z
  .object({ id, category: z.enum(BENCHMARK_CATEGORIES), subject: z.string().min(1).max(200), file: relPath, line, note: note.optional(), adjudication: adjudication.optional() })
  .strict();
/** A finding that is acceptable but not required: neither credited nor counted against precision. */
export const mayFindSchema = z
  .object({ id, category: z.enum(BENCHMARK_CATEGORIES).optional(), subject: z.string().min(1).max(200).optional(), file: relPath, ...where, note, adjudication: adjudication.optional() })
  .strict()
  .superRefine(checkRange);
/** A trap: any finding matching it is a violation (and a false positive). */
export const mustNotFindSchema = z
  .object({ id, category: z.enum(BENCHMARK_CATEGORIES).optional(), subject: z.string().min(1).max(200).optional(), file: relPath, ...where, reason: note, adjudication: adjudication.optional() })
  .strict()
  .superRefine(checkRange);
export type MustFind = z.infer<typeof mustFindSchema>;
export type MayFind = z.infer<typeof mayFindSchema>;
export type MustNotFind = z.infer<typeof mustNotFindSchema>;

const rule = z.string().refine((r) => KNOWN_RULES.includes(r), "unknown significance rule (current table, PROPOSED_RULES or other)");
const KINDS = ["added", "removed", "changed"] as const;

/** A change the ideal scanner reports, with the significance an ideal table gives it. `line` is in the newer tree, or the older one for a removal. */
export const expectedChangeSchema = z
  .object({
    id,
    kind: z.enum(KINDS),
    category: z.enum(BENCHMARK_CATEGORIES),
    subject: z.string().min(1).max(200),
    file: relPath,
    line: line.optional(),
    significance: z.enum(SIGNIFICANCES),
    rule,
    /** Rules that must not rate this change (a deliberate not-firing case). */
    notRules: z.array(rule).optional(),
    note: note.optional(),
    adjudication: adjudication.optional(),
  })
  .strict();
/** A change the scanner may report without it counting either way. */
export const mayReportSchema = z
  .object({ id, kind: z.enum(KINDS).optional(), subject: z.string().min(1).max(200).optional(), file: relPath, ...where, note, adjudication: adjudication.optional() })
  .strict()
  .superRefine(checkRange);
export type ExpectedChange = z.infer<typeof expectedChangeSchema>;
export type MayReport = z.infer<typeof mayReportSchema>;

const common = {
  schema: z.literal(GOLD_SCHEMA_ID),
  id,
  title: z.string().min(1).max(200),
  split: z.enum(SPLITS),
  archetypes: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/)).min(1),
  description: z.string().min(1).max(2000),
  provenance,
};

const uniqueIds = (ids: string[], ctx: z.RefinementCtx) => {
  const seen = new Set<string>();
  for (const i of ids) {
    if (seen.has(i)) ctx.addIssue({ code: "custom", message: `label id ${i} is used twice` });
    seen.add(i);
  }
};

export const repoGoldSchema = z
  .object({
    ...common,
    kind: z.literal("repo"),
    findings: z
      .object({ mustFind: z.array(mustFindSchema), mayFind: z.array(mayFindSchema).default([]), mustNotFind: z.array(mustNotFindSchema).default([]) })
      .strict(),
  })
  .strict()
  .superRefine((g, ctx) => uniqueIds([...g.findings.mustFind, ...g.findings.mayFind, ...g.findings.mustNotFind].map((x) => x.id), ctx));
export type RepoGold = z.infer<typeof repoGoldSchema>;

// ---------------------------------------------------------------- reviewer gold (M9, docs/BENCHMARK.md "Reviewer eval")

/**
 * Whether the grounded reviewer (TIDE 6, lib/tide/model-review.ts) should
 * abstain on a change: `expected` (any provision it cites is a misgrounding),
 * `wrong` (it should cite: the change engages a provision the corpus holds),
 * `either` (both are defensible; abstention is not scored for this change).
 */
export const REVIEW_ABSTAIN = ["expected", "wrong", "either"] as const;
export type ReviewAbstain = (typeof REVIEW_ABSTAIN)[number];

const chunkId = z
  .string()
  .min(1)
  .max(200)
  .refine((c) => corpusChunk(c) !== null, "not a chunk of the lab's corpus (data/corpus)");

/**
 * What a correct grounded review says about one expected change of the case:
 * the corpus chunks it must cite, may cite and must not cite, and whether it
 * should abstain instead. Chunk ids are the corpus's own (`<source id>#<reference>`).
 */
export const reviewLabelSchema = z
  .object({
    /** The id of an expected change of this case (changes.expected). */
    change: id,
    abstain: z.enum(REVIEW_ABSTAIN),
    /** Abstention codes a correct abstention may give (only with abstain expected or either). */
    abstainCodes: z.array(z.enum(ABSTAIN_CODES)).default([]),
    mustCite: z.array(chunkId).default([]),
    acceptable: z.array(chunkId).default([]),
    mustNotCite: z.array(chunkId).default([]),
    note: note.optional(),
    adjudication: adjudication.optional(),
  })
  .strict()
  .superRefine((l, ctx) => {
    const all = [...l.mustCite, ...l.acceptable, ...l.mustNotCite];
    if (new Set(all).size !== all.length) ctx.addIssue({ code: "custom", message: "a chunk id appears twice in mustCite, acceptable and mustNotCite" });
    if (l.abstain === "wrong" && !l.mustCite.length) ctx.addIssue({ code: "custom", message: "a change the review should cite for (abstain: wrong) needs at least one mustCite chunk" });
    if (l.abstain === "expected" && l.mustCite.length) ctx.addIssue({ code: "custom", message: "a change the review should abstain on (abstain: expected) has no mustCite chunk" });
    if (l.abstain === "wrong" && l.abstainCodes.length) ctx.addIssue({ code: "custom", message: "abstainCodes only go with abstain expected or either" });
  });
export type ReviewLabel = z.infer<typeof reviewLabelSchema>;

/** The reviewer gold of a PR case: its own provenance (it is drafted separately from the detection gold) and one label per expected change it covers. */
export const reviewGoldSchema = z.object({ provenance, changes: z.array(reviewLabelSchema).min(1) }).strict();
export type ReviewGold = z.infer<typeof reviewGoldSchema>;

export const prGoldSchema = z
  .object({
    ...common,
    kind: z.literal("pr"),
    /** The base tree: a repo case's tree, or this case's own base/ directory. */
    base: z.union([z.object({ repo: id }).strict(), z.object({ dir: z.literal("base") }).strict()]),
    /** Files of the base tree the change deletes. Files it adds or replaces are under overlay/. */
    delete: z.array(relPath).default([]),
    changes: z.object({ expected: z.array(expectedChangeSchema), mayReport: z.array(mayReportSchema).default([]) }).strict(),
    /** Rules no change in this case may be rated by (a deliberate not-firing case). */
    mustNotFire: z.array(rule).default([]),
    /** M9: what a correct grounded review cites for the expected changes. Read only by eval:review; eval:detect ignores it. */
    review: reviewGoldSchema.optional(),
  })
  .strict()
  .superRefine((g, ctx) => {
    uniqueIds([...g.changes.expected, ...g.changes.mayReport].map((x) => x.id), ctx);
    if (!g.review) return;
    const expected = new Set(g.changes.expected.map((c) => c.id));
    const seen = new Set<string>();
    for (const l of g.review.changes) {
      if (!expected.has(l.change)) ctx.addIssue({ code: "custom", path: ["review", "changes"], message: `review label for ${l.change}, which is not an expected change of this case` });
      if (seen.has(l.change)) ctx.addIssue({ code: "custom", path: ["review", "changes"], message: `two review labels for ${l.change}` });
      seen.add(l.change);
    }
  });
export type PrGold = z.infer<typeof prGoldSchema>;

export const goldSchema = z.union([repoGoldSchema, prGoldSchema]);
export type Gold = RepoGold | PrGold;

/** The status of one label: its own adjudication, else the file's default. */
export function labelStatus(gold: Gold, label: { adjudication?: Adjudication }): LabelStatus {
  return (label.adjudication ?? gold.provenance.labels).status;
}

/** Every label in a gold file, for counting statuses. */
export function goldLabels(gold: Gold): { adjudication?: Adjudication }[] {
  return gold.kind === "repo" ? [...gold.findings.mustFind, ...gold.findings.mayFind, ...gold.findings.mustNotFind] : [...gold.changes.expected, ...gold.changes.mayReport];
}
