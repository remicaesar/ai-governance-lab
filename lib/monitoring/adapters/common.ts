/**
 * Shared request handling for the discovery adapters: every response passes
 * the same block-page detection as the source refresh, so a challenge page is
 * reported as a problem and never read as "no new documents".
 */
import { detectBlock } from "@/lib/sources/blockpage";
import type { Http } from "@/lib/sources/http-types";
import { normaliseText, sha256 } from "@/lib/sources/normalise";
import type { AdapterRequest } from "../types";

export type Fetched = { ok: true; text: string; hash: string; request: AdapterRequest } | { ok: false; status: number | null; problem: string; request: AdapterRequest };

/** GET a URL and return its body as text (decoded with `encoding`), or the reason it is unusable. A 404 is reported as `status: 404`. */
export async function fetchChecked(http: Http, url: string, opts: { headers?: Record<string, string>; encoding?: string } = {}): Promise<Fetched> {
  let res;
  try {
    res = await http(url, opts.headers);
  } catch (e) {
    const problem = `request failed: ${(e as Error).message || String(e)}`;
    return { ok: false, status: null, problem, request: { url, status: null, bytes: null, problem } };
  }
  const text = new TextDecoder(opts.encoding ?? "utf-8").decode(res.body);
  const block = detectBlock({ status: res.status, body: text, contentType: res.contentType });
  const problem = block.blocked ? `blocked: ${block.reason}` : res.status < 200 || res.status >= 300 ? `HTTP ${res.status}` : res.status === 202 ? "HTTP 202 (content not served)" : !res.body.length ? "empty response" : null;
  const request: AdapterRequest = { url, status: res.status, bytes: res.body.length, problem };
  if (problem) return { ok: false, status: res.status, problem, request };
  return { ok: true, text, hash: sha256(text), request };
}

/** Parses JSON, naming the URL when it fails. */
export function parseJsonOf(text: string, url: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`invalid JSON from ${url}: ${(e as Error).message}`);
  }
}

/** Single-line, trimmed text. */
export const oneLine = (v: unknown) => normaliseText(String(v ?? "")).replace(/\s*\n\s*/g, " ");

/** Verbatim "field: value" lines of the fields that are present (the evidence excerpt). */
export function evidenceOf(fields: [string, unknown][]): string {
  return fields
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.map(oneLine).join("; ") : oneLine(v)}`)
    .join("\n")
    .slice(0, 2000);
}

/** Terms that make a document relevant to AI governance (English sources). */
export const AI_TERMS_EN = /\bartificial intelligence\b|\bA\.?I\b|\bmachine[- ]learning\b|\bautomated decision|\balgorithm(?:ic|s)?\b|\blarge language models?\b|\bfoundation models?\b|\bfrontier (?:AI|models?)\b/i;

/** True when `v` is a real calendar date written YYYY-MM-DD (rejects 2026-13-45, 2026-02-30). */
export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** ISO date of `days` before `isoDate`. */
export function daysBefore(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
