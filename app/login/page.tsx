import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/hosted/gate";
import { hostedState } from "@/lib/hosted/server";

export const metadata = { title: "Log in" };

const ERRORS: Record<string, string> = {
  invalid: "That password is not right.",
  rate: "Too many failed attempts. Wait fifteen minutes and try again.",
};

/** The hosted demo's login (AIGL_HOSTED=1). Locally there is no login, so this page sends you to the dashboard. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next);
  const state = await hostedState();
  if (!state.hosted) redirect("/dashboard");
  if (state.authed) redirect(next);
  const error = sp.error ? ERRORS[sp.error] : undefined;
  return (
    <div className="mx-auto mt-6 max-w-sm">
      <h1 className="h1">AI Governance Lab</h1>
      <p className="mt-1.5 text-sm text-muted">Hosted demo. Enter the demo password to continue.</p>
      <form action="/api/auth/login" method="post" className="card mt-5 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input id="password" name="password" type="password" className="input" autoComplete="current-password" required autoFocus />
        </div>
        {error ? (
          <p className="text-sm text-bad" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn-primary">
          Log in
        </button>
      </form>
    </div>
  );
}
