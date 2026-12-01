/**
 * Fetching a GitHub repository into the local cache (M11.4a public, M11.4b
 * private with a read-only token; `npm run repo:fetch`; docs/REPO_ASSESSMENT.md,
 * "GitHub repositories" and "Private repositories").
 *
 * This is the only code in the project that runs git against a remote, and
 * only the command-line script imports it: no page, route, action or
 * component reaches it (enforced by the no-network import test), so the app
 * server still makes no outbound request. The app scans the cached folder as
 * it scans any local repository.
 *
 * - Only `https://github.com/<owner>/<repo>[.git]` is accepted (parseGithubUrl):
 *   no other host, scheme, credentials, port, query, fragment or path.
 * - git runs through execFile (no shell), the binary from an absolute PATH
 *   entry (resolveGitBinary), with system and global config ignored, no
 *   prompt and no credential helper (a private clone's token arrives only as
 *   an http.extraHeader in the environment: authEnv), hooks and fsmonitor off, symlinks
 *   checked out as plain files, objects checked on receipt and every
 *   transport refused except https (CLONE_HARDENING).
 * - The clone is shallow (`--depth 1`), single-branch, without tags or
 *   submodules, into a new temporary folder inside the cache; a timeout and a
 *   size cap (the folder is measured while git writes) abort it, and the
 *   partial folder is deleted. Only a complete clone replaces the cached copy,
 *   so a re-fetch is a fresh shallow clone of the remote's default branch: the
 *   cache never accumulates local changes or history.
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveGitBinary } from "@/lib/repo-scan/git";
import { redact } from "@/lib/repo-scan/redact";
import { redactToken } from "./token";

export type GithubTarget = {
  owner: string;
  repo: string;
  /** The canonical URL stored on the connection, https://github.com/<owner>/<repo>; never holds credentials. */
  url: string;
  cloneUrl: string;
  /** The cache folder name: <owner>__<repo>, lower-cased (GitHub names are case-insensitive). */
  cacheName: string;
};

export const GITHUB_URL_HELP = "Give a public repository as https://github.com/<owner>/<repo> (optionally ending in .git); other hosts, schemes, credentials and paths are refused.";

// GitHub owner names: letters, digits and single hyphens, not starting with a hyphen, at most 39 characters.
const URL_PATTERN = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/;

export function parseGithubUrl(input: string): GithubTarget {
  if (/[\x00-\x1f\x7f]/.test(input)) throw new Error(GITHUB_URL_HELP);
  const raw = input.trim();
  const m = URL_PATTERN.exec(raw);
  if (!m) throw new Error(GITHUB_URL_HELP);
  const owner = m[1];
  const repo = m[2].endsWith(".git") ? m[2].slice(0, -4) : m[2];
  if (!repo || repo === "." || repo === "..") throw new Error(GITHUB_URL_HELP);
  const url = `https://github.com/${owner}/${repo}`;
  return { owner, repo, url, cloneUrl: `${url}.git`, cacheName: `${owner}__${repo}`.toLowerCase() };
}

/** Configuration passed on every fetch-side git call, ahead of the command. Later -c values win. */
export const CLONE_HARDENING = [
  "-c", "core.hooksPath=/dev/null",
  "-c", "core.fsmonitor=false",
  "-c", "core.symlinks=false",
  "-c", "credential.helper=",
  "-c", "transfer.fsckObjects=true",
  "-c", "protocol.allow=never",
  "-c", "protocol.file.allow=never",
  "-c", "protocol.https.allow=always",
] as const;

/** The clone command. `allowProtocols` is the test seam (a local bare repository); the CLI never passes it. */
export function cloneArgs(url: string, dest: string, allowProtocols: readonly string[] = []): string[] {
  return [...CLONE_HARDENING, ...allowProtocols.flatMap((p) => ["-c", `protocol.${p}.allow=always`]), "clone", "--quiet", "--depth", "1", "--single-branch", "--no-recurse-submodules", "--no-tags", "--", url, dest];
}

/** Where git clones from. Defaults to the target's https URL; tests name a local bare repository and allow `file`. */
export type FetchTransport = { url: string; allowProtocols?: readonly string[] };

export type FetchOptions = {
  /** The workspace's cache: <data>/repo-cache for the study database, <matters>/<slug>/repo-cache for a matter. */
  cacheDir: string;
  /** Abort when the clone folder grows beyond this many bytes (default 200 MB). */
  maxBytes?: number;
  /** Abort the clone after this many milliseconds (default 5 minutes). */
  timeoutMs?: number;
  transport?: FetchTransport;
  /**
   * The read-only token for a private repository (M11.4b), already checked by
   * checkReadOnlyAccess. git receives it only as an Authorization header in
   * GIT_CONFIG_* environment variables (authEnv), never in argv, the URL or a
   * config file, and only for the clone itself.
   */
  token?: string;
};

export type FetchResult = { localPath: string; defaultBranch: string; commitSha: string; authenticated: boolean };

export const DEFAULT_MAX_MB = 200;
const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const SIZE_POLL_MS = 100;

/**
 * The clone's credentials as command-scope git configuration in the
 * environment (GIT_CONFIG_COUNT/KEY/VALUE): an `http.<origin>/.extraHeader`
 * that only requests to the clone URL's origin carry. Environment variables
 * are readable only by the same user (and root), unlike argv; nothing is
 * written to the cached copy's .git/config.
 */
export function authEnv(cloneUrl: string, token: string): Record<string, string> {
  const u = new URL(cloneUrl);
  const origin = u.protocol === "file:" ? "https://github.com" : `${u.protocol}//${u.host}`;
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `http.${origin}/.extraHeader`,
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
  };
}

function fetchEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...extra,
    PATH: (process.env.PATH ?? "/usr/bin:/bin:/usr/local/bin").split(path.delimiter).filter((d) => d && path.isAbsolute(d)).join(path.delimiter),
    HOME: process.env.HOME ?? "",
    LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    GIT_LFS_SKIP_SMUDGE: "1",
  } as unknown as NodeJS.ProcessEnv;
}

function git(args: string[], opts: { timeoutMs: number; onSpawn?: (kill: () => void) => void; env?: Record<string, string> }): Promise<string> {
  return new Promise((resolve, reject) => {
    let bin: string;
    try {
      bin = resolveGitBinary();
    } catch (e) {
      reject(e);
      return;
    }
    const child = execFile(/* turbopackIgnore: true */ bin, args, { cwd: os.tmpdir(), env: fetchEnv(opts.env), timeout: opts.timeoutMs, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stderr: String(stderr ?? "") }));
      else resolve(String(stdout));
    });
    child.stdin?.end();
    opts.onSpawn?.(() => child.kill("SIGKILL"));
  });
}

/** Bytes on disk under `dir`, never following symlinks. Stops counting once over `limit`. */
async function folderBytes(dir: string, limit: number): Promise<number> {
  let total = 0;
  const stack = [dir];
  while (stack.length && total <= limit) {
    const d = stack.pop()!;
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else
        try {
          total += (await fs.lstat(p)).size;
        } catch {
          /* removed while git was writing */
        }
    }
  }
  return total;
}

/** The first line of git's error output without the token, anything token-shaped or anything that looks like a URL credential. */
function gitError(e: unknown, token?: string): string {
  const stderr = (e as { stderr?: string }).stderr ?? "";
  const line = stderr.split("\n").map((l) => l.trim()).find(Boolean) ?? (e instanceof Error ? e.message : String(e));
  return redact(redactToken(line, token)).replace(/\/\/[^/@\s]*@/g, "//").slice(0, 300);
}

/**
 * The real path the cached copy of `target` has once fetched:
 * <real cacheDir>/<owner>__<repo>. Creates the (empty) cache folder if needed,
 * so callers can check the path before anything is cloned.
 */
export async function cachedCopyPath(target: GithubTarget, cacheDir: string): Promise<string> {
  await fs.mkdir(cacheDir, { recursive: true });
  const real = await fs.realpath(cacheDir);
  const finalPath = path.join(real, target.cacheName);
  if (path.relative(real, finalPath) !== target.cacheName) throw new Error("Invalid cache path.");
  return finalPath;
}

/**
 * Clones `target` into <cacheDir>/<owner>__<repo>, replacing the previous copy
 * only once the new clone is complete, and reports its default branch and
 * commit. Throws (leaving any previous copy untouched) on a refused URL,
 * a git failure, the timeout or the size cap.
 */
export async function fetchGithubRepository(target: GithubTarget, opts: FetchOptions): Promise<FetchResult> {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_MB * 1024 * 1024;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const transport = opts.transport ?? { url: target.cloneUrl };
  const finalPath = await cachedCopyPath(target, opts.cacheDir);
  const cacheDir = path.dirname(finalPath);
  const work = await fs.mkdtemp(path.join(cacheDir, `.fetch-${target.cacheName}-`));
  const clone = path.join(work, "repo");
  try {
    let overCap = false;
    const proc: { kill: (() => void) | null } = { kill: null };
    let polling = true;
    const poll = (async () => {
      while (polling) {
        await new Promise((r) => setTimeout(r, SIZE_POLL_MS));
        if (polling && (await folderBytes(work, maxBytes)) > maxBytes) {
          overCap = true;
          proc.kill?.();
          return;
        }
      }
    })();
    try {
      // With a token: no redirects, so the header never follows the clone to another URL.
      const args = cloneArgs(transport.url, clone, transport.allowProtocols);
      if (opts.token) args.unshift("-c", "http.followRedirects=false");
      await git(args, { timeoutMs, onSpawn: (k) => (proc.kill = k), env: opts.token ? authEnv(transport.url, opts.token) : undefined });
    } catch (e) {
      if (overCap) throw new Error(`The repository is over the size limit of ${Math.round(maxBytes / 1024 / 1024) || "<1"} MB; the partial copy was deleted (raise it with --max-mb).`);
      if ((e as { killed?: boolean }).killed) throw new Error(`git clone timed out after ${Math.round(timeoutMs / 1000)} s; the partial copy was deleted.`);
      throw new Error(`git clone failed: ${gitError(e, opts.token)}`);
    } finally {
      polling = false;
      await poll;
    }
    if (overCap || (await folderBytes(work, maxBytes)) > maxBytes) throw new Error(`The repository is over the size limit of ${Math.round(maxBytes / 1024 / 1024) || "<1"} MB; the partial copy was deleted (raise it with --max-mb).`);
    const local = ["-C", clone, ...CLONE_HARDENING];
    const commitSha = (await git([...local, "rev-parse", "--verify", "--quiet", "HEAD"], { timeoutMs: 10_000 })).trim();
    const branch = (await git([...local, "rev-parse", "--abbrev-ref", "HEAD"], { timeoutMs: 10_000 })).trim();
    // The cache records where it came from, never the transport a test used.
    await git([...local, "remote", "set-url", "origin", target.cloneUrl], { timeoutMs: 10_000 });
    await git([...local, "config", "core.symlinks", "false"], { timeoutMs: 10_000 });
    if (!/^[0-9a-f]{40}$/.test(commitSha)) throw new Error("The cloned repository has no commit.");
    // Swap: the previous copy is moved aside, the new one put in place, then the old one deleted.
    const old = path.join(work, "previous");
    const hadPrevious = await fs.rename(finalPath, old).then(
      () => true,
      (e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return false;
        throw e;
      },
    );
    try {
      await fs.rename(clone, finalPath);
    } catch (e) {
      if (hadPrevious) await fs.rename(old, finalPath).catch(() => {});
      throw e;
    }
    return { localPath: await fs.realpath(finalPath), defaultBranch: branch === "HEAD" ? "" : branch, commitSha, authenticated: Boolean(opts.token) };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
