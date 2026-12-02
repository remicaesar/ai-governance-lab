/**
 * Which files a scan may read. Paths are root-relative POSIX paths. Every
 * entry is lstat'ed: symbolic links are never followed, and any path whose
 * real path leaves the root is refused. Dependency and build directories,
 * and secret or credential files, are skipped without being opened.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { SkipReason, SkippedFile } from "./types";

/** Directory names skipped at any depth. */
export const EXCLUDED_DIRS = new Set(["node_modules", ".git", ".hg", ".svn", ".venv", "venv", "__pycache__", "dist", "build", "out", ".next", ".nuxt", ".turbo", "vendor", "coverage", "target", ".tox", ".mypy_cache", ".pytest_cache", "site-packages", "bower_components"]);

export function isExcludedPath(rel: string): boolean {
  return rel.split("/").some((seg) => EXCLUDED_DIRS.has(seg));
}

const SECRET_NAME = [
  /^\.env(\..+)?$/i, // .env, .env.local, .env.production …
  /\.(pem|key|p12|pfx|jks|keystore|ppk|asc|gpg)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /^id_[a-z0-9]+$/i,
  /credentials?(\.[a-z0-9_-]+)?\.(json|ya?ml|ini|txt)$/i,
  /^service[-_]?account.*\.json$/i,
  /^\.?(netrc|npmrc|pypirc|htpasswd)$/i,
  /^secrets?\.(json|ya?ml|toml|env)$/i,
];
const SAFE_ENV_EXAMPLE = /^\.env\.(example|sample|template|dist)$/i;

/** A file the scanner never opens: environment files (except examples), keys, certificates, credential files. */
export function isSecretFile(rel: string): boolean {
  const base = rel.split("/").pop() ?? rel;
  if (SAFE_ENV_EXAMPLE.test(base)) return false;
  return SECRET_NAME.some((re) => re.test(base));
}

/** True when `child` is `root` or inside it (both absolute, real paths). */
export function within(root: string, child: string): boolean {
  const rel = path.relative(root, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/**
 * The scan root: an absolute path to an existing directory, resolved to its
 * real path. When `allowedRoots` is non-empty (AIGL_REPO_ROOTS), the root must
 * lie inside one of them.
 */
export async function resolveRoot(input: string, allowedRoots: string[] = []): Promise<string> {
  const raw = input.trim();
  if (!raw || !path.isAbsolute(raw)) throw new Error("Give the repository as an absolute path (for example /Users/you/code/project).");
  if (raw.includes("\0")) throw new Error("The path contains an invalid character.");
  let real: string;
  try {
    real = await fs.realpath(raw);
  } catch {
    throw new Error("That path does not exist or cannot be read.");
  }
  const st = await fs.stat(real);
  if (!st.isDirectory()) throw new Error("That path is not a directory.");
  if (allowedRoots.length) {
    const allowed = await Promise.all(allowedRoots.map((r) => fs.realpath(r).catch(() => path.resolve(r))));
    if (!allowed.some((a) => within(a, real))) throw new Error("That path is outside the allowed directories (AIGL_REPO_ROOTS, or the data directory in hosted mode).");
  }
  return real;
}

/**
 * Lists the files under `root` without following symlinks. Excluded
 * directories and symlinks are recorded as skipped (the directory once, not
 * every file in it). Stops listing at `maxFiles` candidates.
 */
export async function walkFs(root: string, opts: { maxFiles: number; signal?: AbortSignal }): Promise<{ paths: string[]; skipped: SkippedFile[]; truncated: boolean }> {
  const paths: string[] = [];
  const skipped: SkippedFile[] = [];
  const stack: string[] = [""];
  while (stack.length) {
    if (opts.signal?.aborted) break;
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await fs.readdir(path.join(root, dir), { withFileTypes: true });
    } catch {
      skipped.push({ path: dir || ".", reason: "unreadable" });
      continue;
    }
    entries.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0)); // reversed: the stack pops in name order
    const dirs: string[] = [];
    for (const e of entries) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isSymbolicLink()) skipped.push({ path: rel, reason: "symlink" });
      else if (e.isDirectory()) {
        if (EXCLUDED_DIRS.has(e.name)) skipped.push({ path: rel, reason: "excluded_dir" });
        else dirs.push(rel);
      } else if (e.isFile()) paths.push(rel);
      else skipped.push({ path: rel, reason: "not_regular_file" });
    }
    stack.push(...dirs);
    if (paths.length > opts.maxFiles) break;
  }
  paths.sort();
  const truncated = paths.length > opts.maxFiles || stack.length > 0;
  return { paths: paths.slice(0, opts.maxFiles), skipped, truncated: truncated && !opts.signal?.aborted };
}

/**
 * Whether one root-relative path may be read: not a symlink (checked on every
 * path segment), a regular file, and with a real path inside the root.
 */
export async function checkPath(root: string, rel: string): Promise<{ ok: true; abs: string; size: number } | { ok: false; reason: SkipReason }> {
  if (!rel || rel.includes("\0") || rel.split("/").some((s) => s === ".." || s === "")) return { ok: false, reason: "outside_root" };
  if (/[\u0001-\u001f\u007f]/.test(rel)) return { ok: false, reason: "unreadable" }; // never carry a control character into a report
  if (isExcludedPath(rel)) return { ok: false, reason: "excluded_dir" };
  if (isSecretFile(rel)) return { ok: false, reason: "secret_file" };
  const segs = rel.split("/");
  try {
    for (let i = 1; i <= segs.length; i++) {
      const st = await fs.lstat(path.join(root, ...segs.slice(0, i)));
      if (st.isSymbolicLink()) return { ok: false, reason: "symlink" };
      if (i === segs.length && !st.isFile()) return { ok: false, reason: "not_regular_file" };
    }
    const abs = path.join(root, ...segs);
    const real = await fs.realpath(abs);
    if (!within(root, real)) return { ok: false, reason: "outside_root" };
    const st = await fs.stat(real);
    return { ok: true, abs: real, size: st.size };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}
