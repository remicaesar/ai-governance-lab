/**
 * The agentic repository assessment (M10, detection research plan §6.3;
 * docs/AGENTIC_ASSESSMENT.md): constants, the `submit_assessment` tool's
 * input schema (sent to the model as a strict tool, and re-checked here with
 * Zod), and the report format `aigl-assessment/1` that `npm run assess`
 * writes and the app imports.
 *
 * Pure: no network, no file access, no SDK. The app's import
 * (lib/services/assessment-import.ts) reads this module and nothing that
 * reaches the Anthropic SDK.
 */
import { z } from "zod";
import { APPLIES_IF } from "@/lib/tide/schema";

export const ASSESSMENT_FORMAT = "aigl-assessment/1";

/** Decision D5(a): Claude Sonnet 5.5 by default, Claude Opus 5.5 as an opt-in. */
export const ASSESS_MODELS = ["claude-sonnet-5-5", "claude-opus-5-5"] as const;
export type AssessModel = (typeof ASSESS_MODELS)[number];
export const DEFAULT_ASSESS_MODEL: AssessModel = "claude-sonnet-5-5";
export const MODEL_ALIASES: Record<string, AssessModel> = { sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };

/** Decision D5(a): a hard per-run budget, $5 unless the owner gives another (never above MAX_BUDGET_USD). */
export const DEFAULT_BUDGET_USD = 5;
export const MAX_BUDGET_USD = 50;
export const DEFAULT_MAX_TURNS = 40;
export const MAX_TURNS_LIMIT = 200;

/** The fields a candidate system may describe. Technical description only: never purpose, role, risk tier or legal status. */
export const CANDIDATE_FIELDS = ["provider", "modelType", "toolsAndActions", "dataFlows", "outputAudience", "oversight", "logging", "documentation"] as const;
export type CandidateFieldName = (typeof CANDIDATE_FIELDS)[number];
export const CANDIDATE_FIELD_LABELS: Record<CandidateFieldName, string> = {
  provider: "Model provider",
  modelType: "Model type",
  toolsAndActions: "Tools and actions",
  dataFlows: "Data flowing in",
  outputAudience: "Who sees the output",
  oversight: "Gates and human oversight",
  logging: "Logging and records",
  documentation: "Documentation",
};

export const BASES = ["observed", "inferred"] as const;
/** observed: a matching scanner finding (or a file quote) shows it; inferred: the agent reasoned to it; not_found: looked for and not seen (absence proves nothing). */
export const EVIDENCE_STATES = ["observed", "inferred", "not_found"] as const;
export type EvidenceState = (typeof EVIDENCE_STATES)[number];

/** Where a report field came from (§6.3 "Report"): the scanner, or the agent with or without a verified quote showing it. */
export const ORIGINS = ["finding", "agent-observed", "agent-inferred"] as const;
export type Origin = (typeof ORIGINS)[number];

export const LIMITS = {
  candidates: 12,
  fieldsPerCandidate: 16,
  toolsPerCandidate: 30,
  evidencePerItem: 6,
  citationsPerRow: 4,
  evidenceRows: 120,
  questions: 40,
  name: 120,
  summary: 1500,
  value: 2000,
  note: 800,
  question: 800,
  quote: 400,
  path: 400,
} as const;

// ---------------------------------------------------------------- the submit tool (what the model returns)

const str = (n: number) => ({ type: "string", description: `At most ${n} characters.` });
const evidenceJson = {
  type: "object",
  description: "A verbatim quote from a file of the repository, as read_span or search_files returned it, with the line it is on. finding_id is the scanner finding it confirms, or 0.",
  properties: { path: str(LIMITS.path), line: { type: "integer" }, quote: str(LIMITS.quote), finding_id: { type: "integer" } },
  required: ["path", "line", "quote", "finding_id"],
  additionalProperties: false,
} as const;
const citationJson = {
  type: "object",
  description: "A provision from a corpus chunk you retrieved with get_chunk (search_corpus previews cannot be cited), with an exact passage copied from its text.",
  properties: { chunk_id: str(200), provision_quote: str(LIMITS.quote), applies_if: { type: "string", enum: [...APPLIES_IF] } },
  required: ["chunk_id", "provision_quote", "applies_if"],
  additionalProperties: false,
} as const;
const evidenceList = { type: "array", items: evidenceJson } as const;

/** The JSON schema of `submit_assessment`'s input (strict tool). */
export const SUBMIT_INPUT_SCHEMA = {
  type: "object",
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          candidate_id: { type: "string", description: "The seed candidate's id (K1, K2, …), or N1, N2, … for a system you found that the seed plan does not list." },
          name: str(LIMITS.name),
          summary: str(LIMITS.summary),
          finding_ids: { type: "array", items: { type: "integer" } },
          fields: {
            type: "array",
            items: {
              type: "object",
              properties: { field: { type: "string", enum: [...CANDIDATE_FIELDS] }, value: str(LIMITS.value), basis: { type: "string", enum: [...BASES] }, evidence: evidenceList },
              required: ["field", "value", "basis", "evidence"],
              additionalProperties: false,
            },
          },
          tools: {
            type: "array",
            description: "The tools and actions the system's model can invoke.",
            items: {
              type: "object",
              properties: { name: str(LIMITS.name), action: str(LIMITS.note), basis: { type: "string", enum: [...BASES] }, evidence: evidenceList },
              required: ["name", "action", "basis", "evidence"],
              additionalProperties: false,
            },
          },
        },
        required: ["candidate_id", "name", "summary", "finding_ids", "fields", "tools"],
        additionalProperties: false,
      },
    },
    evidence_map: {
      type: "array",
      items: {
        type: "object",
        properties: {
          candidate_id: { type: "string" },
          entry_id: { type: "string", description: "A signal-map entry id." },
          state: { type: "string", enum: [...EVIDENCE_STATES] },
          note: str(LIMITS.note),
          evidence: evidenceList,
          citations: { type: "array", items: citationJson },
        },
        required: ["candidate_id", "entry_id", "state", "note", "evidence", "citations"],
        additionalProperties: false,
      },
    },
    open_questions: {
      type: "array",
      items: {
        type: "object",
        properties: { candidate_id: { type: "string" }, question: str(LIMITS.question), why: str(LIMITS.note), finding_ids: { type: "array", items: { type: "integer" } } },
        required: ["candidate_id", "question", "why", "finding_ids"],
        additionalProperties: false,
      },
    },
  },
  required: ["candidates", "evidence_map", "open_questions"],
  additionalProperties: false,
} as const;

const zEvidence = z.object({ path: z.string().max(LIMITS.path), line: z.number().int(), quote: z.string().max(LIMITS.quote), finding_id: z.number().int().min(0) }).strict();
const zCitation = z.object({ chunk_id: z.string().max(200), provision_quote: z.string().max(LIMITS.quote), applies_if: z.enum(APPLIES_IF) }).strict();
const candidateId = z.string().regex(/^[KN][1-9][0-9]{0,2}$/, "a candidate id is K1… (seed) or N1… (new)");

export const submitInputSchema = z
  .object({
    candidates: z
      .array(
        z
          .object({
            candidate_id: candidateId,
            name: z.string().trim().min(1).max(LIMITS.name),
            summary: z.string().trim().max(LIMITS.summary),
            finding_ids: z.array(z.number().int().positive()).max(500),
            fields: z.array(z.object({ field: z.enum(CANDIDATE_FIELDS), value: z.string().trim().min(1).max(LIMITS.value), basis: z.enum(BASES), evidence: z.array(zEvidence).max(LIMITS.evidencePerItem) }).strict()).max(LIMITS.fieldsPerCandidate),
            tools: z.array(z.object({ name: z.string().trim().min(1).max(LIMITS.name), action: z.string().trim().max(LIMITS.note), basis: z.enum(BASES), evidence: z.array(zEvidence).max(LIMITS.evidencePerItem) }).strict()).max(LIMITS.toolsPerCandidate),
          })
          .strict(),
      )
      .max(LIMITS.candidates),
    evidence_map: z
      .array(
        z
          .object({
            candidate_id: candidateId,
            entry_id: z.string().max(120),
            state: z.enum(EVIDENCE_STATES),
            note: z.string().trim().max(LIMITS.note),
            evidence: z.array(zEvidence).max(LIMITS.evidencePerItem),
            citations: z.array(zCitation).max(LIMITS.citationsPerRow),
          })
          .strict(),
      )
      .max(LIMITS.evidenceRows),
    open_questions: z.array(z.object({ candidate_id: candidateId, question: z.string().trim().min(1).max(LIMITS.question), why: z.string().trim().max(LIMITS.note), finding_ids: z.array(z.number().int().positive()).max(200) }).strict()).max(LIMITS.questions),
  })
  .strict();
export type SubmitInput = z.infer<typeof submitInputSchema>;
export type SubmittedEvidence = z.infer<typeof zEvidence>;
export type SubmittedCitation = z.infer<typeof zCitation>;

/**
 * Text that states a legal conclusion the assessment may never draw. Kept
 * conservative: it would rather remove a sentence that describes such a claim
 * than keep one that makes it.
 */
const LEGAL_CONCLUSION = [
  /\b(?:non-?compliant|compliant with|complies with|in compliance with|fully compliant|is compliant|are compliant|compliance is (?:met|achieved))\b/i,
  /\b(?:certified|lawful|unlawful|illegal|legally (?:compliant|permitted|required))\b/i,
  /\b(?:is|are|isn't|aren't|is not|are not)\s+(?:a\s+|an\s+)?(?:not\s+)?high-risk\b/i,
  /\bnot\s+a\s+high-risk\s+(?:ai\s+)?system\b/i,
  /\b(?:is|acts as|qualifies as|counts as)\s+(?:the|a|an)\s+(?:provider|deployer)\b/i,
  /\bprohibited (?:ai )?practice\b/i,
  /\bminimal[- ]risk system\b/i,
];
export const statesLegalConclusion = (text: string) => LEGAL_CONCLUSION.some((re) => re.test(text));

/** A seed candidate's name, built from its deployment unit ("." for the root), never written by the model. */
export const seedName = (unit: string) => `AI use in ${unit === "." ? "the repository root" : unit}`;

// ---------------------------------------------------------------- the report (what the CLI writes and the app imports)

/** A verified quote as the report keeps it. `quote` is empty when the line is prompt text (withheld, as M3 and M8 do). */
export const reportEvidenceSchema = z.object({ path: z.string().min(1).max(LIMITS.path), line: z.number().int().positive(), quote: z.string().max(LIMITS.quote), findingId: z.number().int().positive().nullable(), withheld: z.boolean() }).strict();
export type ReportEvidence = z.infer<typeof reportEvidenceSchema>;
export const reportCitationSchema = z.object({ chunkId: z.string().min(1), provisionQuote: z.string().min(1), appliesIf: z.enum(APPLIES_IF) }).strict();
export type ReportCitation = z.infer<typeof reportCitationSchema>;

export const DROP_REASONS = [
  "quote_not_found",
  "file_not_readable",
  "unknown_finding",
  "finding_mismatch",
  "unknown_candidate",
  "unknown_entry",
  "unknown_chunk",
  "chunk_not_retrieved",
  "provision_not_in_entry",
  "provision_quote_not_found",
  "applies_if_not_allowed",
  "no_evidence",
  "legal_conclusion",
  "duplicate",
] as const;
export type DropReason = (typeof DROP_REASONS)[number];
export const DROP_REASON_LABELS: Record<DropReason, string> = {
  quote_not_found: "quote not on the named line (±2) of the file",
  file_not_readable: "file not readable by the tools (missing, excluded, secret or a symlink)",
  unknown_finding: "names a finding that is not in the scan",
  finding_mismatch: "the finding is in another file or far from the quoted line",
  unknown_candidate: "names a candidate the report does not have",
  unknown_entry: "names a signal-map entry that does not exist",
  unknown_chunk: "names a provision that is not in the corpus",
  chunk_not_retrieved: "cites a provision the run never retrieved",
  provision_not_in_entry: "cites a provision the signal-map entry does not rest on",
  provision_quote_not_found: "provision quote not in the chunk",
  applies_if_not_allowed: "condition not allowed by the signal-map entry",
  no_evidence: "a claim with no verified evidence left",
  legal_conclusion: "states a legal conclusion (compliance, lawfulness, risk tier or role)",
  duplicate: "repeats an item already kept",
};

const runStatus = z.enum(["submitted", "budget_exhausted", "turn_limit", "no_submission", "refused", "failed"]);
export type RunStatus = z.infer<typeof runStatus>;

const usageSchema = z.object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0), cacheReadTokens: z.number().int().min(0), cacheWriteTokens: z.number().int().min(0) }).strict();
export type Usage = z.infer<typeof usageSchema>;

export const reportSchema = z
  .object({
    format: z.literal(ASSESSMENT_FORMAT),
    runId: z.string().regex(/^[a-z0-9-]{8,64}$/),
    createdAt: z.string().min(10),
    scan: z.object({ id: z.number().int().positive(), commitSha: z.string().nullable(), scannerVersion: z.string() }).strict(),
    repository: z.object({ headSha: z.string().nullable(), worktreeDirty: z.enum(["yes", "no", "unknown"]), notes: z.array(z.string()) }).strict(),
    model: z.object({ requested: z.enum(ASSESS_MODELS), responded: z.array(z.string()) }).strict(),
    /** The first request (system prompt, tools, first user message) exactly as printed before sending, and its SHA-256. */
    request: z.object({ text: z.string().min(1), sha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
    budget: z
      .object({
        limitUsd: z.number().positive().max(MAX_BUDGET_USD),
        spentUsd: z.number().min(0),
        maxTurns: z.number().int().positive(),
        turns: z.number().int().min(0),
        toolCalls: z.number().int().min(0),
        usage: usageSchema,
        pricesAsOf: z.string(),
      })
      .strict(),
    status: runStatus,
    statusDetail: z.string(),
    candidates: z.array(
      z
        .object({
          id: z.string(),
          name: z.string(),
          unit: z.string(),
          summary: z.string(),
          origin: z.enum(ORIGINS),
          findingIds: z.array(z.number().int().positive()),
          fields: z.array(z.object({ field: z.enum(CANDIDATE_FIELDS), value: z.string(), origin: z.enum(ORIGINS), evidence: z.array(reportEvidenceSchema) }).strict()),
          tools: z.array(z.object({ name: z.string(), action: z.string(), origin: z.enum(ORIGINS), evidence: z.array(reportEvidenceSchema) }).strict()),
        })
        .strict(),
    ),
    evidenceMap: z.array(
      z
        .object({
          candidateId: z.string(),
          entryId: z.string(),
          entryTitle: z.string(),
          state: z.enum(EVIDENCE_STATES),
          origin: z.enum(ORIGINS),
          note: z.string(),
          findingIds: z.array(z.number().int().positive()),
          evidence: z.array(reportEvidenceSchema),
          citations: z.array(reportCitationSchema),
        })
        .strict(),
    ),
    openQuestions: z.array(z.object({ candidateId: z.string(), question: z.string().min(1), why: z.string(), findingIds: z.array(z.number().int().positive()) }).strict()),
    verification: z
      .object({
        checked: z.number().int().min(0),
        kept: z.number().int().min(0),
        dropped: z.array(z.object({ reason: z.enum(DROP_REASONS), where: z.string(), detail: z.string() }).strict()),
      })
      .strict(),
    toolLog: z.array(z.object({ turn: z.number().int().min(1), tool: z.string(), input: z.string(), resultChars: z.number().int().min(0), error: z.boolean() }).strict()),
    notice: z.string(),
  })
  .strict();
export type AssessmentReport = z.infer<typeof reportSchema>;

export const REPORT_NOTICE =
  "Model-generated draft from a read-only inspection of the repository. Every quote and provision citation was checked by code against the files and the lab's corpus; claims that failed were removed and are counted. Nothing here is a legal conclusion: it sets no risk tier, role, legal status or pass/fail result, and absence of evidence proves nothing. Import it into the scan's page to review each suggestion.";
