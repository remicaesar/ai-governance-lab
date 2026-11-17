/**
 * Block-page detection. Official sites often answer a script with HTTP 200
 * and a challenge or refusal page ("Request Access", "Just a moment…",
 * "Request Rejected"), or with an empty 202. Such a response is evidence of
 * nothing about the document, so the refresh records it as `blocked`, never
 * as ok, unchanged or changed.
 */

export type ResponseSummary = { status: number; body: string; contentType?: string | null };
export type BlockVerdict = { blocked: false } | { blocked: true; reason: string };

/** Title or body signatures of challenge and refusal pages, matched case-insensitively. */
export const BLOCK_SIGNATURES: { pattern: RegExp; label: string }[] = [
  { pattern: /request access/i, label: '"Request Access" page' },
  { pattern: /just a moment/i, label: '"Just a moment" challenge' },
  { pattern: /request rejected/i, label: '"Request Rejected" page' },
  { pattern: /attention required/i, label: '"Attention Required" challenge' },
  { pattern: /checking your browser/i, label: "browser check challenge" },
  { pattern: /enable javascript and cookies to continue/i, label: "JavaScript challenge" },
  { pattern: /access denied/i, label: '"Access Denied" page' },
];

/** A page larger than this is treated as a real document even if it mentions a signature phrase. */
export const BLOCK_PAGE_MAX_BYTES = 40_000;

/** HTTP statuses that mean the server refused this client rather than that the document is missing. */
const REFUSED = new Set([401, 403, 406, 407, 429, 451]);

function titleOf(html: string): string {
  return /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, " ").trim() ?? "";
}

/**
 * Classifies a response. Blocked when: the status says the client was refused
 * (401, 403, 406, 407, 429, 451); the status is 202 with an empty body; or a
 * small text/HTML body carries a challenge signature in its title, or in its
 * body when it has no real content.
 */
export function detectBlock(r: ResponseSummary): BlockVerdict {
  if (REFUSED.has(r.status)) return { blocked: true, reason: `HTTP ${r.status}: the server refused this client` };
  if (r.status === 202 && !r.body.trim()) return { blocked: true, reason: "HTTP 202 with an empty body (challenge)" };
  const type = (r.contentType ?? "").toLowerCase();
  const textual = !type || type.includes("html") || type.startsWith("text/");
  const size = Buffer.byteLength(r.body, "utf8");
  if (!textual || size > BLOCK_PAGE_MAX_BYTES) return { blocked: false };
  const title = titleOf(r.body);
  for (const sig of BLOCK_SIGNATURES) {
    if (sig.pattern.test(title)) return { blocked: true, reason: `${sig.label} (title "${title.slice(0, 80)}", ${size} bytes)` };
  }
  const visible = r.body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (visible.length < 1500) {
    for (const sig of BLOCK_SIGNATURES) if (sig.pattern.test(visible)) return { blocked: true, reason: `${sig.label} in a ${size}-byte body` };
  }
  return { blocked: false };
}
