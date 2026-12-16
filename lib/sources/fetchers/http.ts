/**
 * The only network client in the project, used by the sources:refresh CLI.
 * GET requests with a generic user agent; nothing about the user is sent.
 * Tests use recorded fixtures or loopback TLS servers; no tests
 * contact official sites.
 */

import https from "node:https";
import tls from "node:tls";
import { KVKK_INTERMEDIATE } from "./kvkk-ca";
import type { Http, HttpResponse } from "../http-types";
export type { Http, HttpResponse } from "../http-types";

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

// Never install this CA globally: even redirect hops must select trust anew.
const kvkkAgent = new https.Agent({
  ca: [...(tls.getCACertificates?.("default") ?? tls.rootCertificates), KVKK_INTERMEDIATE],
  rejectUnauthorized: true,
});

function isKvkk(url: string): boolean {
  const u = new URL(url);
  return u.protocol === "https:" && (u.hostname === "kvkk.gov.tr" || u.hostname === "www.kvkk.gov.tr");
}

function kvkkGet(url: string, headers: Record<string, string>, signal: AbortSignal): Promise<HttpResponse & { location?: string }> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { agent: kvkkAgent, headers, signal }, (res) => {
      const declared = Number(res.headers["content-length"] ?? 0);
      if (declared > MAX_BYTES) {
        res.destroy(new Error(`response of ${declared} bytes exceeds the ${MAX_BYTES}-byte limit`));
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) res.destroy(new Error(`response exceeds the ${MAX_BYTES}-byte limit`));
        else chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => {
        const ra = Number(res.headers["retry-after"] ?? NaN);
        resolve({ status: res.statusCode ?? 0, url, contentType: res.headers["content-type"] ?? null, body: Buffer.concat(chunks), retryAfter: Number.isFinite(ra) ? ra : null, location: res.headers.location });
      });
    });
    req.on("error", reject);
  });
}

export const defaultHttp: Http = async (url, headers = {}) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const requestHeaders = { "User-Agent": USER_AGENT, ...headers };
    let current = url;
    for (let hop = 0; hop <= 20; hop++) {
      let response: HttpResponse;
      let location: string | null | undefined;
      if (isKvkk(current)) {
        const r = await kvkkGet(current, requestHeaders, ctl.signal);
        response = r;
        location = r.location;
      } else {
        const r = await fetch(current, { method: "GET", redirect: "manual", signal: ctl.signal, headers: requestHeaders });
        location = r.headers.get("location");
        const declared = Number(r.headers.get("content-length") ?? 0);
        if (declared > MAX_BYTES) {
          await r.body?.cancel();
          throw new Error(`response of ${declared} bytes exceeds the ${MAX_BYTES}-byte limit`);
        }
        const body = Buffer.from(await r.arrayBuffer());
        if (body.length > MAX_BYTES) throw new Error(`response of ${body.length} bytes exceeds the ${MAX_BYTES}-byte limit`);
        const ra = Number(r.headers.get("retry-after") ?? NaN);
        response = { status: r.status, url: r.url || current, contentType: r.headers.get("content-type"), body, retryAfter: Number.isFinite(ra) ? ra : null };
      }
      if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response;
      current = new URL(location, current).href;
    }
    throw new Error("too many redirects");
  } finally {
    clearTimeout(timer);
  }
};
