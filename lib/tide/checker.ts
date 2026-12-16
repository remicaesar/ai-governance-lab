/**
 * The checker the GitHub Action runs (TIDE 2, docs/TIDE.md, "How the Action
 * gets the checker").
 *
 * TIDE serves it: `npm run tide:checker` (run by `npm run build`) bundles
 * scripts/tide-check.ts — the same scanner, significance rules and intake
 * schema as this app — into one self-contained file,
 * build/tide/aigl-tide-check.mjs, and GET /api/tide/checker hands it to a
 * request carrying a valid repository key. The generated workflow pins the
 * file's SHA-256, so the Action runs only the exact checker the owner copied
 * the workflow for. Builds are archived in TIDE's SQLite database at startup
 * and served by hash, so later deployments do not invalidate existing pins.
 *
 * This is an incoming request: serving the file makes no outbound request.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import { tideCheckerBuilds } from "@/lib/db/schema";
import { authenticate, UNAUTHORIZED } from "./intake";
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

/** Record the current build without replacing or deleting any earlier build. */
export function recordCheckerBuild(db: DB, file: string = checkerPath()): Checker | null {
  const checker = readChecker(file);
  if (!checker) return null;
  const stored = db.select({ sha256: tideCheckerBuilds.sha256 })
    .from(tideCheckerBuilds).where(eq(tideCheckerBuilds.sha256, checker.sha256)).get();
  if (!stored) db.insert(tideCheckerBuilds).values(checker).onConflictDoNothing().run();
  return checker;
}

/** Read the exact archived bytes; never substitute the current build. */
export function storedCheckerBuild(db: DB, sha256: string): Checker | null {
  return db.select({ bytes: tideCheckerBuilds.bytes, sha256: tideCheckerBuilds.sha256 })
    .from(tideCheckerBuilds).where(eq(tideCheckerBuilds.sha256, sha256)).get() ?? null;
}

export type CheckerResponse = { status: number; headers: Record<string, string>; bytes?: Buffer; error?: string };

const json = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

/** GET /api/tide/checker: the same key check and limits as the intake, then the file. */
export async function handleCheckerDownload(db: DB, authorization: string | null, client: string, limiter: TideRateLimiter, opts: { file?: string; now?: number; sha?: string | null } = {}): Promise<CheckerResponse> {
  const now = opts.now ?? Date.now();
  const repo = authenticate(db, authorization);
  if (!repo) {
    const failed = limiter.failAuth(client, now);
    if (!failed.allowed) return { status: 429, headers: { ...json, "Retry-After": String(failed.retryAfterS) }, error: "Too many requests; try again later." };
    return { status: 401, headers: { ...json, "WWW-Authenticate": "Bearer" }, error: UNAUTHORIZED };
  }
  const mine = limiter.takeKey(repo.id, now);
  if (!mine.allowed) return { status: 429, headers: { ...json, "Retry-After": String(mine.retryAfterS) }, error: "Too many requests; try again later." };
  if (opts.sha != null && !z.string().regex(/^[0-9a-f]{64}$/).safeParse(opts.sha).success) {
    return { status: 400, headers: json, error: "The sha query parameter must be 64 lowercase hexadecimal characters." };
  }
  // Also record lazily for callers outside the Next.js startup hook.
  const current = recordCheckerBuild(db, opts.file);
  const checker = opts.sha == null || opts.sha === current?.sha256 ? current : storedCheckerBuild(db, opts.sha);
  if (opts.sha != null && !checker) return { status: 404, headers: json, error: "This checker hash is not available on this server. Copy the current workflow from the TIDE dashboard (/tide)." };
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
