/**
 * The stored form of the demo password: `scrypt:<N>:<r>:<p>:<salt>:<hash>`,
 * salt and hash in base64url. No character in it needs quoting in a shell or
 * in Railway's variable editor.
 */
export const HASH_PREFIX = "scrypt";

export type ParsedHash = { N: number; r: number; p: number; salt: Buffer; hash: Buffer };

const B64URL = /^[A-Za-z0-9_-]+$/;

export function parsePasswordHash(encoded: string): ParsedHash | null {
  const parts = encoded.split(":");
  if (parts.length !== 6 || parts[0] !== HASH_PREFIX) return null;
  const [N, r, p] = parts.slice(1, 4).map((x) => (/^\d+$/.test(x) ? Number(x) : NaN));
  if (![N, r, p].every((x) => Number.isSafeInteger(x) && x > 0)) return null;
  // N must be a power of two above 1 (scrypt's own rule).
  if (N < 2 || (N & (N - 1)) !== 0) return null;
  if (!B64URL.test(parts[4]) || !B64URL.test(parts[5])) return null;
  const salt = Buffer.from(parts[4], "base64url");
  const hash = Buffer.from(parts[5], "base64url");
  if (salt.length < 16 || hash.length < 32) return null;
  return { N, r, p, salt, hash };
}

export function isPasswordHash(encoded: string): boolean {
  return parsePasswordHash(encoded) !== null;
}
