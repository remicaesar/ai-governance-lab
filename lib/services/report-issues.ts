/**
 * Review and issue of report products (lib/reports/catalogue.ts).
 *
 * A version moves draft → reviewed → issued:
 *
 * - prepareDraft builds the product from the records as they stand, stores the
 *   rendered document (Markdown, the document model for Word, and CSV for the
 *   registers) with the SHA-256 of its body, and summarises what the audit
 *   trail recorded since the last issued version. A newer draft supersedes an
 *   older one that was never issued.
 * - markReviewed requires a named reviewer. "Reviewed" is not a legal approval.
 * - issueVersion requires a reviewed version and supersedes the previously
 *   issued one.
 *
 * Reviewing and issuing rebuild the body with the draft's preparation date and
 * refuse when it no longer matches the fingerprint: the records changed after
 * the draft was prepared, so what was reviewed is not what would be issued.
 *
 * A stored document is never rewritten once a later version exists: an issued
 * version downloads exactly as it was issued.
 *
 * Everything is stored in the workspace's own file (a matter's versions live
 * only in that matter).
 */
import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { getMatterInfo } from "@/lib/services/matters";
import { auditForOrganization, auditForSystem, auditRecordLabel, changedFields, inTransaction, type AuditRow } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { PRODUCT_IDS, getProduct, type BuiltProduct, type Product } from "@/lib/reports/catalogue";
import { controlBlocks, type IssueRow } from "@/lib/reports/control";
import { renderCsv } from "@/lib/reports/csv";
import type { ReportDoc } from "@/lib/reports/document";
import { renderMarkdown } from "@/lib/reports/render-markdown";

export type { IssueRow } from "@/lib/reports/control";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in the form YYYY-MM-DD.");
const today = () => new Date().toISOString().slice(0, 10);

export const draftInputSchema = z.object({
  product: z.enum(PRODUCT_IDS),
  subjectId: z.coerce.number().int().positive(),
  preparedBy: z.string().trim().min(1, "Record who prepared this version.").max(200),
  notes: z.string().trim().max(4000).default(""),
});
export type DraftInput = z.input<typeof draftInputSchema>;

export const reviewInputSchema = z.object({
  reviewedBy: z.string().trim().min(1, "Record the reviewer's name: a version cannot be marked reviewed without a named reviewer.").max(200),
  reviewedOn: isoDate,
  notes: z.string().trim().max(4000).default(""),
});
export type ReviewInput = z.input<typeof reviewInputSchema>;

function productOf(id: string): Product {
  const p = getProduct(id);
  if (!p) throw new Error(`Unknown report product "${id}".`);
  return p;
}

/** The body's fingerprint: SHA-256 over the title, legend, body blocks and CSV, never the document-control block. */
export function contentHash(built: BuiltProduct): string {
  const { title, legend, blocks } = built.doc;
  return crypto.createHash("sha256").update(JSON.stringify({ title, legend, blocks, csv: built.csv })).digest("hex");
}

function build(db: DB, product: Product, subjectId: number, preparedOn: string): BuiltProduct {
  const built = product.build(db, subjectId, { preparedOn });
  if (!built) throw new Error(`No ${product.subject === "system" ? "system" : "organisation"} #${subjectId} in this workspace (it may have been deleted).`);
  return built;
}

export function listIssues(db: DB, product: string, subjectId: number): IssueRow[] {
  return db.select().from(s.reportIssues).where(and(eq(s.reportIssues.product, product), eq(s.reportIssues.subjectId, subjectId))).orderBy(asc(s.reportIssues.version)).all();
}

/** Every version in this workspace, newest first. */
export function listAllIssues(db: DB): IssueRow[] {
  return db.select().from(s.reportIssues).orderBy(desc(s.reportIssues.id)).all();
}

export function getIssue(db: DB, id: number): IssueRow | null {
  return db.select().from(s.reportIssues).where(eq(s.reportIssues.id, id)).get() ?? null;
}

export function getIssueVersion(db: DB, product: string, subjectId: number, version: number): IssueRow | null {
  return db.select().from(s.reportIssues).where(and(eq(s.reportIssues.product, product), eq(s.reportIssues.subjectId, subjectId), eq(s.reportIssues.version, version))).get() ?? null;
}

const ctxFor = (db: DB, generatedOn: string) => {
  const m = getMatterInfo(db);
  return { inMatter: m !== null, generatedOn, defaultPreparedBy: m ? m.preparedBy : "owner (study workspace)" };
};

/** The live product, built from the records as they stand, with a working-copy document-control block. */
export function workingCopy(db: DB, productId: string, subjectId: number, opts: { changeLog?: boolean; preparedOn?: string } = {}): BuiltProduct | null {
  const product = productOf(productId);
  const preparedOn = opts.preparedOn ?? today();
  const built = product.build(db, subjectId, { preparedOn, changeLog: product.changeLog && opts.changeLog });
  if (!built) return null;
  return { doc: { ...built.doc, control: controlBlocks(listIssues(db, productId, subjectId), null, ctxFor(db, preparedOn)) }, csv: built.csv };
}

/** The audit rows that concern a product's subject. */
function subjectAudit(db: DB, product: Product, subjectId: number): AuditRow[] {
  if (product.subject === "system") {
    const sys = db.select().from(s.aiSystems).where(eq(s.aiSystems.id, subjectId)).get();
    return auditForSystem(db, subjectId, sys?.organizationId);
  }
  const ever = db.select({ id: s.aiSystems.id }).from(s.aiSystems).where(eq(s.aiSystems.organizationId, subjectId)).all();
  return auditForOrganization(db, subjectId, ever.map((x) => x.id));
}

export const CHANGE_LINES = 25;

/** What the audit trail recorded for the subject after `cursor`: a count by record type and action, then one line per change. */
export function summariseChanges(rows: AuditRow[], since: number | null): string {
  if (since === null) return "First version.";
  if (!rows.length) return `No recorded changes since v${since}.`;
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = `${r.entity.replace(/_/g, " ")} ${r.action}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const lines = rows.map((r) => {
    const fields = r.action === "update" ? changedFields(r.before, r.after) : [];
    return `${r.at.slice(0, 10)} ${auditRecordLabel(r)}: ${r.action}${fields.length ? ` (${fields.join(", ")})` : ""}`;
  });
  const more = lines.length > CHANGE_LINES ? [`… and ${lines.length - CHANGE_LINES} more (see the change log annex of the reports).`] : [];
  return [`${rows.length} recorded change(s) since v${since}: ${[...counts].map(([k, n]) => `${k} ${n}`).join(", ")}.`, ...lines.slice(0, CHANGE_LINES), ...more].join("\n");
}

/** Stores the rendered document of a version, with its document-control block as the history now stands. */
function storeSnapshot(db: DB, row: IssueRow, built: BuiltProduct): IssueRow {
  const history = listIssues(db, row.product, row.subjectId);
  const current = history.find((h) => h.id === row.id)!;
  const doc: ReportDoc = { ...built.doc, control: controlBlocks(history, current, ctxFor(db, row.preparedOn)) };
  return db
    .update(s.reportIssues)
    .set({ doc: doc as unknown as Record<string, unknown>, markdown: renderMarkdown(doc), csv: built.csv ? renderCsv(built.csv) : null, updatedAt: new Date().toISOString() })
    .where(eq(s.reportIssues.id, row.id))
    .returning()
    .get();
}

/**
 * Supersedes every other version of the product and subject that is in one of
 * `statuses`. Their stored documents are left exactly as they were prepared or
 * issued; the history in later versions and on the Reports page shows the change.
 */
function supersede(db: DB, row: Pick<IssueRow, "id" | "product" | "subjectId">, statuses: string[]) {
  const others = listIssues(db, row.product, row.subjectId).filter((r) => r.id !== row.id && statuses.includes(r.status));
  if (others.length) db.update(s.reportIssues).set({ status: "superseded", updatedAt: new Date().toISOString() }).where(inArray(s.reportIssues.id, others.map((r) => r.id))).run();
  return others;
}

export function prepareDraft(db: DB, input: DraftInput, opts: { preparedOn?: string } = {}): IssueRow {
  const v = draftInputSchema.parse(input);
  const product = productOf(v.product);
  const preparedOn = opts.preparedOn ?? today();
  const built = build(db, product, v.subjectId, preparedOn);
  return inTransaction(db, (tx) => {
    const history = listIssues(tx, v.product, v.subjectId);
    const lastIssued = [...history].reverse().find((r) => r.issuedOn !== null) ?? null;
    const changes = lastIssued ? subjectAudit(tx, product, v.subjectId).filter((r) => r.id > lastIssued.auditCursor) : [];
    const cursor = tx.select({ max: sql<number>`coalesce(max(${s.auditLog.id}), 0)` }).from(s.auditLog).get()?.max ?? 0;
    const row = tx
      .insert(s.reportIssues)
      .values({
        product: v.product,
        subjectId: v.subjectId,
        version: (history.at(-1)?.version ?? 0) + 1,
        status: "draft",
        preparedBy: v.preparedBy,
        preparedOn,
        notes: v.notes,
        changeSummary: summariseChanges(changes, lastIssued?.version ?? null),
        contentHash: contentHash(built),
        markdown: "",
        doc: {},
        auditCursor: cursor,
      })
      .returning()
      .get();
    supersede(tx, row, ["draft", "reviewed"]);
    return storeSnapshot(tx, row, built);
  });
}

/** Rebuilds a version's body and refuses when the records changed after it was prepared. */
function rebuildUnchanged(db: DB, row: IssueRow): BuiltProduct {
  const built = build(db, productOf(row.product), row.subjectId, row.preparedOn);
  if (contentHash(built) !== row.contentHash)
    throw new Error(`The records behind v${row.version} changed after it was prepared, so this version no longer matches them. Prepare a new draft and review that one.`);
  return built;
}

export function markReviewed(db: DB, id: number, input: ReviewInput): IssueRow {
  const v = reviewInputSchema.parse(input);
  const row = getIssue(db, id);
  if (!row) throw new Error("Unknown report version.");
  if (row.status !== "draft") throw new Error(`v${row.version} is ${row.status}; only a draft can be marked reviewed.`);
  const built = rebuildUnchanged(db, row);
  return inTransaction(db, (tx) => {
    const updated = tx
      .update(s.reportIssues)
      .set({ status: "reviewed", reviewedBy: v.reviewedBy, reviewedOn: v.reviewedOn, notes: [row.notes, v.notes ? `Review: ${v.notes}` : ""].filter(Boolean).join("\n"), updatedAt: new Date().toISOString() })
      .where(eq(s.reportIssues.id, id))
      .returning()
      .get();
    return storeSnapshot(tx, updated, built);
  });
}

export function issueVersion(db: DB, id: number, opts: { issuedOn?: string } = {}): IssueRow {
  const row = getIssue(db, id);
  if (!row) throw new Error("Unknown report version.");
  if (row.status !== "reviewed" || !row.reviewedBy.trim()) throw new Error(`v${row.version} is ${row.status}; a version is issued only after a named reviewer has marked it reviewed.`);
  const built = rebuildUnchanged(db, row);
  const issuedOn = isoDate.parse(opts.issuedOn ?? today());
  return inTransaction(db, (tx) => {
    const updated = tx.update(s.reportIssues).set({ status: "issued", issuedOn, updatedAt: new Date().toISOString() }).where(eq(s.reportIssues.id, id)).returning().get();
    supersede(tx, updated, ["issued", "draft", "reviewed"]);
    return storeSnapshot(tx, updated, built);
  });
}

/** The subjects a product can be prepared for in this workspace (live systems or organisations). */
export function productSubjects(db: DB, productId: string): { id: number; name: string; organizationId: number }[] {
  const product = productOf(productId);
  return product.subject === "system" ? c.listSystems(db).map((x) => ({ id: x.id, name: x.name, organizationId: x.organizationId })) : c.listOrganizations(db).map((o) => ({ id: o.id, name: o.name, organizationId: o.id }));
}
