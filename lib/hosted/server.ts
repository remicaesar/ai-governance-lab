/** Hosted-mode state for Server Components: whether the demo is on and whether this request carries a valid session. */
import "server-only";
import { cookies } from "next/headers";
import { isHostedMode, readHostedConfig } from "./config";
import { SESSION_COOKIE, verifySession } from "./session";

export type HostedState = { hosted: false } | { hosted: true; authed: boolean };

export async function hostedState(): Promise<HostedState> {
  if (!isHostedMode()) return { hosted: false };
  let secret: string;
  try {
    const config = readHostedConfig(process.env);
    if (config.mode !== "hosted") return { hosted: false };
    secret = config.sessionSecret;
  } catch {
    return { hosted: true, authed: false };
  }
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return { hosted: true, authed: verifySession(token, secret) };
}
