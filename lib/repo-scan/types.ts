/**
 * Types shared by the deterministic repository scanner (lib/repo-scan).
 *
 * The scanner is pure: no database, no Next.js, no network. It reads a local
 * directory as untrusted data and returns findings with path, line range and a
 * redacted snippet. It never executes anything from the repository; the only
 * process it starts is git, with a fixed set of read-only commands
 * (./git.ts).
 */
import { z } from "zod";
import { flowPathSchema } from "./callgraph/flow-path";
import { MAX_LABEL_CANDIDATES, labelCandidateSchema } from "./callgraph/labels";
import { FINDING_CONTEXTS } from "./context";

export { CONTEXT_LABELS, FINDING_CONTEXTS, contextOf, type FindingContext } from "./context";

export const SCANNER_VERSION = "repo-scan-0.10.0";

/**
 * Finding categories. The first eleven are the original ones; M3 (detection
 * research plan §6.1 item 3, decision D7(a)) added model, prompt, evaluation,
 * guardrail, monitoring, provenance, biometric, disclosure and infrastructure.
 * The order is the display order. The database stores the category as plain
 * text and TIDE's intake accepts any short string, so findings and changes
 * stored before M3 stay readable; use categoryLabel() for a stored value.
 */
export const FINDING_CATEGORIES = [
  "provider",
  "model",
  "framework",
  "agent",
  "tool",
  "mcp",
  "vector_store",
  "prompt",
  "guardrail",
  "evaluation",
  "monitoring",
  "oversight",
  "disclosure",
  "provenance",
  "biometric",
  "data",
  "decision",
  "logging",
  "deployment",
  "infrastructure",
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  provider: "Model providers and models",
  model: "Models built or run in the code, and model cards",
  framework: "AI frameworks",
  agent: "Agent loops",
  tool: "Tools and external actions",
  mcp: "MCP servers and clients",
  vector_store: "Vector stores (retrieval)",
  prompt: "Prompts (hashed, never stored in full)",
  guardrail: "Guardrails and content safety",
  evaluation: "Evaluation configs and harnesses",
  monitoring: "Post-deployment monitoring",
  oversight: "Human oversight markers",
  disclosure: "AI-interaction disclosure and AI-content labels",
  provenance: "Content provenance and watermarking",
  biometric: "Biometric and emotion recognition",
  data: "Personal data and retention",
  decision: "Automated decision logic",
  logging: "Logging and tracing",
  deployment: "Deployment",
  infrastructure: "Infrastructure as code for managed model services",
};

/** The label of a stored category; a value this scanner does not know (from another version) is shown as it is. */
export const categoryLabel = (category: string): string => (Object.hasOwn(CATEGORY_LABELS, category) ? CATEGORY_LABELS[category as FindingCategory] : category);

/** The categories to list for a set of findings: every known category in display order, then any other stored value, so no finding is left out of a listing. */
export function listedCategories(categories: Iterable<string>): string[] {
  const known = new Set<string>(FINDING_CATEGORIES);
  const other = [...new Set([...categories].filter((c) => !known.has(c)))].sort();
  return [...FINDING_CATEGORIES, ...other];
}

/** observed: a literal match (an import, a dependency, a declared tool). inferred: a heuristic (a function name that suggests an approval gate). */
export const FINDING_BASES = ["observed", "inferred"] as const;
export type FindingBasis = (typeof FINDING_BASES)[number];

export const CONFIDENCES = ["high", "medium", "low"] as const;
export type Confidence = (typeof CONFIDENCES)[number];

/** Hard caps on one scan. Every cap that is hit is recorded on the scan. */
export type ScanLimits = { maxFiles: number; maxFileBytes: number; maxTotalBytes: number; timeoutMs: number; maxFindings: number };
export const DEFAULT_LIMITS: ScanLimits = { maxFiles: 20_000, maxFileBytes: 1_000_000, maxTotalBytes: 50_000_000, timeoutMs: 60_000, maxFindings: 2_000 };

/** A text file handed to the detectors: a root-relative POSIX path and its UTF-8 text. */
export type ScanFile = { path: string; text: string; lines: string[] };

export const rawFindingSchema = z.object({
  detectorId: z.string().min(1),
  detectorVersion: z.string().min(1),
  category: z.enum(FINDING_CATEGORIES),
  subject: z.string().min(1).max(200),
  filePath: z.string().min(1).max(1000),
  lineStart: z.number().int().positive(),
  lineEnd: z.number().int().positive(),
  /** Redacted, at most 200 characters. */
  evidence: z.string().max(200),
  confidence: z.enum(CONFIDENCES),
  basis: z.enum(FINDING_BASES),
  /** production | test | fixture | docs, from the file's path (./context.ts; M1). */
  context: z.enum(FINDING_CONTEXTS),
  /** M11d: a personal-data flow's hops, every one of them (./callgraph/flow-path.ts); absent on every other finding. */
  flowPath: flowPathSchema.nullable().optional(),
});
export type RawFinding = z.infer<typeof rawFindingSchema>;

/** What a detector returns before the scanner fills in its id and version and redacts the snippet. */
export type DetectorHit = Omit<RawFinding, "detectorId" | "detectorVersion" | "filePath" | "lineEnd" | "evidence" | "context"> & {
  lineEnd?: number;
  evidence: string;
  /** The 1-based lines (first, last) this hit reads as prompt text; any other hit touching them stores no line (scan.ts finish). */
  promptLines?: [number, number];
};

export type Detector = {
  id: string;
  version: string;
  /** The categories this detector can report. */
  categories: readonly FindingCategory[];
  /** Whether the detector reads this file (root-relative POSIX path). */
  matches: (path: string) => boolean;
  /**
   * The detector needs the path only, never the contents (a model artefact
   * found by name, M2). The scanner also runs it on a file it does not read as
   * text (binary, or over the per-file cap), and the file stays listed as skipped.
   */
  pathOnly?: boolean;
  detect: (file: ScanFile) => DetectorHit[];
};

export const SKIP_REASONS = ["excluded_dir", "symlink", "outside_root", "not_regular_file", "secret_file", "too_large", "binary", "unreadable", "file_limit", "byte_limit", "time_limit", "cancelled"] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
export const SKIP_REASON_LABELS: Record<SkipReason, string> = {
  excluded_dir: "excluded directory (dependencies or build output)",
  symlink: "symbolic link (never followed)",
  outside_root: "resolves outside the repository root",
  not_regular_file: "not a regular file",
  secret_file: "secret or credential file (never read)",
  too_large: "larger than the per-file cap",
  binary: "binary file",
  unreadable: "could not be read",
  file_limit: "file-count cap reached",
  byte_limit: "total-bytes cap reached",
  time_limit: "time cap reached",
  cancelled: "scan cancelled",
};

export type SkippedFile = { path: string; reason: SkipReason };

export const scanResultSchema = z.object({
  root: z.string(),
  mode: z.enum(["git", "fs"]),
  commitSha: z.string().nullable(),
  branch: z.string(),
  worktreeDirty: z.enum(["yes", "no", "unknown"]),
  filesScanned: z.number().int().nonnegative(),
  filesSkipped: z.number().int().nonnegative(),
  /** The first skipped files with their reason (capped; filesSkipped is the full count). */
  skipped: z.array(z.object({ path: z.string(), reason: z.enum(SKIP_REASONS) })),
  limitsHit: z.array(z.string()),
  /** Notes on the scan itself (e.g. why git status was not run). */
  notes: z.array(z.string()),
  findings: z.array(rawFindingSchema),
  /** M11c: functions and library calls on tool paths that no detector classifies, for owner-reviewed model labels (lib/repo-scan/callgraph/labels.ts). */
  labelCandidates: z.array(labelCandidateSchema).max(MAX_LABEL_CANDIDATES).default([]),
  scannerVersion: z.string(),
  cancelled: z.boolean(),
});
export type ScanResult = z.infer<typeof scanResultSchema>;
