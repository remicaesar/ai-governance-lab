import { tideWorkspace } from "@/lib/db/workspace";
import { aibomResponse } from "@/lib/http/aibom-response";
import { pullRequestAibom } from "@/lib/services/aibom";

/**
 * A TIDE pull request's AI-BOM, CycloneDX 1.6 JSON (M5, docs/AIBOM.md): the
 * components its latest check (or ?run=) reports as added or changed. Read
 * only. Not a public path: in hosted mode it needs the login like every page.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; number: string }> }) {
  const { id, number } = await params;
  const repoId = Number(id);
  const n = Number(number);
  const rawRun = new URL(req.url).searchParams.get("run");
  const runId = rawRun === null ? undefined : Number(rawRun);
  if (!Number.isInteger(repoId) || repoId <= 0 || !Number.isInteger(n) || n <= 0 || (runId !== undefined && (!Number.isInteger(runId) || runId <= 0))) return new Response("No such pull request.", { status: 404 });
  return aibomResponse(pullRequestAibom(tideWorkspace().db, repoId, n, { runId }));
}
