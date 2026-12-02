/**
 * A tracked repository's intake key (TIDE 2, docs/TIDE.md).
 *
 * `tide_<repository id>_<43 base64url characters>`: 32 random bytes from the
 * operating system's CSPRNG, prefixed with the repository's id so the intake
 * can find the one row to compare against. The key is shown to the owner once
 * (at connect and at rotation) and never stored: TIDE keeps only its SHA-256
 * (`sha256:<hex>`), compared in constant time. A key carries 256 bits of
 * entropy, so a fast hash is enough; there is nothing to brute-force.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const REPOSITORY_KEY_RE = /^tide_([1-9][0-9]{0,9})_([A-Za-z0-9_-]{43})$/;

export function generateRepositoryKey(repoId: number): string {
  if (!Number.isInteger(repoId) || repoId < 1) throw new Error("A repository key needs the repository's id.");
  return `tide_${repoId}_${randomBytes(32).toString("base64url")}`;
}

export function hashRepositoryKey(key: string): string {
  return `sha256:${createHash("sha256").update(key, "utf8").digest("hex")}`;
}

/** The repository id a well-formed key names; null for anything else. */
export function parseRepositoryKey(key: string): { repoId: number } | null {
  const m = REPOSITORY_KEY_RE.exec(key);
  return m ? { repoId: Number(m[1]) } : null;
}

/** Whether `key` hashes to `storedHash`, compared in constant time. An empty stored hash (no key issued, or revoked) never matches. */
export function verifyRepositoryKey(key: string, storedHash: string): boolean {
  if (!storedHash) return false;
  const a = Buffer.from(hashRepositoryKey(key), "utf8");
  const b = Buffer.from(storedHash, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The token of an `Authorization: Bearer <token>` header; null when the header is missing or another scheme. */
export function bearerToken(header: string | null | undefined): string | null {
  const m = /^Bearer[ ]+(\S+)[ ]*$/i.exec(header ?? "");
  return m ? m[1] : null;
}
