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
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { realpathSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import type { FieldOrigin } from "@/lib/db/schema";
import { auditActor, changedFields, inTransaction, recordAudit } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { LABEL_KINDS, normaliseLabels, type CallGraphLabels, type LabelKind } from "@/lib/repo-scan/callgraph/labels";
import { countDiff, diffFindings, type DiffCounts, type DiffEntry } from "@/lib/repo-scan/diff";
import { proposeCandidate, repoScanAnswers, type CandidateProposal, type ReviewedFinding } from "@/lib/repo-scan/group";
import { fingerprint, scanRepository, type ScanOptions } from "@/lib/repo-scan/scan";
import { SCANNER_VERSION, contextOf, type FindingCategory, type RawFinding } from "@/lib/repo-scan/types";
import { resolveRoot, within } from "@/lib/repo-scan/walk";
import { isHostedMode } from "@/lib/hosted/config";
import * as ev from "@/lib/services/evidence";
import { FINDING_STATUS_LABELS, REPO_EVIDENCE_ORIGIN, TECHNICAL_ONLY_CAVEAT } from "@/lib/services/repo-evidence-state";

export type ConnectionRow = typeof s.repoConnections.$inferSelect;
export type ScanRow = typeof s.repoScans.$inferSelect;
export type FindingRow = typeof s.repoFindings.$inferSelect;
export type LinkRow = typeof s.repoSystemLinks.$inferSelect;

export const REVIEW_DECISIONS = ["confirmed", "rejected", "needs_clarification"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
export { FINDING_STATUS_LABELS, staleFindings, evidenceRecheck, TECHNICAL_ONLY_CAVEAT, isRepoEvidence, repoSourceLabel, repoEvidenceSources } from "@/lib/services/repo-evidence-state";
export const SCAN_STATUS_LABELS: Record<string, string> = { running: "Running", completed: "Completed", failed: "Failed", cancelled: "Cancelled" };

/**
 * AIGL_REPO_ROOTS: an optional list of directories (path-delimited) a connection must lie inside.
 * In hosted mode (AIGL_HOSTED=1) it defaults to the data directory (AIGL_DATA_DIR, the volume).
 */
export function allowedRootsFromEnv(env: Record<string, string | undefined> = process.env): string[] {
  const roots = (env.AIGL_REPO_ROOTS ?? "")
    .split(path.delimiter)
    .map((x) => x.trim())
    .filter(Boolean);
  if (roots.length || !isHostedMode(env)) return roots;
  return [(env.AIGL_DATA_DIR ?? "").trim()].filter(Boolean);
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
  const existing = listConnections(db).find((x) => connectionPath(db, x) === root);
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

/**
 * The folder holding the workspace's database (the data directory for the
 * study database, the matter's own folder for a matter). A github
 * connection's cached copy lives under it and is stored relative to it, so it
 * moves with the workspace (npm run data:relocate copies its repo-cache/).
 */
export function workspaceRoot(db: DB): string {
  const file = db.$client.name;
  if (!file || file === ":memory:") throw new Error("A GitHub connection needs a workspace stored in a file.");
  return realpathSync(path.dirname(path.resolve(file)));
}

/** The absolute path a connection is read from: a local connection's stored path, or a github connection's cached copy under its workspace folder. */
export function connectionPath(db: DB, conn: Pick<ConnectionRow, "kind" | "localPath">): string {
  return conn.kind === "github" ? path.join(workspaceRoot(db), conn.localPath) : conn.localPath;
}

/**
 * Checks, before anything is cloned, that a github connection for `url` may
 * be recorded at `localPath` (the cached copy's expected real path, which may
 * not exist yet): the URL is an https://github.com repository URL, the path lies
 * inside the allowlist (allowedRootsFromEnv) when there is one, and no other connection in this workspace
 * uses that folder. Returns the existing github connection for the same URL
 * (GitHub names are case-insensitive), if any.
 */
export async function checkGithubConnection(db: DB, input: { url: string; localPath: string }, opts: { allowedRoots?: string[] } = {}): Promise<ConnectionRow | undefined> {
  if (!/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(input.url)) throw new Error("Only an https://github.com/<owner>/<repo> URL (without credentials) can be recorded.");
  if (!path.isAbsolute(input.localPath)) throw new Error("The cached copy must have an absolute path.");
  const roots = opts.allowedRoots ?? allowedRootsFromEnv();
  if (roots.length) {
    const allowed = await Promise.all(roots.map((r) => fs.realpath(r).catch(() => path.resolve(r))));
    if (!allowed.some((a) => within(a, input.localPath))) throw new Error("That path is outside the allowed directories (AIGL_REPO_ROOTS, or the data directory in hosted mode).");
  }
  const all = listConnections(db);
  const existing = all.find((x) => x.kind === "github" && x.sourceUrl.toLowerCase() === input.url.toLowerCase());
  const samePath = all.find((x) => connectionPath(db, x) === input.localPath && x.id !== existing?.id);
  if (samePath) throw new Error(`That folder is already connected as "${samePath.label}".`);
  return existing;
}

/**
 * Records a GitHub repository (public, or private with the keychain token) that `npm run repo:fetch` has just cloned
 * into the workspace's cache (M11.4a): creates a connection of kind `github`
 * labelled <owner>/<repo>, or updates the existing one for the same URL with
 * the new commit, branch and fetch time. The cached folder is checked like a
 * local path (real path, directory) and by checkGithubConnection, which the
 * command also runs before cloning. Only the repository URL is stored; there are
 * no credentials to store. The copy must lie inside the workspace folder and
 * is stored relative to it (workspaceRoot). Called by the command-line script
 * only; nothing in the app fetches.
 */
export async function registerGithubConnection(
  db: DB,
  // Structural types: importing lib/repo-fetch (even for types) would put the fetcher in the app's import graph.
  input: { target: { owner: string; repo: string; url: string }; fetched: { localPath: string; defaultBranch: string; commitSha: string }; fetchedAt?: string },
  opts: { allowedRoots?: string[] } = {},
): Promise<ConnectionRow> {
  const root = await resolveRoot(input.fetched.localPath);
  const url = input.target.url;
  const ws = workspaceRoot(db);
  const relative = path.relative(ws, root);
  if (!relative || !within(ws, root)) throw new Error(`The cached copy must be inside the workspace folder ${ws}.`);
  const existing = await checkGithubConnection(db, { url, localPath: root }, opts);
  const fetchedAt = input.fetchedAt ?? new Date().toISOString();
  const values = { localPath: relative, defaultBranch: input.fetched.defaultBranch, sourceUrl: url, fetchedAt, fetchedCommitSha: input.fetched.commitSha };
  return inTransaction(db, (tx) => {
    if (existing) {
      const after = tx.update(s.repoConnections).set(values).where(eq(s.repoConnections.id, existing.id)).returning().get();
      recordAudit(tx, "repo_connection", existing.id, "update", existing, after);
      return after;
    }
    const row = tx.insert(s.repoConnections).values({ ...values, label: `${input.target.owner}/${input.target.repo}`, kind: "github" }).returning().get();
    recordAudit(tx, "repo_connection", row.id, "create", null, row);
    return row;
  });
}

/** The command that refreshes a github connection's cached copy (shown on its page). */
export function repoFetchCommand(conn: Pick<ConnectionRow, "sourceUrl">, workspaceKey: string): string {
  return `npm run repo:fetch -- ${conn.sourceUrl}${workspaceKey === "study" ? "" : ` --matter ${workspaceKey}`}`;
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

/**
 * Removes a connection and, for a github connection, deletes its cached copy
 * in the same step (M11.4b). The copy is deleted only when it is a real
 * directory (not a symlink) directly inside the workspace's repo-cache folder,
 * checked on real paths; otherwise nothing is deleted or removed. The files go
 * first, so a failed delete leaves the connection listed. A local
 * connection's folder is never touched. Scans, findings and links are kept for
 * the record, as removeConnection does.
 */
export async function removeConnectionAndCache(db: DB, id: number): Promise<{ removed: boolean; cacheDeleted: boolean }> {
  const conn = getConnection(db, id);
  if (!conn) return { removed: false, cacheDeleted: false };
  let cacheDeleted = false;
  if (conn.kind === "github") {
    const ws = workspaceRoot(db);
    const cacheRoot = path.join(ws, "repo-cache");
    const target = path.resolve(ws, conn.localPath);
    const refuse = () => new Error(`Refused: the cached copy's recorded path (${conn.localPath}) is outside ${cacheRoot}; nothing was deleted or removed.`);
    if (path.dirname(target) !== cacheRoot || !/^[a-z0-9._-]+__[a-z0-9._-]+$/.test(path.basename(target))) throw refuse();
    const st = await fs.lstat(target).catch((e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return null;
      throw e;
    });
    if (st) {
      if (st.isSymbolicLink()) throw new Error(`Refused: the cached copy ${target} is a symlink; nothing was deleted or removed.`);
      if (!st.isDirectory()) throw refuse();
      if ((await fs.lstat(cacheRoot)).isSymbolicLink()) throw new Error(`Refused: ${cacheRoot} is a symlink; nothing was deleted or removed.`);
      const realRoot = await fs.realpath(cacheRoot);
      const realTarget = await fs.realpath(target);
      if (path.dirname(realTarget) !== realRoot || realTarget === realRoot) throw refuse();
      await fs.rm(realTarget, { recursive: true, force: true });
      cacheDeleted = true;
    }
  }
  return { removed: removeConnection(db, id), cacheDeleted };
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
 *
 * M11c: the scan walks with the call-graph labels the owner has accepted for
 * this connection (lib/repo-scan/callgraph/labels.ts; pending and rejected
 * suggestions are never read), and stores the scan's label candidates.
 */
export async function runScan(db: DB, connectionId: number, opts: ScanOptions = {}): Promise<ScanRow> {
  const conn = getConnection(db, connectionId);
  if (!conn) throw new Error("Unknown repository connection.");
  const labels = opts.labels ?? acceptedLabels(db, connectionId);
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
    const location = connectionPath(db, conn);
    const r = await scanRepository(location, { ...opts, labels, allowedRoots: opts.allowedRoots ?? allowedRootsFromEnv() });
    if (r.root !== location) throw new Error("The repository path now resolves to a different directory; reconnect it if that is intended.");
    const meta = { mode: r.mode, commitSha: r.commitSha, branch: r.branch, worktreeDirty: r.worktreeDirty, filesScanned: r.filesScanned, filesSkipped: r.filesSkipped, skipped: r.skipped, limitsHit: r.limitsHit, notes: r.notes };
    if (r.cancelled) return finish({ ...meta, status: "cancelled" });
    const rows: (typeof s.repoFindings.$inferInsert & RawFinding)[] = r.findings.map((f) => ({ ...f, scanId: started.id, status: f.basis, fingerprint: fingerprint(f) }));
    const prev = previousCompletedScan(db, started.id);
    if (prev) {
      const diff = diffFindings(listFindings(db, prev.id), rows, { beforeScanner: prev.scannerVersion, beforeScan: prev, afterScan: meta });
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
    return finish({ ...meta, labelCandidates: r.labelCandidates, status: "completed" }, rows);
  } catch (e) {
    return finish({ status: opts.signal?.aborted ? "cancelled" : "failed", error: errorText(e) });
  }
}

/** The kind of model suggestion that labels a call-graph function or call (M11c); its field is the label's kind, its title the name. */
export const LABEL_SUGGESTION_KIND = "label";

/**
 * The call-graph labels the owner has accepted for a connection (M11c): every
 * accepted label suggestion on any of its scans. Pending and rejected
 * (dismissed) suggestions are never returned, so they never reach a scan.
 */
export function acceptedLabels(db: DB, connectionId: number): CallGraphLabels {
  const rows = db
    .select({ id: s.modelSuggestions.id, field: s.modelSuggestions.field, title: s.modelSuggestions.title })
    .from(s.modelSuggestions)
    .innerJoin(s.repoScans, eq(s.repoScans.id, s.modelSuggestions.scanId))
    .where(and(eq(s.repoScans.connectionId, connectionId), eq(s.modelSuggestions.kind, LABEL_SUGGESTION_KIND), eq(s.modelSuggestions.status, "accepted")))
    .orderBy(asc(s.modelSuggestions.id))
    .all();
  const of = (kind: LabelKind) => rows.filter((r) => r.field === kind && LABEL_KINDS.includes(kind)).map((r) => ({ name: r.title, ref: `S${r.id}` }));
  return normaliseLabels({ gates: of("gate"), sideEffects: of("side-effect").map((x) => ({ callee: x.name, ref: x.ref })) });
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

/** A stored finding as the scanner types it; its context is not stored, its path gives it (lib/repo-scan/context.ts). */
const asReviewed = (f: FindingRow): ReviewedFinding => ({ ...f, category: f.category as FindingCategory, confidence: f.confidence as ReviewedFinding["confidence"], basis: f.basis as ReviewedFinding["basis"], context: contextOf(f.filePath) });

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

/**
 * How a field whose origin is a model suggestion is labelled: "model-drafted
 * (suggestion S4), accepted by owner on 2026-12-01" while the field still
 * holds the accepted text, "model-drafted (suggestion S4), edited by <who> on
 * <date>" once it differs (the last audited change of that field, else the
 * workspace's audit actor).
 */
export function modelOriginText(db: DB, system: c.SystemRow, field: string, o: FieldOrigin): string {
  const base = `model-drafted (suggestion S${o.suggestionId ?? "?"})`;
  const sug = o.suggestionId ? db.select().from(s.modelSuggestions).where(eq(s.modelSuggestions.id, o.suggestionId)).get() : undefined;
  const current = String((system as Record<string, unknown>)[field] ?? "");
  if (!sug || sameText(sug.text, current)) return `${base}, accepted by ${o.acceptedBy ?? auditActor(db)}${o.acceptedAt ? ` on ${o.acceptedAt.slice(0, 10)}` : ""}`;
  const edit = db
    .select()
    .from(s.auditLog)
    .where(and(eq(s.auditLog.entity, "system"), eq(s.auditLog.entityId, system.id), eq(s.auditLog.action, "update")))
    .orderBy(desc(s.auditLog.id))
    .all()
    .find((r) => changedFields(r.before, r.after).includes(field));
  return `${base}, edited by ${edit?.actor ?? auditActor(db)}${edit ? ` on ${edit.at.slice(0, 10)}` : ""}`;
}

/** The inventory fields of a system whose text a person accepted from a model suggestion, by field (the latest scan link wins). */
export function modelDraftedFields(db: DB, systemId: number): Record<string, FieldOrigin> {
  const latest: Record<string, FieldOrigin> = {};
  for (const l of db.select().from(s.repoSystemLinks).where(eq(s.repoSystemLinks.systemId, systemId)).orderBy(asc(s.repoSystemLinks.id)).all()) Object.assign(latest, l.fieldOrigins);
  return Object.fromEntries(Object.entries(latest).filter(([, o]) => o.origin === "model"));
}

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
  const entries = diffFindings(listFindings(db, base.id), listFindings(db, head.id), { beforeScanner: base.scannerVersion, beforeScan: base, afterScan: head });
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

// ---------------------------------------------------------------- control observations → evidence register (M11.3)

/**
 * Finding kinds a person may record as technical evidence for a control:
 * oversight markers (approval gates, kill switches), logging and tracing, and
 * data-retention or deletion logic.
 */
export function isControlObservation(f: Pick<FindingRow, "category" | "subject">): boolean {
  return f.category === "oversight" || f.category === "logging" || (f.category === "data" && f.subject === "retention");
}

/** The inventory systems confirmed from any scan of the finding's repository: the systems its evidence may be recorded for. */
export function systemsForFinding(db: DB, findingId: number): { systemId: number; name: string }[] {
  const f = getFinding(db, findingId);
  const scan = f ? getScan(db, f.scanId) : null;
  if (!scan) return [];
  const seen = new Map<number, string>();
  for (const x of systemsForConnection(db, scan.connectionId)) seen.set(x.systemId, x.name);
  return [...seen].map(([systemId, name]) => ({ systemId, name })).sort((a, b) => a.systemId - b.systemId);
}

/**
 * The stored, stable location: "repo:<connection id>@<full commit SHA>:<path>#L<start>-L<end>"
 * ("nogit" in place of the SHA for a file-system scan). People see it with
 * repoSourceLabel (connection label and short SHA) beside it.
 */
export const repoEvidenceLocation = (conn: Pick<ConnectionRow, "id">, scan: Pick<ScanRow, "commitSha">, f: Pick<FindingRow, "filePath" | "lineStart" | "lineEnd">) =>
  `repo:${conn.id}@${scan.commitSha ?? "nogit"}:${f.filePath}#L${f.lineStart}-L${f.lineEnd}`;

/** For each finding of a scan recorded as evidence: the evidence items (with their system) recorded from it. */
export function evidenceFromScan(db: DB, scanId: number): Map<number, { evidenceId: number; systemId: number }[]> {
  const ids = listFindings(db, scanId).map((f) => f.id);
  const out = new Map<number, { evidenceId: number; systemId: number }[]>();
  if (!ids.length) return out;
  const rows = db
    .select({ id: s.evidenceItems.id, systemId: s.evidenceItems.systemId, findingId: s.evidenceItems.repoFindingId })
    .from(s.evidenceItems)
    .where(and(eq(s.evidenceItems.origin, REPO_EVIDENCE_ORIGIN), inArray(s.evidenceItems.repoFindingId, ids)))
    .orderBy(s.evidenceItems.id)
    .all();
  for (const r of rows) out.set(r.findingId!, [...(out.get(r.findingId!) ?? []), { evidenceId: r.id, systemId: r.systemId }]);
  return out;
}

const recordInput = z.object({
  systemId: z.number().int().positive(),
  controlId: z.number().int().positive().nullable().default(null),
  newControl: z
    .object({ description: z.string().trim().max(2000).default(""), status: z.enum(["design", "implemented", "tested", "ineffective"]).default("design") })
    .nullable()
    .default(null),
});

/**
 * Records a confirmed oversight, logging or retention finding as an evidence
 * item of a system confirmed from the same repository, linked to the control
 * the person picked — or to a new control created here through addControl
 * from the description they gave. Never automatic: a person submits the form.
 * The item is an external reference to the code
 * (repoEvidenceLocation), states that it is technical presence only, and
 * keeps its provenance (scan and finding). Nothing else changes: the
 * finding, the inventory record and the control's status are not touched.
 */
export function recordFindingAsEvidence(db: DB, findingId: number, input: z.input<typeof recordInput>): ev.LinkedEvidence {
  const v = recordInput.parse(input);
  const f = getFinding(db, findingId);
  if (!f) throw new Error("Unknown finding.");
  if (!isControlObservation(f)) throw new Error("Only oversight, logging or retention findings can be recorded as control evidence.");
  if (f.status !== "confirmed") throw new Error("Confirm the finding before recording it as evidence.");
  const scan = getScan(db, f.scanId)!;
  const conn = getConnection(db, scan.connectionId, { includeRemoved: true })!;
  if (!systemsForFinding(db, f.id).some((x) => x.systemId === v.systemId))
    throw new Error("That system was not confirmed from this repository: record a finding as evidence only for a system confirmed from one of the repository's scans.");
  const register = ev.listEvidence(db, v.systemId);
  const dup = register.findIndex((e) => e.repoFindingId === f.id);
  if (dup >= 0) throw new Error(`This finding is already recorded as evidence ${ev.evidenceRef(dup)} for this system; edit that item to link further controls.`);
  const newDescription = v.newControl?.description ?? "";
  if (!v.controlId && !newDescription) throw new Error("Pick a control or describe a new one: the evidence must be linked to a control.");
  if (v.controlId && newDescription) throw new Error("Pick an existing control or describe a new one, not both.");
  if (v.controlId && !c.listControlsInScope(db, v.systemId).some((x) => x.id === v.controlId)) throw new Error("That control does not belong to this system or its organisation, or was deleted.");

  const commit = scan.commitSha ? `commit ${scan.commitSha}${scan.worktreeDirty === "yes" ? " (with uncommitted changes)" : ""}` : "no commit (file-system scan)";
  const reviewed = `${f.reviewedBy || "the reviewer"}${f.reviewedAt ? ` on ${f.reviewedAt.slice(0, 10)}` : ""}`;
  const description = [
    `${TECHNICAL_ONLY_CAVEAT}.`,
    `Finding F${f.id} (${f.subject}; detector ${f.detectorId} v${f.detectorVersion}; ${f.basis}, ${f.confidence} confidence) in scan #${scan.id} of "${conn.label}" at ${commit}, confirmed by ${reviewed}.`,
    f.basis === "inferred" ? "The finding rests on a name or pattern, not on proof that the control is enforced." : "",
    f.evidence ? `Redacted snippet: ${f.evidence}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return inTransaction(db, (tx) => {
    const controlId = v.controlId ?? c.addControl(tx, v.systemId, { description: newDescription, status: v.newControl!.status }).id;
    return ev.addEvidence(
      tx,
      v.systemId,
      {
        kind: "source_code",
        title: `Technical observation: ${f.subject} (${f.filePath}:${f.lineStart})`,
        externalRef: repoEvidenceLocation(conn, scan, f),
        evidenceDate: (scan.finishedAt ?? scan.startedAt).slice(0, 10),
        provider: `Repository scan #${scan.id} (${scan.scannerVersion})`,
        description,
        controlIds: [controlId],
      },
      { filesDir: null, provenance: { origin: REPO_EVIDENCE_ORIGIN, repoScanId: scan.id, repoFindingId: f.id } },
    );
  });
}
