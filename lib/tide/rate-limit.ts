/**
 * In-memory request limits for TIDE's key-authenticated endpoints (the intake
 * and the checker download). The key is checked first — a format check, one
 * row and one SHA-256, cheap — and the request is then counted in one of two
 * separate budgets:
 *
 *  - an authenticated request, against its repository's own limit and an
 *    overall limit for authenticated requests;
 *  - a failed authentication, against a limit per client address and an
 *    overall limit for failures.
 *
 * So a flood of bad keys is cut off (429) without ever using up a valid key's
 * budget: the repository's own Action keeps getting through. The hosted demo
 * runs as one instance, so process memory is the whole picture; a restart
 * clears it.
 */
import type { RateLimitDecision } from "@/lib/hosted/rate-limit";

export type TideRateLimitOptions = { perKey?: number; global?: number; failuresPerClient?: number; failuresGlobal?: number; windowMs?: number };

/** Defaults: a busy pull request pushes a few times an hour, and each run makes two requests (download and intake). */
export const TIDE_RATE_LIMITS = { perKey: 60, global: 300, failuresPerClient: 20, failuresGlobal: 200, windowMs: 10 * 60 * 1000 } as const;

export class TideRateLimiter {
  private readonly opts: Required<TideRateLimitOptions>;
  private authenticated: number[] = [];
  private readonly byKey = new Map<number, number[]>();
  private failures: number[] = [];
  private readonly failuresByClient = new Map<string, number[]>();

  constructor(opts: TideRateLimitOptions = {}) {
    this.opts = { ...TIDE_RATE_LIMITS, ...opts };
  }

  private recent(times: number[], now: number): number[] {
    return times.filter((t) => now - t < this.opts.windowMs);
  }

  private retryAfter(blocking: number[][], now: number): RateLimitDecision {
    if (!blocking.length) return { allowed: true, retryAfterS: 0 };
    const until = Math.max(...blocking.map((times) => times[0] + this.opts.windowMs));
    return { allowed: false, retryAfterS: Math.max(1, Math.ceil((until - now) / 1000)) };
  }

  /** Counts one authenticated request for a repository; refused when its own or the overall authenticated limit is reached. */
  takeKey(repoId: number, now: number = Date.now()): RateLimitDecision {
    this.authenticated = this.recent(this.authenticated, now);
    const mine = this.recent(this.byKey.get(repoId) ?? [], now);
    this.byKey.set(repoId, mine);
    const blocking = [mine.length >= this.opts.perKey ? mine : null, this.authenticated.length >= this.opts.global ? this.authenticated : null].filter((x): x is number[] => x !== null);
    const decision = this.retryAfter(blocking, now);
    if (decision.allowed) {
      mine.push(now);
      this.authenticated.push(now);
    }
    return decision;
  }

  /**
   * Records one failed authentication from a client address. Allowed (answer
   * 401) while the client's and the overall failure budgets last; refused
   * (answer 429) after that. Only failures count here.
   */
  failAuth(client: string, now: number = Date.now()): RateLimitDecision {
    this.failures = this.recent(this.failures, now);
    const mine = this.recent(this.failuresByClient.get(client) ?? [], now);
    const blocking = [mine.length >= this.opts.failuresPerClient ? mine : null, this.failures.length >= this.opts.failuresGlobal ? this.failures : null].filter((x): x is number[] => x !== null);
    const decision = this.retryAfter(blocking, now);
    if (decision.allowed) {
      mine.push(now);
      this.failures.push(now);
    }
    if (mine.length) this.failuresByClient.set(client, mine);
    else this.failuresByClient.delete(client);
    return decision;
  }
}

/** The client's address as Railway's edge reports it (X-Real-IP, else the first X-Forwarded-For entry), as the login route reads it. */
export function clientAddress(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** One limiter per server process, shared by both route handlers (module instances are not guaranteed to be shared between routes). */
export function tideRateLimiter(): TideRateLimiter {
  const g = globalThis as unknown as { __aiglTideLimiter?: TideRateLimiter };
  g.__aiglTideLimiter ??= new TideRateLimiter();
  return g.__aiglTideLimiter;
}
