/**
 * M8 (TIDE 6, docs/TIDE.md "Grounded review"): the optional system facts a
 * tracked repository's owner commits as `.aigl/system.yaml` (decision D4(a)).
 * A small, strict schema: what the system is for, the owner's role under the
 * AI Act, the owner's own risk-tier reading and where it is deployed.
 *
 * The facts are owner-declared and never verified by the scanner: the review
 * conditions obligations on them, labelled as such. They are untrusted
 * repository text like the diff (sent inside a nonce-tagged block), redacted
 * with the scanner's redactor, and only these fields are sent: the file's
 * comments and anything else in it never leave the runner. Pure: no file or
 * git access here (the checker reads the file from the pull request's base).
 */
import YAML from "yaml";
import { z } from "zod";
import { redact } from "@/lib/repo-scan/redact";

export const SYSTEM_FACTS_PATH = ".aigl/system.yaml";
export const SYSTEM_FACTS_FORMAT = "aigl-system/1";
/** A larger file is refused unread. */
export const MAX_SYSTEM_FACTS_BYTES = 8192;

/** The owner's role under the AI Act, as the owner declares it. */
export const SYSTEM_ROLES = ["provider", "deployer", "provider-and-deployer", "unknown"] as const;
/** The owner's own reading of the risk tier: never a classification by the lab. */
export const SYSTEM_RISK_TIERS = ["high-risk", "not-high-risk", "unknown"] as const;

const prose = (max: number) =>
  z
    .string()
    .transform((x) => redact(x).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max));

export const systemFactsSchema = z
  .object({
    schema: z.literal(SYSTEM_FACTS_FORMAT),
    intendedPurpose: prose(600).pipe(z.string().min(1, "intendedPurpose is required.")),
    role: z.enum(SYSTEM_ROLES),
    riskTier: z.enum(SYSTEM_RISK_TIERS),
    deploymentContext: prose(600).default(""),
  })
  .strict();
export type SystemFacts = z.output<typeof systemFactsSchema>;

/** The file's text, validated: only the schema's fields, or why it was refused. */
export function parseSystemFacts(text: string): { ok: true; facts: SystemFacts } | { ok: false; error: string } {
  if (Buffer.byteLength(text, "utf8") > MAX_SYSTEM_FACTS_BYTES) return { ok: false, error: `${SYSTEM_FACTS_PATH} is larger than ${MAX_SYSTEM_FACTS_BYTES} bytes.` };
  let data: unknown;
  try {
    data = YAML.parse(text, { maxAliasCount: 0, prettyErrors: false });
  } catch {
    return { ok: false, error: `${SYSTEM_FACTS_PATH} is not valid YAML.` };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: `${SYSTEM_FACTS_PATH} must be a mapping of the ${SYSTEM_FACTS_FORMAT} fields.` };
  const parsed = systemFactsSchema.safeParse(data);
  if (!parsed.success)
    return { ok: false, error: `${SYSTEM_FACTS_PATH} does not match ${SYSTEM_FACTS_FORMAT} (${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "file"}: ${i.code === "unrecognized_keys" ? "unknown field" : i.message}`).join("; ")}).`.slice(0, 400) };
  return { ok: true, facts: parsed.data };
}
