/**
 * Hashing and checking the shared demo password with scrypt (node:crypto).
 * The server only ever holds the hash (AIGL_DEMO_PASSWORD_HASH); the check
 * compares derived keys in constant time.
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { HASH_PREFIX, parsePasswordHash } from "./password-format";

const KEY_LENGTH = 64;
/** scrypt cost N for new hashes (2^15): about 32 MB of memory and tens of milliseconds per check. */
export const DEFAULT_COST = 32768;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;

function derive(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password.normalize("NFKC"), salt, keylen, { ...opts, maxmem: 256 * opts.N! * opts.r! }, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashPassword(password: string, opts: { cost?: number } = {}): Promise<string> {
  if (!password) throw new Error("The password must not be empty.");
  const N = opts.cost ?? DEFAULT_COST;
  const salt = randomBytes(16);
  const key = await derive(password, salt, KEY_LENGTH, { N, r: BLOCK_SIZE, p: PARALLELISM });
  return [HASH_PREFIX, N, BLOCK_SIZE, PARALLELISM, salt.toString("base64url"), key.toString("base64url")].join(":");
}

/** True only for the password the hash was made from. A malformed hash is a mismatch, not an error. */
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parsed = parsePasswordHash(encoded);
  if (!parsed || typeof password !== "string") return false;
  // Refuse absurd costs from a tampered variable rather than exhausting memory.
  if (parsed.N > 2 ** 20 || parsed.r > 32 || parsed.p > 16) return false;
  try {
    const key = await derive(password, parsed.salt, parsed.hash.length, { N: parsed.N, r: parsed.r, p: parsed.p });
    return key.length === parsed.hash.length && timingSafeEqual(key, parsed.hash);
  } catch {
    return false;
  }
}
