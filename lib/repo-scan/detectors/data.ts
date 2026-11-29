/**
 * Data and action markers: personal-data fields in schemas, retention rules,
 * payment actions (a financial action an agent can take) and automated
 * threshold decisions.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { base, hit, isCode, isCommentLine, isConfig } from "./util";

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
  file.lines.forEach((line, i) => {
    if (isCommentLine(line)) return;
    const m = FIELD.exec(line);
    if (!m) return;
    const cat = PII[snake(m[1])];
    if (cat) out.push(hit(file, { category: "data", subject: `personal-data:${cat}`, line: i + 1, confidence: "medium" }));
  });
  return out;
}

const RETENTION = /\b(retention|retain_for|retainFor|delete_after|deleteAfter|purge\w*|expire_after|expires_after|data_retention|ttl_days)\b/i;

function retention(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (RETENTION.test(line)) out.push(hit(file, { category: "data", subject: "retention", line: i + 1, basis: "inferred", confidence: "low" }));
  });
  return out;
}

const PAYMENT = /\bstripe\.(?:refunds|charges|paymentIntents|payouts|transfers|subscriptions|invoices)\.(?:create|update|cancel|capture|confirm)\b|\bstripe\.(?:Refund|Charge|PaymentIntent|Payout|Transfer)\.(?:create|modify|capture)\b|\b(?:paypal|adyen|braintree|mollie|razorpay)\b[\w.]*\.(?:refund|capture|charge|payout)s?\b/i;

function paymentAction(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (!isCommentLine(line) && PAYMENT.test(line)) out.push(hit(file, { category: "tool", subject: "action:payment", line: i + 1 }));
  });
  return out;
}

const DECISION_WORDS = ["APPROV", "REJECT", "DECLINE", "SCORE", "THRESHOLD", "ELIGIB", "RISK", "CUTOFF"];
/** An UPPER_CASE constant next to a comparison operator: tokenised first, then tested for a decision word (no nested quantifiers). */
const COMPARED_CONST = /([<>]=?)\s*([A-Z][A-Z0-9_]{0,80})\b|\b([A-Z][A-Z0-9_]{0,80})\s*[<>]=?/g;
function decisionConstant(line: string): string | null {
  for (const m of line.matchAll(COMPARED_CONST)) {
    const name = m[2] ?? m[3];
    if (name && DECISION_WORDS.some((w) => name.includes(w))) return name;
  }
  return null;
}
const DECISION_SNAKE = /\b(credit_?score|risk_?score|creditScore|riskScore|auto_?approve|autoApprove|auto_?decline|autoDecline|eligib\w*)\b\s*(?:[<>]=?|===?)\s*[\w.]/i;

function decision(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    if (isCommentLine(line)) return;
    const name = decisionConstant(line);
    if (name) out.push(hit(file, { category: "decision", subject: `threshold:${name}`, line: i + 1, basis: "inferred", confidence: "low" }));
    else {
      const s = DECISION_SNAKE.exec(line);
      if (s) out.push(hit(file, { category: "decision", subject: `threshold:${s[1]}`, line: i + 1, basis: "inferred", confidence: "low" }));
    }
  });
  return out;
}

export const dataDetectors: Detector[] = [
  { id: "data.personal-fields", version: "1", categories: ["data"], matches: schemaLike, detect: personalFields },
  { id: "data.retention", version: "1", categories: ["data"], matches: (p) => isCode(p) || isConfig(p) || /\.sql$/i.test(p), detect: retention },
  { id: "data.payment-action", version: "1", categories: ["tool"], matches: isCode, detect: paymentAction },
  { id: "data.decision", version: "1", categories: ["decision"], matches: isCode, detect: decision },
];
