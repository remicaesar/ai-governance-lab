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
import { CHANGE_FIELD_LABELS, SIGNIFICANCES } from "@/lib/repo-scan/diff";
import { redact, snippet } from "@/lib/repo-scan/redact";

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
  })
  .strict();
export type ChangeInput = z.input<typeof changeInputSchema>;

export const CHECK_EVENTS = ["pull_request", "push", "manual"] as const;
export const FAIL_ON = ["high", "medium", "low"] as const;

/** One `npm run repo:check` result as TIDE stores it. */
/** The most changes one check run may list. */
export const MAX_INTAKE_CHANGES = 2000;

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

/**
 * What the GitHub Action POSTs to /api/tide/intake: the repository it ran in
 * (it must be the key's repository) and the check run. Nothing else: no
 * source files, only the scanner's counts, the changes with their redacted
 * snippets, the commits and the links.
 */
export const intakeBodySchema = z
  .object({
    schema: z.literal(INTAKE_SCHEMA_ID),
    repository: z.string().trim().regex(FULL_NAME_RE, "repository must be owner/repo."),
    checkRun: checkRunInputSchema,
  })
  .strict();
export type IntakeBody = z.input<typeof intakeBodySchema>;
