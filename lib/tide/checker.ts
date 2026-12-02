/**
 * The checker the GitHub Action runs (TIDE 2, docs/TIDE.md, "How the Action
 * gets the checker").
 *
 * The lab's repository is private, so a tracked repository's Action cannot
 * check it out or download a release without a second secret. Instead TIDE
 * serves it: `npm run tide:checker` (run by `npm run build`) bundles
 * scripts/tide-check.ts — the same scanner, significance rules and intake
 * schema as this app — into one self-contained file,
 * build/tide/aigl-tide-check.mjs, and GET /api/tide/checker hands it to a
 * request carrying a valid repository key. The generated workflow pins the
 * file's SHA-256, so the Action runs only the exact checker the owner copied
 * the workflow for; when the checker changes, the Action stops with a message
 * to copy the workflow again.
 *
 * This is an incoming request: serving the file makes no outbound request.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import type { DB } from "@/lib/db/open";
import { authenticateRepositoryKey } from "@/lib/services/tide";
import { UNAUTHORIZED } from "./intake";
import { bearerToken } from "./key";
import { CHECKER_FILE_NAME, checkerPath } from "./checker-path";
import type { TideRateLimiter } from "./rate-limit";

export { CHECKER_FILE_NAME, checkerPath };

export type Checker = { bytes: Buffer; sha256: string };

let cache: { file: string; mtimeMs: number; size: number; checker: Checker } | null = null;

/** The built checker and its SHA-256; null when it has not been built. */
export function readChecker(file: string = checkerPath()): Checker | null {
  let st: fs.Stats;
  try {
    st = fs.statSync(file);
  } catch {
    return null;
  }
  if (!st.isFile()) return null;
  if (cache && cache.file === file && cache.mtimeMs === st.mtimeMs && cache.size === st.size) return cache.checker;
  const bytes = fs.readFileSync(file);
  const checker = { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
  cache = { file, mtimeMs: st.mtimeMs, size: st.size, checker };
  return checker;
}

export type CheckerResponse = { status: number; headers: Record<string, string>; bytes?: Buffer; error?: string };

const json = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

/** GET /api/tide/checker: the same limits and key check as the intake, then the file. */
export async function handleCheckerDownload(db: DB, authorization: string | null, limiter: TideRateLimiter, opts: { file?: string; now?: number } = {}): Promise<CheckerResponse> {
  const now = opts.now ?? Date.now();
  const overall = limiter.takeGlobal(now);
  if (!overall.allowed) return { status: 429, headers: { ...json, "Retry-After": String(overall.retryAfterS) }, error: "Too many requests; try again later." };
  const token = bearerToken(authorization);
  const repo = token ? authenticateRepositoryKey(db, token) : null;
  if (!repo) return { status: 401, headers: { ...json, "WWW-Authenticate": "Bearer" }, error: UNAUTHORIZED };
  const mine = limiter.takeKey(repo.id, now);
  if (!mine.allowed) return { status: 429, headers: { ...json, "Retry-After": String(mine.retryAfterS) }, error: "Too many requests; try again later." };
  const checker = readChecker(opts.file);
  if (!checker) return { status: 503, headers: json, error: "The checker is not built on this server (npm run tide:checker)." };
  return {
    status: 200,
    bytes: checker.bytes,
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Content-Disposition": `attachment; filename="${CHECKER_FILE_NAME}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Checker-SHA256": checker.sha256,
    },
  };
}
