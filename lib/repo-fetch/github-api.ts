/**
 * The GitHub REST API calls `npm run repo:fetch` makes (M11.4b;
 * docs/REPO_ASSESSMENT.md, "Private repositories"). Command-line only, like
 * the rest of lib/repo-fetch/: the app never imports it.
 *
 * - isPublicRepository: an anonymous GET of the repository. 200 and not
 *   private means public, and the token is not read at all.
 * - checkReadOnlyAccess: before a private clone, refuses a fine-grained token
 *   that can write the repository's contents. That is all it checks: GitHub
 *   offers no way to list a fine-grained token's other permissions (issues,
 *   pull requests, administration, …), so those are not verified. GitHub
 *   reports no scopes for a fine-grained token, so the repository's
 *   `permissions` are read; a token never has more access than its user, so
 *   push=false (and no admin or maintain) rules out contents writes. If the
 *   user could push, the token itself is probed with a contents write that
 *   cannot succeed: POST /git/refs with an empty body. A token allowed to write
 *   contents gets 422 (the body is invalid) and is refused; one that cannot
 *   gets 403 (or 404) and passes, unless the answer is a rate limit
 *   (retry-after, or x-ratelimit-remaining: 0); any other answer is a refusal.
 *
 * No redirect is ever followed: a 301/302/307/308 (a renamed or transferred
 * repository) is reported as such, so the token never goes to another URL.
 * The token is sent only to https://api.github.com, as a Bearer header, and
 * every message that leaves this module is passed through redactToken.
 */
import type { GithubTarget } from "./github";
import { assertTokenShape, redactToken } from "./token";

export const GITHUB_API = "https://api.github.com";
export type GithubFetch = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 20_000;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

async function call(f: GithubFetch, target: GithubTarget, url: string, token: string | null, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ai-governance-lab-repo-fetch" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let r: Response;
  try {
    r = await f(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new Error(redactToken(`Could not reach the GitHub API: ${e instanceof Error ? e.message : String(e)}`, token));
  }
  if (REDIRECTS.has(r.status))
    throw new Error(`GitHub answered HTTP ${r.status} for ${target.owner}/${target.repo}: the repository was renamed or moved. Fetch it under its new URL (https://github.com/<new-owner>/<new-name>).`);
  return r;
}

const repoUrl = (t: GithubTarget) => `${GITHUB_API}/repos/${encodeURIComponent(t.owner)}/${encodeURIComponent(t.repo)}`;

/** True only when an anonymous request sees the repository and it is not private. */
export async function isPublicRepository(target: GithubTarget, f: GithubFetch): Promise<boolean> {
  const r = await call(f, target, repoUrl(target), null);
  if (r.status === 403 || r.status === 429) throw new Error(`The GitHub API refused an anonymous request (HTTP ${r.status}, probably the rate limit); try again later.`);
  if (r.status !== 200) return false;
  const body = (await r.json().catch(() => ({}))) as { private?: unknown };
  return body.private === false;
}

/** Throws unless the fine-grained `token` can read `target` and cannot write its contents. Other permissions are not checked. */
export async function checkReadOnlyAccess(target: GithubTarget, token: string, f: GithubFetch): Promise<void> {
  assertTokenShape(token);
  const r = await call(f, target, repoUrl(target), token);
  if (r.status === 401) throw new Error("GitHub rejected the stored token (HTTP 401: expired or revoked). Store a new one with npm run repo:token -- set.");
  if (r.status !== 200)
    throw new Error(`The stored token cannot see ${target.owner}/${target.repo} (HTTP ${r.status}). Check the URL, and that the token's repository access includes it.`);
  const body = (await r.json().catch(() => ({}))) as { permissions?: Record<string, unknown> };
  const p = body.permissions ?? {};
  if (p.push !== false || p.admin === true || p.maintain === true) {
    // The user can write; find out whether the token can. The empty body can never create a ref.
    const probe = await call(f, target, `${repoUrl(target)}/git/refs`, token, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
    if (probe.status === 422 || (probe.status >= 200 && probe.status < 300))
      throw new Error(
        `The stored fine-grained token has write access to ${target.owner}/${target.repo} (GitHub accepted it for a write and only rejected the empty request). Only a token without contents write access is used: give it only Contents: Read-only and Metadata: Read-only, then run npm run repo:token -- set.`,
      );
    const rateLimited = probe.headers.get("retry-after") !== null || probe.headers.get("x-ratelimit-remaining") === "0";
    if (rateLimited || (probe.status !== 403 && probe.status !== 404))
      throw new Error(
        `Refused: could not confirm that the stored token cannot write the contents of ${target.owner}/${target.repo} (the write probe answered HTTP ${probe.status}${rateLimited ? ", rate-limited; try again later" : ""}).`,
      );
  }
}
