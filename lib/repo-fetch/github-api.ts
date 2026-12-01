/**
 * The GitHub REST API calls `npm run repo:fetch` and `npm run repo:token` make
 * (M11.4b; docs/REPO_ASSESSMENT.md, "Private repositories"). Command-line only,
 * like the rest of lib/repo-fetch/: the app never imports it.
 *
 * - isPublicRepository: an anonymous GET of the repository. 200 and not
 *   private means public, and the token is not read at all.
 * - checkReadOnlyAccess: before a private clone, proves the token cannot write.
 *   Classic token: every scope GitHub reports (X-OAuth-Scopes) must be a
 *   read-only scope; `repo` (which a classic token needs for any private
 *   repository) grants write access, so in practice a classic token is always
 *   refused for a private repository. Fine-grained token: GitHub reports no
 *   scopes, so the repository's `permissions` are read; a token never has more
 *   access than its user, so push=false (and no admin or maintain) proves it
 *   read-only. If the user could push, the token itself is probed with a write
 *   that cannot succeed: POST /git/refs with an empty body. An authorised token
 *   gets 422 (the body is invalid) and is refused; a read-only token gets 403
 *   (or 404) and passes; any other answer is a refusal.
 *
 * The token is sent only to https://api.github.com, as a Bearer header, and
 * every message that leaves this module is passed through redactToken.
 */
import type { GithubTarget } from "./github";
import { redactToken, tokenKind, type TokenKind } from "./token";

export const GITHUB_API = "https://api.github.com";
export type GithubFetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Classic scopes that grant no write access. Anything else (repo, public_repo, workflow, admin:*, write:*, delete_repo, user, gist, repo:status, …) is refused. */
const READ_ONLY_SCOPE = /^(read:[a-z_:]+|user:email)$/;

const TIMEOUT_MS = 20_000;

async function call(f: GithubFetch, url: string, token: string | null, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ai-governance-lab-repo-fetch" };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await f(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new Error(redactToken(`Could not reach the GitHub API: ${e instanceof Error ? e.message : String(e)}`, token));
  }
}

const repoUrl = (t: GithubTarget) => `${GITHUB_API}/repos/${encodeURIComponent(t.owner)}/${encodeURIComponent(t.repo)}`;

/** True only when an anonymous request sees the repository and it is not private. */
export async function isPublicRepository(target: GithubTarget, f: GithubFetch): Promise<boolean> {
  const r = await call(f, repoUrl(target), null);
  if (r.status === 403 || r.status === 429) throw new Error(`The GitHub API refused an anonymous request (HTTP ${r.status}, probably the rate limit); try again later.`);
  if (r.status !== 200) return false;
  const body = (await r.json().catch(() => ({}))) as { private?: unknown };
  return body.private === false;
}

const parseScopes = (h: string | null) => (h === null ? null : h.split(",").map((x) => x.trim()).filter(Boolean));

function refuseClassic(scopes: string[]): void {
  const write = scopes.filter((x) => !READ_ONLY_SCOPE.test(x));
  if (write.length)
    throw new Error(
      `The stored classic token has write access (scopes: ${write.join(", ")}). Only a read-only token is used. A classic token needs the repo scope, which can write, to read any private repository, so create a fine-grained token with Contents: Read-only (Metadata: Read-only is added automatically) for this repository, then run npm run repo:token -- set.`,
    );
}

export type AccessCheck = { kind: TokenKind; private: boolean; scopes: string[] | null };

/** Throws unless `token` can read `target` and provably cannot write to it. */
export async function checkReadOnlyAccess(target: GithubTarget, token: string, f: GithubFetch): Promise<AccessCheck> {
  const kind = tokenKind(token);
  if (!kind) throw new Error("The stored token is not a GitHub personal access token; run npm run repo:token -- set.");
  const r = await call(f, repoUrl(target), token);
  const scopes = parseScopes(r.headers.get("x-oauth-scopes"));
  if (r.status === 401) throw new Error("GitHub rejected the stored token (HTTP 401: expired or revoked). Store a new one with npm run repo:token -- set.");
  if (kind === "classic") refuseClassic(scopes ?? []);
  if (r.status !== 200)
    throw new Error(`The stored token cannot see ${target.owner}/${target.repo} (HTTP ${r.status}). Check the URL, and that the token's repository access includes it.`);
  const body = (await r.json().catch(() => ({}))) as { private?: unknown; permissions?: Record<string, unknown> };
  const p = body.permissions ?? {};
  if (kind === "fine-grained" && (p.push !== false || p.admin === true || p.maintain === true)) {
    // The user can write; find out whether the token can. The empty body can never create a ref.
    const probe = await call(f, `${repoUrl(target)}/git/refs`, token, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
    if (probe.status === 422 || (probe.status >= 200 && probe.status < 300))
      throw new Error(
        `The stored fine-grained token has write access to ${target.owner}/${target.repo} (GitHub accepted it for a write and only rejected the empty request). Only a read-only token is used: give it Contents: Read-only, then run npm run repo:token -- set.`,
      );
    if (probe.status !== 403 && probe.status !== 404)
      throw new Error(`Refused: could not confirm that the stored token is read-only for ${target.owner}/${target.repo} (the write probe answered HTTP ${probe.status}).`);
  }
  return { kind, private: body.private === true, scopes };
}

/** The token's kind and, for a classic token, the scopes GitHub reports (for `repo:token status` and `set`). */
export async function tokenScopes(token: string, f: GithubFetch): Promise<{ kind: TokenKind; scopes: string[] | null }> {
  const kind = tokenKind(token);
  if (!kind) throw new Error("The stored token is not a GitHub personal access token.");
  const r = await call(f, `${GITHUB_API}/user`, token);
  if (r.status === 401) throw new Error("GitHub rejected the token (HTTP 401: expired, revoked or mistyped).");
  if (r.status !== 200) throw new Error(`The GitHub API answered HTTP ${r.status} when checking the token.`);
  return { kind, scopes: kind === "classic" ? (parseScopes(r.headers.get("x-oauth-scopes")) ?? []) : null };
}

/** Throws if a classic token's scopes include any write scope. */
export function assertClassicReadOnly(scopes: string[]): void {
  refuseClassic(scopes);
}
