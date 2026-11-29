/**
 * The only process the application starts: git, read-only, with a fixed set
 * of commands. A repository's own configuration is hostile input — its
 * `.git/config` can name an fsmonitor hook, hooks, filter drivers or a pager
 * that git would run — so every call:
 *
 * - goes through execFile (no shell) with an argument list from COMMANDS only,
 *   runs the git binary found on an absolute PATH entry (never one planted in
 *   the repository or the current directory; AIGL_GIT may name it), and points
 *   it at the repository with `-C` from a working directory outside it;
 * - overrides `core.fsmonitor`, `core.hooksPath` and the pager on the command
 *   line (command-line config wins over the repository's);
 * - ignores system and global config (GIT_CONFIG_NOSYSTEM, GIT_CONFIG_GLOBAL),
 *   never prompts (GIT_TERMINAL_PROMPT=0), takes no optional locks and stops
 *   at the repository root (GIT_CEILING_DIRECTORIES);
 * - has a timeout, a maxBuffer and the scan's AbortSignal.
 *
 * `git status` is the one command that can run repository-defined programs
 * (clean filters on stat-dirty files), so it runs only after `git config
 * --list` shows that the repository defines no filter driver; otherwise the
 * dirty flag is recorded as unknown and a note says why.
 */
import { execFile } from "node:child_process";
import { accessSync, constants as fsConstants, statSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const GIT_COMMANDS = {
  head: ["rev-parse", "--verify", "--quiet", "HEAD"],
  branch: ["rev-parse", "--abbrev-ref", "HEAD"],
  files: ["ls-files", "-z", "--cached"],
  config: ["config", "--list", "-z", "--includes"],
  status: ["status", "--porcelain", "-uno", "--no-renames", "--ignore-submodules=all"],
} as const;
export type GitCommand = keyof typeof GIT_COMMANDS;

/** Configuration passed on every call, ahead of the command. */
export const GIT_HARDENING = ["--no-pager", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.untrackedCache=false", "-c", "core.pager=cat", "-c", "protocol.allow=never"] as const;

const TIMEOUT_MS = 10_000;
const MAX_BUFFER = 64 * 1024 * 1024;

export type GitInfo = { commitSha: string | null; branch: string; worktreeDirty: "yes" | "no" | "unknown"; files: string[] | null; notes: string[] };

/** True when the root itself holds a .git directory or gitlink file (a parent repository is never used). */
export async function hasGitDir(root: string): Promise<boolean> {
  try {
    const st = await fs.lstat(path.join(root, ".git"));
    return st.isDirectory() || st.isFile();
  } catch {
    return false;
  }
}

function gitEnv(root: string): Record<string, string> {
  return {
    PATH: (process.env.PATH ?? "/usr/bin:/bin:/usr/local/bin").split(path.delimiter).filter((d) => d && path.isAbsolute(d)).join(path.delimiter),
    HOME: process.env.HOME ?? "",
    LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_PAGER: "cat",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    GIT_CEILING_DIRECTORIES: path.dirname(root),
  };
}

/**
 * The git executable: AIGL_GIT when it is an absolute path, else the first
 * `git` on an absolute PATH entry. Relative and empty PATH entries (which
 * would resolve against the current directory) are ignored.
 */
export function resolveGitBinary(env: Record<string, string | undefined> = process.env): string {
  const exe = process.platform === "win32" ? ["git.exe", "git.cmd"] : ["git"];
  const isExec = (p: string) => {
    try {
      accessSync(/* turbopackIgnore: true */ p, fsConstants.X_OK);
      return statSync(/* turbopackIgnore: true */ p).isFile();
    } catch {
      return false;
    }
  };
  if (env.AIGL_GIT && path.isAbsolute(env.AIGL_GIT) && isExec(env.AIGL_GIT)) return env.AIGL_GIT;
  for (const dir of (env.PATH ?? "").split(path.delimiter)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    for (const name of exe) {
      const candidate = path.join(/* turbopackIgnore: true */ dir, name);
      if (isExec(candidate)) return candidate;
    }
  }
  throw new Error("git was not found on an absolute PATH entry (set AIGL_GIT to its absolute path).");
}

let gitBinary: string | null = null;

/** Runs one fixed git command against `root`. Rejects on a non-zero exit, a timeout or an abort. */
export function runGit(root: string, cmd: GitCommand, signal?: AbortSignal): Promise<string> {
  return execGit(root, GIT_COMMANDS[cmd], signal);
}

/**
 * Runs git against `root` with the same hardening, environment, timeout and
 * buffer as runGit. Only for argument lists built by this module's callers
 * from fixed templates (lib/repo-scan/base.ts); the scanner itself uses
 * runGit.
 */
export function execGit(root: string, args: readonly string[], signal?: AbortSignal, timeoutMs: number = TIMEOUT_MS): Promise<string> {
  return execGitBytes(root, args, { signal, timeoutMs }).then((b) => b.toString("utf8"));
}

/** execGit returning stdout as bytes, optionally writing `input` to git's stdin (for `cat-file --batch`). */
export function execGitBytes(root: string, args: readonly string[], opts: { signal?: AbortSignal; timeoutMs?: number; input?: string; maxBuffer?: number } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      gitBinary ??= resolveGitBinary();
    } catch (e) {
      reject(e);
      return;
    }
    const child = execFile(
      /* turbopackIgnore: true */ gitBinary,
      ["-C", root, ...GIT_HARDENING, ...args],
      { cwd: os.tmpdir(), env: gitEnv(root) as unknown as NodeJS.ProcessEnv, timeout: opts.timeoutMs ?? TIMEOUT_MS, maxBuffer: opts.maxBuffer ?? MAX_BUFFER, signal: opts.signal, windowsHide: true, encoding: "buffer" },
      (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout);
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(opts.input ?? "");
  });
}

/** Keys in `git config --list -z` output that name a program git could run during status. */
export function riskyConfigKeys(listing: string): string[] {
  return listing
    .split("\0")
    .map((entry) => entry.split("\n")[0].toLowerCase())
    .filter((k) => /^filter\..+\.(clean|smudge|process)$/.test(k))
    // The names come from the repository: keep plain ones, never echo anything else into a note or report.
    .map((k) => (/^[a-z0-9._-]{1,100}$/.test(k) ? k : "filter.(unusual name)"));
}

/**
 * Commit, branch, dirty flag and tracked files of the repository at `root`,
 * or null when the root holds no repository or git cannot read it (the scan
 * then walks the file system and says so).
 */
export async function readGitInfo(root: string, signal?: AbortSignal): Promise<GitInfo | null> {
  if (!(await hasGitDir(root))) return null;
  const notes: string[] = [];
  let files: string[];
  try {
    files = (await runGit(root, "files", signal)).split("\0").filter(Boolean);
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
  const commitSha = await runGit(root, "head", signal).then((s) => s.trim() || null, () => null);
  const branch = commitSha ? await runGit(root, "branch", signal).then((s) => s.trim(), () => "") : "";
  let worktreeDirty: GitInfo["worktreeDirty"] = "unknown";
  const risky = await runGit(root, "config", signal).then(riskyConfigKeys, () => ["(config unreadable)"]);
  if (risky.length) notes.push(`git status was not run, so the dirty flag is unknown: the repository configuration defines filter drivers (${risky.join(", ")}) that git would execute.`);
  else
    try {
      worktreeDirty = (await runGit(root, "status", signal)).trim() ? "yes" : "no";
    } catch (e) {
      if (signal?.aborted) throw e;
      notes.push("git status failed, so the dirty flag is unknown.");
    }
  if (!commitSha) notes.push("The repository has no commit yet.");
  return { commitSha, branch: branch === "HEAD" ? "(detached)" : branch, worktreeDirty, files, notes };
}
