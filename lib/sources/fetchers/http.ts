/**
 * The only network client in the project, used by the sources:refresh CLI.
 * GET requests with a generic user agent; nothing about the user is sent.
 * Tests pass a stand-in `Http` that serves recorded fixtures, so no test
 * touches the network.
 */

export type HttpResponse = { status: number; url: string; contentType: string | null; body: Buffer; /** Seconds from a Retry-After header, when present. */ retryAfter?: number | null };
export type Http = (url: string, headers?: Record<string, string>) => Promise<HttpResponse>;

export const USER_AGENT = "ai-governance-lab source check (local)";
export const TIMEOUT_MS = 45_000;
export const MAX_BYTES = 30_000_000;

/**
 * Wraps a client so requests to the same host are spaced out, and an HTTP 429
 * is retried once after the server's Retry-After (capped), so a run is polite
 * to official sites and is not rate-limited into "blocked".
 */
export function politeHttp(inner: Http, opts: { spacingMs?: number; maxRetryAfterMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Http {
  const spacing = opts.spacingMs ?? 2000;
  const maxWait = opts.maxRetryAfterMs ?? 30_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const last = new Map<string, number>();
  const wait = async (url: string) => {
    const host = new URL(url).host;
    const gap = (last.get(host) ?? 0) + spacing - Date.now();
    if (gap > 0) await sleep(gap);
    last.set(host, Date.now());
  };
  return async (url, headers) => {
    await wait(url);
    const res = await inner(url, headers);
    if (res.status !== 429) return res;
    const after = typeof res.retryAfter === "number" && res.retryAfter >= 0 ? res.retryAfter * 1000 : 10_000;
    await sleep(Math.min(maxWait, after));
    await wait(url);
    return inner(url, headers);
  };
}

export const defaultHttp: Http = async (url, headers = {}) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: "GET", redirect: "follow", signal: ctl.signal, headers: { "User-Agent": USER_AGENT, ...headers } });
    const declared = Number(r.headers.get("content-length") ?? 0);
    if (declared > MAX_BYTES) throw new Error(`response of ${declared} bytes exceeds the ${MAX_BYTES}-byte limit`);
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > MAX_BYTES) throw new Error(`response of ${body.length} bytes exceeds the ${MAX_BYTES}-byte limit`);
    const ra = Number(r.headers.get("retry-after") ?? NaN);
    return { status: r.status, url: r.url || url, contentType: r.headers.get("content-type"), body, retryAfter: Number.isFinite(ra) ? ra : null };
  } finally {
    clearTimeout(timer);
  }
};
