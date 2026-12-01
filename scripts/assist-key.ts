/**
 * npm run assist:key -- set | clear | status
 *
 * Manages the Anthropic API key that `npm run assist` uses (M11.5). The key is
 * kept only in the macOS keychain (generic password, service
 * ai-governance-lab.anthropic); this command refuses to run on other systems.
 *
 * - set: reads the key from stdin (typed without echo at a terminal, or piped,
 *   e.g. `pbpaste | npm run assist:key -- set`), never from argv.
 * - clear: deletes it from the keychain.
 * - status: whether a key is stored. Never the key or any part of it.
 *
 * It makes no network request.
 *
 * Exit 0: done; 1: refused or failed; 2: usage error.
 */
import { apiKeyStore, assertApiKeyShape, NOT_MACOS_KEY, redactKey } from "@/lib/model-assist/key";
import type { TokenStore } from "@/lib/repo-fetch/token";
import { redact } from "@/lib/repo-scan/redact";
import { readSecretFromStdin } from "@/scripts/repo-token";

export const USAGE = "Usage: npm run assist:key -- set | clear | status   (set reads the key from stdin, never from the command line)";

type Io = { out: (s: string) => void; err: (s: string) => void };
type Deps = { store?: TokenStore; platform?: NodeJS.Platform; readSecret?: () => Promise<string> };

export async function main(argv: string[], io: Io, deps: Deps = {}): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  if (argv.length !== 1 || !["set", "clear", "status"].includes(argv[0])) {
    io.err(argv.length > 1 && argv[0] === "set" ? `The key is never given on the command line (it would be visible to other processes and kept in shell history).\n${USAGE}` : USAGE);
    return 2;
  }
  if ((deps.platform ?? process.platform) !== "darwin") {
    io.err(NOT_MACOS_KEY);
    return 1;
  }
  const store = deps.store ?? apiKeyStore();
  let secret: string | undefined;
  try {
    if (argv[0] === "set") {
      secret = await (deps.readSecret ?? (() => readSecretFromStdin("Anthropic API key (input hidden): ")))();
      assertApiKeyShape(secret);
      await store.set(secret);
      io.out(`Stored the Anthropic API key in ${store.where}. The model assist still sends nothing until you run npm run assist and confirm the request it prints.`);
      return 0;
    }
    if (argv[0] === "clear") {
      io.out((await store.clear()) ? `Removed the API key from ${store.where}. The model assist can no longer send anything.` : `No API key was stored in ${store.where}.`);
      return 0;
    }
    const key = await store.get();
    io.out(key ? `An Anthropic API key is stored in ${store.where}.` : `No API key is stored in ${store.where}; the model assist is off. Everything else works without it.`);
    return 0;
  } catch (e) {
    io.err(`assist:key ${argv[0]} failed: ${redact(redactKey(e instanceof Error ? e.message : String(e), secret))}`);
    return 1;
  }
}

if (process.argv[1] && /assist-key\.ts$/.test(process.argv[1])) {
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
