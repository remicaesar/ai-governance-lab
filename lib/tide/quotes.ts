/**
 * M8 (TIDE 6): how a provision quote is checked, shared by the checker (which
 * drops a claim whose quote fails, lib/tide/grounding.ts) and TIDE's intake
 * (which refuses a summary carrying one, lib/tide/schema.ts). Whitespace is
 * normalised; nothing else is (no case folding, no punctuation rules).
 */
/** A provision quote shorter than this cannot ground a claim and is refused. */
export const MIN_PROVISION_QUOTE = 12;

/** Whitespace runs become one space, trimmed. */
export const normaliseQuote = (s: string) => s.replace(/\s+/g, " ").trim();

/** A provision quote is grounded when it occurs in the chunk's verbatim text. */
export function verifyProvisionQuote(quote: string, chunkText: string): boolean {
  const q = normaliseQuote(quote);
  return q.length >= MIN_PROVISION_QUOTE && normaliseQuote(chunkText).includes(q);
}
