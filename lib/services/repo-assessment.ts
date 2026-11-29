/**
 * Repository assessment (M11.1; docs/REPO_ASSESSMENT.md): connect a local
 * repository, scan it with the deterministic scanner (lib/repo-scan), review
 * each finding, and confirm the reviewed candidate into the inventory.
 *
 * M11.2 adds rescans: a scan is compared with the connection's previous
 * completed scan by fingerprint (lib/repo-scan/diff.ts); a review is carried
 * forward only to an unchanged finding and says so (carriedFromFindingId);
 * a finding a later scan no longer sees, or sees changed, is shown as stale,
 * computed on read,
 * never written over its review; and governance-significant changes behind a
 * confirmed inventory record are only ever proposed for reassessment.
 *
 * Every function takes the workspace's `db`, so a client repository's
 * connection, scans, findings and link live only in that matter's file. Every
 * change writes an audit row in the same transaction. Nothing reaches
 * ai_systems without confirmCandidate, which a person triggers by submitting
 * the confirm form; a scan never changes a finding's review status, and a
 * finding never changes the inventory by itself.
 */
import { and, desc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import path from "node:path";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import type { FieldOrigin } from "@/lib/db/schema";
import { auditActor, inTransaction, recordAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { countDiff, diffFindings, type DiffCounts, type DiffEntry } from "@/lib/repo-scan/diff";
import { proposeCandidate, repoScanAnswers, type CandidateProposal, type ReviewedFinding } from "@/lib/repo-scan/group";
import { fingerprint, scanRepository, type ScanOptions } from "@/lib/repo-scan/scan";
import { SCANNER_VERSION, type FindingCategory, type RawFinding } from "@/lib/repo-scan/types";
import { resolveRoot } from "@/lib/repo-scan/walk";

export type ConnectionRow = typeof s.repoConnections.$inferSelect;
export type ScanRow = typeof s.repoScans.$inferSelect;
export type FindingRow = typeof s.repoFindings.$inferSelect;
export type LinkRow = typeof s.repoSystemLinks.$inferSelect;

export const REVIEW_DECISIONS = ["confirmed", "rejected", "needs_clarification"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
export const FINDING_STATUS_LABELS: Record<string, string> = {
  observed: "Observed (unreviewed)",
  inferred: "Inferred (unreviewed)",
  confirmed: "Confirmed",
  rejected: "Rejected",
  needs_clarification: "Needs clarification",
  stale: "Stale",
};
export const SCAN_STATUS_LABELS: Record<string, string> = { running: "Running", completed: "Completed", failed: "Failed", cancelled: "Cancelled" };

/** AIGL_REPO_ROOTS: an optional list of directories (path-delimited) a connection must lie inside. */
export function allowedRootsFromEnv(env: Record<string, string | undefined> = process.env): string[] {
  return (env.AIGL_REPO_ROOTS ?? "")
    .split(path.delimiter)
    .map((x) => x.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------- connections

const connectionInput = z.object({
  label: z.string().trim().max(200).default(""),
  localPath: z.string().trim().min(1, "Give the repository's absolute path.").max(4000),
  organizationId: z.number().int().positive().nullable().default(null),
});

export async function addConnection(db: DB, input: z.input<typeof connectionInput>, opts: { allowedRoots?: string[] } = {}): Promise<ConnectionRow> {
  const v = connectionInput.parse(input);
  const root = await resolveRoot(v.localPath, opts.allowedRoots ?? allowedRootsFromEnv());
  if (v.organizationId !== null && !c.getOrganization(db, v.organizationId)) throw new Error("Unknown organisation.");
  const existing = listConnections(db).find((x) => x.localPath === root);
  if (existing) throw new Error(`That repository is already connected as "${existing.label}".`);
  return inTransaction(db, (tx) => {
    const row = tx
      .insert(s.repoConnections)
      .values({ label: v.label || path.basename(root), kind: "local", localPath: root, organizationId: v.organizationId })
      .returning()
      .get();
    recordAudit(tx, "repo_connection", row.id, "create", null, row);
    return row;
  });
}

export function listConnections(db: DB): ConnectionRow[] {
  return db.select().from(s.repoConnections).where(isNull(s.repoConnections.removedAt)).orderBy(s.repoConnections.id).all();
}

/** A connection, removed ones included only when asked (a report still names a removed repository). */
export function getConnection(db: DB, id: number, opts: { includeRemoved?: boolean } = {}): ConnectionRow | null {
  const row = db.select().from(s.repoConnections).where(eq(s.repoConnections.id, id)).get();
  return row && (opts.includeRemoved || !row.removedAt) ? row : null;
}

/** Removes a connection from the list; its scans, findings and links are kept for the record. */
export function removeConnection(db: DB, id: number): boolean {
  const before = getConnection(db, id);
  if (!before) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.repoConnections).set({ removedAt: new Date().toISOString() }).where(eq(s.repoConnections.id, id)).returning().get();
    recordAudit(tx, "repo_connection", id, "delete", before, after);
    return true;
  });
}

// ---------------------------------------------------------------- scans

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Unexpected error.").slice(0, 1000);

/**
 * Runs the scanner over a connection and stores the result. The scan row is
 * written first (status running) and finished as completed, cancelled or
 * failed; a completed scan's findings are stored unreviewed (status = their
 * basis). The repository is read again from its stored real path; if that
 * path now resolves elsewhere (a swapped symlink), the scan fails.
 *
 * When the connection has an earlier completed scan, the new findings are
 * compared with it: an unchanged finding (same fingerprint, line range,
 * evidence, detector version, basis and confidence) inherits that finding's
 * review, with carriedFromFindingId naming it; an added or changed finding
 * starts unreviewed. Nothing in the earlier scan, and nothing in the
 * inventory, is written.
 */
export async function runScan(db: DB, connectionId: number, opts: ScanOptions = {}): Promise<ScanRow> {
  const conn = getConnection(db, connectionId);
  if (!conn) throw new Error("Unknown repository connection.");
  const started = db.insert(s.repoScans).values({ connectionId, scannerVersion: SCANNER_VERSION, status: "running" }).returning().get();
  const finish = (values: Partial<typeof s.repoScans.$inferInsert>, findings: (typeof s.repoFindings.$inferInsert)[] = []) =>
    inTransaction(db, (tx) => {
      for (const f of findings) tx.insert(s.repoFindings).values(f).run();
      const row = tx
        .update(s.repoScans)
        .set({ ...values, finishedAt: new Date().toISOString() })
        .where(eq(s.repoScans.id, started.id))
        .returning()
        .get();
      recordAudit(tx, "repo_scan", row.id, "create", null, row);
      return row;
    });
  try {
    const r = await scanRepository(conn.localPath, { ...opts, allowedRoots: opts.allowedRoots ?? allowedRootsFromEnv() });
    if (r.root !== conn.localPath) throw new Error("The repository path now resolves to a different directory; reconnect it if that is intended.");
    const meta = { mode: r.mode, commitSha: r.commitSha, branch: r.branch, worktreeDirty: r.worktreeDirty, filesScanned: r.filesScanned, filesSkipped: r.filesSkipped, skipped: r.skipped, limitsHit: r.limitsHit, notes: r.notes };
    if (r.cancelled) return finish({ ...meta, status: "cancelled" });
    const rows: (typeof s.repoFindings.$inferInsert & RawFinding)[] = r.findings.map((f) => ({ ...f, scanId: started.id, status: f.basis, fingerprint: fingerprint(f) }));
    const prev = previousCompletedScan(db, started.id);
    if (prev) {
      const diff = diffFindings(listFindings(db, prev.id), rows);
      let carried = 0;
      for (const e of diff) {
        if (e.kind !== "unchanged" || !REVIEWED.has(e.before!.status)) continue;
        const b = e.before!;
        Object.assign(e.after!, { status: b.status, reviewNote: b.reviewNote, reviewedBy: b.reviewedBy, reviewedAt: b.reviewedAt, carriedFromFindingId: b.id });
        carried++;
      }
      const n = countDiff(diff);
      meta.notes = [
        ...meta.notes,
        `Compared with scan #${prev.id} (${prev.commitSha ? `commit ${prev.commitSha.slice(0, 12)}` : "no commit"}): ${n.added} added, ${n.removed} removed, ${n.changed} changed, ${n.unchanged} unchanged; ${carried} review(s) carried forward to unchanged findings. Added and changed findings start unreviewed.`,
      ];
    }
    return finish({ ...meta, status: "completed" }, rows);
  } catch (e) {
    return finish({ status: opts.signal?.aborted ? "cancelled" : "failed", error: errorText(e) });
  }
}

export function listScans(db: DB, connectionId: number): ScanRow[] {
  return db.select().from(s.repoScans).where(eq(s.repoScans.connectionId, connectionId)).orderBy(desc(s.repoScans.id)).all();
}

export function getScan(db: DB, id: number): ScanRow | null {
  return db.select().from(s.repoScans).where(eq(s.repoScans.id, id)).get() ?? null;
}

/** The connection's latest completed scan before this one, or null. */
export function previousCompletedScan(db: DB, scanId: number): ScanRow | null {
  const scan = getScan(db, scanId);
  if (!scan) return null;
  return (
    db
      .select()
      .from(s.repoScans)
      .where(and(eq(s.repoScans.connectionId, scan.connectionId), eq(s.repoScans.status, "completed"), lt(s.repoScans.id, scanId)))
      .orderBy(desc(s.repoScans.id))
      .get() ?? null
  );
}

/** The connection's latest completed scan, or null. */
export function latestCompletedScan(db: DB, connectionId: number): ScanRow | null {
  return db.select().from(s.repoScans).where(and(eq(s.repoScans.connectionId, connectionId), eq(s.repoScans.status, "completed"))).orderBy(desc(s.repoScans.id)).get() ?? null;
}

// ---------------------------------------------------------------- findings and review

export function listFindings(db: DB, scanId: number): FindingRow[] {
  return db.select().from(s.repoFindings).where(eq(s.repoFindings.scanId, scanId)).orderBy(s.repoFindings.id).all();
}

export function getFinding(db: DB, id: number): FindingRow | null {
  return db.select().from(s.repoFindings).where(eq(s.repoFindings.id, id)).get() ?? null;
}

const reviewInput = z.object({ decision: z.enum(REVIEW_DECISIONS), note: z.string().trim().max(2000).default("") });

/** Records a person's decision on a finding. Rejecting or asking for clarification needs a reason. */
export function reviewFinding(db: DB, id: number, input: z.input<typeof reviewInput>): FindingRow {
  const v = reviewInput.parse(input);
  const before = getFinding(db, id);
  if (!before) throw new Error("Unknown finding.");
  if (v.decision !== "confirmed" && !v.note) throw new Error(v.decision === "rejected" ? "Give a reason for rejecting the finding." : "Say what needs clarifying (a reason is required).");
  return inTransaction(db, (tx) => {
    const after = tx
      .update(s.repoFindings)
      .set({ status: v.decision, reviewNote: v.note, reviewedBy: auditActor(tx), reviewedAt: new Date().toISOString() })
      .where(eq(s.repoFindings.id, id))
      .returning()
      .get();
    recordAudit(tx, "repo_finding", id, "update", before, after);
    return after;
  });
}

/** Review states a person sets; only these are carried forward to an unchanged finding. */
const REVIEWED = new Set<string>(REVIEW_DECISIONS);

const asReviewed = (f: FindingRow): ReviewedFinding => ({ ...f, category: f.category as FindingCategory, confidence: f.confidence as ReviewedFinding["confidence"], basis: f.basis as ReviewedFinding["basis"] });

/** The candidate inventory record proposed from a scan's confirmed findings. */
export function candidateFor(db: DB, scanId: number): CandidateProposal {
  return proposeCandidate(listFindings(db, scanId).map(asReviewed));
}

// ---------------------------------------------------------------- confirm into the inventory

/** The live link for a scan (one candidate per scan in M11.1), if its system still exists. */
export function linkForScan(db: DB, scanId: number): LinkRow | null {
  const rows = db.select().from(s.repoSystemLinks).where(eq(s.repoSystemLinks.scanId, scanId)).orderBy(desc(s.repoSystemLinks.id)).all();
  return rows.find((l) => c.getSystem(db, l.systemId)) ?? null;
}

const sameText = (a: string, b: string) => a.replace(/\r\n?/g, "\n").trim() === b.replace(/\r\n?/g, "\n").trim();

const SYSTEM_KEYS = Object.keys(c.systemInputSchema.shape).filter((k) => k !== "organizationId");

/**
 * Creates the inventory record a reviewer submitted from a scan, in one
 * transaction: the ai_systems row (origin "repo-scan", provenance naming the
 * scan and commit), a component per proposed model, agent, tool and service,
 * the link with each field's origin, and a first screening pre-filled only
 * with the technical facts confirmed findings establish (repoScanAnswers).
 */
export function confirmCandidate(db: DB, scanId: number, input: z.input<typeof c.systemInputSchema>, today = new Date().toISOString().slice(0, 10)): { systemId: number; linkId: number } {
  const scan = getScan(db, scanId);
  if (!scan) throw new Error("Unknown scan.");
  if (scan.status !== "completed") throw new Error("Only a completed scan can be confirmed into the inventory.");
  const existing = linkForScan(db, scanId);
  if (existing) throw new Error(`This scan has already been confirmed into the inventory (${c.getSystem(db, existing.systemId)?.name ?? `system #${existing.systemId}`}).`);
  const findings = listFindings(db, scanId).map(asReviewed);
  const confirmed = findings.filter((f) => f.status === "confirmed");
  if (!confirmed.length) throw new Error("Confirm at least one finding first: this scan has no confirmed finding to build an inventory entry from.");
  const conn = getConnection(db, scan.connectionId, { includeRemoved: true })!;
  const proposal = proposeCandidate(findings);
  const v = c.systemInputSchema.parse(input);

  const fieldOrigins: Record<string, FieldOrigin> = {};
  for (const k of SYSTEM_KEYS) {
    const value = String((v as Record<string, unknown>)[k] ?? "");
    if (!value.trim() || (k === "euNexus" && value === "unknown") || (k === "lifecycleStage" && value === "planned" && !(input as Record<string, unknown>).lifecycleStage)) continue;
    const p = proposal.fields[k as keyof CandidateProposal["fields"]];
    fieldOrigins[k] = p && sameText(p.value, value) ? { origin: "finding", findingIds: p.findingIds, verified: p.verified } : { origin: "user", findingIds: [], verified: false };
  }
  const commit = scan.commitSha ? `commit ${scan.commitSha}${scan.worktreeDirty === "yes" ? " (with uncommitted changes)" : ""}` : "no commit (file-system scan)";
  const provenance = `Repo scan #${scan.id} of "${conn.label}" @ ${commit}, confirmed on ${today}. Fields marked "from finding" rest on reviewed findings; confirm them before relying on this record.`;

  return inTransaction(db, (tx) => {
    const sys = c.createSystem(tx, v, "repo-scan", provenance);
    for (const comp of proposal.components) c.addComponent(tx, sys.id, { name: comp.name, kind: comp.kind, supplier: comp.supplier, description: comp.description });
    const link = tx.insert(s.repoSystemLinks).values({ scanId, systemId: sys.id, findingIds: proposal.findingIds, fieldOrigins }).returning().get();
    recordAudit(tx, "repo_system_link", link.id, "create", null, link);
    c.saveClassification(
      tx,
      sys.id,
      repoScanAnswers(findings),
      `Pre-filled from repo scan — confirm each answer (scan #${scan.id}, ${today}). Only technical facts backed by a confirmed finding are answered (built on a general-purpose model, personal data in the schema, payment actions); jurisdiction, nexus, role, intended purpose, affected persons and sector questions are left unanswered for the reviewer.`,
    );
    return { systemId: sys.id, linkId: link.id };
  });
}

export type CheckedOrigin = FieldOrigin & { lapsed: { id: number; status: string }[] };

/**
 * The confirm-time field origins checked against the backing findings'
 * current review status: a field whose backing finding is no longer confirmed
 * is not verified and lists that finding under `lapsed`. Nothing is written;
 * the stored snapshot and the inventory record stay as confirmed.
 */
export function checkFieldOrigins(link: LinkRow, findings: FindingRow[]): Record<string, CheckedOrigin> {
  const status = new Map(findings.map((f) => [f.id, f.status]));
  return Object.fromEntries(
    Object.entries(link.fieldOrigins).map(([k, o]) => {
      const lapsed = o.findingIds.filter((id) => status.get(id) !== "confirmed").map((id) => ({ id, status: status.get(id) ?? "missing" }));
      return [k, { ...o, verified: o.verified && !lapsed.length, lapsed }];
    }),
  );
}

/** "backing finding F3 now rejected - re-check this field", one per lapsed finding. */
export const lapsedText = (o: CheckedOrigin) => o.lapsed.map((x) => `backing finding F${x.id} now ${(FINDING_STATUS_LABELS[x.status] ?? x.status).toLowerCase()} - re-check this field`).join("; ");

/** The latest scan link of a system, with its scan, connection (removed or not) and the scan's findings. */
export function linkForSystem(db: DB, systemId: number): { link: LinkRow; scan: ScanRow; connection: ConnectionRow; findings: FindingRow[] } | null {
  const link = db.select().from(s.repoSystemLinks).where(eq(s.repoSystemLinks.systemId, systemId)).orderBy(desc(s.repoSystemLinks.id)).get();
  if (!link) return null;
  const scan = getScan(db, link.scanId)!;
  const connection = getConnection(db, scan.connectionId, { includeRemoved: true })!;
  return { link, scan, connection, findings: listFindings(db, scan.id) };
}

/** Systems created from a connection's scans (for the repositories page). */
export function systemsForConnection(db: DB, connectionId: number): { scanId: number; systemId: number; name: string }[] {
  return db
    .select({ scanId: s.repoSystemLinks.scanId, systemId: s.repoSystemLinks.systemId, name: s.aiSystems.name })
    .from(s.repoSystemLinks)
    .innerJoin(s.repoScans, eq(s.repoScans.id, s.repoSystemLinks.scanId))
    .innerJoin(s.aiSystems, and(eq(s.aiSystems.id, s.repoSystemLinks.systemId), isNull(s.aiSystems.deletedAt)))
    .where(eq(s.repoScans.connectionId, connectionId))
    .all();
}

// ---------------------------------------------------------------- rescan and diff (M11.2)

export type ScanDiff = { base: ScanRow; head: ScanRow; entries: DiffEntry<FindingRow>[]; counts: DiffCounts };

/** Compares an older completed scan (`baseId`) with a newer one (`headId`) of the same repository. Reads only. */
export function compareScans(db: DB, baseId: number, headId: number): ScanDiff {
  const base = getScan(db, baseId);
  const head = getScan(db, headId);
  if (!base || !head) throw new Error("Unknown scan.");
  if (base.connectionId !== head.connectionId) throw new Error("Only scans of the same repository can be compared.");
  if (base.status !== "completed" || head.status !== "completed") throw new Error("Only completed scans can be compared.");
  if (base.id >= head.id) throw new Error("Compare an earlier scan with a later one.");
  const entries = diffFindings(listFindings(db, base.id), listFindings(db, head.id));
  return { base, head, entries, counts: countDiff(entries) };
}

/** The scan compared with the connection's previous completed scan, or null when there is none (or the scan did not complete). */
export function compareWithPrevious(db: DB, scanId: number): ScanDiff | null {
  const scan = getScan(db, scanId);
  const prev = scan?.status === "completed" ? previousCompletedScan(db, scanId) : null;
  return prev ? compareScans(db, prev.id, scanId) : null;
}

/** For each finding of the scan whose review was carried from an earlier scan: where from, and the label to show. */
export function carriedReviews(db: DB, scanId: number): Map<number, { scanId: number; findingId: number; label: string }> {
  const out = new Map<number, { scanId: number; findingId: number; label: string }>();
  for (const f of listFindings(db, scanId)) {
    if (f.carriedFromFindingId === null) continue;
    const from = getFinding(db, f.carriedFromFindingId);
    if (from) out.set(f.id, { scanId: from.scanId, findingId: from.id, label: `carried from scan #${from.scanId}` });
  }
  return out;
}

/**
 * The scan's findings that the connection's latest completed scan no longer
 * sees, or sees changed: shown as stale in this scan's view, with the reason
 * ("not seen in scan #N" / "changed in scan #N"). Computed, never stored — the
 * finding keeps its review status, and a record confirmed from it is not
 * changed. Empty when this scan is the latest completed one.
 */
export function staleFindings(db: DB, scanId: number): Map<number, { laterScanId: number; reason: string }> {
  const out = new Map<number, { laterScanId: number; reason: string }>();
  const scan = getScan(db, scanId);
  if (scan?.status !== "completed") return out;
  const latest = latestCompletedScan(db, scan.connectionId);
  if (!latest || latest.id <= scan.id) return out;
  for (const e of compareScans(db, scan.id, latest.id).entries) {
    if (e.kind === "removed") out.set(e.before!.id, { laterScanId: latest.id, reason: `not seen in scan #${latest.id}` });
    else if (e.kind === "changed") out.set(e.before!.id, { laterScanId: latest.id, reason: `changed in scan #${latest.id}` });
  }
  return out;
}

export type Reassessment = {
  systemId: number;
  systemName: string;
  connection: ConnectionRow;
  /** The scan the inventory record was confirmed from. */
  base: ScanRow;
  /** The connection's latest completed scan. */
  head: ScanRow;
  /** The scan `changes` are counted from: while open, the latest completed scan that finished before the latest screening (the base when none did); otherwise the base. */
  from: ScanRow;
  /** High and medium significance changes from `from` to `head` only. */
  changes: DiffEntry<FindingRow>[];
  /** True while high or medium changes exist between the latest completed scan that finished before the system's latest screening (the base when none did) and the head. False when there is no screening. */
  open: boolean;
  screenedOn: string | null;
};

/**
 * A reassessment proposal for a system confirmed from a repository scan: the
 * high- and medium-significance changes up to the connection's latest
 * completed scan — while open, those since the screening was last saved (the
 * same range that opens it); once considered, those since the confirm-time
 * scan. A proposal only: nothing is written, the
 * inventory record and its screening are not changed. It is open while the
 * scans after the one the latest screening was saved on (the base when the
 * screening predates every later scan) add high- or medium-significance
 * changes; once a person re-runs (re-saves) the screening after the later
 * scan it shows as considered, and a rescan without further such changes does
 * not reopen it.
 */
export function reassessmentForSystem(db: DB, systemId: number): Reassessment | null {
  const sys = c.getSystem(db, systemId);
  const linked = sys ? linkForSystem(db, systemId) : null;
  if (!sys || !linked || linked.scan.status !== "completed") return null;
  const head = latestCompletedScan(db, linked.scan.connectionId);
  if (!head || head.id <= linked.scan.id) return null;
  const significant = (fromId: number) => compareScans(db, fromId, head.id).entries.filter((e) => e.significance === "high" || e.significance === "medium");
  const cls = c.latestClassification(db, systemId);
  let from = linked.scan;
  let changes = significant(from.id);
  let open = false;
  if (cls) {
    const screenedFrom =
      db
        .select()
        .from(s.repoScans)
        .where(and(eq(s.repoScans.connectionId, head.connectionId), eq(s.repoScans.status, "completed"), gte(s.repoScans.id, linked.scan.id), lte(s.repoScans.finishedAt, cls.createdAt)))
        .orderBy(desc(s.repoScans.id))
        .get() ?? linked.scan;
    const trigger = screenedFrom.id >= head.id ? [] : screenedFrom.id === from.id ? changes : significant(screenedFrom.id);
    if (trigger.length) [from, changes, open] = [screenedFrom, trigger, true];
  }
  if (!changes.length) return null;
  return { systemId, systemName: sys.name, connection: linked.connection, base: linked.scan, head, from, changes, open, screenedOn: cls?.createdAt ?? null };
}

/** The reassessment proposals that involve a scan, as the base, the scan the changes are counted from, or the later scan. */
export function reassessmentsForScan(db: DB, scanId: number): Reassessment[] {
  const scan = getScan(db, scanId);
  if (!scan) return [];
  const ids = [...new Set(systemsForConnection(db, scan.connectionId).map((x) => x.systemId))];
  return ids.map((id) => reassessmentForSystem(db, id)).filter((r): r is Reassessment => r !== null && (r.base.id === scanId || r.from.id === scanId || r.head.id === scanId));
}

/** "since scan #N, which this record was confirmed from", or the scan the screening was last saved after. */
export const changesSinceText = (r: Reassessment) =>
  r.from.id === r.base.id
    ? `since scan #${r.base.id}, which this record was confirmed from`
    : `since scan #${r.from.id}, the latest scan before the screening was last saved (this record was confirmed from scan #${r.base.id})`;

/** "removed: approval-gate:approveRefund (src/oversight/approval.ts) — Approval gate or oversight marker removed" */
export const changeText = (e: DiffEntry<FindingRow>) => {
  const f = (e.after ?? e.before)!;
  return `${e.kind}: ${f.subject} (${f.filePath}) — ${e.reason}`;
};

/**
 * The repository source of rescreen reasons (a sibling of rescreenReasons in
 * lib/services/obligation-catalogue.ts): non-empty while a reassessment
 * proposal is open for the system.
 */
export function repoRescreenReasons(db: DB, systemId: number): string[] {
  const r = reassessmentForSystem(db, systemId);
  if (!r?.open) return [];
  const commit = r.head.commitSha ? ` at commit ${r.head.commitSha.slice(0, 12)}` : "";
  const shown = r.changes.slice(0, 3).map(changeText).join("; ");
  const more = r.changes.length > 3 ? `; and ${r.changes.length - 3} more` : "";
  return [
    `repository scan #${r.head.id} of "${r.connection.label}"${commit} found ${r.changes.length} governance-significant change(s) ${changesSinceText(r)} (${shown}${more}); review the changes and re-run the screening if they affect it`,
  ];
}
