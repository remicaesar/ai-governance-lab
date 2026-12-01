/**
 * The read-only GitHub token for private repositories (M11.4b,
 * `npm run repo:token`; docs/REPO_ASSESSMENT.md, "Private repositories").
 *
 * The token lives only in the macOS keychain, as a generic password under a
 * fixed service name. It is never written to the database, a log, a report,
 * an export or a file, and only the command-line scripts import this module
 * (the import-graph test keeps lib/repo-fetch/ out of the app). The `security`
 * CLI runs through execFile (no shell) from its absolute path; the token is
 * passed to it on stdin (`security -i`), never in argv, where any local user
 * could read it with `ps`.
 */
import { execFile } from "node:child_process";

export const KEYCHAIN_SERVICE = "ai-governance-lab.github";
export const KEYCHAIN_ACCOUNT = "read-only-token";
const SECURITY_BIN = "/usr/bin/security";

export type TokenStore = {
  /** Where the token is kept, for messages ("the macOS keychain"). */
  where: string;
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<boolean>;
};
export type SecurityRunner = (args: string[], stdin?: string) => Promise<{ code: number; stdout: string; stderr: string }>;

const FINE_GRAINED = /^github_pat_[A-Za-z0-9_]{22,255}$/;

export const TOKEN_SHAPE_HELP =
  "That is not a fine-grained GitHub personal access token. Give a fine-grained token (github_pat_…) with Contents: Read-only for the repositories to assess; classic, OAuth, app and server tokens are refused.";

export const CLASSIC_REFUSED =
  "That is a classic GitHub token (ghp_…), which is refused: a classic token needs the repo scope, which can write, to read any private repository. Create a fine-grained token (github_pat_…) with Contents: Read-only (Metadata: Read-only is added automatically) for the repositories to assess, then run npm run repo:token -- set.";

/** Throws (without repeating the value) unless `token` is a fine-grained personal access token. The shape also makes it safe to place on a `security -i` command line. */
export function assertTokenShape(token: string): void {
  if (FINE_GRAINED.test(token)) return;
  throw new Error(token.startsWith("ghp_") ? CLASSIC_REFUSED : TOKEN_SHAPE_HELP);
}

/** Replaces the token, and the Basic-auth encoding git sends, wherever it appears in `text`. */
export function redactToken(text: string, token: string | null | undefined): string {
  if (!token) return text;
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return text.split(token).join("[REDACTED]").split(basic).join("[REDACTED]");
}

/** Runs /usr/bin/security (no shell, fixed PATH, input on stdin). Shared with lib/model-assist/key.ts. */
export const runSecurity: SecurityRunner = (args, stdin) =>
  new Promise((resolve, reject) => {
    const child = execFile(SECURITY_BIN, args, { env: { PATH: "/usr/bin:/bin", LC_ALL: "C" } as unknown as NodeJS.ProcessEnv, timeout: 30_000, maxBuffer: 64 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException & { code?: unknown }).code === "number" ? Number((err as { code: number }).code) : -1) : 0;
      if (err && code === -1) reject(new Error(`The macOS security command could not run: ${(err as Error).message.split("\n")[0]}`));
      else resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
    child.stdin?.end(stdin ?? "");
  });

/** errSecItemNotFound, as `security` reports it. */
const NOT_FOUND = 44;

export const NOT_MACOS =
  "The GitHub token is kept only in the macOS keychain, which this system does not have, so private repositories cannot be fetched here. Public repositories need no token.";

/** The macOS keychain, through `/usr/bin/security`. `platform` and `run` are test seams. */
export function keychainStore(opts: { platform?: NodeJS.Platform; run?: SecurityRunner } = {}): TokenStore {
  const platform = opts.platform ?? process.platform;
  const run = opts.run ?? runSecurity;
  const ensureMac = () => {
    if (platform !== "darwin") throw new Error(NOT_MACOS);
  };
  const item = ["-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT];
  return {
    where: `the macOS keychain (service ${KEYCHAIN_SERVICE})`,
    async get() {
      ensureMac();
      const r = await run(["find-generic-password", ...item, "-w"]);
      if (r.code === NOT_FOUND) return null;
      if (r.code !== 0) throw new Error(`Reading the token from the keychain failed (security exit ${r.code}).`);
      const token = r.stdout.replace(/\r?\n$/, "");
      assertTokenShape(token);
      return token;
    },
    async set(token) {
      ensureMac();
      assertTokenShape(token);
      // -U updates an existing item. The command goes on stdin, so the token is never in argv.
      const r = await run(["-i"], `add-generic-password -U ${item.join(" ")} -w ${token}\n`);
      // `security -i` exits 0 even when the command it ran failed, so the item is read back.
      const back = await run(["find-generic-password", ...item, "-w"]);
      if (r.code !== 0 || back.code !== 0 || back.stdout.replace(/\r?\n$/, "") !== token) throw new Error("Storing the token in the keychain failed (it could not be read back); nothing usable was stored.");
    },
    async clear() {
      ensureMac();
      const r = await run(["delete-generic-password", ...item]);
      if (r.code === NOT_FOUND) return false;
      if (r.code !== 0) throw new Error(`Removing the token from the keychain failed (security exit ${r.code}).`);
      return true;
    },
  };
}
