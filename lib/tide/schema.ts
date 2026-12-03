/**
 * TIDE's input contract (docs/TIDE.md): what the GitHub Action sends and what
 * the service layer stores. Pure Zod schemas with no database or Next.js
 * import, so the same contract is used by the intake endpoint, the service
 * layer (lib/services/tide.ts re-exports these) and the checker bundle the
 * Action runs (scripts/tide-check.ts), which checks its own summary before
 * sending it.
 *
 * Repository-derived text is untrusted: it is redacted again with the
 * scanner's redactor, stripped of control characters and cut to its limit
 * (evidence to 200 characters) as it is parsed.
 */
import { z } from "zod";
import { FINDING_CONTEXTS } from "@/lib/repo-scan/context";
import { CHANGE_FIELD_LABELS, SIGNIFICANCES } from "@/lib/repo-scan/diff";
import { redact, snippet } from "@/lib/repo-scan/redact";
import { VERIFICATION_STATUSES } from "@/lib/models/taxonomy";
import { catalogueStatus } from "./provision-catalogue";

/** Control characters removed, secrets redacted, cut to `max`. */
const text = (max: number) => z.string().transform((x) => redact(x).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max));
const plain = (max: number) => z.string().trim().max(max).transform((x) => x.replace(/[\u0000-\u001f\u007f]/g, ""));

/** owner/repo as GitHub allows it. */
export const FULL_NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const sha = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/, "A commit SHA is 40 (or 64) lowercase hexadecimal characters.");
const githubLink = (re: RegExp, what: string) =>
  z
    .string()
    .trim()
    .max(500)
    .refine((x) => x === "" || re.test(x), `${what} must be an https://github.com link.`)
    .default("");
export const PR_URL_RE = /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/pull\/\d+$/;
export const RUN_URL_RE = /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/actions\/runs\/\d+(?:\/attempts\/\d+)?$/;

export const trackInputSchema = z.object({
  fullName: z.string().trim().regex(FULL_NAME_RE, "Give the repository as owner/repo."),
  label: plain(200).default(""),
  defaultBranch: plain(255).default(""),
  connectionId: z.number().int().positive().nullable().default(null),
});
export type TrackInput = z.input<typeof trackInputSchema>;

export const PR_STATES = ["open", "closed", "merged"] as const;
export const pullRequestInputSchema = z
  .object({
    number: z.number().int().positive(),
    title: text(300).default(""),
    author: plain(100).default(""),
    url: githubLink(PR_URL_RE, "A pull request URL"),
    baseRef: plain(255).default(""),
    headRef: plain(255).default(""),
    state: z.enum(PR_STATES).default("open"),
  })
  .strict();
export type PullRequestInput = z.input<typeof pullRequestInputSchema>;

const count = z.number().int().min(0);
export const changeInputSchema = z
  .object({
    kind: z.enum(["added", "removed", "changed"]),
    significance: z.enum(SIGNIFICANCES),
    rule: plain(60).nullable().default(null),
    reason: text(300).default(""),
    category: plain(40),
    subject: text(300),
    filePath: text(1000),
    lineStart: count,
    lineEnd: count,
    /** Redacted again and cut to 200 characters (lib/repo-scan/redact.ts snippet). */
    evidence: z.string().max(8000).default("").transform(snippet),
    detectorId: plain(80).default(""),
    changes: z.array(z.enum(Object.keys(CHANGE_FIELD_LABELS) as [keyof typeof CHANGE_FIELD_LABELS, ...(keyof typeof CHANGE_FIELD_LABELS)[]])).max(5).default([]),
    /**
     * M1: production | test | fixture | docs, from the changed file's path
     * (lib/repo-scan/context.ts). Optional, so a summary from a checker built
     * before M1 is still valid; TIDE then stores no context.
     */
    context: z.enum(FINDING_CONTEXTS).optional(),
  })
  .strict();
export type ChangeInput = z.input<typeof changeInputSchema>;

export const CHECK_EVENTS = ["pull_request", "push", "manual"] as const;
export const FAIL_ON = ["high", "medium", "low"] as const;

/** The most changes one check run may list. */
export const MAX_INTAKE_CHANGES = 2000;

/** One `npm run repo:check` result as TIDE stores it. */
export const checkRunInputSchema = z
  .object({
    event: z.enum(CHECK_EVENTS).default("pull_request"),
    pullRequest: pullRequestInputSchema.nullable().default(null),
    headSha: sha,
    baseSha: sha.nullable().default(null),
    failOn: z.enum(FAIL_ON).default("high"),
    exitCode: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    scannerVersion: plain(40).default(""),
    counts: z.object({ added: count, removed: count, changed: count, unchanged: count, high: count, medium: count, low: count }).strict().nullable().default(null),
    limitsHit: z.array(text(200)).max(20).default([]),
    warnings: z.array(text(500)).max(50).default([]),
    error: text(1000).default(""),
    changes: z.array(changeInputSchema).max(MAX_INTAKE_CHANGES).default([]),
    ranAt: z.iso.datetime(),
    runUrl: githubLink(RUN_URL_RE, "A run URL"),
  })
  .strict();
export type CheckRunInput = z.input<typeof checkRunInputSchema>;

// ---------------------------------------------------------------- intake (TIDE 2)

/** Names the intake body's format, so a later format can be told apart. */
export const INTAKE_SCHEMA_ID = "aigl-tide-intake/1";

/** The largest intake body TIDE reads (bytes); a larger one is refused with 413 before it is parsed. */
export const MAX_INTAKE_BYTES = 2 * 1024 * 1024;

// ---------------------------------------------------------------- model review (TIDE 5)

/** The models the Action's Claude review may use (TIDE_MODEL); the first is the default. */
export const TIDE_MODELS = ["claude-sonnet-5-5", "claude-opus-5-5"] as const;
export const DEFAULT_TIDE_MODEL: (typeof TIDE_MODELS)[number] = "claude-sonnet-5-5";

/** ok: Claude reviewed the changes; unavailable: it was asked for but failed (the reason says why); skipped: nothing to review. */
export const MODEL_REVIEW_STATUSES = ["ok", "unavailable", "skipped"] as const;
export const REVIEW_CONFIDENCES = ["low", "medium", "high"] as const;
/** The most changes one review covers (high first, then medium, then low); the rest are counted in changesNotReviewed. */
export const MAX_REVIEW_CHANGES = 50;
export const MAX_REVIEW_OBLIGATIONS = 6;
export const MAX_REVIEW_CONTROLS = 6;
/** The longest text each field of a review may hold. */
export const REVIEW_LIMITS = { summary: 2000, explanation: 1500, why: 600, control: 200, suggestion: 800, remediation: 1500, acceptRationale: 1500, reason: 500 } as const;

/**
 * A provision the review links a change to: only one the lab records on its
 * AI Act record (lib/tide/provision-catalogue.ts). Its status is always the
 * lab's, set here, whatever was sent: a review can never upgrade a provision.
 */
const reviewObligationSchema = z
  .object({
    provision: z.string().refine((p) => catalogueStatus(p) !== null, "not a provision the lab records on its AI Act record"),
    status: z.enum(VERIFICATION_STATUSES).optional(),
    why: text(REVIEW_LIMITS.why).default(""),
  })
  .strict()
  .transform((o) => ({ provision: o.provision, status: catalogueStatus(o.provision)!, why: o.why }));

/** The review of one change of the check run: `change` is its position in checkRun.changes (from 0). */
export const changeReviewSchema = z
  .object({
    change: z.number().int().min(0),
    explanation: text(REVIEW_LIMITS.explanation),
    obligations: z.array(reviewObligationSchema).max(MAX_REVIEW_OBLIGATIONS).default([]),
    controls: z.array(z.object({ control: text(REVIEW_LIMITS.control), suggestion: text(REVIEW_LIMITS.suggestion) }).strict()).max(MAX_REVIEW_CONTROLS).default([]),
    remediation: text(REVIEW_LIMITS.remediation).default(""),
    acceptRationale: text(REVIEW_LIMITS.acceptRationale).default(""),
    confidence: z.enum(REVIEW_CONFIDENCES),
  })
  .strict();
export type ChangeReviewInput = z.input<typeof changeReviewSchema>;

/**
 * TIDE 5: Claude's review of a pull request's changes, made in the Action
 * (never on the server) and labelled model-generated. Advisory only: it never
 * feeds the exit code, TIDE's status or a decision.
 */
export const modelReviewSchema = z
  .object({
    generatedBy: z.literal("model"),
    /** The model that answered (a server-side fallback may differ from the one asked for). */
    model: z.string().trim().regex(/^[a-z0-9][a-z0-9.-]{2,80}$/, "model must be a model id."),
    requestedModel: z.enum(TIDE_MODELS),
    generatedAt: z.iso.datetime(),
    status: z.enum(MODEL_REVIEW_STATUSES),
    reason: text(REVIEW_LIMITS.reason).default(""),
    summary: text(REVIEW_LIMITS.summary).default(""),
    diffTruncated: z.boolean().default(false),
    changesNotReviewed: z.number().int().min(0).default(0),
    usage: z.object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0) }).strict().nullable().default(null),
    items: z.array(changeReviewSchema).max(MAX_REVIEW_CHANGES).default([]),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.status !== "ok" && (r.items.length || r.summary)) ctx.addIssue({ code: "custom", path: ["items"], message: "Only a review with status ok carries a summary or items." });
    if (r.status !== "ok" && !r.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "An unavailable or skipped review says why." });
    if (new Set(r.items.map((i) => i.change)).size !== r.items.length) ctx.addIssue({ code: "custom", path: ["items"], message: "Each change is reviewed at most once." });
  });
export type ModelReviewInput = z.input<typeof modelReviewSchema>;
export type ModelReview = z.output<typeof modelReviewSchema>;

/**
 * What the GitHub Action POSTs to /api/tide/intake: the repository it ran in
 * (it must be the key's repository) and the check run. Nothing else: no
 * source files, only the scanner's counts, the changes with their redacted
 * snippets, the commits and the links. TIDE 5 adds an optional modelReview
 * (backward compatible: a summary without one is unchanged and still valid,
 * so the schema id stays aigl-tide-intake/1). M1 adds an optional context to
 * each change, backward compatible in the same way.
 */
export const intakeBodySchema = z
  .object({
    schema: z.literal(INTAKE_SCHEMA_ID),
    repository: z.string().trim().regex(FULL_NAME_RE, "repository must be owner/repo."),
    checkRun: checkRunInputSchema,
    modelReview: modelReviewSchema.optional(),
  })
  .strict()
  .superRefine((b, ctx) => {
    const n = b.checkRun.changes.length;
    for (const [i, item] of (b.modelReview?.items ?? []).entries())
      if (item.change >= n) ctx.addIssue({ code: "custom", path: ["modelReview", "items", i, "change"], message: `The review names change ${item.change}, but the run lists ${n}.` });
  });
export type IntakeBody = z.input<typeof intakeBodySchema>;
