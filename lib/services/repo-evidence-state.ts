/**
 * The read-only state behind repository findings recorded as evidence
 * (M11.3; docs/REPO_ASSESSMENT.md): which findings a later scan no longer
 * sees or sees changed (stale, M11.2), and which repo-scan evidence items need
 * re-checking because their backing finding was rejected, went stale or was
 * re-reviewed in a later scan. Everything here is computed on read; nothing is
 * written, and an evidence item is never deleted or unlinked by it.
 *
 * Kept free of lib/services/compliance so the gap analysis (systemGapView)
 * can use it without an import cycle.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { diffFindings } from "@/lib/repo-scan/diff";

export const FINDING_STATUS_LABELS: Record<string, string> = {
  observed: "Observed (unreviewed)",
  inferred: "Inferred (unreviewed)",
  confirmed: "Confirmed",
  rejected: "Rejected",
  needs_clarification: "Needs clarification",
  stale: "Stale",
};

/** The origin of an evidence item recorded from a repository finding. */
export const REPO_EVIDENCE_ORIGIN = "repo-scan";

/** The caveat every repo-scan evidence item carries (its description starts with it). */
export const TECHNICAL_ONLY_CAVEAT = "Technical presence observed in source at this commit; operational effectiveness and legal sufficiency not established";

export const isRepoEvidence = (e: Pick<typeof s.evidenceItems.$inferSelect, "origin">) => e.origin === REPO_EVIDENCE_ORIGIN;

/** How people see where a repo location points: "<connection label> @ <12-character SHA>" ("no git commit" for a file-system scan). */
export const repoSourceLabel = (label: string, commitSha: string | null) => `${label} @ ${commitSha ? commitSha.slice(0, 12) : "no git commit"}`;

/** For each repo-scan evidence item whose scan still exists: repoSourceLabel of that scan's connection and commit. Reads only. */
export function repoEvidenceSources(db: DB, items: Pick<typeof s.evidenceItems.$inferSelect, "id" | "origin" | "repoScanId">[]): Map<number, string> {
  const repo = items.filter((e) => isRepoEvidence(e) && e.repoScanId !== null);
  if (!repo.length) return new Map();
  const scans = db
    .select({ id: s.repoScans.id, commitSha: s.repoScans.commitSha, label: s.repoConnections.label })
    .from(s.repoScans)
    .innerJoin(s.repoConnections, eq(s.repoConnections.id, s.repoScans.connectionId))
    .where(inArray(s.repoScans.id, [...new Set(repo.map((e) => e.repoScanId!))]))
    .all();
  const byScan = new Map(scans.map((x) => [x.id, repoSourceLabel(x.label, x.commitSha)]));
  return new Map(repo.flatMap((e) => (byScan.has(e.repoScanId!) ? [[e.id, byScan.get(e.repoScanId!)!] as const] : [])));
}

type FindingRow = typeof s.repoFindings.$inferSelect;
type ScanRow = typeof s.repoScans.$inferSelect;

const scanById = (db: DB, id: number): ScanRow | null => db.select().from(s.repoScans).where(eq(s.repoScans.id, id)).get() ?? null;
const findingsOf = (db: DB, scanId: number): FindingRow[] => db.select().from(s.repoFindings).where(eq(s.repoFindings.scanId, scanId)).orderBy(s.repoFindings.id).all();
const latestCompleted = (db: DB, connectionId: number): ScanRow | null =>
  db.select().from(s.repoScans).where(and(eq(s.repoScans.connectionId, connectionId), eq(s.repoScans.status, "completed"))).orderBy(desc(s.repoScans.id)).get() ?? null;

/** For each finding of a scan that the connection's latest completed scan sees unchanged: that later finding. */
type Later = { laterScanId: number; stale: Map<number, string>; counterpart: Map<number, FindingRow> };

function laterView(db: DB, scanId: number): Later | null {
  const scan = scanById(db, scanId);
  if (scan?.status !== "completed") return null;
  const latest = latestCompleted(db, scan.connectionId);
  if (!latest || latest.id <= scan.id) return null;
  const stale = new Map<number, string>();
  const counterpart = new Map<number, FindingRow>();
  for (const e of diffFindings(findingsOf(db, scan.id), findingsOf(db, latest.id))) {
    if (e.kind === "removed") stale.set(e.before!.id, `not seen in scan #${latest.id}`);
    else if (e.kind === "changed") stale.set(e.before!.id, `changed in scan #${latest.id}`);
    else if (e.kind === "unchanged") counterpart.set(e.before!.id, e.after!);
  }
  return { laterScanId: latest.id, stale, counterpart };
}

/**
 * The scan's findings that the connection's latest completed scan no longer
 * sees, or sees changed: shown as stale in this scan's view, with the reason
 * ("not seen in scan #N" / "changed in scan #N"). Computed, never stored — the
 * finding keeps its review status, and a record confirmed from it is not
 * changed. Empty when this scan is the latest completed one.
 */
export function staleFindings(db: DB, scanId: number): Map<number, { laterScanId: number; reason: string }> {
  const v = laterView(db, scanId);
  return new Map(v ? [...v.stale].map(([id, reason]) => [id, { laterScanId: v.laterScanId, reason }]) : []);
}

/**
 * Why each repo-scan evidence item needs re-checking (an empty list, or no
 * entry, when it does not): its backing finding no longer exists, is no
 * longer confirmed, is stale in the latest scan, or the same finding in the
 * latest scan was reviewed as something other than confirmed. User-recorded
 * items have no entry. Reads only.
 */
export function evidenceRecheck(db: DB, items: Pick<typeof s.evidenceItems.$inferSelect, "id" | "origin" | "repoFindingId">[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const repo = items.filter((e) => isRepoEvidence(e) && e.repoFindingId !== null);
  if (!repo.length) return out;
  const ids = [...new Set(repo.map((e) => e.repoFindingId!))];
  const findings = new Map(db.select().from(s.repoFindings).where(inArray(s.repoFindings.id, ids)).all().map((f) => [f.id, f]));
  const views = new Map<number, Later | null>();
  const view = (scanId: number) => {
    if (!views.has(scanId)) views.set(scanId, laterView(db, scanId));
    return views.get(scanId)!;
  };
  for (const e of repo) {
    const ref = `F${e.repoFindingId}`;
    const f = findings.get(e.repoFindingId!);
    if (!f) {
      out.set(e.id, [`backing finding ${ref} no longer exists`]);
      continue;
    }
    const reasons: string[] = [];
    if (f.status !== "confirmed") reasons.push(`backing finding ${ref} now ${(FINDING_STATUS_LABELS[f.status] ?? f.status).toLowerCase()}`);
    const v = view(f.scanId);
    const stale = v?.stale.get(f.id);
    if (stale) reasons.push(`backing finding ${ref} ${stale}`);
    const later = v?.counterpart.get(f.id);
    if (later && later.status !== "confirmed") reasons.push(`the same finding in scan #${v!.laterScanId} (F${later.id}) is ${(FINDING_STATUS_LABELS[later.status] ?? later.status).toLowerCase()}`);
    out.set(e.id, reasons);
  }
  return out;
}
