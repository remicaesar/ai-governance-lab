import Link from "next/link";
import { getDb, type DB } from "@/lib/db";
import { listSources } from "@/lib/services/library";
import * as c from "@/lib/services/compliance";
import { changedCitedProvisions } from "@/lib/services/source-checks";
import { Pill, VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { DeadlineFields, ObligationCheckboxes, ScopeFields, VoluntaryField, type FormScope } from "@/components/compliance/RecordForms";
import { deadlineView } from "@/lib/services/deadlines";
import { keyDateLabel } from "@/lib/content/frameworks";
import { addControlAction, addObligationAction, updateObligationStatusAction } from "@/app/actions/compliance";

/**
 * Obligation and control views shared by a system's page and its
 * organisation's page. Every form names its scope (ScopeFields): a system's
 * own records, or the organisation-level ones.
 */

/** Study-library sources plus any sources already held in this matter's file. */
export function sourceOptions(db: DB) {
  const study = getDb();
  const own = db === study ? [] : listSources(db);
  const seen = new Set(own.map((x) => x.id));
  return [
    ...own.map((x) => ({ id: x.id, label: `${x.title.slice(0, 70)} (in this matter)` })),
    ...listSources(study).filter((x) => !seen.has(x.id)).map((x) => ({ id: x.id, label: x.title.slice(0, 80) })),
  ];
}

/** The "Add an obligation" form, for a system's own obligations or organisation-level ones. */
export function AddObligationForm({ ws, scope, sourceOptions }: { ws: string; scope: FormScope; sourceOptions: { id: string; label: string }[] }) {
  return (
    <ActionForm action={addObligationAction} className="grid gap-2 md:grid-cols-3">
      <input type="hidden" name="ws" value={ws} />
      <ScopeFields scope={scope} />
      <select name="sourceId" className="input" aria-label="Legal source">
        <option value="">— no library source —</option>
        {sourceOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      <input name="provision" className="input" placeholder="Article or provision" aria-label="Provision" required />
      <input name="actor" className="input" placeholder="Applicable actor" aria-label="Actor" required />
      <textarea name="obligation" className="input md:col-span-3" rows={2} placeholder="Obligation (paraphrase the text precisely)" aria-label="Obligation" required />
      <textarea name="applicabilityRationale" className="input" rows={2} placeholder="Applicability rationale" aria-label="Rationale" />
      <textarea name="requiredControls" className="input" rows={2} placeholder="Required controls" aria-label="Required controls" />
      <textarea name="evidence" className="input" rows={2} placeholder="Evidence" aria-label="Evidence" />
      <input name="controlOwner" className="input" placeholder="Control owner" aria-label="Owner" />
      <select name="implementationStatus" className="input" aria-label="Implementation status" defaultValue="not_started">
        {c.IMPLEMENTATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <DeadlineFields idPrefix={`add-obligation-dl-${"systemId" in scope ? `s${scope.systemId}` : `o${scope.organizationId}`}`} />
      <select name="verificationStatus" className="input" aria-label="Basis verification">
        <option value="UNVERIFIED">Basis unverified</option>
        <option value="VERIFIED">Basis verified (kept only if the cited provision is verified on the source)</option>
        <option value="REQUIRES_UPDATE">Basis requires update (may be amended or superseded)</option>
      </select>
      <textarea name="openQuestion" className="input md:col-span-3" rows={2} placeholder="Unresolved legal or factual question" aria-label="Open question" />
      <VoluntaryField id={`add-obligation-voluntary-${"systemId" in scope ? `s${scope.systemId}` : `o${scope.organizationId}`}`} />
      <div><SubmitButton>Add obligation</SubmitButton></div>
    </ActionForm>
  );
}

/** The "Add a control" form; `obligations` are the ones a control in this scope may address (linkableObligations). */
export function AddControlForm({
  ws,
  scope,
  obligations,
  systemNames,
}: {
  ws: string;
  scope: FormScope;
  obligations: Pick<c.ObligationRow, "id" | "provision" | "systemId">[];
  systemNames?: Map<number, string>;
}) {
  return (
    <ActionForm action={addControlAction} className="grid gap-2 md:grid-cols-3">
      <input type="hidden" name="ws" value={ws} />
      <ScopeFields scope={scope} />
      <input name="description" className="input md:col-span-3" placeholder="Control description" aria-label="Description" required />
      <ObligationCheckboxes idPrefix="add-control" obligations={obligations} systemNames={systemNames} />
      <input name="purpose" className="input" placeholder="Purpose" aria-label="Purpose" />
      <input name="owner" className="input" placeholder="Responsible owner" aria-label="Owner" />
      <input name="testingMethod" className="input" placeholder="Testing method" aria-label="Testing method" />
      <input name="evidence" className="input" placeholder="Evidence" aria-label="Evidence" />
      <input name="reviewDate" className="input" placeholder="Review date YYYY-MM-DD" aria-label="Review date" />
      <select name="status" className="input" aria-label="Status">
        {["design", "implemented", "tested", "ineffective"].map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <div><SubmitButton>Add control</SubmitButton></div>
    </ActionForm>
  );
}

/** Obligations as a table; `statusScope` (the records' own scope) adds the inline status form, null shows the status read-only. */
export function ObligationsTable({
  rows,
  sources,
  href,
  ws,
  statusScope,
  testId,
}: {
  rows: c.AssessedObligation[];
  sources: Map<string, { title: string }>;
  href: (h: string) => string;
  ws: string;
  statusScope: FormScope | null;
  testId: string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
      <table className="table" data-testid={testId}>
        <thead>
          <tr>
            <th>Provision</th>
            <th>Obligation</th>
            <th>Actor</th>
            <th>Rationale / open question</th>
            <th>Controls · evidence · owner</th>
            <th>Status</th>
            <th>Deadline</th>
            <th>Basis</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id}>
              <td className="min-w-32">
                {o.sourceId ? <Link className="link" href={href(`/library/${o.sourceId}`)}>{o.provision}</Link> : o.provision}
                <div className="text-xs text-muted">{o.sourceId ? sources.get(o.sourceId)?.title.slice(0, 50) : "no source linked"}</div>
                {o.voluntaryBasis ? <div className="mt-1"><Pill>voluntary</Pill></div> : null}
              </td>
              <td className="min-w-64">{o.obligation}</td>
              <td>{o.actor}</td>
              <td className="min-w-64 text-xs">
                {o.applicabilityRationale}
                {o.openQuestion ? <div className="mt-1 text-warn">Open: {o.openQuestion}</div> : null}
              </td>
              <td className="min-w-48 text-xs">
                {o.requiredControls}
                <div className="text-muted">Evidence: {o.evidence || "—"}</div>
                <div className="text-muted">Owner: {o.controlOwner || "—"}</div>
              </td>
              <td>
                {statusScope === null ? (
                  <span className="text-xs">{o.implementationStatus}</span>
                ) : (
                  <ActionForm action={updateObligationStatusAction} className="flex flex-col gap-1">
                    <input type="hidden" name="ws" value={ws} />
                    <input type="hidden" name="id" value={o.id} />
                    <ScopeFields scope={statusScope} />
                    <select name="implementationStatus" defaultValue={o.implementationStatus} className="input py-0.5 text-xs" aria-label="Implementation status">
                      {c.IMPLEMENTATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <button className="btn py-0.5 text-xs" type="submit">Update</button>
                  </ActionForm>
                )}
              </td>
              <td className="text-xs" data-testid={`deadline-${o.id}`}>
                <DeadlineCell o={o} />
              </td>
              <td className="min-w-32" data-testid={`basis-${o.id}`}>
                <VerificationBadge status={o.verificationStatus} />
                {o.verificationStatus !== o.recordedVerificationStatus ? <div className="mt-1 text-xs text-muted">recorded as {o.recordedVerificationStatus}</div> : null}
                {o.verificationStatus !== "VERIFIED" ? <div className="mt-1 text-xs text-muted">{o.basis.reason}</div> : null}
                {(() => {
                  const changed = changedCitedProvisions(getDb(), o.sourceId, o.provision);
                  return changed.length ? (
                    <div className="mt-1 text-xs text-bad" data-testid={`basis-changed-${o.id}`}>
                      ⚠ Basis may have changed: the source refresh found {changed.join(", ")} changed since verified.{" "}
                      <Link className="link" href={`/library/${o.sourceId}`}>Check the source</Link>
                    </div>
                  ) : null;
                })()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** An obligation's deadline: the date in force and, when tied, the key date it follows. */
function DeadlineCell({ o }: { o: { deadline: string | null; deadlineKey: string | null } }) {
  const v = deadlineView(o);
  return (
    <>
      <span className="whitespace-nowrap">{v.date ?? "—"}</span>
      {v.keyDate ? <div className="mt-1 text-muted" title={keyDateLabel(v.keyDate)}>tied to {v.keyDate.instrument} {v.keyDate.provision}</div> : null}
      {v.recorded ? <div className="mt-1 text-muted">recorded as {v.recorded}</div> : null}
      {v.missingKey ? <div className="mt-1 text-bad">tied to key date &quot;{v.missingKey}&quot;, no longer in the key dates</div> : null}
    </>
  );
}

/** A control shown read-only, with the obligations it addresses. */
export function ControlSummary({ control: ctl, obligations }: { control: c.LinkedControl; obligations: { id: number; provision: string; systemId: number | null }[] }) {
  const prov = new Map(obligations.map((o) => [o.id, o.systemId === null ? `${o.provision} (organisation-level)` : o.provision]));
  const addressed = [
    ...ctl.obligationIds.map((id) => prov.get(id) ?? "an obligation of another system"),
    ...(ctl.deletedObligationIds.length ? [`${ctl.deletedObligationIds.length} deleted obligation(s)`] : []),
  ];
  return (
    <div className="card" data-testid={`control-${ctl.id}`}>
      <div className="font-medium">{ctl.description}</div>
      <div className="text-xs text-muted">
        Status: {ctl.status} · Purpose: {ctl.purpose || "—"} · Owner: {ctl.owner || "—"} · Obligations addressed: {addressed.length ? addressed.join("; ") : "none"} · Review date: {ctl.reviewDate ?? "—"} · Testing: {ctl.testingMethod || "—"} · Evidence: {ctl.evidence || "—"}
      </div>
    </div>
  );
}
