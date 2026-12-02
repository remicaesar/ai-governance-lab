/**
 * Hosted demo mode (docs/DEPLOY_RAILWAY.md). Off unless AIGL_HOSTED=1: with
 * no hosted variables set the app is the local, login-free app it has always
 * been. On, it needs a demo password hash, a session secret and an absolute
 * data directory (the persistent volume), and refuses to run without them.
 *
 * Pure: reads only the environment object it is given.
 */
import path from "node:path";
import { isPasswordHash } from "./password-format";

export type Env = Record<string, string | undefined>;

export type HostedConfig = { mode: "local" } | { mode: "hosted"; passwordHash: string; sessionSecret: string; dataDir: string };

export const MIN_SECRET_LENGTH = 32;

export class HostedConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Hosted mode (AIGL_HOSTED=1) is misconfigured:\n- ${problems.join("\n- ")}\nSee docs/DEPLOY_RAILWAY.md.`);
    this.name = "HostedConfigError";
  }
}

/** True when AIGL_HOSTED asks for hosted mode; throws on a value that is neither on nor off. */
export function hostedRequested(env: Env): boolean {
  const v = (env.AIGL_HOSTED ?? "").trim().toLowerCase();
  if (v === "" || v === "0" || v === "false") return false;
  if (v === "1" || v === "true") return true;
  throw new HostedConfigError([`AIGL_HOSTED must be 1 (hosted demo) or unset (local), got "${env.AIGL_HOSTED}".`]);
}

export function readHostedConfig(env: Env): HostedConfig {
  if (!hostedRequested(env)) return { mode: "local" };
  const problems: string[] = [];
  const passwordHash = (env.AIGL_DEMO_PASSWORD_HASH ?? "").trim();
  const sessionSecret = env.AIGL_SESSION_SECRET ?? "";
  const dataDir = (env.AIGL_DATA_DIR ?? "").trim();
  if (!passwordHash) problems.push("AIGL_DEMO_PASSWORD_HASH is not set (generate it with `npm run hosted:hash-password`).");
  else if (!isPasswordHash(passwordHash)) problems.push("AIGL_DEMO_PASSWORD_HASH is not a password hash; generate one with `npm run hosted:hash-password` (never put the password itself here).");
  if (!sessionSecret) problems.push("AIGL_SESSION_SECRET is not set (generate it with `openssl rand -base64 48`).");
  else if (sessionSecret.length < MIN_SECRET_LENGTH) problems.push(`AIGL_SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
  if (!dataDir) problems.push("AIGL_DATA_DIR is not set (point it at the persistent volume, e.g. /data).");
  else if (!path.isAbsolute(dataDir)) problems.push("AIGL_DATA_DIR must be an absolute path (the volume's mount path, e.g. /data).");
  if (problems.length) throw new HostedConfigError(problems);
  return { mode: "hosted", passwordHash, sessionSecret, dataDir };
}

/** Hosted mode is on (whether or not it is correctly configured). Never throws: an unknown AIGL_HOSTED value counts as on, so it fails closed. */
export function isHostedMode(env: Env = process.env): boolean {
  try {
    return hostedRequested(env);
  } catch {
    return true;
  }
}
