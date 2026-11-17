import Link from "next/link";
import type { DB } from "@/lib/db";
import { getSourcesByIds } from "@/lib/services/library";
import { provisionBasis } from "@/lib/services/provisions";
import * as cat from "@/lib/services/obligation-catalogue";
import { findKeyDate, keyDateLabel } from "@/lib/content/frameworks";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Pill, VerificationBadge } from "@/components/ui/Badges";
import { DeadlineFields } from "@/components/compliance/RecordForms";
import { acceptProposalAction, rejectProposalAction, reopenProposalAction } from "@/app/actions/compliance";

/** The re-screen flag: shown when the latest screening was saved under an older ruleset or older key dates. */
export function RescreenFlag({ reasons, wizardHref }: { reasons: string[]; wizardHref: string | null }) {
  if (!reasons.length) return null;
  return (
    <div className="notice-warn mb-4" role="alert" data-testid="rescreen-flag">
      Re-screen this system: {reasons.join("; ")}. The screening, and the obligations it proposes, may no longer match the current ruleset.
      {wizardHref ? (
        <>
          {" "}
          <Link className="link" href={wizardHref}>Run the wizard again</Link>.
        </>
      ) : null}
    </div>
  );
}

/**
 * "Proposed obligations (N)": the catalogue entries the latest screening
 * proposes, each with an editable draft to accept and a reject form that
 * takes a reason; then the decisions already taken.
 */
export function ProposalsPanel({
  db,
  library,
  ws,
  readOnly,
  systemId,
  view,
  href,
}: {
  db: DB;
  /** The study library: a matter cites a source from it until a proposal is accepted (the source is then copied in). */
  library: DB;
  ws: string;
  readOnly: boolean;
  systemId: number;
  view: cat.SystemProposals;
  href: (h: string) => string;
}) {
  const ids = [...view.pending.map((p) => p.entry.sourceId), ...view.decided.map((d) => d.entry?.sourceId ?? "")].filter(Boolean);
  const own = getSourcesByIds(db, ids);
  const lib = getSourcesByIds(library, ids.filter((id) => !own.has(id)));
  const sources = new Map([...lib, ...own]);
  const basisFor = (sourceId: string, provision: string) => provisionBasis(own.has(sourceId) || !lib.has(sourceId) ? db : library, sourceId, provision);
  const W = <input type="hidden" name="ws" value={ws} />;
  return (
    <section className="mb-8" data-testid="proposals">
      <h3 className="h3 mb-2">Proposed obligations ({view.pending.length})</h3>
      {!view.screening ? (
        <p className="text-sm text-muted">
          No screening recorded, so the obligation catalogue proposes nothing yet. <Link className="link" href={href(`/compliance/wizard?system=${systemId}`)}>Run the wizard</Link>.
        </p>
      ) : (
        <>
          <RescreenFlag reasons={view.rescreen} wizardHref={readOnly ? null : href(`/compliance/wizard?system=${systemId}`)} />
          <p className="mb-3 text-sm text-muted">
            From the obligation catalogue, on the screening saved {view.screening.createdAt.slice(0, 10)} (ruleset {view.screening.rulesetVersion}). Each is a draft for analysis, not a legal conclusion: accept it (edit the wording first if needed) or reject it with a reason. Nothing is accepted automatically. The basis shown is what the source&apos;s provision checks support today; an entry whose provision is not verified is an unverified pointer.
          </p>
          {view.pending.length === 0 ? <p className="text-sm text-muted">No open proposals on this screening.</p> : null}
          <div className="space-y-3">
            {view.pending.map((p) => {
              const e = p.entry;
              const basis = basisFor(e.sourceId, e.provision);
              const kd = findKeyDate(p.deadlineKey);
              const src = sources.get(e.sourceId);
              return (
                <div key={e.id} className="card text-sm" data-testid={`proposal-${e.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold">{e.title}</span> — {e.provision}
                      {p.scope.systemId === null ? <> <Pill>organisation-level</Pill></> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted">basis</span>
                      <VerificationBadge status={basis.status} />
                    </div>
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    Source: {src ? <Link className="link" href={href(`/library/${e.sourceId}`)}>{src.title.slice(0, 90)}</Link> : `${e.sourceId} (not in the library)`} · {basis.reason}
                  </div>
                  <div className="mt-1 text-xs">Proposed because: {p.because.join("; ")}.</div>
                  <div className="mt-1 text-xs">Deadline: {kd ? keyDateLabel(kd) : "none tied to a key date"}.</div>
                  {p.scope.systemId === null ? <div className="mt-1 text-xs text-muted">Accepting records it once for the organisation; it then applies to every system of the organisation.</div> : null}
                  {p.alreadyRecorded.length ? (
                    <div className="mt-1 text-xs text-warn" data-testid={`proposal-overlap-${e.id}`}>
                      Possibly recorded already: {p.alreadyRecorded.map((o) => `${o.provision} — ${o.obligation.slice(0, 80)}`).join("; ")}. Reject it with that reason if so.
                    </div>
                  ) : null}
                  {readOnly ? (
                    <p className="mt-2">{e.obligation}</p>
                  ) : (
                    <>
                      <ActionForm action={acceptProposalAction} className="mt-3 grid gap-2 md:grid-cols-3">
                        {W}
                        <input type="hidden" name="systemId" value={systemId} />
                        <input type="hidden" name="entryId" value={e.id} />
                        <div className="md:col-span-3">
                          <label className="label" htmlFor={`pr-${e.id}-obligation`}>Obligation (draft wording; edit before accepting)</label>
                          <textarea id={`pr-${e.id}-obligation`} name="obligation" rows={2} className="input" defaultValue={e.obligation} required />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pr-${e.id}-actor`}>Actor</label>
                          <input id={`pr-${e.id}-actor`} name="actor" className="input" defaultValue={e.actor} required />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pr-${e.id}-owner`}>Control owner</label>
                          <input id={`pr-${e.id}-owner`} name="controlOwner" className="input" />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pr-${e.id}-evidence`}>Evidence</label>
                          <textarea id={`pr-${e.id}-evidence`} name="evidence" rows={2} className="input" defaultValue={e.suggestedEvidence} />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pr-${e.id}-rationale`}>Applicability rationale</label>
                          <textarea id={`pr-${e.id}-rationale`} name="applicabilityRationale" rows={3} className="input" defaultValue={e.rationale} />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pr-${e.id}-controls`}>Required controls</label>
                          <textarea id={`pr-${e.id}-controls`} name="requiredControls" rows={3} className="input" defaultValue={e.suggestedControls} />
                        </div>
                        <div>
                          <label className="label" htmlFor={`pr-${e.id}-question`}>Open question</label>
                          <textarea id={`pr-${e.id}-question`} name="openQuestion" rows={3} className="input" defaultValue={e.openQuestion} />
                        </div>
                        <DeadlineFields idPrefix={`pr-${e.id}-dl`} deadlineKey={p.deadlineKey} />
                        <div className="md:col-span-3">
                          <SubmitButton>Accept proposal</SubmitButton>
                        </div>
                      </ActionForm>
                      <ActionForm action={rejectProposalAction} className="mt-2 flex flex-wrap items-end gap-2">
                        {W}
                        <input type="hidden" name="systemId" value={systemId} />
                        <input type="hidden" name="entryId" value={e.id} />
                        <div className="min-w-64 flex-1">
                          <label className="label" htmlFor={`pr-${e.id}-reason`}>Reason for rejecting (printed in the reports)</label>
                          <input id={`pr-${e.id}-reason`} name="reason" className="input" required />
                        </div>
                        <SubmitButton primary={false}>Reject proposal</SubmitButton>
                      </ActionForm>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {view.decided.length ? (
        <>
          <h3 className="h3 mt-6 mb-2">Decided proposals ({view.decided.length})</h3>
          <div className="overflow-x-auto">
            <table className="table" data-testid="decided-proposals">
              <thead>
                <tr>
                  <th>Entry</th>
                  <th>Decision</th>
                  <th>Reason or obligation</th>
                  <th>Decided</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {view.decided.map((d) => (
                  <tr key={d.id}>
                    <td className="text-sm">
                      {d.entry ? `${d.entry.title} — ${d.entry.provision}` : `${d.entryId} (no longer in the catalogue)`}
                      {d.systemId === null ? <div className="text-xs text-muted">organisation-level</div> : null}
                    </td>
                    <td><Pill tone={d.decision === "accepted" ? "ok" : "neutral"}>{d.decision}</Pill></td>
                    <td className="text-xs">{d.decision === "rejected" ? d.reason : d.obligationLive ? "Obligation recorded (see the matrix below)." : "The obligation has since been deleted."}</td>
                    <td className="text-xs whitespace-nowrap">
                      {d.createdAt.slice(0, 10)} · {d.decidedBy}
                    </td>
                    <td>
                      {readOnly || (d.decision === "accepted" && d.obligationLive) ? null : (
                        <ActionForm action={reopenProposalAction}>
                          {W}
                          <input type="hidden" name="systemId" value={systemId} />
                          <input type="hidden" name="decisionId" value={d.id} />
                          <button className="btn py-0.5 text-xs" type="submit">Reopen</button>
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
