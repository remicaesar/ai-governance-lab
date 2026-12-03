/**
 * Data and action markers: personal-data fields in schemas, retention rules,
 * payment actions (a financial action an agent can take) and automated
 * threshold decisions.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines } from "./comments";
import { INFERENCE_CALL } from "./ml";
import { base, hit, isCode, isConfig } from "./util";

/** Field name (snake_case) → the personal-data category it indicates. */
const PII: Record<string, string> = {
  email: "email", email_address: "email",
  phone: "phone", phone_number: "phone", mobile: "phone", mobile_number: "phone",
  full_name: "name", first_name: "name", last_name: "name", surname: "name",
  date_of_birth: "date_of_birth", dob: "date_of_birth", birth_date: "date_of_birth", birthdate: "date_of_birth",
  ssn: "national_id", national_id: "national_id", tax_id: "national_id", passport_number: "national_id",
  address: "address", street_address: "address", postcode: "address", zip_code: "address", postal_code: "address",
  iban: "financial", card_number: "financial", account_number: "financial",
  ip_address: "online_identifier", device_id: "online_identifier",
  gender: "gender", ethnicity: "special_category", religion: "special_category", health: "special_category", diagnosis: "special_category", biometric: "special_category",
};
const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const schemaLike = (p: string) => /\.(?:sql|prisma|graphql|gql)$/i.test(p) || /(?:schema|model|entity|entities|migration|table)s?[\w.-]*\.(?:[cm]?[jt]s|py|rb|go)$/i.test(base(p)) || /(?:^|\/)(?:models|schemas|migrations|entities)\//i.test(p);
/** A line that declares a field: the field name first, then a type or a colon/equals. */
const FIELD = /^\s*["'`]?([A-Za-z][A-Za-z0-9_]*)["'`]?\s*(?::|=|\s+(?:TEXT|VARCHAR|CHAR|STRING|INTEGER|INT|BIGINT|DATE|TIMESTAMP|BOOLEAN|JSONB?|UUID|NUMERIC|DECIMAL)\b|\s+[A-Z][a-z]+\??\b)/i;

function personalFields(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    const m = FIELD.exec(line);
    if (!m) return;
    const cat = PII[snake(m[1])];
    if (cat) out.push(hit(file, { category: "data", subject: `personal-data:${cat}`, line: i + 1, confidence: "medium" }));
  });
  return out;
}

const RETENTION = /\b(retention|retain_for|retainFor|delete_after|deleteAfter|purge\w*|expire_after|expires_after|data_retention|ttl_days)\b/i;
/** A configuration key (YAML, TOML, INI, JSON): the key, before its colon or equals sign. */
const CONFIG_KEY = /^\s*(?:-\s*)?["']?([A-Za-z_][\w.-]{0,120})["']?\s*[:=]/;
/** The words of a key: snake_case, kebab-case, dotted and camelCase split apart, lower-cased. */
const keyWords = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[_.-]+/);
const RETENTION_KEY_PAIRS = [["retain", "for"], ["delete", "after"], ["expire", "after"], ["expires", "after"], ["keep", "for"]];
/** A `ttl` or `purge…` key is about data retention only next to one of these words (data_ttl, purge_after_days; not cache_ttl). */
const RETENTION_CONTEXT_WORDS = new Set(["retention", "days", "data"]);
const isRetentionKey = (key: string) => {
  const w = keyWords(key);
  return (
    w.includes("retention") ||
    RETENTION_KEY_PAIRS.some(([a, b]) => w.some((x, k) => x === a && w[k + 1] === b)) ||
    (w.some((x) => x === "ttl" || x.startsWith("purge")) && w.some((x) => RETENTION_CONTEXT_WORDS.has(x)))
  );
};

/**
 * Retention rules: in code and SQL, a retention word on a line that is not a
 * comment; in configuration (JSON, YAML, TOML, INI), only in a key, so prose in
 * a data file's values ("discusses data retention") is not a rule (M1).
 */
function retention(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const config = isConfig(file.path);
  codeLines(file).forEach((line, i) => {
    const key = config ? CONFIG_KEY.exec(line)?.[1] : null;
    if (config ? key && isRetentionKey(key) : RETENTION.test(line)) out.push(hit(file, { category: "data", subject: "retention", line: i + 1, basis: "inferred", confidence: "low" }));
  });
  return out;
}

const PAYMENT = /\bstripe\.(?:refunds|charges|paymentIntents|payouts|transfers|subscriptions|invoices)\.(?:create|update|cancel|capture|confirm)\b|\bstripe\.(?:Refund|Charge|PaymentIntent|Payout|Transfer)\.(?:create|modify|capture)\b|\b(?:paypal|adyen|braintree|mollie|razorpay)\b[\w.]*\.(?:refund|capture|charge|payout)s?\b/i;

function paymentAction(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    if (PAYMENT.test(line)) out.push(hit(file, { category: "tool", subject: "action:payment", line: i + 1 }));
  });
  return out;
}

const DECISION_WORDS = ["APPROV", "REJECT", "DECLINE", "SCORE", "THRESHOLD", "ELIGIB", "RISK", "CUTOFF"];
/** An UPPER_CASE constant next to a comparison operator: tokenised first, then tested for a decision word (no nested quantifiers). The `>` of an arrow (`=>`, `->`) is not a comparison (M2). */
const COMPARED_CONST = /((?<![=-])[<>]=?)\s*([A-Z][A-Z0-9_]{0,80})\b|\b([A-Z][A-Z0-9_]{0,80})\s*[<>]=?/g;
function decisionConstant(line: string): string | null {
  for (const m of line.matchAll(COMPARED_CONST)) {
    const name = m[2] ?? m[3];
    if (name && DECISION_WORDS.some((w) => name.includes(w))) return name;
  }
  return null;
}
const DECISION_SNAKE = /\b(credit_?score|risk_?score|creditScore|riskScore|auto_?approve|autoApprove|auto_?decline|autoDecline|eligib\w*)\b\s*(?:[<>]=?|===?)\s*[\w.]/i;

const NUM = String.raw`[-+]?(?:\d+\.\d*|\.\d+|\d+)\b`;
/** A comparison operator that is not part of `->` or `=>`. */
const CMP = String.raw`(?<![=\-<>])[<>]=?`;
/** `NAME = <number>` (with optional declaration keywords and a type), the line where a named threshold's value is set. */
const DEFINITION = new RegExp(String.raw`^\s*(?:export\s+)?(?:(?:public|private|protected|static|final|const|let|var|val|readonly)\s+){0,4}(?:[\w<>[\]]{1,40}\s+)?([A-Z][A-Z0-9_]{0,80})\s*(?::\s*[\w.[\]| ]{1,40})?=(?!=)\s*${NUM}`);
/** `score = model.predict_proba(…)…`: a variable that holds a model's output. */
const SCORE_VAR = /^\s*([A-Za-z_]\w*)\s*(?::\s*[\w.[\]| ]{1,40})?=(?!=).*\.(?:predict_proba|predict_log_proba|decision_function|predict)\s*\(/;
/** An inference call compared with a number on the same line, in either order (bounded, so a hostile line cannot make it quadratic). */
const INLINE_CUTOFF = new RegExp(String.raw`\.(?:predict_proba|predict_log_proba|decision_function|predict)\s*\([^)\n]{0,200}\)(?:\s*\[[^\]\n]{0,20}\]){0,4}\s*${CMP}\s*${NUM}|${NUM}\s*${CMP}\s*[\w.]{0,80}\.(?:predict_proba|predict_log_proba|decision_function|predict)\s*\(`);
/** A name compared with a number, in either order: [name before, name after]. */
const NAME_CUTOFF = new RegExp(String.raw`\b([A-Za-z_]\w{0,80})(?:\s*\[[^\]\n]{0,20}\]){0,4}\s*${CMP}\s*${NUM}|${NUM}\s*${CMP}\s*([A-Za-z_]\w{0,80})\b`, "g");

/**
 * Automated decision thresholds (inferred): an UPPER_CASE constant with a
 * decision word, or a snake-case score name, compared on a line; since M2
 * also the line where such a constant's number is set (so a change of value
 * is a changed finding there), and a literal cutoff on a model's output
 * (`p_default > 0.7` where `p_default = model.predict_proba(…)`, subject
 * `threshold:literal`: the value stays out of the subject, so a new cutoff
 * value is a changed finding, not a new one).
 */
function decision(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const code = codeLines(file);
  const names = new Set<string>();
  code.forEach((line, i) => {
    const name = decisionConstant(line);
    if (name) {
      names.add(name);
      out.push(hit(file, { category: "decision", subject: `threshold:${name}`, line: i + 1, basis: "inferred", confidence: "low" }));
    } else {
      const s = DECISION_SNAKE.exec(line);
      if (s) out.push(hit(file, { category: "decision", subject: `threshold:${s[1]}`, line: i + 1, basis: "inferred", confidence: "low" }));
    }
  });
  if (names.size) {
    // Where each compared constant is first set to a number (one pass over the file).
    const defined = new Set<string>();
    code.forEach((l, i) => {
      const name = DEFINITION.exec(l)?.[1];
      if (!name || !names.has(name) || defined.has(name)) return;
      defined.add(name);
      out.push(hit(file, { category: "decision", subject: `threshold:${name}`, line: i + 1, basis: "inferred", confidence: "low" }));
    });
  }
  if (code.some((l) => INFERENCE_CALL.test(l))) {
    const vars = new Set(code.map((l) => SCORE_VAR.exec(l)?.[1]).filter((v): v is string => !!v));
    const varCutoff = (line: string) => vars.size > 0 && [...line.matchAll(NAME_CUTOFF)].some((m) => vars.has(m[1] ?? m[2]));
    code.forEach((line, i) => {
      if (INLINE_CUTOFF.test(line) || varCutoff(line)) out.push(hit(file, { category: "decision", subject: "threshold:literal", line: i + 1, basis: "inferred", confidence: "medium" }));
    });
  }
  return out.sort((a, b) => a.lineStart - b.lineStart);
}

export const dataDetectors: Detector[] = [
  { id: "data.personal-fields", version: "2", categories: ["data"], matches: schemaLike, detect: personalFields },
  { id: "data.retention", version: "2", categories: ["data"], matches: (p) => isCode(p) || isConfig(p) || /\.sql$/i.test(p), detect: retention },
  { id: "data.payment-action", version: "2", categories: ["tool"], matches: isCode, detect: paymentAction },
  { id: "data.decision", version: "3", categories: ["decision"], matches: isCode, detect: decision },
];
