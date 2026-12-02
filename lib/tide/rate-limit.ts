/**
 * In-memory request limits for TIDE's key-authenticated endpoints (the intake
 * and the checker download): a sliding window per repository key and one over
 * every request, authenticated or not, so a flood of bad keys is cut off too.
 * The hosted demo runs as one instance, so process memory is the whole
 * picture; a restart clears it.
 */
import type { RateLimitDecision } from "@/lib/hosted/rate-limit";

export type TideRateLimitOptions = { perKey?: number; global?: number; windowMs?: number };

/** Defaults: a busy pull request pushes a few times an hour, and each run makes two requests (download and intake). */
export const TIDE_RATE_LIMITS = { perKey: 60, global: 300, windowMs: 10 * 60 * 1000 } as const;

export class TideRateLimiter {
  private readonly perKey: number;
  private readonly global: number;
  private readonly windowMs: number;
  private all: number[] = [];
  private readonly byKey = new Map<number, number[]>();

  constructor(opts: TideRateLimitOptions = {}) {
    this.perKey = opts.perKey ?? TIDE_RATE_LIMITS.perKey;
    this.global = opts.global ?? TIDE_RATE_LIMITS.global;
    this.windowMs = opts.windowMs ?? TIDE_RATE_LIMITS.windowMs;
  }

  private take(times: number[], limit: number, now: number): { kept: number[]; decision: RateLimitDecision } {
    const kept = times.filter((t) => now - t < this.windowMs);
    if (kept.length >= limit) return { kept, decision: { allowed: false, retryAfterS: Math.max(1, Math.ceil((kept[0] + this.windowMs - now) / 1000)) } };
    kept.push(now);
    return { kept, decision: { allowed: true, retryAfterS: 0 } };
  }

  /** Counts one request against the overall limit (call before authenticating). */
  takeGlobal(now: number = Date.now()): RateLimitDecision {
    const { kept, decision } = this.take(this.all, this.global, now);
    this.all = kept;
    return decision;
  }

  /** Counts one request against a repository's own limit (call once its key is authenticated). */
  takeKey(repoId: number, now: number = Date.now()): RateLimitDecision {
    const { kept, decision } = this.take(this.byKey.get(repoId) ?? [], this.perKey, now);
    this.byKey.set(repoId, kept);
    return decision;
  }
}

/** One limiter per server process, shared by both route handlers (module instances are not guaranteed to be shared between routes). */
export function tideRateLimiter(): TideRateLimiter {
  const g = globalThis as unknown as { __aiglTideLimiter?: TideRateLimiter };
  g.__aiglTideLimiter ??= new TideRateLimiter();
  return g.__aiglTideLimiter;
}
