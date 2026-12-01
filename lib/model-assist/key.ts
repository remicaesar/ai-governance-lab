/**
 * The Anthropic API key for the opt-in model assist (M11.5, `npm run
 * assist:key`). Like the GitHub token (lib/repo-fetch/token.ts) it lives only
 * in the macOS keychain, as a generic password under a fixed service name. It
 * is never read from argv or the environment, never written to the database,
 * a log, a report, an export or a file, and only the command-line scripts
 * import this module (the import-graph test keeps lib/model-assist/ out of the
 * app). The key goes to `security` on stdin, never in argv.
 */
import { runSecurity, type SecurityRunner, type TokenStore } from "@/lib/repo-fetch/token";

export const KEY_SERVICE = "ai-governance-lab.anthropic";
export const KEY_ACCOUNT = "model-assist";

/** An Anthropic API key: sk-ant- followed by letters, digits, - and _. The shape also makes it safe on a `security -i` command line. */
const KEY_SHAPE = /^sk-ant-[A-Za-z0-9_-]{32,200}$/;

export const KEY_SHAPE_HELP = "That is not an Anthropic API key (sk-ant-…). Create one in the Claude Console and run npm run assist:key -- set again.";

export function assertApiKeyShape(key: string): void {
  if (!KEY_SHAPE.test(key)) throw new Error(KEY_SHAPE_HELP);
}

export const NOT_MACOS_KEY = "The Anthropic API key is kept only in the macOS keychain, which this system does not have, so the model assist cannot run here. Everything else works without it.";

const NOT_FOUND = 44;

/** The macOS keychain item holding the key. `platform` and `run` are test seams. */
export function apiKeyStore(opts: { platform?: NodeJS.Platform; run?: SecurityRunner } = {}): TokenStore {
  const platform = opts.platform ?? process.platform;
  const run = opts.run ?? runSecurity;
  const ensureMac = () => {
    if (platform !== "darwin") throw new Error(NOT_MACOS_KEY);
  };
  const item = ["-s", KEY_SERVICE, "-a", KEY_ACCOUNT];
  return {
    where: `the macOS keychain (service ${KEY_SERVICE})`,
    async get() {
      ensureMac();
      const r = await run(["find-generic-password", ...item, "-w"]);
      if (r.code === NOT_FOUND) return null;
      if (r.code !== 0) throw new Error(`Reading the API key from the keychain failed (security exit ${r.code}).`);
      const key = r.stdout.replace(/\r?\n$/, "");
      assertApiKeyShape(key);
      return key;
    },
    async set(key) {
      ensureMac();
      assertApiKeyShape(key);
      const r = await run(["-i"], `add-generic-password -U ${item.join(" ")} -w ${key}\n`);
      const back = await run(["find-generic-password", ...item, "-w"]);
      if (r.code !== 0 || back.code !== 0 || back.stdout.replace(/\r?\n$/, "") !== key) throw new Error("Storing the API key in the keychain failed (it could not be read back); nothing usable was stored.");
    },
    async clear() {
      ensureMac();
      const r = await run(["delete-generic-password", ...item]);
      if (r.code === NOT_FOUND) return false;
      if (r.code !== 0) throw new Error(`Removing the API key from the keychain failed (security exit ${r.code}).`);
      return true;
    },
  };
}

/** Replaces the key wherever it appears in `text`. */
export function redactKey(text: string, key: string | null | undefined): string {
  return key ? text.split(key).join("[REDACTED]") : text;
}
