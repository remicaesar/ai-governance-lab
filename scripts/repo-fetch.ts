/**
 * npm run repo:fetch -- <https://github.com/owner/repo> [--matter <slug>] [--max-mb <n>]
 *
 * Clones a GitHub repository read-only, shallow (one commit of its
 * default branch), without hooks, tags or submodules, into the workspace's
 * own cache, and records it as a repository connection of kind `github`:
 * repo-cache/<owner>__<repo>/ beside the study database, or with --matter
 * beside that matter's file (<matters>/<slug>/repo-cache/<owner>__<repo>/,
 * so deleting the matter deletes its copy, and no other workspace's fetch
 * changes it). The connection stores the path relative to that folder, so
 * the copy moves with the workspace (npm run data:relocate copies it). AIGL_REPO_ROOTS and the "folder already connected"
 * check run before cloning, so a refusal leaves the cache as it was. Running
 * it again replaces the cached copy with the remote's current tip and updates
 * the connection; the app then scans the cached folder exactly as it scans a
 * local repository (Scan now / Rescan).
 *
 * This command (with `npm run repo:token`, and `npm run repo:rescan-all --
 * --fetch`, which calls main() for each GitHub connection) is the only part
 * of the project that contacts GitHub; the app server never fetches. It first asks the GitHub
 * API anonymously whether the repository is public: a public repository is
 * cloned anonymously and no token is read. Otherwise (M11.4b) it reads the
 * read-only fine-grained token from the macOS keychain (on another system it
 * refuses), refuses it unless GitHub shows it cannot write the repository's
 * contents (checkReadOnlyAccess; its other permissions cannot be verified), and hands it to git as a header in the environment.
 * The token is never printed, stored in the database or written to the cache.
 * Exit 0: fetched and recorded; 1: fetch or record failed; 2: usage error.
 * See docs/REPO_ASSESSMENT.md, "GitHub repositories".
 */
import { resolveDataLocation } from "@/lib/db/data-dir";
import { openDatabase, type DB } from "@/lib/db/open";
import path from "node:path";
import { cachedCopyPath, DEFAULT_MAX_MB, fetchGithubRepository, parseGithubUrl, type FetchTransport } from "@/lib/repo-fetch/github";
import { checkReadOnlyAccess, isPublicRepository, type GithubFetch } from "@/lib/repo-fetch/github-api";
import { keychainStore, type TokenStore } from "@/lib/repo-fetch/token";
import { redact } from "@/lib/repo-scan/redact";
import { getMatterInfo, MatterStore } from "@/lib/services/matters";
import { allowedRootsFromEnv, checkGithubConnection, registerGithubConnection, workspaceRoot } from "@/lib/services/repo-assessment";

export const USAGE = "Usage: npm run repo:fetch -- <https://github.com/owner/repo> [--matter <slug>] [--max-mb <n>]";

type Io = { out: (s: string) => void; err: (s: string) => void };
export type Args = { url: string; matter: string | null; maxMb: number };
/**
 * Test seams, none reachable from the command line: `transport` (a local bare
 * repository), `github` (a stub of the GitHub API) and `tokenStore` (a stub of
 * the keychain).
 */
type Deps = { env?: Record<string, string | undefined>; transport?: FetchTransport; github?: GithubFetch; tokenStore?: TokenStore };

/** The --max-mb value as a number, or the refusal; shared with repo:rescan-all, which forwards it here. */
export function parseMaxMb(v: string): number | string {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : "--max-mb must be a whole number of megabytes from 1 to 10000.";
}

export function parseArgs(argv: string[]): Args | string {
  let url: string | undefined;
  const a: Omit<Args, "url"> = { matter: null, maxMb: DEFAULT_MAX_MB };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--matter" || arg === "--max-mb") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) return `${arg} needs a value.`;
      if (arg === "--matter") a.matter = v;
      else {
        const n = parseMaxMb(v);
        if (typeof n === "string") return n;
        a.maxMb = n;
      }
    } else if (arg.startsWith("-")) return `Unknown option ${arg}.`;
    else if (url === undefined) url = arg;
    else return "Only one repository URL may be given.";
  }
  if (!url) return "A repository URL is required.";
  return { url, ...a };
}

export async function main(argv: string[], io: Io, deps: Deps = {}): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  const args = parseArgs(argv);
  if (typeof args === "string") {
    io.err(`${args}\n${USAGE}`);
    return 2;
  }
  let target;
  try {
    target = parseGithubUrl(args.url);
  } catch (e) {
    io.err(`${e instanceof Error ? e.message : String(e)}\n${USAGE}`);
    return 2;
  }
  const env = deps.env ?? process.env;
  const loc = resolveDataLocation({ env });
  // Open the workspace first, so an unknown or closed matter fails before anything is fetched.
  let db: DB;
  let where: string;
  let close: () => void;
  if (args.matter) {
    const store = new MatterStore(loc.mattersDir);
    if (!store.exists(args.matter)) {
      io.err(`No matter "${args.matter}" in ${loc.mattersDir}.`);
      return 2;
    }
    db = store.db(args.matter);
    close = () => store.closeAll();
    if (getMatterInfo(db)?.status === "closed") {
      close();
      io.err(`Matter "${args.matter}" is closed. Reopen it on the Matters page first.`);
      return 2;
    }
    where = `matter ${args.matter}`;
  } else {
    db = openDatabase(loc.dbPath);
    close = () => db.$client.close();
    where = "the study database";
  }
  try {
    const cacheDir = path.join(workspaceRoot(db), "repo-cache");
    const allowedRoots = allowedRootsFromEnv(env);
    await checkGithubConnection(db, { url: target.url, localPath: await cachedCopyPath(target, cacheDir) }, { allowedRoots });
    const api = deps.github ?? ((input, init) => fetch(input, init));
    let token: string | undefined;
    if (await isPublicRepository(target, api)) io.out(`${target.url} is a public repository, fetched anonymously (no token is read).`);
    else {
      const t = await (deps.tokenStore ?? keychainStore()).get();
      if (!t) throw new Error(`${target.url} is not public (or does not exist). To fetch a private repository, store a read-only GitHub token first: npm run repo:token -- set`);
      await checkReadOnlyAccess(target, t, api);
      token = t;
      io.out(`Private repository: the stored fine-grained token cannot write the contents of ${target.owner}/${target.repo} (GitHub offers no way to check its other permissions); it is passed to git for this clone only.`);
    }
    io.out(`Fetching ${target.url} (shallow, default branch, no hooks or submodules) into ${cacheDir} …`);
    const fetched = await fetchGithubRepository(target, { cacheDir, maxBytes: args.maxMb * 1024 * 1024, transport: deps.transport, token });
    const conn = await registerGithubConnection(db, { target, fetched }, { allowedRoots });
    io.out(`Fetched ${fetched.defaultBranch || "(detached)"} at commit ${fetched.commitSha} into ${fetched.localPath}`);
    io.out(`Registered as github connection #${conn.id} in ${where}. Scan it under Compliance Lab → Repositories.`);
    return 0;
  } catch (e) {
    io.err(`repo:fetch failed: ${redact(e instanceof Error ? e.message : String(e))}`);
    return 1;
  } finally {
    close();
  }
}

if (process.argv[1] && /repo-fetch\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2), { out: (s) => console.log(s), err: (s) => console.error(s) }).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 2;
    },
  );
}
