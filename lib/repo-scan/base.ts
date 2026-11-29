/**
 * Checks out a base commit of a local repository into a temporary, detached
 * git worktree so the scanner can read it, then removes the worktree (used by
 * `npm run repo:check --base`, M11.6a; docs/REPO_ASSESSMENT.md).
 *
 * The same hardening as the scanner's git (./git.ts) applies to every call:
 * execFile with no shell, the git binary from an absolute PATH entry,
 * fsmonitor and hooks overridden on the command line, no system or global
 * config, no prompts, no network protocol, a timeout. The argument lists are
 * fixed templates (BASE_GIT_COMMANDS); the only values filled in are a
 * revision that must match REV_PATTERN (and is passed after
 * --end-of-options), the full commit SHA git resolved it to, and a directory
 * this module created.
 *
 * A checkout writes files through the repository's filter drivers (smudge),
 * which would run programs the repository's configuration names, so the base
 * is never checked out when `git config --list` shows any filter driver: the
 * check fails instead and says why.
 *
 * `git worktree add` records the worktree under the repository's
 * .git/worktrees/; `git worktree remove --force` deletes that record and the
 * directory afterwards, whatever happened in between. Nothing else in the
 * repository is changed (its HEAD, index and working tree are untouched).
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execGit, riskyConfigKeys, GIT_COMMANDS } from "./git";

/** A branch, tag, SHA or simple revision expression; never an option. */
export const REV_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/~^-]{0,199}$/;
const SHA_PATTERN = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** Checking out a large base can take longer than one quick read-only query. */
const CHECKOUT_TIMEOUT_MS = 120_000;

export const BASE_GIT_COMMANDS = {
  resolve: (rev: string) => ["rev-parse", "--verify", "--quiet", "--end-of-options", `${rev}^{commit}`],
  add: (dir: string, sha: string) => ["worktree", "add", "--detach", "--quiet", dir, sha],
  remove: (dir: string) => ["worktree", "remove", "--force", dir],
} as const;

export class BaseCheckoutError extends Error {}

/** Resolves `rev` in the repository at `root` to a full commit SHA, or throws BaseCheckoutError. */
export async function resolveBaseCommit(root: string, rev: string, signal?: AbortSignal): Promise<string> {
  if (!REV_PATTERN.test(rev)) throw new BaseCheckoutError(`--base must be a commit SHA, branch or tag name (letters, digits and . _ / ~ ^ -, not starting with -).`);
  const sha = await execGit(root, BASE_GIT_COMMANDS.resolve(rev), signal).then(
    (s) => s.trim(),
    () => "",
  );
  if (!SHA_PATTERN.test(sha)) throw new BaseCheckoutError(`The base revision was not found as a commit in the repository (fetch it first, e.g. actions/checkout with fetch-depth: 0).`);
  return sha;
}

/**
 * Runs `fn` on a temporary detached worktree of `sha` and removes the
 * worktree afterwards. Returns fn's result and any cleanup warning.
 */
export async function withBaseCheckout<T>(root: string, sha: string, fn: (dir: string) => Promise<T>, signal?: AbortSignal): Promise<{ result: T; warnings: string[] }> {
  if (!SHA_PATTERN.test(sha)) throw new BaseCheckoutError("Internal error: the base must be a full commit SHA.");
  const risky = await execGit(root, GIT_COMMANDS.config, signal).then(riskyConfigKeys, () => ["(config unreadable)"]);
  if (risky.length)
    throw new BaseCheckoutError(`The base commit was not checked out: the repository configuration defines filter drivers (${risky.join(", ")}) that git would execute while writing the files. Remove them from the checkout used for the check, or run the check without --base.`);

  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "aigl-repo-check-base-"));
  const dir = path.join(parent, "base");
  const warnings: string[] = [];
  try {
    try {
      await execGit(root, BASE_GIT_COMMANDS.add(dir, sha), signal, CHECKOUT_TIMEOUT_MS);
    } catch {
      throw new BaseCheckoutError("git could not check out the base commit into a temporary worktree.");
    }
    return { result: await fn(dir), warnings };
  } finally {
    await execGit(root, BASE_GIT_COMMANDS.remove(dir), undefined, CHECKOUT_TIMEOUT_MS).catch(async () => {
      // Never `git worktree prune`: it would touch the repository's other worktree records.
      if (await fs.stat(path.join(root, ".git", "worktrees")).then(() => true, () => false))
        warnings.push("The temporary base worktree could not be removed with git worktree remove; its record may remain under .git/worktrees (git worktree prune clears it).");
    });
    await fs.rm(parent, { recursive: true, force: true });
  }
}
