/** Archive this deployment's checker on the data volume before serving requests. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getTideDb } = await import("@/lib/db");
    const { recordCheckerBuild } = await import("@/lib/tide/checker");
    recordCheckerBuild(getTideDb());
  }
}
