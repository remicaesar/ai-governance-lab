import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { deleteRecordAction, restoreRecordAction, updateControlAction, updateObligationAction, updateOrganizationAction } from "@/app/actions/compliance";
import * as c from "@/lib/services/compliance";
import type { ProvisionBasis } from "@/lib/sources/provisions";
import { KEY_DATES, findKeyDate, keyDateLabel } from "@/lib/content/frameworks";

/**
 * Edit, delete and restore forms for the Compliance Lab's records. Every form
 * names its workspace in a hidden `ws` field (see lib/db/workspace.ts), and
 * every write is audited by the services it calls.
 */

const WS = ({ ws }: { ws: string }) => <input type="hidden" name="ws" value={ws} />;

/**
 * Which records a form addresses: a system's own (`systemId`), or the
 * organisation-level ones (`organizationId` only). See scopeFromForm in
 * app/actions/compliance.ts.
 */
export type FormScope = { systemId: number } | { organizationId: number };

export function ScopeFields({ scope }: { scope: FormScope }) {
  return "systemId" in scope ? <input type="hidden" name="systemId" value={scope.systemId} /> : <input type="hidden" name="organizationId" value={scope.organizationId} />;
}

/** How an obligation is named in a picker: its provision, and where it is recorded when that is not obvious. */
export function obligationOptionLabel(o: Pick<c.ObligationRow, "provision" | "systemId">, systemNames?: Map<number, string>): string {
  if (o.systemId === null) return `${o.provision} (organisation-level)`;
  return systemNames ? `${o.provision} (${systemNames.get(o.systemId) ?? `system #${o.systemId}`})` : o.provision;
}

/**
 * The obligations a control addresses, as one checkbox per obligation (field
 * `obligationIds`). Links to obligations deleted since stay ticked, so saving
 * the form does not silently drop them; untick one to remove it.
 */
export function ObligationCheckboxes({
  idPrefix,
  obligations,
  checked = [],
  deleted = [],
  systemNames,
}: {
  idPrefix: string;
  obligations: Pick<c.ObligationRow, "id" | "provision" | "systemId">[];
  checked?: number[];
  deleted?: number[];
  systemNames?: Map<number, string>;
}) {
  return (
    <fieldset className="md:col-span-full">
      <legend className="label">Obligations addressed</legend>
      {obligations.length === 0 && deleted.length === 0 ? <p className="text-xs text-muted">No obligations recorded yet; the control can be linked later.</p> : null}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {obligations.map((o) => (
          <label key={o.id} className="flex items-center gap-1 text-sm" htmlFor={`${idPrefix}-ob-${o.id}`}>
            <input type="checkbox" id={`${idPrefix}-ob-${o.id}`} name="obligationIds" value={o.id} defaultChecked={checked.includes(o.id)} />
            {obligationOptionLabel(o, systemNames)}
          </label>
        ))}
        {deleted.map((id) => (
          <label key={id} className="flex items-center gap-1 text-sm text-muted" htmlFor={`${idPrefix}-ob-${id}`}>
            <input type="checkbox" id={`${idPrefix}-ob-${id}`} name="obligationIds" value={id} defaultChecked />
            deleted obligation #{id} (link kept; untick to remove)
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const BASIS_OPTIONS = [
  ["UNVERIFIED", "Basis unverified"],
  ["VERIFIED", "Basis verified (kept only if the cited provision is verified on the source)"],
  ["REQUIRES_UPDATE", "Basis requires update"],
] as const;

/** Soft delete with an optional reason. The record moves to the Deleted records panel, from which it can be restored. */
export function DeleteRecordForm({ ws, entity, id, what, returnToLab = false }: { ws: string; entity: c.SoftDeleteEntity; id: number; what: string; returnToLab?: boolean }) {
  return (
    <details className="mt-2 text-sm" data-testid={`delete-${entity}-${id}`}>
      <summary className="cursor-pointer text-xs text-muted underline">Delete {what}</summary>
      <ActionForm action={deleteRecordAction} className="mt-2 flex flex-wrap items-end gap-2">
        <WS ws={ws} />
        <input type="hidden" name="entity" value={entity} />
        <input type="hidden" name="id" value={id} />
        {returnToLab ? <input type="hidden" name="returnToLab" value="1" /> : null}
        <div className="min-w-64 flex-1">
          <label className="label" htmlFor={`del-${entity}-${id}`}>Reason for deleting (optional, kept in the audit trail)</label>
          <input id={`del-${entity}-${id}`} name="reason" className="input" maxLength={1000} />
        </div>
        <SubmitButton primary={false} pendingLabel="Deleting…">Delete {what}</SubmitButton>
      </ActionForm>
      <p className="mt-1 text-xs text-muted">Nothing is erased: the record leaves lists, the gap analysis, reports and the plugin export, and can be restored from Deleted records on the Compliance Lab page.</p>
    </details>
  );
}

export function OrganizationEditForm({ ws, org, matter, returnToLab = false }: { ws: string; org: c.OrganizationRow; matter: boolean; returnToLab?: boolean }) {
  const id = (k: string) => `org-${org.id}-${k}`;
  return (
    <details className="w-full text-sm" data-testid={`edit-organization-${org.id}`}>
      <summary className="cursor-pointer text-xs text-muted underline">Edit or delete</summary>
      <ActionForm action={updateOrganizationAction} className="card mt-2 grid gap-2 sm:grid-cols-2">
        <WS ws={ws} />
        <input type="hidden" name="id" value={org.id} />
        <div>
          <label className="label" htmlFor={id("name")}>Organisation name</label>
          <input id={id("name")} name="name" className="input" defaultValue={org.name} required />
        </div>
        <div>
          <label className="label" htmlFor={id("jurisdiction")}>Jurisdiction</label>
          <input id={id("jurisdiction")} name="jurisdiction" className="input" defaultValue={org.jurisdiction} />
        </div>
        <div>
          <label className="label" htmlFor={id("sector")}>Sector</label>
          <input id={id("sector")} name="sector" className="input" defaultValue={org.sector} />
        </div>
        {matter ? (
          <div>
            <label className="label" htmlFor={id("orgType")}>Organisation type</label>
            <select id={id("orgType")} name="orgType" className="input" defaultValue={org.orgType}>
              {c.ORG_TYPES.map((t) => <option key={t} value={t}>{c.ORG_TYPE_LABELS[t]}</option>)}
            </select>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <label className="label" htmlFor={id("description")}>Description</label>
          <textarea id={id("description")} name="description" rows={2} className="input" defaultValue={org.description} />
        </div>
        <div><SubmitButton primary={false}>Save organisation</SubmitButton></div>
      </ActionForm>
      <DeleteRecordForm ws={ws} entity="organization" id={org.id} what="organisation" returnToLab={returnToLab} />
    </details>
  );
}

export function ObligationEditForm({
  ws,
  scope,
  obligation: o,
  sourceOptions,
}: {
  ws: string;
  scope: FormScope;
  obligation: c.ObligationRow & { recordedVerificationStatus?: string; basis?: ProvisionBasis };
  sourceOptions: { id: string; label: string }[];
}) {
  const id = (k: string) => `ob-${o.id}-${k}`;
  const options = o.sourceId && !sourceOptions.some((x) => x.id === o.sourceId) ? [{ id: o.sourceId, label: o.sourceId }, ...sourceOptions] : sourceOptions;
  return (
    <details className="card text-sm" data-testid={`edit-obligation-${o.id}`}>
      <summary className="cursor-pointer">
        <span className="font-medium">{o.provision}</span> <span className="text-muted">— {o.obligation.length > 100 ? `${o.obligation.slice(0, 100)}…` : o.obligation}</span>
      </summary>
      <ActionForm action={updateObligationAction} className="mt-3 grid gap-2 md:grid-cols-3">
        <WS ws={ws} />
        <input type="hidden" name="id" value={o.id} />
        <ScopeFields scope={scope} />
        <div>
          <label className="label" htmlFor={id("sourceId")}>Legal source</label>
          <select id={id("sourceId")} name="sourceId" className="input" defaultValue={o.sourceId ?? ""}>
            <option value="">— no library source —</option>
            {options.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={id("provision")}>Provision</label>
          <input id={id("provision")} name="provision" className="input" defaultValue={o.provision} required />
        </div>
        <div>
          <label className="label" htmlFor={id("actor")}>Actor</label>
          <input id={id("actor")} name="actor" className="input" defaultValue={o.actor} required />
        </div>
        <div className="md:col-span-3">
          <label className="label" htmlFor={id("obligation")}>Obligation</label>
          <textarea id={id("obligation")} name="obligation" rows={2} className="input" defaultValue={o.obligation} required />
        </div>
        <div>
          <label className="label" htmlFor={id("applicabilityRationale")}>Applicability rationale</label>
          <textarea id={id("applicabilityRationale")} name="applicabilityRationale" rows={2} className="input" defaultValue={o.applicabilityRationale} />
        </div>
        <div>
          <label className="label" htmlFor={id("requiredControls")}>Required controls</label>
          <textarea id={id("requiredControls")} name="requiredControls" rows={2} className="input" defaultValue={o.requiredControls} />
        </div>
        <div>
          <label className="label" htmlFor={id("evidence")}>Evidence</label>
          <textarea id={id("evidence")} name="evidence" rows={2} className="input" defaultValue={o.evidence} />
        </div>
        <div>
          <label className="label" htmlFor={id("controlOwner")}>Control owner</label>
          <input id={id("controlOwner")} name="controlOwner" className="input" defaultValue={o.controlOwner} />
        </div>
        <div>
          <label className="label" htmlFor={id("implementationStatus")}>Implementation status</label>
          <select id={id("implementationStatus")} name="implementationStatus" className="input" defaultValue={o.implementationStatus}>
            {c.IMPLEMENTATION_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
        <DeadlineFields idPrefix={id("dl")} deadline={o.deadline} deadlineKey={o.deadlineKey} />
        <div>
          <label className="label" htmlFor={id("verificationStatus")}>Basis verification</label>
          <select id={id("verificationStatus")} name="verificationStatus" className="input" defaultValue={o.recordedVerificationStatus ?? o.verificationStatus}>
            {BASIS_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          {o.basis ? (
            <p className="mt-1 text-xs text-muted" data-testid={`derived-basis-${o.id}`}>
              Shown today as {o.verificationStatus}: {o.basis.reason}
            </p>
          ) : null}
        </div>
        <div className="md:col-span-3">
          <label className="label" htmlFor={id("openQuestion")}>Open question</label>
          <textarea id={id("openQuestion")} name="openQuestion" rows={2} className="input" defaultValue={o.openQuestion} />
        </div>
        <VoluntaryField id={id("voluntary")} defaultChecked={o.voluntary} />
        <div><SubmitButton primary={false}>Save obligation</SubmitButton></div>
      </ActionForm>
      <DeleteRecordForm ws={ws} entity="obligation" id={o.id} what="obligation" />
    </details>
  );
}

/** Key dates a deadline can be tied to: entry into force and application dates (not adoption). */
const DEADLINE_KEY_DATES = KEY_DATES.filter((d) => d.kind !== "adoption");

/**
 * The deadline of an obligation form: a key date it is tied to (field
 * `deadlineKey`; the date then follows the key date) or a date entered by hand
 * (field `deadline`, YYYY-MM-DD). A text field, so a deadline recorded before
 * dates were validated is shown as it is rather than dropped.
 */
export function DeadlineFields({ idPrefix, deadline = null, deadlineKey = null }: { idPrefix: string; deadline?: string | null; deadlineKey?: string | null }) {
  const missing = deadlineKey && !findKeyDate(deadlineKey);
  return (
    <>
      <div className="md:col-span-2">
        <label className="label" htmlFor={`${idPrefix}-key`}>Deadline tied to a key date</label>
        <select id={`${idPrefix}-key`} name="deadlineKey" className="input" defaultValue={deadlineKey ?? ""} aria-label="Deadline key date">
          <option value="">— no key date (enter a date) —</option>
          {missing ? <option value={deadlineKey}>{deadlineKey} (no longer in the key dates; choose another)</option> : null}
          {DEADLINE_KEY_DATES.map((d) => <option key={d.key} value={d.key}>{keyDateLabel(d)}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`${idPrefix}-date`}>Deadline date, when not tied (YYYY-MM-DD)</label>
        <input id={`${idPrefix}-date`} name="deadline" className="input" placeholder="YYYY-MM-DD" defaultValue={deadlineKey ? "" : (deadline ?? "")} aria-label="Deadline" />
      </div>
    </>
  );
}

/** The "voluntary commitment" checkbox of an obligation form. */
export function VoluntaryField({ id, defaultChecked = false }: { id: string; defaultChecked?: boolean }) {
  return (
    <div className="md:col-span-3">
      <label className="flex items-center gap-2 text-sm" htmlFor={id}>
        <input type="checkbox" id={id} name="voluntary" defaultChecked={defaultChecked} />
        Voluntary commitment, not a legal duty (findings about it are never rated above low). Obligations citing a non-binding framework or a technical standard are treated as voluntary in any case.
      </label>
    </div>
  );
}

const CONTROL_STATUSES = ["design", "implemented", "tested", "ineffective"] as const;

/**
 * Edits a control. `obligations` are the obligations it may address (see
 * linkableObligations); `systemNames` labels obligations of other systems on
 * an organisation-level control.
 */
export function ControlEditForm({
  ws,
  scope,
  control: ctl,
  obligations,
  systemNames,
}: {
  ws: string;
  scope: FormScope;
  control: c.LinkedControl;
  obligations: Pick<c.ObligationRow, "id" | "provision" | "systemId">[];
  systemNames?: Map<number, string>;
}) {
  const id = (k: string) => `ctl-${ctl.id}-${k}`;
  return (
    <div className="card" data-testid={`control-${ctl.id}`}>
      <ActionForm action={updateControlAction} className="grid gap-2 md:grid-cols-4">
        <WS ws={ws} />
        <input type="hidden" name="id" value={ctl.id} />
        <ScopeFields scope={scope} />
        <div className="md:col-span-4">
          <label className="label" htmlFor={id("description")}>Control description</label>
          <input id={id("description")} name="description" className="input" defaultValue={ctl.description} required />
        </div>
        <ObligationCheckboxes idPrefix={id("links")} obligations={obligations} checked={ctl.obligationIds} deleted={ctl.deletedObligationIds} systemNames={systemNames} />
        <div>
          <label className="label" htmlFor={id("purpose")}>Purpose</label>
          <input id={id("purpose")} name="purpose" className="input" defaultValue={ctl.purpose} />
        </div>
        <div>
          <label className="label" htmlFor={id("owner")}>Owner</label>
          <input id={id("owner")} name="owner" className="input" defaultValue={ctl.owner} />
        </div>
        <div>
          <label className="label" htmlFor={id("reviewDate")}>Review date (YYYY-MM-DD)</label>
          <input id={id("reviewDate")} name="reviewDate" className="input" defaultValue={ctl.reviewDate ?? ""} />
        </div>
        <div>
          <label className="label" htmlFor={id("status")}>Status</label>
          <select id={id("status")} name="status" defaultValue={ctl.status} className="input">
            {CONTROL_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor={id("testingMethod")}>Testing method</label>
          <input id={id("testingMethod")} name="testingMethod" defaultValue={ctl.testingMethod} className="input" />
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor={id("evidence")}>Evidence</label>
          <input id={id("evidence")} name="evidence" defaultValue={ctl.evidence} className="input" />
        </div>
        <div><SubmitButton primary={false}>Save control</SubmitButton></div>
      </ActionForm>
      <DeleteRecordForm ws={ws} entity="control" id={ctl.id} what="control" />
    </div>
  );
}

/** Records deleted directly in this workspace, with a restore button (none in a closed matter). */
export function DeletedRecordsPanel({ ws, records, readOnly }: { ws: string; records: c.DeletedRecord[]; readOnly: boolean }) {
  if (!records.length) return <p className="text-sm text-muted">No deleted records in this workspace.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
      <table className="table" data-testid="deleted-records">
        <thead>
          <tr>
            <th>Kind</th>
            <th>Record</th>
            <th>Where</th>
            <th>Deleted (UTC)</th>
            <th>Reason</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={`${r.entity}-${r.id}`} data-testid={`deleted-${r.entity}-${r.id}`}>
              <td className="text-xs">{c.SOFT_DELETE_LABELS[r.entity]}</td>
              <td className="text-sm">{r.label}</td>
              <td className="text-xs">
                {r.context}
                {r.hiddenBy ? <div className="mt-1 text-warn">Stays hidden after a restore while its {r.hiddenBy} is deleted.</div> : null}
              </td>
              <td className="text-xs whitespace-nowrap">{r.deletedAt.slice(0, 16).replace("T", " ")}</td>
              <td className="text-xs">{r.deletedReason || <span className="text-muted">none given</span>}</td>
              <td>
                {readOnly ? null : (
                  <ActionForm action={restoreRecordAction}>
                    <WS ws={ws} />
                    <input type="hidden" name="entity" value={r.entity} />
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton primary={false} pendingLabel="Restoring…">Restore</SubmitButton>
                  </ActionForm>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
