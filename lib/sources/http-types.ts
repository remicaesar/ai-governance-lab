/**
 * The shape of the HTTP client the source refresh and the discovery adapters
 * are given. Types only: the one real client (defaultHttp) lives in
 * lib/sources/fetchers/http.ts and is used only by the CLI scripts, so code
 * the Next.js server imports may depend on these types without reaching it.
 */
export type HttpResponse = { status: number; url: string; contentType: string | null; body: Buffer; /** Seconds from a Retry-After header, when present. */ retryAfter?: number | null };
export type Http = (url: string, headers?: Record<string, string>) => Promise<HttpResponse>;
