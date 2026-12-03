/**
 * AI-BOM downloads from the app (M5, docs/AIBOM.md): a repository scan's
 * reviewed findings, and a TIDE pull request's latest check, as CycloneDX 1.6
 * JSON built by lib/repo-scan/aibom.ts. Reads only: nothing is written, and
 * the download is made on request, never stored.
 *
 * - A scan: its confirmed findings only, each labelled with its review
 *   status. Only a completed scan; a failed or
 *   cancelled scan's findings are partial. The same route serves TIDE's
 *   repository page, which offers the latest completed scan of the
 *   repository's linked connection (TIDE keeps its scans in its own file).
 * - A pull request: TIDE stores a check's changes, not the full scan, so the
 *   AI-BOM covers what the latest counted check reports as added or changed
 *   (removed ones are left out) and says so; the rest of the repository is
 *   not in it. It is unreviewed: a TIDE decision accepts a risk or asks for a
 *   fix, it does not confirm a finding.
 */
import type { DB } from "@/lib/db/open";
import { safeFilename } from "@/lib/exports/markdown";
import { AIBOM_EXTENSION, aibomJson, buildAibom, selectForAibom, type AibomFinding } from "@/lib/repo-scan/aibom";
import * as ra from "@/lib/services/repo-assessment";
import { getTrackedRepository } from "@/lib/services/tide";
import { pullRequestDetail } from "@/lib/services/tide-tracking";

export type AibomDownload = { filename: string; text: string; components: number; services: number };
export type AibomResult = { ok: true; download: AibomDownload } | { ok: false; status: 404 | 409; message: string };

type Opts = { timestamp?: Date; filenamePrefix?: string; heightened?: boolean };

const download = (filename: string, bom: ReturnType<typeof buildAibom>): AibomDownload => ({ filename, text: aibomJson(bom), components: bom.components.length, services: bom.services.length });

/** A scan's AI-BOM of its confirmed findings. `heightened` keeps the connection's label out of the file name (a matter under heightened confidentiality). */
export function scanAibom(db: DB, scanId: number, opts: Opts = {}): AibomResult {
  const scan = ra.getScan(db, scanId);
  if (!scan) return { ok: false, status: 404, message: "No such scan." };
  if (scan.status !== "completed") return { ok: false, status: 409, message: `Scan #${scan.id} is ${scan.status}, not completed: its findings are partial, so no AI-BOM is made from it.` };
  const conn = ra.getConnection(db, scan.connectionId, { includeRemoved: true });
  const findings: AibomFinding[] = selectForAibom(ra.listFindings(db, scan.id));
  const bom = buildAibom({
    findings,
    repository: { name: conn?.label ?? `connection ${scan.connectionId}`, commitSha: scan.commitSha, branch: scan.branch || undefined, uncommittedChanges: scan.worktreeDirty, sourceUrl: conn?.kind === "github" ? conn.sourceUrl : undefined },
    scannerVersion: scan.scannerVersion,
    selection: `confirmed findings only of scan #${scan.id}`,
    reviewScope: "confirmed: findings the reviewer confirmed in the app; the whole repository as scanned",
    limitsHit: scan.limitsHit,
    timestamp: opts.timestamp ?? new Date(),
  });
  const who = opts.heightened || !conn ? `connection-${scan.connectionId}` : safeFilename(conn.label);
  return { ok: true, download: download(`${opts.filenamePrefix ?? ""}aibom-${who}-scan-${scan.id}-confirmed${AIBOM_EXTENSION}`, bom) };
}

/** The latest completed scan of a TIDE repository's linked connection, or null when it has none. */
export function tideRepositoryScan(db: DB, repoId: number): ra.ScanRow | null {
  const repo = getTrackedRepository(db, repoId);
  return repo?.connectionId ? ra.latestCompletedScan(db, repo.connectionId) : null;
}

/** A pull request's AI-BOM from its latest counted check (or `runId`): the added and changed components only. */
export function pullRequestAibom(db: DB, repoId: number, number: number, opts: Opts & { runId?: number } = {}): AibomResult {
  const repo = getTrackedRepository(db, repoId);
  const d = repo ? pullRequestDetail(db, repo.id, number, { runId: opts.runId }) : null;
  if (!repo || !d) return { ok: false, status: 404, message: "No such pull request." };
  const run = d.run;
  if (!run || run.outcome === "error") return { ok: false, status: 409, message: "This pull request has no completed check yet." };
  const listed = Object.values(d.groups).flat().map((x) => x.change);
  const present = listed.filter((c) => c.kind !== "removed");
  const removed = listed.length - present.length;
  const findings: AibomFinding[] = present.map((c) => ({ detectorId: c.detectorId, category: c.category, subject: c.subject, filePath: c.filePath, lineStart: c.lineStart, evidence: c.evidence, context: c.context || null }));
  const limits = [...run.limitsHit];
  if (run.low > d.groups.low.length) limits.push(`the Action listed ${d.groups.low.length} of ${run.low} low-significance changes`);
  const bom = buildAibom({
    findings,
    repository: { name: repo.fullName, commitSha: run.headSha, branch: d.pr.headRef || undefined, sourceUrl: `https://github.com/${repo.fullName}` },
    scannerVersion: run.scannerVersion || "unknown",
    selection: `what TIDE check #${run.id} of pull request #${d.pr.number} reports as added or changed${run.baseSha ? ` against ${run.baseSha.slice(0, 12)}` : ""}, unreviewed; components the pull request does not touch are not here${removed ? `, and ${removed} removed one(s) are left out` : ""}`,
    reviewScope: "unreviewed: TIDE check changes only (the pull request's added and changed findings, not the whole repository)",
    limitsHit: limits,
    timestamp: opts.timestamp ?? new Date(),
  });
  return { ok: true, download: download(`aibom-${safeFilename(repo.fullName)}-pr-${d.pr.number}-check-${run.id}${AIBOM_EXTENSION}`, bom) };
}
