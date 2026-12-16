import Link from "next/link";
import { notFound } from "next/navigation";
import { getMatterStore, pageWorkspace, wsHref } from "@/lib/db/workspace";
import { matterProgress, type ScreeningState } from "@/lib/services/matter-progress";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Pill } from "@/components/ui/Badges";

export const metadata = { title: "Matter progress" };

const SCREENING: Record<ScreeningState, { label: string; tone: "ok" | "warn" | "neutral" }> = {
  current: { label: "current ruleset", tone: "ok" },
  outdated: { label: "re-screen", tone: "warn" },
  none: { label: "not screened", tone: "neutral" },
};

/** Where a client matter stands, system by system (lib/services/matter-progress.ts). Counts only; no judgement beyond the records. */
export default async function MatterProgressPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!getMatterStore().exists(slug)) notFound();
  const ws = await pageWorkspace(slug);
  if (ws.kind !== "matter") notFound();
  const rows = matterProgress(ws.db);
  const href = (h: string) => wsHref(h, ws.key);
  const sys = (id: number, tab: string) => href(`/compliance/systems/${id}?tab=${tab}`);
  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href="/matters" className="link">Client matters</Link> · <span className="font-mono">{ws.key}</span>
          </>
        }
        title={`Progress — ${ws.info.name}`}
        subtitle="Where each system of the matter stands, from inventory to gaps. Counts of what is recorded; an empty cell is work not yet done, not a clean result."
        actions={
          <>
            {ws.readOnly ? <Pill tone="warn">closed matter — read-only</Pill> : null}
            <Link className="btn" href={href("/compliance")}>Open in the Compliance Lab</Link>
          </>
        }
      />
      <Section title={`Systems (${rows.length})`}>
        {rows.length === 0 ? <p className="text-sm text-muted">No systems recorded in this matter.</p> : null}
        {rows.length ? (
          <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
            <table className="table" data-testid="matter-progress">
              <thead>
                <tr>
                  <th>System</th>
                  <th>Inventory</th>
                  <th>Screening</th>
                  <th>Impact assessment</th>
                  <th>Proposed obligations</th>
                  <th>Obligations</th>
                  <th>Controls</th>
                  <th>Open questions</th>
                  <th>Substantive gaps</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.systemId} data-testid={`progress-system-${r.systemId}`}>
                    <td className="text-sm">
                      <Link className="link" href={sys(r.systemId, "inventory")}>{r.name}</Link>
                      <div className="text-xs text-muted">{r.organization}</div>
                    </td>
                    <td className="text-xs" title={r.inventory.missing.length ? `Not recorded: ${r.inventory.missing.join(", ")}` : "Every field recorded"}>
                      <span data-testid="progress-inventory">{r.inventory.filled}/{r.inventory.total}</span> fields
                    </td>
                    <td className="text-xs">
                      <Link href={sys(r.systemId, "classification")}>
                        <Pill tone={SCREENING[r.screening.state].tone}>{SCREENING[r.screening.state].label}</Pill>
                      </Link>
                      {r.screening.savedOn ? <div className="mt-1 text-muted">saved {r.screening.savedOn}</div> : null}
                    </td>
                    <td className="text-xs">
                      <Link className="link" href={sys(r.systemId, "impact")}>{r.impactAssessment.status === "none" ? "not started" : r.impactAssessment.status.replace(/_/g, " ")}</Link>
                      <div className="text-muted">{r.impactAssessment.completed}/{r.impactAssessment.total} fields</div>
                    </td>
                    <td className="text-xs" data-testid="progress-proposals">
                      <Link className="link" href={sys(r.systemId, "obligations")}>{r.proposals.pending} open</Link>
                      <div className="text-muted">{r.proposals.accepted} accepted · {r.proposals.rejected} rejected</div>
                    </td>
                    <td className="text-xs" data-testid="progress-obligations">
                      {r.obligations.own} own
                      <div className="text-muted">{r.obligations.organizationLevel} organisation-level</div>
                    </td>
                    <td className="text-xs">
                      <Link className="link" href={sys(r.systemId, "controls")}>{r.controls}</Link>
                    </td>
                    <td className="text-xs">{r.openQuestions}</td>
                    <td className="text-xs" data-testid="progress-gaps">
                      <Link className="link" href={sys(r.systemId, "gaps")}>{r.substantiveGaps.total}</Link>
                      {r.substantiveGaps.high ? <div className="text-bad">{r.substantiveGaps.high} high</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Section>
    </div>
  );
}
