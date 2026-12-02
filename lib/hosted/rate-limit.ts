/**
 * In-memory limit on failed demo logins: per client address, and across all
 * clients so that rotating addresses does not buy unlimited guesses. The
 * hosted demo runs as one instance, so process memory is the whole picture; a
 * restart clears it.
 */
export type RateLimitOptions = { perClient?: number; global?: number; windowMs?: number };
export type RateLimitDecision = { allowed: boolean; retryAfterS: number };

export class LoginRateLimiter {
  private readonly perClient: number;
  private readonly global: number;
  private readonly windowMs: number;
  private readonly failures = new Map<string, number[]>();
  private allFailures: number[] = [];

  constructor(opts: RateLimitOptions = {}) {
    this.perClient = opts.perClient ?? 5;
    this.global = opts.global ?? 50;
    this.windowMs = opts.windowMs ?? 15 * 60 * 1000;
  }

  private recent(times: number[], now: number): number[] {
    return times.filter((t) => now - t < this.windowMs);
  }

  check(client: string, now: number = Date.now()): RateLimitDecision {
    this.allFailures = this.recent(this.allFailures, now);
    const mine = this.recent(this.failures.get(client) ?? [], now);
    if (mine.length) this.failures.set(client, mine);
    else this.failures.delete(client);
    const blockedBy = [mine.length >= this.perClient ? mine : null, this.allFailures.length >= this.global ? this.allFailures : null].filter((x): x is number[] => x !== null);
    if (!blockedBy.length) return { allowed: true, retryAfterS: 0 };
    const until = Math.max(...blockedBy.map((times) => times[0] + this.windowMs));
    return { allowed: false, retryAfterS: Math.max(1, Math.ceil((until - now) / 1000)) };
  }

  fail(client: string, now: number = Date.now()): void {
    const mine = this.failures.get(client) ?? [];
    mine.push(now);
    this.failures.set(client, mine);
    this.allFailures.push(now);
  }

  succeed(client: string): void {
    this.failures.delete(client);
  }
}
