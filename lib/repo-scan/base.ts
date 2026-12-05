/**
 * Scans a base commit of a local repository without checking it out (used by
 * `npm run repo:check --base`, M11.6a; docs/REPO_ASSESSMENT.md).
 *
 * The commit's tree is listed with `git ls-tree` and its regular-file blobs
 * are read with `git cat-file --batch` (never --filters or --textconv), so no
 * smudge, process or textconv driver, hook or other program the repository's
 * configuration names can run: git only reads objects. The blobs are written
 * under a new temporary directory, whose written files the scanner then
 * reads as it reads git-listed files (no git runs there), and which is
 * deleted afterwards. The repository itself is not changed (no worktree
 * record, no index, no HEAD).
 *
 * The same hardening as the scanner's git (./git.ts) applies to every call:
 * execFile with no shell, the git binary from an absolute PATH entry,
 * fsmonitor and hooks overridden on the command line, no system or global
 * config, no prompts, no network protocol, a timeout. The argument lists are
 * fixed templates (BASE_GIT_COMMANDS); the only values filled in are a
 * revision that must match REV_PATTERN (and is passed after
 * --end-of-options) and the full commit SHA git resolved it to.
 *
 * Paths from the tree are untrusted: absolute paths, `.`/`..` or empty
 * segments, `.git` segments and control characters are refused; symlinks
 * (120000) and gitlinks (160000) are skipped; excluded directories and secret
 * files are never read or written. The per-file and total-bytes caps apply
 * while extracting; the file-count cap is applied by the scan of the
 * written files, counting text files exactly as for the head. A file over
 * the per-file cap is not read: as for the head, only its path goes through
 * the path-only detectors (model artefacts by name), under the findings cap.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execGit, execGitBytes } from "./git";
import { SKIPPED_LISTED, detectPath, order, scanRepository, type ScanOptions } from "./scan";
import { DEFAULT_LIMITS, type ScanLimits, type ScanResult, type SkippedFile } from "./types";
import { isExcludedPath, isSecretFile, within } from "./walk";

/** A branch, tag, SHA or simple revision expression; never an option. */
export const REV_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/~^-]{0,199}$/;
const SHA_PATTERN = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** Reading a large base can take longer than one quick read-only query. */
const READ_TIMEOUT_MS = 120_000;

export const BASE_GIT_COMMANDS = {
  resolve: (rev: string) => ["rev-parse", "--verify", "--quiet", "--end-of-options", `${rev}^{commit}`],
  tree: (sha: string) => ["ls-tree", "-r", "-l", "-z", "--full-tree", sha],
  blobs: ["cat-file", "--batch"],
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

type TreeEntry = { mode: string; oid: string; size: number; path: string };

function parseTree(out: string): TreeEntry[] | null {
  const entries: TreeEntry[] = [];
  for (const rec of out.split("\0")) {
    if (!rec) continue;
    const tab = rec.indexOf("\t");
    const m = tab > 0 ? /^(\d{6}) [a-z]+ ([0-9a-f]{40,64}) +(-|\d+)$/.exec(rec.slice(0, tab)) : null;
    if (!m) return null;
    entries.push({ mode: m[1], oid: m[2], size: m[3] === "-" ? -1 : Number(m[3]), path: rec.slice(tab + 1) });
  }
  return entries;
}

const safeRel = (rel: string) => !!rel && !/[\u0000-\u001f\u007f]/.test(rel) && rel.split("/").every((s) => s !== "" && s !== "." && s !== ".." && s.toLowerCase() !== ".git");

/** Splits `git cat-file --batch` output into blob contents by object id. */
function parseBatch(buf: Buffer): Map<string, Buffer> {
  const blobs = new Map<string, Buffer>();
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf(10, i);
    if (nl < 0) break;
    const m = /^([0-9a-f]{40,64}) (\S+) (\d+)$/.exec(buf.subarray(i, nl).toString("latin1"));
    if (!m) {
      i = nl + 1; // "<oid> missing" and similar lines carry no content
      continue;
    }
    const size = Number(m[3]);
    if (m[2] === "blob") blobs.set(m[1], buf.subarray(nl + 1, nl + 1 + size));
    i = nl + 1 + size + 1;
  }
  return blobs;
}

/**
 * Scans the commit `sha` of the repository at `root`: its regular files are
 * read from git's object store into a temporary directory that is deleted
 * afterwards. The result records `sha` as its commit.
 */
export async function scanBaseCommit(root: string, sha: string, opts: Omit<ScanOptions, "allowedRoots" | "files" | "unread"> = {}): Promise<ScanResult> {
  if (!SHA_PATTERN.test(sha)) throw new BaseCheckoutError("Internal error: the base must be a full commit SHA.");
  const limits: ScanLimits = { ...DEFAULT_LIMITS, ...opts.limits };
  const entries = await execGit(root, BASE_GIT_COMMANDS.tree(sha), opts.signal, READ_TIMEOUT_MS).then(parseTree, () => null);
  if (!entries) throw new BaseCheckoutError("git could not list the files of the base commit.");

  const skipped: SkippedFile[] = [];
  const limitsHit: string[] = [];
  const wanted: TreeEntry[] = [];
  const tooLarge: string[] = [];
  let totalBytes = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!safeRel(e.path)) skipped.push({ path: e.path, reason: "outside_root" });
    else if (isExcludedPath(e.path)) skipped.push({ path: e.path, reason: "excluded_dir" });
    else if (isSecretFile(e.path)) skipped.push({ path: e.path, reason: "secret_file" });
    else if (e.mode === "120000") skipped.push({ path: e.path, reason: "symlink" });
    else if ((e.mode !== "100644" && e.mode !== "100755") || e.size < 0) skipped.push({ path: e.path, reason: "not_regular_file" });
    else if (e.size > limits.maxFileBytes) {
      skipped.push({ path: e.path, reason: "too_large" });
      tooLarge.push(e.path);
    } else if (totalBytes + e.size > limits.maxTotalBytes) {
      limitsHit.push(`total-bytes cap (${limits.maxTotalBytes} bytes) reached; ${entries.length - i} base file(s) not read`);
      break;
    } else {
      wanted.push(e);
      totalBytes += e.size;
    }
  }

  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "aigl-repo-check-base-"));
  const dir = path.join(parent, "base");
  const written: string[] = [];
  try {
    await fs.mkdir(dir);
    if (wanted.length) {
      const oids = [...new Set(wanted.map((e) => e.oid))];
      let out: Buffer;
      try {
        out = await execGitBytes(root, BASE_GIT_COMMANDS.blobs, { signal: opts.signal, timeoutMs: READ_TIMEOUT_MS, input: oids.map((o) => `${o}\n`).join(""), maxBuffer: totalBytes + oids.length * 160 + 1024 * 1024 });
      } catch {
        throw new BaseCheckoutError("git could not read the files of the base commit.");
      }
      const blobs = parseBatch(out);
      for (const e of wanted) {
        const abs = path.join(dir, ...e.path.split("/"));
        const blob = blobs.get(e.oid);
        if (!blob || !within(dir, abs)) {
          skipped.push({ path: e.path, reason: "unreadable" });
          continue;
        }
        try {
          await fs.mkdir(path.dirname(abs), { recursive: true });
          await fs.writeFile(abs, blob, { flag: "wx", mode: 0o600 });
          written.push(e.path);
        } catch {
          skipped.push({ path: e.path, reason: "unreadable" });
        }
      }
    }
    const scanned = await scanRepository(dir, { ...opts, files: written, unread: skipped.filter((s) => s.reason === "too_large" || s.reason === "unreadable").map((s) => s.path) });
    const fromPaths = scanned.cancelled ? [] : tooLarge.flatMap((p) => detectPath(p, opts.detectors));
    const room = Math.max(0, limits.maxFindings - scanned.findings.length);
    if (fromPaths.length > room) limitsHit.push(`findings cap (${limits.maxFindings}) reached; ${fromPaths.length - room} finding(s) of oversized base file(s) not recorded`);
    return {
      ...scanned,
      findings: [...scanned.findings, ...fromPaths.slice(0, room)].sort(order),
      root,
      mode: "git",
      commitSha: sha,
      branch: "",
      worktreeDirty: "no",
      filesSkipped: scanned.filesSkipped + skipped.length,
      skipped: [...skipped, ...scanned.skipped].slice(0, SKIPPED_LISTED),
      limitsHit: [...limitsHit, ...scanned.limitsHit],
    };
  } finally {
    await fs.rm(parent, { recursive: true, force: true });
  }
}
