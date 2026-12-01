/**
 * npm run repo:token -- set | clear | status
 *
 * Manages the read-only GitHub token that `npm run repo:fetch` uses for
 * private repositories (M11.4b; docs/REPO_ASSESSMENT.md, "Private
 * repositories"). The token is kept only in the macOS keychain (generic
 * password, service ai-governance-lab.github); this command refuses to run on
 * other systems.
 *
 * - set: reads the token from stdin (typed without echo at a terminal, or
 *   piped, e.g. `pbpaste | npm run repo:token -- set`), never from argv. It
 *   must be a personal access token; a classic token is checked against the
 *   GitHub API and refused if any scope can write. A fine-grained token is
 *   checked for write access per repository, on every private fetch.
 * - clear: deletes it from the keychain.
 * - status: whether a token is stored, its kind and, for a classic token, the
 *   scopes GitHub reports. Never the token or any part of it.
 *
 * Exit 0: done; 1: refused or failed; 2: usage error.
 */
import { assertClassicReadOnly, tokenScopes, type GithubFetch } from "@/lib/repo-fetch/github-api";
import { assertTokenShape, keychainStore, NOT_MACOS, redactToken, type TokenStore } from "@/lib/repo-fetch/token";
import { redact } from "@/lib/repo-scan/redact";

export const USAGE = "Usage: npm run repo:token -- set | clear | status   (set reads the token from stdin, never from the command line)";

type Io = { out: (s: string) => void; err: (s: string) => void };
/** Test seams: the keychain, the platform, the stdin reader and the GitHub API. */
type Deps = { store?: TokenStore; platform?: NodeJS.Platform; readSecret?: () => Promise<string>; github?: GithubFetch };

/** One line from stdin; at a terminal, typed without echo. */
export function readSecretFromStdin(prompt = "GitHub token (input hidden): "): Promise<string> {
  const stdin = process.stdin;
  return new Promise((resolve, reject) => {
    let buf = "";
    const tty = stdin.isTTY;
    if (tty) {
      process.stderr.write(prompt);
      stdin.setRawMode(true);
    }
    stdin.setEncoding("utf8");
    const done = (err?: Error) => {
      stdin.off("data", onData);
      stdin.off("end", onEnd);
      if (tty) {
        stdin.setRawMode(false);
        process.stderr.write("\n");
      }
      stdin.pause();
      if (err) reject(err);
      else resolve(buf.trim());
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") return done(new Error("Cancelled."));
        if (ch === "\r" || ch === "\n") {
          if (tty) return done();
          continue;
        }
        if (tty && (ch === "\u007f" || ch === "\b")) buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    const onEnd = () => done();
    stdin.on("data", onData);
    stdin.on("end", onEnd);
    stdin.resume();
  });
}

export async function main(argv: string[], io: Io, deps: Deps = {}): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  if (argv.length !== 1 || !["set", "clear", "status"].includes(argv[0])) {
    io.err(argv.length > 1 && argv[0] === "set" ? `The token is never given on the command line (it would be visible to other processes and kept in shell history).\n${USAGE}` : USAGE);
    return 2;
  }
  if ((deps.platform ?? process.platform) !== "darwin") {
    io.err(NOT_MACOS);
    return 1;
  }
  const store = deps.store ?? keychainStore();
  const api = deps.github ?? ((input, init) => fetch(input, init));
  let secret: string | undefined;
  try {
    if (argv[0] === "set") {
      secret = await (deps.readSecret ?? readSecretFromStdin)();
      const kind = assertTokenShape(secret);
      if (kind === "classic") {
        const { scopes } = await tokenScopes(secret, api);
        assertClassicReadOnly(scopes ?? []);
      }
      await store.set(secret);
      io.out(
        kind === "classic"
          ? `Stored a classic token in ${store.where}. Note: a classic token cannot read a private repository without the repo scope, which can write, so private fetches will refuse it; prefer a fine-grained token with Contents: Read-only.`
          : `Stored a fine-grained token in ${store.where}. Every private fetch first checks with GitHub that it cannot write to that repository.`,
      );
      return 0;
    }
    if (argv[0] === "clear") {
      io.out((await store.clear()) ? `Removed the token from ${store.where}.` : `No token was stored in ${store.where}.`);
      return 0;
    }
    const token = await store.get();
    if (!token) {
      io.out(`No token is stored in ${store.where}. Public repositories need none; for a private one run npm run repo:token -- set.`);
      return 0;
    }
    secret = token;
    const { kind, scopes } = await tokenScopes(token, api);
    io.out(`A ${kind} token is stored in ${store.where}.`);
    io.out(kind === "classic" ? `Scopes GitHub reports: ${scopes?.length ? scopes.join(", ") : "(none)"}.` : "GitHub reports no scopes for a fine-grained token; write access is checked per repository on every private fetch.");
    return 0;
  } catch (e) {
    io.err(`repo:token ${argv[0]} failed: ${redact(redactToken(e instanceof Error ? e.message : String(e), secret))}`);
    return 1;
  }
}

if (process.argv[1] && /repo-token\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2), { out: (s) => console.log(s), err: (s) => console.error(s) }).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(redact(e instanceof Error ? e.message : String(e)));
      process.exitCode = 2;
    },
  );
}
