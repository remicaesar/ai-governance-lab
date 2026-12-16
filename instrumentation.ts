import { PHASE_PRODUCTION_BUILD } from "next/constants";

/** Archive this deployment's checker on the data volume before serving requests. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return;
  const { readChecker, recordCheckerBuild } = await import("@/lib/tide/checker");
  if (!readChecker()) return;
  const { getTideDb } = await import("@/lib/db");
  recordCheckerBuild(getTideDb());
}
