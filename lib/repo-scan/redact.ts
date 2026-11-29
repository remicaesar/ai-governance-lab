/**
 * Secret redaction for every snippet the scanner keeps. A snippet is one line
 * of a file, redacted in full first and only then cut to SNIPPET_MAX
 * characters, so a cut can never leave half a secret behind. Redaction is
 * conservative: it would rather hide a harmless long identifier than keep a
 * credential.
 */
export const SNIPPET_MAX = 200;
export const REDACTED = "[REDACTED]";

/** Token shapes replaced wholesale. */
const TOKEN_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\b(?:rk|sk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
];

/** name = value / name: "value" where the name says it is a secret: keep the name, hide the value. */
const ASSIGNMENT = /\b([A-Za-z0-9_.-]*(?:key|token|secret|passw(?:or)?d|pwd|credential|auth)[A-Za-z0-9_]*)(["']?\s*[:=]\s*["'`]?)([^\s"'`,;)]{8,})/gi;

/** Long random-looking strings (letters and digits mixed, 32+ characters). */
const HIGH_ENTROPY = /[A-Za-z0-9+/_-]{32,}={0,2}/g;
const looksRandom = (s: string) => /[0-9]/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s) && !/^[a-z]+(?:[-_/][a-z]+)*$/i.test(s);

export function redact(text: string): string {
  let out = text;
  for (const re of TOKEN_PATTERNS) out = out.replace(re, REDACTED);
  out = out.replace(ASSIGNMENT, (whole, name: string, sep: string, value: string) => (value === REDACTED || value.startsWith("process.env") || value.startsWith("${{") ? whole : `${name}${sep}${REDACTED}`));
  out = out.replace(HIGH_ENTROPY, (m) => (looksRandom(m) ? REDACTED : m));
  return out;
}

/** One redacted line, control characters removed, trimmed and cut to SNIPPET_MAX characters. */
export function snippet(line: string): string {
  const clean = redact(line).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\t/g, " ").trim();
  return clean.length > SNIPPET_MAX ? `${clean.slice(0, SNIPPET_MAX - 1)}…` : clean;
}
