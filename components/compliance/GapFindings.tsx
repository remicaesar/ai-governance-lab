import type { ReactNode } from "react";
import { Pill } from "@/components/ui/Badges";
import * as c from "@/lib/services/compliance";

/**
 * Gap-analysis findings as the Compliance Lab shows them: substantive findings
 * grouped by obligation first, then record hygiene by obligation and by
 * control (lib/services/compliance.ts, groupGaps).
 */
export function GapFindings({
  gaps,
  obligations,
  controls,
  hygieneOnly = false,
  renderAction,
}: {
  /** Rendered under each substantive finding (the system page: create a remediation action from it). */
  renderAction?: (gap: c.Gap) => ReactNode;
  /** Show only the record-hygiene list (the organisation page; substantive findings are shown per system). */
  hygieneOnly?: boolean;
  gaps: c.Gap[];
  obligations: { id: number; provision: string; obligation: string; systemId: number | null }[];
  controls: { id: number; description: string }[];
}) {
  const grouped = c.groupGaps(gaps, obligations, controls);
  const ob = new Map(obligations.map((o) => [o.id, o]));
  const ctl = new Map(controls.map((x) => [x.id, x]));
  const count = (cat: c.GapCategory, sev?: c.Gap["severity"]) => c.countGaps(gaps, cat, sev);
  return (
    <div className="space-y-6">
      {hygieneOnly ? null : (<>
      <p className="text-sm" data-testid="gap-counts">
        Substantive: {count("substantive", "high")} high · {count("substantive", "medium")} medium · {count("substantive", "low")} low — Record hygiene: {count("record_hygiene")}
      </p>
      <div>
        <h3 className="h3 mb-2">Substantive findings, by obligation</h3>
        {grouped.substantive.obligations.length === 0 && grouped.substantive.controls.length === 0 ? (
          <p className="text-sm text-muted">No substantive findings in the recorded data.</p>
        ) : (
          <div className="space-y-3" data-testid="substantive-findings">
            {grouped.substantive.obligations.map((g) => {
              const o = ob.get(g.obligationId);
              return (
                <div key={g.obligationId} className="card" data-testid={`findings-obligation-${g.obligationId}`}>
                  <div className="mb-1 text-sm font-medium">
                    {o?.provision ?? `#${g.obligationId}`}
                    {o?.systemId === null ? <span className="ml-2 text-xs text-muted">(organisation-level)</span> : null}
                    <span className="text-muted"> — {o && o.obligation.length > 120 ? `${o.obligation.slice(0, 120)}…` : o?.obligation}</span>
                  </div>
                  <FindingRows gaps={g.gaps} renderAction={renderAction} />
                </div>
              );
            })}
            {grouped.substantive.controls.map((g) => (
              <div key={`control-${g.controlId}`} className="card" data-testid={`findings-control-${g.controlId}`}>
                <div className="mb-1 text-sm font-medium">
                  Control: {ctl.get(g.controlId)?.description ?? `#${g.controlId}`} <span className="text-xs text-muted">(addresses no obligation)</span>
                </div>
                <FindingRows gaps={g.gaps} renderAction={renderAction} />
              </div>
            ))}
          </div>
        )}
      </div>
      </>)}
      <div>
        <h3 className="h3 mb-2">Record hygiene{hygieneOnly ? "" : " (annex)"}</h3>
        {grouped.hygiene.obligations.length === 0 && grouped.hygiene.controls.length === 0 ? (
          <p className="text-sm text-muted">No record-hygiene findings.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="hygiene-findings">
            <thead>
              <tr>
                <th>Record</th>
                <th>Severity</th>
                <th>Type</th>
                <th>Finding</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...grouped.hygiene.obligations.flatMap((g) => g.gaps.map((x) => ({ x, record: `Obligation: ${ob.get(g.obligationId)?.provision ?? `#${g.obligationId}`}` }))),
                ...grouped.hygiene.controls.flatMap((g) => g.gaps.map((x) => ({ x, record: `Control: ${ctl.get(g.controlId)?.description ?? `#${g.controlId}`}` }))),
              ].map(({ x, record }, i) => (
                <tr key={i}>
                  <td className="text-xs">{record}</td>
                  <td>
                    <SeverityPill severity={x.severity} />
                  </td>
                  <td className="text-xs">{x.kind.replace(/_/g, " ")}</td>
                  <td className="text-sm">{x.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SeverityPill({ severity }: { severity: c.Gap["severity"] }) {
  return <Pill tone={severity === "high" ? "bad" : severity === "medium" ? "warn" : "neutral"}>{severity}</Pill>;
}

function FindingRows({ gaps, renderAction }: { gaps: c.Gap[]; renderAction?: (gap: c.Gap) => ReactNode }) {
  return (
    <ul className="space-y-1 text-sm">
      {gaps.map((g, i) => (
        <li key={i} className="flex flex-wrap items-start gap-2">
          <SeverityPill severity={g.severity} />
          <span className="text-xs text-muted">{g.kind.replace(/_/g, " ")}</span>
          <span>{g.message}</span>
          {renderAction ? <span className="basis-full pl-1">{renderAction(g)}</span> : null}
        </li>
      ))}
    </ul>
  );
}
