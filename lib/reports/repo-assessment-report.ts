/**
 * The repository governance assessment (product "repo-governance-assessment"):
 * one system created from a repository scan, with the scan's scope and
 * limits, what the scanner found and how each finding was reviewed, where
 * every inventory field came from, the facts still missing, the screening and
 * proposed obligations, the gap snapshot and the review history; and, once
 * the repository has been scanned again, the changes since the previous scan
 * (M11.2) with any reassessment proposal. Like every
 * product, it is a draft for review by counsel, never a certification.
 */
import { categoryLabel, listedCategories } from "@/lib/repo-scan/types";
import type { DB } from "@/lib/db/open";
import { listAudit, type AuditRow } from "@/lib/services/audit";
import * as c from "@/lib/services/compliance";
import { CHANGE_FIELD_LABELS, CHANGE_KIND_LABELS, SIGNIFICANCE_LABELS } from "@/lib/repo-scan/diff";
import { changesSinceText, changeText, checkFieldOrigins, compareScans, connectionPath, compareWithPrevious, FINDING_STATUS_LABELS, lapsedText, latestCompletedScan, linkForSystem, modelOriginText, reassessmentForSystem, staleFindings, type FindingRow, type ScanDiff, type ScanRow } from "@/lib/services/repo-assessment";
import { evidenceRef } from "@/lib/services/evidence";
import { evidenceRecheck, isRepoEvidence, TECHNICAL_ONLY_CAVEAT } from "@/lib/services/repo-evidence-state";
import { changeLogBlocks, classificationBlocks, framing, gapLine, loadSystemReportData, proposalBlocks } from "./compliance-report";
import { NOT_RECORDED, orNot, type Block, type ReportDoc } from "./document";
import { legendFor } from "./template";

export const REPO_ASSESSMENT_LEGEND = "Draft for review by counsel — not a certification.";

const ref = (id: number) => `F${id}`;
const loc = (f: FindingRow) => `${f.filePath}:${f.lineStart}${f.lineEnd > f.lineStart ? `-${f.lineEnd}` : ""}`;
const OPEN = new Set(["observed", "inferred", "needs_clarification"]);
const commitOf = (x: ScanRow) => (x.commitSha ? `commit ${x.commitSha.slice(0, 12)}` : "no commit");

/**
 * The comparison the report shows: the scan the record was confirmed from
 * against the latest completed scan when the repository was scanned again
 * since; otherwise that scan against the one before it.
 */
function changesFor(db: DB, scan: ScanRow): ScanDiff | null {
  if (scan.status !== "completed") return null;
  const latest = latestCompletedScan(db, scan.connectionId);
  return latest && latest.id > scan.id ? compareScans(db, scan.id, latest.id) : compareWithPrevious(db, scan.id);
}

const FIELD_LABEL = new Map<string, string>([["name", "System name"], ["organizationId", "Organisation"], ...c.SYSTEM_FIELD_LABELS.map(([k, l]) => [k, l] as [string, string])]);

export function buildRepoAssessment(db: DB, systemId: number, preparedOn: string): ReportDoc | null {
  const d = loadSystemReportData(db, systemId, preparedOn);
  if (!d) return null;
  const B: Block[] = [...framing(d.matter, [d.organization]), { t: "p", style: "legend", text: REPO_ASSESSMENT_LEGEND }];
  const title = `Repository governance assessment — ${d.system.name}`;
  const linked = linkForSystem(db, systemId);

  if (!linked) {
    B.push({ t: "p", text: "No repository scan is linked to this system: it was registered by hand or imported, not confirmed from a repository scan. Connect the repository on the Repositories page, scan it, review the findings and confirm the candidate to produce this assessment." });
    B.push({ t: "h", level: 2, text: "Inventory record" });
    B.push({ t: "kv", rows: [["System", d.system.name], ...c.SYSTEM_FIELD_LABELS.map(([k, l]) => [l, orNot(String(d.system[k] ?? ""))] as [string, string])] });
    return { title, legend: legendFor(d.matter !== null), blocks: B };
  }

  const { scan, connection, findings, link } = linked;
  let sec = 0;
  const h2 = (text: string) => B.push({ t: "h", level: 2, text: `${++sec}. ${text}` });
  const stale = staleFindings(db, scan.id);
  const statusText = (f: FindingRow) => {
    const st = stale.get(f.id);
    const label = FINDING_STATUS_LABELS[f.status] ?? f.status;
    return st ? `Stale — ${st.reason} (review: ${label.toLowerCase()})` : label;
  };

  h2("Scope and limitations");
  B.push({
    t: "kv",
    rows: [
      ["Repository", `${connection.label}${connection.removedAt ? " (connection since removed)" : ""}`],
      ["Location", connectionPath(db, connection)],
      ["Scan", `#${scan.id}, ${scan.startedAt.slice(0, 19).replace("T", " ")} UTC (${scan.status})`],
      ["Mode", scan.mode === "git" ? "git repository (files listed by git)" : "file-system walk (not a git repository)"],
      ["Commit", scan.commitSha ?? "no commit (file-system scan)"],
      ["Branch", orNot(scan.branch)],
      ["Uncommitted changes", scan.worktreeDirty === "yes" ? "yes — the scan read the working tree, which differs from the commit" : scan.worktreeDirty === "no" ? "no" : "unknown"],
      ["Scanner version", scan.scannerVersion],
      ["Files scanned", String(scan.filesScanned)],
      ["Files skipped", String(scan.filesSkipped)],
      ["Limits hit", scan.limitsHit.length ? scan.limitsHit.join("; ") : "none"],
      ["Scan notes", scan.notes.length ? scan.notes.join(" ") : "none"],
      ["Prepared as at", preparedOn],
    ],
    code: ["Repository", "Location", "Commit", "Branch"],
  });
  B.push({
    t: "ul",
    items: [
      "This is a deterministic static scan: the scanner read the repository's files as text and matched them against fixed rules (detectors). It never ran the code, installed packages or called a model, and it does not see runtime configuration, data or behaviour.",
      "A finding is evidence that code can do something, not that an AI system is deployed, how it is used or for what purpose. Findings with basis \"inferred\" rest on names (for example an approval gate inferred from a function name) and do not show that a control is enforced.",
      "Secret and credential files, dependency and build directories, symbolic links, binary files and files over the size cap were not read. Snippets are redacted and cut to 200 characters; no source code is kept.",
      "Only findings a person confirmed shaped the inventory entry. Legal facts — jurisdiction, nexus, the organisation's role, intended purpose, affected persons, sector — come from the reviewer and the client, never from the code.",
    ],
  });
  if (scan.skipped.length) B.push({ t: "table", head: ["Skipped path", "Reason"], code: [0], rows: scan.skipped.slice(0, 50).map((x) => [x.path, x.reason]) });

  h2("Discovered architecture");
  B.push({
    t: "table",
    head: ["Category", "Findings", "Confirmed", "Rejected", "Open"],
    rows: listedCategories(findings.map((f) => f.category)).map((cat) => {
      const fs = findings.filter((f) => f.category === cat);
      return [categoryLabel(cat), String(fs.length), String(fs.filter((f) => f.status === "confirmed").length), String(fs.filter((f) => f.status === "rejected").length), String(fs.filter((f) => OPEN.has(f.status)).length)];
    }),
  });

  h2("Confirmed inventory entry and where each field came from");
  B.push({ t: "p", text: d.system.provenance || NOT_RECORDED });
  B.push({
    t: "table",
    head: ["Field", "Value", "Origin", "Backing findings", "Verified"],
    code: [1],
    rows: Object.entries(checkFieldOrigins(link, findings)).map(([k, o]) => {
      const raw = (d.system as Record<string, unknown>)[k];
      const value = k === "organizationId" ? d.organization.name : String(raw ?? "");
      const verified =
        o.origin === "model" ? `no — model-generated text${o.lapsed.length ? `; ${lapsedText(o)}` : ""}` : o.origin !== "finding" ? "not applicable" : o.lapsed.length ? `no — ${lapsedText(o)}` : o.verified ? "yes (confirmed, literal match)" : "no (rests on a heuristic)";
      return [FIELD_LABEL.get(k) ?? k, value, o.origin === "finding" ? "from finding" : o.origin === "model" ? modelOriginText(db, d.system, k, o) : "entered by reviewer", o.findingIds.length ? o.findingIds.map(ref).join(", ") : "—", verified];
    }),
  });
  if (d.components.length) B.push({ t: "table", head: ["Component", "Kind", "Supplier", "Description"], code: [0, 3], rows: d.components.map((x) => [x.name, x.kind, orNot(x.supplier), orNot(x.description)]) });

  h2("Findings");
  B.push({
    t: "table",
    head: ["Ref", "Category", "Subject", "Location", "Detector", "Basis", "Status", "Evidence (redacted)"],
    code: [2, 3, 7],
    rows: findings.map((f) => [ref(f.id), f.category, f.subject, loc(f), `${f.detectorId} v${f.detectorVersion}`, `${f.basis} (${f.confidence})`, statusText(f), f.evidence]),
  });

  const diff = changesFor(db, scan);
  if (diff) {
    h2("Changes since previous scan");
    const { base, head, counts: n } = diff;
    B.push({
      t: "kv",
      rows: [
        ["Compared", `scan #${base.id} (${commitOf(base)}) → scan #${head.id} (${commitOf(head)})`],
        ["Differences", `${n.added} added, ${n.removed} removed, ${n.changed} changed, ${n.unchanged} unchanged`],
        ["Governance significance", `${n.high} high, ${n.medium} medium, ${n.low} low`],
      ],
    });
    B.push({
      t: "p",
      text: "Findings are matched by detector, subject and file, not by line, so a moved line is a change, not a new finding. A review is carried forward only to an unchanged finding; an added or changed finding starts unreviewed. A finding a later scan no longer sees, or sees changed, is shown as stale; its review and the inventory record confirmed from it are not changed. Significance comes from a fixed table (docs/REPO_ASSESSMENT.md).",
    });
    const r = head.id > scan.id ? reassessmentForSystem(db, systemId) : null;
    if (r)
      B.push({
        t: "p",
        text: r.open
          ? `Reassessment proposed: scan #${r.head.id} found ${r.changes.length} high- or medium-significance change(s) ${changesSinceText(r)}: ${r.changes.map(changeText).join("; ")}. Review the changes, update the inventory record if they affect it and re-run the screening; nothing has been changed automatically.`
          : r.screenedOn
            ? `Reassessment proposed and considered: the screening was re-run on ${r.screenedOn.slice(0, 10)}, after these changes were found, and no later scan up to scan #${r.head.id} found further high- or medium-significance changes. The inventory record was not changed automatically.`
            : `Reassessment proposed: scan #${r.head.id} found ${r.changes.length} high- or medium-significance change(s) ${changesSinceText(r)}: ${r.changes.map(changeText).join("; ")}. No screening is recorded for this system; run the screening. Nothing has been changed automatically.`,
      });
    const changed = diff.entries.filter((e) => e.kind !== "unchanged");
    const where = (f: FindingRow | null) => (f ? loc(f) : "—");
    B.push(
      changed.length
        ? {
            t: "table",
            head: ["Significance", "Change", "Subject", "Before", "After", "Why"],
            code: [2, 3, 4],
            rows: changed.map((e) => [
              SIGNIFICANCE_LABELS[e.significance!],
              e.kind === "changed" ? `${CHANGE_KIND_LABELS[e.kind]} (${e.changes.map((x) => CHANGE_FIELD_LABELS[x]).join(", ")})` : CHANGE_KIND_LABELS[e.kind],
              (e.after ?? e.before)!.subject,
              where(e.before),
              where(e.after),
              e.reason,
            ]),
          }
        : { t: "p", text: "No differences: every finding is unchanged." },
    );
  }

  h2("Rejected and open findings");
  const rejected = findings.filter((f) => f.status === "rejected");
  const clarify = findings.filter((f) => f.status === "needs_clarification");
  const unreviewed = findings.filter((f) => f.status === "observed" || f.status === "inferred");
  B.push({ t: "h", level: 3, text: `Rejected (${rejected.length})` });
  B.push(rejected.length ? { t: "table", head: ["Ref", "Subject", "Location", "Reason", "Reviewed by"], code: [1, 2], rows: rejected.map((f) => [ref(f.id), f.subject, loc(f), f.reviewNote, f.reviewedBy]) } : { t: "p", text: "None." });
  B.push({ t: "h", level: 3, text: `Needs clarification (${clarify.length})` });
  B.push(clarify.length ? { t: "table", head: ["Ref", "Subject", "Location", "What needs clarifying", "Reviewed by"], code: [1, 2], rows: clarify.map((f) => [ref(f.id), f.subject, loc(f), f.reviewNote, f.reviewedBy]) } : { t: "p", text: "None." });
  B.push({ t: "h", level: 3, text: `Not yet reviewed (${unreviewed.length})` });
  B.push(unreviewed.length ? { t: "table", head: ["Ref", "Subject", "Location", "Basis"], code: [1, 2], rows: unreviewed.map((f) => [ref(f.id), f.subject, loc(f), f.basis]) } : { t: "p", text: "None." });

  h2("Missing facts");
  const outstanding = d.classification?.result.outstandingQuestions ?? [];
  B.push({ t: "p", text: "The screening questions still unanswered. A repository scan cannot answer them; they are for the reviewer and the client." });
  B.push(outstanding.length ? { t: "ul", items: outstanding.map((q) => `${q.text.replace(/^Unanswered: /, "")} (${q.ref})`) } : { t: "p", text: d.classification ? "None — every relevant question is answered." : "No screening recorded." });

  h2("Screening and proposed obligations");
  B.push(...classificationBlocks(d.classification));
  B.push(...proposalBlocks(d.proposals));

  h2("Technical control observations");
  const observations = d.evidence.map((e, i) => ({ e, ref: evidenceRef(i) })).filter((x) => isRepoEvidence(x.e));
  B.push({
    t: "p",
    text: `Confirmed oversight, logging and retention findings a reviewer recorded as evidence for a control. ${TECHNICAL_ONLY_CAVEAT}: each item shows that the code contains the control at the commit named, not that it runs, operates effectively or meets a legal requirement. The gap analysis counts it as evidence for the control and flags it as technical presence only; an item whose finding was later rejected, or which a later scan no longer sees, is flagged for re-check and kept.`,
  });
  if (observations.length) {
    const ctl = new Map(d.controls.map((x) => [x.id, x.description]));
    const recheck = evidenceRecheck(db, observations.map((x) => x.e));
    B.push({
      t: "table",
      head: ["Ref", "Finding", "Observation", "Location", "Supports controls", "Status"],
      code: [2, 3],
      rows: observations.map(({ e, ref: r }) => {
        const why = recheck.get(e.id) ?? [];
        return [
          r,
          e.repoFindingId ? ref(e.repoFindingId) : "—",
          e.title,
          d.repoSources.has(e.id) ? `${e.location}\n(${d.repoSources.get(e.id)})` : e.location,
          e.controlIds.length ? e.controlIds.map((id) => ctl.get(id) ?? `control #${id}`).join("\n") : "none",
          why.length ? `re-check: ${why.join("; ")}` : "technical presence only",
        ];
      }),
    });
  } else B.push({ t: "p", text: "None recorded." });

  h2("Gap snapshot");
  const n = (cat: c.GapCategory, sev?: c.Gap["severity"]) => String(c.countGaps(d.gaps, cat, sev));
  B.push({ t: "kv", rows: [["Substantive (high / medium / low)", `${n("substantive", "high")} / ${n("substantive", "medium")} / ${n("substantive", "low")}`], ["Record hygiene", n("record_hygiene")], ["Obligations recorded", String(d.obligations.length)]] });
  const top = d.gaps.filter((g) => g.category === "substantive").slice(0, 10);
  if (top.length) B.push({ t: "ul", items: top.map(gapLine) });

  h2("Review history");
  const findingIds = new Set(findings.map((f) => f.id));
  const rows: AuditRow[] = listAudit(db).filter(
    (r) =>
      (r.entity === "repo_finding" && findingIds.has(r.entityId)) ||
      (r.entity === "repo_scan" && r.entityId === scan.id) ||
      (r.entity === "repo_connection" && r.entityId === connection.id) ||
      (r.entity === "repo_system_link" && r.entityId === link.id) ||
      (r.entity === "system" && r.entityId === systemId) ||
      (r.entity === "component" && r.after?.systemId === systemId),
  );
  B.push(...changeLogBlocks(rows, { code: true }));

  return { title, legend: legendFor(d.matter !== null), blocks: B };
}
