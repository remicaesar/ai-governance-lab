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
import { corpusChunk } from "@/lib/corpus";
import { VERIFICATION_STATUSES } from "@/lib/models/taxonomy";
import { seedProvisionBasis, seedRecord } from "@/lib/sources/seed-basis";
import { catalogueStatus } from "./provision-catalogue";
import { verifyProvisionQuote } from "./quotes";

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

/**
 * Names the intake body's format. M8 (TIDE 6) adds aigl-tide-intake/2, whose
 * optional review is the grounded review; the checker sends /2. TIDE keeps
 * accepting /1 (a summary from an older checker, with or without a TIDE 5
 * review) exactly as before.
 */
export const INTAKE_SCHEMA_V1 = "aigl-tide-intake/1";
export const INTAKE_SCHEMA_ID = "aigl-tide-intake/2";
export const INTAKE_SCHEMA_IDS = [INTAKE_SCHEMA_V1, INTAKE_SCHEMA_ID] as const;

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

// ---------------------------------------------------------------- grounded review (M8, TIDE 6)

/** Names the grounded review's shape inside an aigl-tide-intake/2 summary. */
export const GROUNDED_REVIEW_FORMAT = "aigl-grounded-review/1";

/**
 * The condition an obligation is stated under (`applies_if`), detection
 * research plan §6.2. `unknown_needs_facts`: it turns on a fact the review
 * was not given. Each chunk allows only the conditions of the signal-map
 * entries that selected it, plus `unknown_needs_facts`.
 */
export const APPLIES_IF = ["always", "high_risk", "provider", "deployer", "gpai_provider", "interacts_with_persons", "generates_synthetic_content", "processes_personal_data", "consequential_decision_us", "unknown_needs_facts"] as const;
export type AppliesIf = (typeof APPLIES_IF)[number];
export const APPLIES_IF_LABELS: Record<AppliesIf, string> = {
  always: "applies whenever the AI Act applies",
  high_risk: "if the system is high-risk",
  provider: "if the owner is the provider",
  deployer: "if the owner is the deployer",
  gpai_provider: "if the owner provides a general-purpose AI model",
  interacts_with_persons: "if the system interacts with natural persons",
  generates_synthetic_content: "if the system generates synthetic content",
  processes_personal_data: "if personal data is processed",
  consequential_decision_us: "if the system makes a consequential decision (US law)",
  unknown_needs_facts: "depends on facts the review was not given",
};

/**
 * Why the review makes no legal claim about a change (`abstain`): the
 * condition is false on the declared facts, facts are missing, the corpus
 * holds no provision for it, or the diff does not show enough.
 */
export const ABSTAIN_CODES = ["not_applicable", "needs_system_facts", "no_recorded_provision", "diff_truncated", "needs_context_outside_diff", "not_governance_relevant"] as const;
export type AbstainCode = (typeof ABSTAIN_CODES)[number];
export const ABSTAIN_LABELS: Record<AbstainCode, string> = {
  not_applicable: "not applicable on the declared system facts",
  needs_system_facts: "needs system facts the review was not given",
  no_recorded_provision: "no provision for it in the lab's corpus",
  diff_truncated: "the diff was cut before this change",
  needs_context_outside_diff: "needs code outside the diff",
  not_governance_relevant: "not governance-relevant",
};

/** Why the checker removed a claim from Claude's reply (decision D10(a): only the failing item is dropped, and counted). */
export const DROP_REASONS = [
  "evidence_quote_not_found",
  "provision_quote_not_found",
  "provision_not_selected",
  "applies_if_incompatible",
  "contradicts_system_facts",
  "requires_update_sole_basis",
  "stale_basis_sole_basis",
  "obligation_while_abstaining",
  "no_verified_evidence",
  "change_not_sent",
  "change_repeated",
  "item_off_schema",
] as const;
export type DropReason = (typeof DROP_REASONS)[number];
export const DROP_REASON_LABELS: Record<DropReason, string> = {
  evidence_quote_not_found: "diff quote not found on the named lines",
  provision_quote_not_found: "provision quote not found in the provision's text",
  provision_not_selected: "provision not among those sent for the change",
  applies_if_incompatible: "condition the provision's map entry does not carry",
  contradicts_system_facts: "condition the declared system facts contradict",
  requires_update_sole_basis: "provision marked Requires update cited as the only basis",
  stale_basis_sole_basis: "provision whose basis may have changed cited as the only basis",
  obligation_while_abstaining: "provision cited by a change review that abstained",
  no_verified_evidence: "change review without a verified diff quote, or a provision it cited",
  change_not_sent: "change review for a change that was not sent",
  change_repeated: "second review of the same change",
  item_off_schema: "change review that did not match the schema",
};

/** Where an owner-declared `.aigl/system.yaml` stands: not present, sent with the review, or refused (the review then ran without it). */
export const SYSTEM_FACTS_STATES = ["none", "sent", "invalid"] as const;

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

// ---------------------------------------------------------------- grounded review (M8, TIDE 6): the shape in aigl-tide-intake/2

export const MAX_REVIEW_EVIDENCE = 4;
/** The most chunks one review may send (the token budget keeps it far lower). */
export const MAX_REVIEW_CHUNKS = 200;
export const GROUNDED_LIMITS = { evidenceQuote: 300, provisionQuote: 600, abstainNote: 300 } as const;

const chunkStatus = (sourceId: string, reference: string) => seedProvisionBasis(seedRecord(sourceId), reference).status;

/**
 * A provision a grounded review cites: a corpus chunk (never a bare label),
 * the condition it is stated under, and a verbatim quote that TIDE checks
 * again against the chunk's text. Its status is always the lab's, set here.
 */
const groundedObligationSchema = z
  .object({
    chunkId: z.string().max(200).refine((id) => corpusChunk(id) !== null, "not a chunk of the lab's corpus"),
    appliesIf: z.enum(APPLIES_IF),
    quote: z.string().max(GROUNDED_LIMITS.provisionQuote),
    status: z.enum(VERIFICATION_STATUSES).optional(),
    why: text(REVIEW_LIMITS.why).default(""),
  })
  .strict()
  .superRefine((o, ctx) => {
    const c = corpusChunk(o.chunkId);
    if (c && !verifyProvisionQuote(o.quote, c.chunk.text)) ctx.addIssue({ code: "custom", path: ["quote"], message: "the quote is not in the chunk's text" });
  })
  .transform((o) => {
    const c = corpusChunk(o.chunkId)!;
    return { chunkId: o.chunkId, sourceId: c.sourceId, provision: c.chunk.reference, appliesIf: o.appliesIf, quote: o.quote.replace(/\s+/g, " ").trim(), status: chunkStatus(c.sourceId, c.chunk.reference), why: o.why };
  });

/** A verified diff quote; `withheld` when it falls on prompt text, which is never stored (the M3 prompt rule): then the quote is empty. */
const evidenceSchema = z
  .object({
    file: text(1000),
    line: z.number().int().min(1),
    side: z.enum(["old", "new"]),
    quote: text(GROUNDED_LIMITS.evidenceQuote).default(""),
    withheld: z.boolean().default(false),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (e.withheld && e.quote) ctx.addIssue({ code: "custom", path: ["quote"], message: "a withheld quote is empty" });
    if (!e.withheld && !e.quote) ctx.addIssue({ code: "custom", path: ["quote"], message: "a diff quote is required" });
  });

export const groundedChangeReviewSchema = z
  .object({
    change: z.number().int().min(0),
    evidence: z.array(evidenceSchema).max(MAX_REVIEW_EVIDENCE).default([]),
    obligations: z.array(groundedObligationSchema).max(MAX_REVIEW_OBLIGATIONS).default([]),
    abstain: z.object({ code: z.enum(ABSTAIN_CODES), note: text(GROUNDED_LIMITS.abstainNote).default("") }).strict().nullable().default(null),
    explanation: text(REVIEW_LIMITS.explanation),
    controls: z.array(z.object({ control: text(REVIEW_LIMITS.control), suggestion: text(REVIEW_LIMITS.suggestion) }).strict()).max(MAX_REVIEW_CONTROLS).default([]),
    remediation: text(REVIEW_LIMITS.remediation).default(""),
    acceptRationale: text(REVIEW_LIMITS.acceptRationale).default(""),
    confidence: z.enum(REVIEW_CONFIDENCES),
  })
  .strict()
  .superRefine((i, ctx) => {
    if (i.abstain && i.obligations.length) ctx.addIssue({ code: "custom", path: ["obligations"], message: "A change review that abstains cites no provision." });
    if (!i.abstain && !i.evidence.length) ctx.addIssue({ code: "custom", path: ["evidence"], message: "A change review that does not abstain carries a verified diff quote." });
  });
export type GroundedChangeReviewInput = z.input<typeof groundedChangeReviewSchema>;

/**
 * M8: the grounded review of a pull request's changes (format
 * GROUNDED_REVIEW_FORMAT), made in the Action and labelled model-generated.
 * Every quote in it was verified by the checker; `dropped` counts the claims
 * it removed, by reason. Advisory only, like TIDE 5's review.
 */
export const groundedReviewSchema = z
  .object({
    format: z.literal(GROUNDED_REVIEW_FORMAT),
    generatedBy: z.literal("model"),
    model: z.string().trim().regex(/^[a-z0-9][a-z0-9.-]{2,80}$/, "model must be a model id."),
    requestedModel: z.enum(TIDE_MODELS),
    generatedAt: z.iso.datetime(),
    status: z.enum(MODEL_REVIEW_STATUSES),
    reason: text(REVIEW_LIMITS.reason).default(""),
    summary: text(REVIEW_LIMITS.summary).default(""),
    diffTruncated: z.boolean().default(false),
    changesNotReviewed: z.number().int().min(0).default(0),
    usage: z.object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0) }).strict().nullable().default(null),
    /** Whether owner-declared system facts were sent, absent, or refused (the review then ran without them); `systemFactsNote` says why. */
    systemFacts: z.enum(SYSTEM_FACTS_STATES).default("none"),
    systemFactsNote: text(400).default(""),
    /** The corpus chunks sent, by id. */
    chunksSent: z.array(z.string().max(200).refine((id) => corpusChunk(id) !== null, "not a chunk of the lab's corpus")).max(MAX_REVIEW_CHUNKS).default([]),
    /** Chunks the selected map entries name that the token budget left out. */
    chunksNotSent: z.number().int().min(0).default(0),
    /** The claims the checker removed because they failed verification, by reason. */
    dropped: z.array(z.object({ reason: z.enum(DROP_REASONS), count: z.number().int().min(1) }).strict()).max(DROP_REASONS.length).default([]),
    items: z.array(groundedChangeReviewSchema).max(MAX_REVIEW_CHANGES).default([]),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.status !== "ok" && (r.items.length || r.summary || r.dropped.length)) ctx.addIssue({ code: "custom", path: ["items"], message: "Only a review with status ok carries a summary, items or dropped claims." });
    if (r.status !== "ok" && !r.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "An unavailable or skipped review says why." });
    if (new Set(r.items.map((i) => i.change)).size !== r.items.length) ctx.addIssue({ code: "custom", path: ["items"], message: "Each change is reviewed at most once." });
    if (new Set(r.dropped.map((d) => d.reason)).size !== r.dropped.length) ctx.addIssue({ code: "custom", path: ["dropped"], message: "Each reason is counted once." });
    const sent = new Set(r.chunksSent);
    r.items.forEach((item, i) =>
      item.obligations.forEach((o, j) => {
        if (!sent.has(o.chunkId)) ctx.addIssue({ code: "custom", path: ["items", i, "obligations", j, "chunkId"], message: "The review cites a chunk it did not send." });
      }),
    );
  });
export type GroundedReviewInput = z.input<typeof groundedReviewSchema>;
export type GroundedReview = z.output<typeof groundedReviewSchema>;
/** A review as an intake carries it: TIDE 5's (aigl-tide-intake/1) or the grounded one (aigl-tide-intake/2). */
export type AnyModelReviewInput = ModelReviewInput | GroundedReviewInput;
export const isGroundedReview = (r: AnyModelReviewInput): r is GroundedReviewInput => (r as { format?: unknown }).format === GROUNDED_REVIEW_FORMAT;

const reviewedChangesListed = (b: { checkRun: { changes: unknown[] }; modelReview?: { items: { change: number }[] } }, ctx: z.RefinementCtx) => {
  const n = b.checkRun.changes.length;
  for (const [i, item] of (b.modelReview?.items ?? []).entries())
    if (item.change >= n) ctx.addIssue({ code: "custom", path: ["modelReview", "items", i, "change"], message: `The review names change ${item.change}, but the run lists ${n}.` });
};

/**
 * What the GitHub Action POSTs to /api/tide/intake: the repository it ran in
 * (it must be the key's repository) and the check run. Nothing else: no
 * source files, only the scanner's counts, the changes with their redacted
 * snippets, the commits and the links. TIDE 5 added an optional modelReview
 * and M1 an optional context to each change, both backward compatible within
 * aigl-tide-intake/1. M8 adds aigl-tide-intake/2, identical except that its
 * optional review is the grounded one; /1 is still accepted unchanged.
 */
export const intakeBodyV1Schema = z
  .object({
    schema: z.literal(INTAKE_SCHEMA_V1),
    repository: z.string().trim().regex(FULL_NAME_RE, "repository must be owner/repo."),
    checkRun: checkRunInputSchema,
    modelReview: modelReviewSchema.optional(),
  })
  .strict()
  .superRefine(reviewedChangesListed);

export const intakeBodyV2Schema = z
  .object({
    schema: z.literal(INTAKE_SCHEMA_ID),
    repository: z.string().trim().regex(FULL_NAME_RE, "repository must be owner/repo."),
    checkRun: checkRunInputSchema,
    modelReview: groundedReviewSchema.optional(),
  })
  .strict()
  .superRefine(reviewedChangesListed);

export const intakeBodySchema = z.discriminatedUnion("schema", [intakeBodyV1Schema, intakeBodyV2Schema]);
export type IntakeBody = z.input<typeof intakeBodySchema>;
/** The body the checker builds (always the current format). */
export type IntakeBodyV2 = z.input<typeof intakeBodyV2Schema>;
