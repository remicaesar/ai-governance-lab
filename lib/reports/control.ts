/**
 * The document-control block printed after a product's title: which version
 * this is (or that it is a working copy), its status, who prepared and who
 * reviewed it, and the version history of the product so far. It replaces the
 * fixed "Reviewed by: not yet reviewed" line the reports used to print.
 */
import type * as s from "@/lib/db/schema";
import { NOT_RECORDED, type Block } from "./document";

export type IssueRow = typeof s.reportIssues.$inferSelect;

export const ISSUE_STATUSES = ["draft", "reviewed", "issued", "superseded"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  draft: "Draft",
  reviewed: "Reviewed (not yet issued)",
  issued: "Issued",
  superseded: "Superseded",
};

export const REVIEW_MEANING = "“Reviewed” records that the named person reviewed this version. It is not a legal approval, an audit opinion or a certification, and it does not state that the organisation meets any law.";

const statusLabel = (st: string) => ISSUE_STATUS_LABELS[st as IssueStatus] ?? st;
const reviewText = (r: Pick<IssueRow, "reviewedBy" | "reviewedOn">) => (r.reviewedBy.trim() ? `${r.reviewedBy}${r.reviewedOn ? ` on ${r.reviewedOn}` : ""}` : "not reviewed");

export type ControlContext = {
  /** True in a client matter, false in the study workspace (practice framing). */
  inMatter: boolean;
  /** For a working copy: the date it was generated and who prepares the workspace's documents. */
  generatedOn: string;
  defaultPreparedBy: string;
};

/**
 * The block for one version (`current`) or, with `current` null, for a
 * working copy generated from the live records. `history` is every version of
 * the same product and subject, oldest first, as it stands now.
 */
export function controlBlocks(history: IssueRow[], current: IssueRow | null, ctx: ControlContext): Block[] {
  const B: Block[] = [{ t: "h", level: 2, text: "Document control" }];
  B.push({
    t: "kv",
    rows: current
      ? [
          ["Version", `v${current.version}`],
          ["Status", statusLabel(current.status)],
          ["Prepared by", current.preparedBy.trim() || NOT_RECORDED],
          ["Prepared as at", current.preparedOn],
          ["Reviewed by", current.reviewedBy.trim() ? reviewText(current) : ctx.inMatter ? "not reviewed — requires review by counsel" : "not reviewed"],
          ["Issued", current.issuedOn ?? "not issued"],
          ["Content fingerprint (SHA-256 of the body)", current.contentHash],
        ]
      : [
          ["Version", "Working copy — not an issued version"],
          ["Status", "Draft"],
          ["Prepared by", ctx.defaultPreparedBy.trim() || NOT_RECORDED],
          ["Generated on", ctx.generatedOn],
          ["Reviewed by", ctx.inMatter ? "not reviewed — requires review by counsel" : "not reviewed"],
        ],
  });
  B.push({ t: "p", style: "small", text: REVIEW_MEANING });
  if (!ctx.inMatter) B.push({ t: "p", style: "small", text: "Study workspace: preparing, reviewing and issuing versions here is practice on fictional records." });
  B.push({ t: "h", level: 3, text: "Version history" });
  if (!history.length) B.push({ t: "p", text: "No version of this document has been prepared yet." });
  else
    B.push({
      t: "table",
      head: ["Version", "Status", "Prepared", "Reviewed", "Issued", "Changes since the previous issue", "Notes"],
      rows: history.map((r) => [
        `v${r.version}`,
        statusLabel(r.status),
        `${r.preparedBy.trim() || NOT_RECORDED}, as at ${r.preparedOn}`,
        reviewText(r),
        r.issuedOn ?? "not issued",
        r.changeSummary,
        r.notes.trim() || "none",
      ]),
    });
  return B;
}
