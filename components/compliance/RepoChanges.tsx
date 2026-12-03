import Link from "next/link";
import { CHANGE_FIELD_LABELS, CHANGE_KIND_LABELS, SIGNIFICANCE_LABELS, SIGNIFICANCES, type Significance } from "@/lib/repo-scan/diff";
import { categoryLabel } from "@/lib/repo-scan/types";
import type { FindingRow, Reassessment, ScanDiff, ScanRow } from "@/lib/services/repo-assessment";
import { FINDING_STATUS_LABELS } from "@/lib/services/repo-assessment";
import { Pill } from "@/components/ui/Badges";

/**
 * M11.2 views: the diff of two scans grouped by governance significance, and
 * the "Reassessment proposed" panel. Repository-derived text (subjects, paths,
 * evidence) is rendered as text; React escapes it.
 */

const SIG_TONE: Record<Significance, "bad" | "warn" | "neutral"> = { high: "bad", medium: "warn", low: "neutral" };
const KIND_TONE = { added: "info", removed: "bad", changed: "warn", unchanged: "neutral" } as const;
const loc = (f: FindingRow | null) => (f ? `${f.filePath}:${f.lineStart}${f.lineEnd > f.lineStart ? `-${f.lineEnd}` : ""}` : "—");
export const commitText = (x: ScanRow) => (x.commitSha ? x.commitSha.slice(0, 12) : "no commit");

function EntryCard({ e, href }: { e: ScanDiff["entries"][number]; href: (h: string) => string }) {
  const f = (e.after ?? e.before)!;
  return (
    <div className="card text-sm" data-testid="diff-entry" data-kind={e.kind} data-subject={f.subject} data-significance={e.significance ?? ""}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <Pill tone={KIND_TONE[e.kind]}>{CHANGE_KIND_LABELS[e.kind]}</Pill> <span className="font-medium">{f.subject}</span> <span className="text-xs text-muted" title={f.category}>({categoryLabel(f.category)})</span>
        </div>
        {e.significance ? <Pill tone={SIG_TONE[e.significance]}>{SIGNIFICANCE_LABELS[e.significance]}: {e.reason}</Pill> : null}
      </div>
      <div className="mt-1 font-mono text-xs text-muted">
        {e.before ? <Link className="link" href={href(`/compliance/repositories/scans/${e.before.scanId}`)}>F{e.before.id}</Link> : null} {loc(e.before)} → {e.after ? <Link className="link" href={href(`/compliance/repositories/scans/${e.after.scanId}`)}>F{e.after.id}</Link> : null} {loc(e.after)}
      </div>
      {e.changes.length ? <div className="mt-1 text-xs">What changed: {e.changes.map((x) => CHANGE_FIELD_LABELS[x]).join(", ")}</div> : null}
      {e.before && e.after && e.before.evidence !== e.after.evidence ? (
        <div className="mt-1 grid gap-1 md:grid-cols-2">
          <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 px-2 py-1 font-mono text-xs">{e.before.evidence || "(no snippet)"}</pre>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 px-2 py-1 font-mono text-xs">{e.after.evidence || "(no snippet)"}</pre>
        </div>
      ) : (
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 px-2 py-1 font-mono text-xs">{f.evidence || "(no snippet)"}</pre>
      )}
      {e.before && ["confirmed", "rejected", "needs_clarification"].includes(e.before.status) ? (
        <div className="mt-1 text-xs text-muted">
          Earlier review: {FINDING_STATUS_LABELS[e.before.status].toLowerCase()}
          {e.kind === "removed" ? " — the finding is now stale; the review and any inventory record are unchanged." : e.kind === "changed" ? " — not carried forward because the finding changed, and the earlier one is now stale; review it again." : ""}
        </div>
      ) : null}
    </div>
  );
}

/** A comparison of two scans, grouped by significance, with the unchanged findings counted (and listed on demand). */
export function ScanDiffView({ diff, href }: { diff: ScanDiff; href: (h: string) => string }) {
  const n = diff.counts;
  const unchanged = diff.entries.filter((e) => e.kind === "unchanged");
  return (
    <div data-testid="scan-diff">
      <p className="mb-3 text-sm" data-testid="diff-counts">
        Scan #{diff.base.id} ({commitText(diff.base)}) → scan #{diff.head.id} ({commitText(diff.head)}): {n.added} added, {n.removed} removed, {n.changed} changed, {n.unchanged} unchanged. Significance: {n.high} high, {n.medium} medium, {n.low} low.
      </p>
      {SIGNIFICANCES.map((sig) => {
        const es = diff.entries.filter((e) => e.significance === sig);
        return (
          <div key={sig} className="mb-6" data-testid={`diff-${sig}`}>
            <h3 className="h3 mb-2">{SIGNIFICANCE_LABELS[sig]} significance ({es.length})</h3>
            {es.length ? <div className="space-y-2">{es.map((e, i) => <EntryCard key={i} e={e} href={href} />)}</div> : <p className="text-sm text-muted">None.</p>}
          </div>
        );
      })}
      <details className="text-sm" data-testid="diff-unchanged">
        <summary className="cursor-pointer text-muted">Unchanged ({unchanged.length}) — reviews carried forward to these</summary>
        <ul className="mt-1 list-disc pl-5 text-xs">
          {unchanged.map((e) => (
            <li key={e.after!.id}>
              <span className="font-mono">{e.after!.subject}</span> {loc(e.after)} — {FINDING_STATUS_LABELS[e.after!.status] ?? e.after!.status}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** "Reassessment proposed": a proposal only; the person decides by updating the record and re-running the screening. */
export function ReassessmentPanel({ r, href, readOnly }: { r: Reassessment; href: (h: string) => string; readOnly: boolean }) {
  return (
    <div className={`${r.open ? "notice-warn" : "notice"} mb-4 text-sm`} role={r.open ? "alert" : undefined} data-testid="reassessment-panel" data-open={r.open ? "yes" : "no"}>
      <div className="font-semibold">{r.open || !r.screenedOn ? "Reassessment proposed" : "Reassessment proposed — considered"}</div>
      <p className="mt-1">
        Scan #{r.head.id} of {r.connection.label} ({commitText(r.head)}) found {r.changes.length} governance-significant change(s) since scan #{r.from.id} ({commitText(r.from)}),{" "}
        {r.from.id === r.base.id ? "which " : `the latest scan before the screening was last saved; scan #${r.base.id} is the one `}
        <Link className="link" href={href(`/compliance/systems/${r.systemId}`)}>{r.systemName}</Link> was confirmed from. This is a proposal only: the inventory record, its field origins and its screening have not been changed.
        {r.open
          ? " Review the changes, update the record if they affect it, and re-run the screening."
          : r.screenedOn
            ? ` The screening was re-run on ${r.screenedOn.slice(0, 10)}, after these changes were found; no later scan has found further high- or medium-significance changes.`
            : " No screening is recorded for this system; run the screening."}
      </p>
      <ul className="mt-2 list-disc pl-5">
        {r.changes.map((e, i) => {
          const f = (e.after ?? e.before)!;
          return (
            <li key={i}>
              <Pill tone={SIG_TONE[e.significance!]}>{SIGNIFICANCE_LABELS[e.significance!]}</Pill> {CHANGE_KIND_LABELS[e.kind].toLowerCase()}: <span className="font-mono">{f.subject}</span> <span className="font-mono text-xs text-muted">({f.filePath})</span> — {e.reason}
            </li>
          );
        })}
      </ul>
      <p className="mt-2">
        <Link className="link" href={href(`/compliance/repositories/scans/${r.head.id}/diff?base=${r.from.id}`)}>See every change</Link>
        {!readOnly ? (
          <>
            {" · "}
            <Link className="link" href={href(`/compliance/wizard?system=${r.systemId}`)}>Re-run the screening</Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
