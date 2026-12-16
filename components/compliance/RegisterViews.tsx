import Link from "next/link";
import { ActionForm } from "@/components/ui/ActionForm";
import { Pill } from "@/components/ui/Badges";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { RiskMatrix } from "@/components/visualizations/RiskMatrix";
import {
  addEvidenceAction,
  addRemediationAction,
  addRiskAction,
  applyTemplateAction,
  createRemediationFromGapAction,
  deleteEvidenceAction,
  deleteRemediationAction,
  deleteRiskAction,
  updateEvidenceAction,
  updateRemediationAction,
  updateRiskAction,
  uploadEvidenceFileAction,
} from "@/app/actions/registers";
import type * as c from "@/lib/services/compliance";
import * as ev from "@/lib/services/evidence";
import { isRepoEvidence } from "@/lib/services/repo-evidence-state";
import * as ia from "@/lib/services/impact";
import * as rm from "@/lib/services/remediation";

/**
 * The risk register (impact assessment tab), the evidence register and the
 * remediation plan of a system, with their forms. Every form names its
 * workspace (`ws`) and system (`systemId`) in hidden fields; the actions are
 * in app/actions/registers.ts.
 */

type ControlOption = Pick<c.LinkedControl, "id" | "description" | "systemId">;

const Hidden = ({ ws, systemId }: { ws: string; systemId: number }) => (
  <>
    <input type="hidden" name="ws" value={ws} />
    <input type="hidden" name="systemId" value={systemId} />
  </>
);

const controlLabel = (x: ControlOption) => `${x.description.length > 80 ? `${x.description.slice(0, 80)}…` : x.description}${x.systemId === null ? " (organisation-level)" : ""}`;

/** One checkbox per control in the system's scope (field `controlIds`). */
function ControlCheckboxes({ idPrefix, controls, checked = [], legend }: { idPrefix: string; controls: ControlOption[]; checked?: number[]; legend: string }) {
  return (
    <fieldset className="md:col-span-full">
      <legend className="label">{legend}</legend>
      {controls.length === 0 ? <p className="text-xs text-muted">No controls recorded yet; link them later.</p> : null}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {controls.map((x) => (
          <label key={x.id} className="flex items-center gap-1 text-sm" htmlFor={`${idPrefix}-ctl-${x.id}`}>
            <input type="checkbox" id={`${idPrefix}-ctl-${x.id}`} name="controlIds" value={x.id} defaultChecked={checked.includes(x.id)} />
            {controlLabel(x)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ScoreSelect({ id, name, label, value, labels }: { id: string; name: string; label: string; value: number | null; labels: readonly string[] }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <select id={id} name={name} className="input" defaultValue={value ?? ""}>
        <option value="">not scored</option>
        {labels.map((l, i) => (
          <option key={l} value={i + 1}>{`${i + 1} — ${l}`}</option>
        ))}
      </select>
    </div>
  );
}

const scoreText = (l: number | null, s: number | null) => {
  const n = ia.riskScore(l, s);
  return n === null ? <span className="text-muted">not scored</span> : <span className="tabular-nums">{n} <span className="text-xs text-muted">({ia.RISK_BAND_LABELS[ia.riskBand(n)]})</span></span>;
};

// ---------------------------------------------------------------- risk register

function RiskFields({ idPrefix, risk, controls }: { idPrefix: string; risk?: ia.LinkedRisk; controls: ControlOption[] }) {
  const id = (k: string) => `${idPrefix}-${k}`;
  return (
    <>
      <div>
        <label className="label" htmlFor={id("category")}>Risk category</label>
        <select id={id("category")} name="category" className="input" defaultValue={risk?.category ?? ""} required>
          {risk ? null : <option value="">— choose —</option>}
          {ia.RISK_CATEGORIES.map((k) => <option key={k} value={k}>{ia.RISK_CATEGORY_LABELS[k]}</option>)}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="label" htmlFor={id("affectedPersons")}>Affected persons</label>
        <input id={id("affectedPersons")} name="affectedPersons" className="input" defaultValue={risk?.affectedPersons ?? ""} />
      </div>
      <div className="md:col-span-3">
        <label className="label" htmlFor={id("description")}>Risk description</label>
        <textarea id={id("description")} name="description" rows={2} className="input" defaultValue={risk?.description ?? ""} required />
      </div>
      <ScoreSelect id={id("likelihood")} name="likelihood" label="Likelihood" value={risk?.likelihood ?? null} labels={ia.LIKELIHOOD_LABELS} />
      <ScoreSelect id={id("severity")} name="severity" label="Severity" value={risk?.severity ?? null} labels={ia.SEVERITY_LABELS} />
      <div>
        <label className="label" htmlFor={id("owner")}>Risk owner</label>
        <input id={id("owner")} name="owner" className="input" defaultValue={risk?.owner ?? ""} />
      </div>
      <ScoreSelect id={id("residualLikelihood")} name="residualLikelihood" label="Residual likelihood" value={risk?.residualLikelihood ?? null} labels={ia.LIKELIHOOD_LABELS} />
      <ScoreSelect id={id("residualSeverity")} name="residualSeverity" label="Residual severity" value={risk?.residualSeverity ?? null} labels={ia.SEVERITY_LABELS} />
      <div>
        <label className="label" htmlFor={id("status")}>Risk status</label>
        <select id={id("status")} name="status" className="input" defaultValue={risk?.status ?? "open"}>
          {ia.RISK_STATUSES.map((k) => <option key={k} value={k}>{ia.RISK_STATUS_LABELS[k]}</option>)}
        </select>
      </div>
      <ControlCheckboxes idPrefix={id("links")} controls={controls} checked={risk?.controlIds} legend="Controls treating this risk" />
    </>
  );
}

export function RiskRegister({ ws, systemId, risks, controls, readOnly }: { ws: string; systemId: number; risks: ia.LinkedRisk[]; controls: ControlOption[]; readOnly: boolean }) {
  const name = new Map(controls.map((x) => [x.id, x.description]));
  return (
    <div className="mt-8" data-testid="risk-register">
      <h3 className="h3 mb-2">Risk register ({risks.length})</h3>
      <p className="mb-3 text-sm text-muted">
        Structured risk rows: likelihood and severity 1–5 (score = L × S, with an indicative band that is not a legal threshold), the residual scores once controls are in place, an owner and the controls that treat each risk. Rows from a template are unscored drafts to review, rewrite and score.
      </p>
      {risks.length ? (
        <>
          <div className="mb-4 grid gap-6 md:grid-cols-2">
            <RiskMatrix data={ia.riskMatrix(risks, "inherent")} title="Inherent risk: likelihood × severity" testId="risk-matrix-inherent" />
            <RiskMatrix data={ia.riskMatrix(risks, "residual")} title="Residual risk: likelihood × severity" testId="risk-matrix-residual" />
          </div>
          <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
            <table className="table" data-testid="risk-table">
              <thead>
                <tr><th>Ref</th><th>Category</th><th>Risk</th><th>Affected persons</th><th>Inherent</th><th>Residual</th><th>Owner</th><th>Controls</th><th>Status</th></tr>
              </thead>
              <tbody>
                {risks.map((r, i) => (
                  <tr key={r.id}>
                    <td className="text-xs font-semibold">{ia.riskRef(i)}</td>
                    <td className="text-xs">{ia.RISK_CATEGORY_LABELS[r.category as ia.RiskCategory] ?? r.category}</td>
                    <td className="text-sm">{r.description}</td>
                    <td className="text-xs">{r.affectedPersons || <span className="text-muted">—</span>}</td>
                    <td className="text-sm">{scoreText(r.likelihood, r.severity)}</td>
                    <td className="text-sm">{scoreText(r.residualLikelihood, r.residualSeverity)}</td>
                    <td className="text-xs">{r.owner || <span className="text-muted">—</span>}</td>
                    <td className="text-xs">{r.controlIds.length ? r.controlIds.map((id) => name.get(id) ?? `#${id}`).join("; ") : <span className="text-muted">none</span>}</td>
                    <td className="text-xs">
                      {r.status === "draft" ? <Pill tone="warn">draft</Pill> : (ia.RISK_STATUS_LABELS[r.status as ia.RiskStatus] ?? r.status)}
                      {r.origin === "template" ? <div className="text-muted">from template</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">No risk rows recorded yet. The narrative fields above are the only record of the risks.</p>
      )}
      {readOnly ? null : (
        <>
          {risks.length ? (
            <div className="mt-4 space-y-2">
              {risks.map((r, i) => (
                <details key={r.id} className="card text-sm" data-testid={`edit-risk-${r.id}`}>
                  <summary className="cursor-pointer">
                    Edit {ia.riskRef(i)} — <span className="text-muted">{r.description.length > 90 ? `${r.description.slice(0, 90)}…` : r.description}</span>
                  </summary>
                  <ActionForm action={updateRiskAction} className="mt-3 grid gap-2 md:grid-cols-3">
                    <Hidden ws={ws} systemId={systemId} />
                    <input type="hidden" name="id" value={r.id} />
                    <RiskFields idPrefix={`risk-${r.id}`} risk={r} controls={controls} />
                    <div><SubmitButton primary={false}>Save risk</SubmitButton></div>
                  </ActionForm>
                  <ActionForm action={deleteRiskAction} className="mt-2">
                    <Hidden ws={ws} systemId={systemId} />
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton primary={false} pendingLabel="Removing…">Remove {ia.riskRef(i)}</SubmitButton>
                  </ActionForm>
                </details>
              ))}
            </div>
          ) : null}
          <h4 className="mt-6 mb-2 text-sm font-semibold">Start from a template</h4>
          <ActionForm action={applyTemplateAction} className="flex flex-wrap items-end gap-2">
            <Hidden ws={ws} systemId={systemId} />
            <div className="min-w-64">
              <label className="label" htmlFor="ia-template">System type</label>
              <select id="ia-template" name="templateKey" className="input" required defaultValue="">
                <option value="" disabled>— choose —</option>
                {ia.IA_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{`${t.label} (${t.risks.length} draft rows)`}</option>)}
              </select>
            </div>
            <SubmitButton primary={false}>Add draft rows from template</SubmitButton>
          </ActionForm>
          <p className="mt-1 text-xs text-muted">{ia.IA_TEMPLATES_NOTE}</p>
          <h4 className="mt-6 mb-2 text-sm font-semibold">Add a risk</h4>
          <ActionForm action={addRiskAction} className="grid gap-2 md:grid-cols-3">
            <Hidden ws={ws} systemId={systemId} />
            <RiskFields idPrefix="add-risk" controls={controls} />
            <div><SubmitButton>Add risk</SubmitButton></div>
          </ActionForm>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- evidence register

function EvidenceFields({ idPrefix, item, controls, files, matter }: { idPrefix: string; item?: ev.LinkedEvidence; controls: ControlOption[]; files: ev.MatterFile[]; matter: boolean }) {
  const id = (k: string) => `${idPrefix}-${k}`;
  const currentFile = item?.locationType === "file" ? item.location : "";
  const fileOptions = currentFile && !files.some((f) => f.path === currentFile) ? [currentFile, ...files.map((f) => f.path)] : files.map((f) => f.path);
  return (
    <>
      <div>
        <label className="label" htmlFor={id("kind")}>Evidence kind</label>
        <select id={id("kind")} name="kind" className="input" defaultValue={item?.kind ?? "document"}>
          {ev.EVIDENCE_KINDS.map((k) => <option key={k} value={k}>{ev.EVIDENCE_KIND_LABELS[k]}</option>)}
        </select>
      </div>
      <div className="md:col-span-2">
        <label className="label" htmlFor={id("title")}>Evidence title</label>
        <input id={id("title")} name="title" className="input" defaultValue={item?.title ?? ""} required />
      </div>
      {matter ? (
        <div>
          <label className="label" htmlFor={id("filePath")}>File in this matter&apos;s files folder</label>
          <select id={id("filePath")} name="filePath" className="input" defaultValue={currentFile}>
            <option value="">— none (external reference) —</option>
            {fileOptions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
      ) : null}
      <div className={matter ? "md:col-span-2" : "md:col-span-3"}>
        <label className="label" htmlFor={id("externalRef")}>External reference{matter ? " (instead of a file)" : ""}</label>
        <input id={id("externalRef")} name="externalRef" className="input" defaultValue={item?.locationType === "external" ? item.location : ""} placeholder="URL, document-management number or where it is kept" />
      </div>
      <div>
        <label className="label" htmlFor={id("evidenceDate")}>Evidence date (YYYY-MM-DD)</label>
        <input id={id("evidenceDate")} name="evidenceDate" className="input" defaultValue={item?.evidenceDate ?? ""} />
      </div>
      <div>
        <label className="label" htmlFor={id("provider")}>Provided by</label>
        <input id={id("provider")} name="provider" className="input" defaultValue={item?.provider ?? ""} />
      </div>
      <div>
        <label className="label" htmlFor={id("description")}>What it shows</label>
        <input id={id("description")} name="description" className="input" defaultValue={item?.description ?? ""} />
      </div>
      <ControlCheckboxes idPrefix={id("links")} controls={controls} checked={item?.controlIds} legend="Controls this evidence supports" />
    </>
  );
}

const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);

export function EvidenceRegister({
  ws,
  systemId,
  items,
  controls,
  files,
  filesDir,
  readOnly,
  recheck,
  repoSources,
}: {
  ws: string;
  systemId: number;
  items: ev.LinkedEvidence[];
  /** M11.3: why each repository-scan item needs re-checking (evidenceRecheck); empty or missing when it does not. */
  recheck: Map<number, string[]>;
  /** M11.3: the connection label and short commit of each repository-scan item (repoEvidenceSources). */
  repoSources: Map<number, string>;
  controls: ControlOption[];
  /** The matter's files/ listing; empty in the study workspace. */
  files: ev.MatterFile[];
  /** The matter's files/ folder, or null in the study workspace. */
  filesDir: string | null;
  readOnly: boolean;
}) {
  const matter = filesDir !== null;
  const name = new Map(controls.map((x) => [x.id, x.description]));
  const inRegister = new Set(items.filter((x) => x.locationType === "file").map((x) => x.location));
  return (
    <div className="space-y-8">
      <div>
        <h3 className="h3 mb-2">Evidence items ({items.length})</h3>
        <p className="mb-3 text-sm text-muted">
          Each item is a file in this matter&apos;s files folder or an external reference, linked to the controls it supports. An implemented or tested control with a linked item no longer raises the &quot;no evidence&quot; finding. The register records where evidence is; it does not open or assess the files. Items recorded from a repository scan are technical presence only: they show the control in the code at a commit, not that it operates effectively or meets a legal requirement, and they are flagged for re-check if their finding is later rejected or a rescan no longer sees it.
        </p>
        {items.length ? (
          <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
            <table className="table" data-testid="evidence-table">
              <thead>
                <tr><th>Ref</th><th>Kind</th><th>Title</th><th>Location</th><th>Date</th><th>Provided by</th><th>Supports controls</th></tr>
              </thead>
              <tbody>
                {items.map((e, i) => (
                  <tr key={e.id}>
                    <td className="text-xs font-semibold">{ev.evidenceRef(i)}</td>
                    <td className="text-xs">{ev.EVIDENCE_KIND_LABELS[e.kind as ev.EvidenceKind] ?? e.kind}</td>
                    <td className="text-sm" data-testid={`evidence-title-${e.id}`}>
                      {e.title}
                      {isRepoEvidence(e) ? (
                        <div className="mt-1 flex flex-wrap gap-1" data-testid={`technical-only-${e.id}`}>
                          <Pill tone="warn">Technical presence only</Pill>
                          <Pill tone="info">from repository scan #{e.repoScanId} · finding F{e.repoFindingId}</Pill>
                        </div>
                      ) : null}
                      {recheck.get(e.id)?.length ? (
                        <div className="mt-1 text-xs text-bad" data-testid={`evidence-recheck-${e.id}`}>Re-check: {recheck.get(e.id)!.join("; ")}. The item is kept until you edit or remove it.</div>
                      ) : null}
                      {e.description ? <div className="text-xs text-muted">{e.description}</div> : null}
                    </td>
                    <td className="text-xs break-all">
                      {ev.evidenceLocationText(e)}
                      {repoSources.has(e.id) ? <div className="text-muted" data-testid={`evidence-source-${e.id}`}>{repoSources.get(e.id)}</div> : null}
                      {e.locationType === "file" && !ev.matterFileExists(filesDir, e.location) ? <div className="text-bad">file not found in the files folder</div> : null}
                    </td>
                    <td className="text-xs">{e.evidenceDate ?? <span className="text-muted">—</span>}</td>
                    <td className="text-xs">{e.provider || <span className="text-muted">—</span>}</td>
                    <td className="text-xs">{e.controlIds.length ? e.controlIds.map((id) => name.get(id) ?? `#${id}`).join("; ") : <span className="text-muted">none</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">No evidence items recorded for this system.</p>
        )}
        {readOnly ? null : (
          <>
            {items.length ? (
              <div className="mt-4 space-y-2">
                {items.map((e, i) => (
                  <details key={e.id} className="card text-sm" data-testid={`edit-evidence-${e.id}`}>
                    <summary className="cursor-pointer">Edit {ev.evidenceRef(i)} — <span className="text-muted">{e.title}</span></summary>
                    <ActionForm action={updateEvidenceAction} className="mt-3 grid gap-2 md:grid-cols-3">
                      <Hidden ws={ws} systemId={systemId} />
                      <input type="hidden" name="id" value={e.id} />
                      <EvidenceFields idPrefix={`evidence-${e.id}`} item={e} controls={controls} files={files} matter={matter} />
                      <div><SubmitButton primary={false}>Save evidence item</SubmitButton></div>
                    </ActionForm>
                    <ActionForm action={deleteEvidenceAction} className="mt-2">
                      <Hidden ws={ws} systemId={systemId} />
                      <input type="hidden" name="id" value={e.id} />
                      <SubmitButton primary={false} pendingLabel="Removing…">Remove {ev.evidenceRef(i)}</SubmitButton>
                    </ActionForm>
                  </details>
                ))}
              </div>
            ) : null}
            <h4 className="mt-6 mb-2 text-sm font-semibold">Add an evidence item</h4>
            <ActionForm action={addEvidenceAction} className="grid gap-2 md:grid-cols-3">
              <Hidden ws={ws} systemId={systemId} />
              <EvidenceFields idPrefix="add-evidence" controls={controls} files={files} matter={matter} />
              <div><SubmitButton>Add evidence item</SubmitButton></div>
            </ActionForm>
          </>
        )}
      </div>

      <div>
        <h3 className="h3 mb-2">This matter&apos;s files folder</h3>
        {matter ? (
          <>
            <p className="mb-3 text-sm text-muted">
              A read-only listing of the files in the matter&apos;s own <code>files/</code> folder (hidden files and links are not listed). Files are not opened or served here.
            </p>
            {files.length ? (
              <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
                <table className="table" data-testid="matter-files">
                  <thead><tr><th>Path</th><th>Size</th><th>Modified (UTC)</th><th>In the register</th></tr></thead>
                  <tbody>
                    {files.map((f) => (
                      <tr key={f.path}>
                        <td className="text-xs break-all">files/{f.path}</td>
                        <td className="text-xs tabular-nums">{kb(f.size)}</td>
                        <td className="text-xs whitespace-nowrap">{f.modified.slice(0, 16).replace("T", " ")}</td>
                        <td className="text-xs">{inRegister.has(f.path) ? "yes" : <span className="text-muted">no</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">The files folder is empty.</p>
            )}
            {readOnly ? null : (
              <ActionForm action={uploadEvidenceFileAction} className="mt-3 flex flex-wrap items-end gap-2">
                <Hidden ws={ws} systemId={systemId} />
                <div>
                  <label className="label" htmlFor="evidence-upload">Upload a file into files/{ev.UPLOAD_DIR}/</label>
                  <input id="evidence-upload" type="file" name="file" className="text-sm" accept={ev.UPLOAD_EXTENSIONS.map((x) => `.${x}`).join(",")} required />
                </div>
                <SubmitButton primary={false} pendingLabel="Uploading…">Upload file</SubmitButton>
              </ActionForm>
            )}
            <p className="mt-1 text-xs text-muted">
              Up to {ev.MAX_UPLOAD_BYTES / (1024 * 1024)} MB; types: {ev.UPLOAD_EXTENSIONS.join(", ")}. The file is saved under a lowercase, hyphenated name and never overwrites an existing file.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">The study workspace has no files folder: evidence items here are external references. A client matter has its own files folder for evidence files.</p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- remediation plan

type ObligationOption = Pick<c.ObligationRow, "id" | "provision" | "obligation" | "systemId">;

function RemediationFields({
  idPrefix,
  action,
  obligations,
  controls,
  risks,
}: {
  idPrefix: string;
  action?: rm.RemediationRow;
  obligations: ObligationOption[];
  controls: ControlOption[];
  risks: ia.LinkedRisk[];
}) {
  const id = (k: string) => `${idPrefix}-${k}`;
  return (
    <>
      <div className="md:col-span-3">
        <label className="label" htmlFor={id("title")}>Action</label>
        <input id={id("title")} name="title" className="input" defaultValue={action?.title ?? ""} required />
      </div>
      <div className="md:col-span-3">
        <label className="label" htmlFor={id("description")}>Details</label>
        <textarea id={id("description")} name="description" rows={2} className="input" defaultValue={action?.description ?? ""} />
      </div>
      <div>
        <label className="label" htmlFor={id("obligationId")}>Linked obligation</label>
        <select id={id("obligationId")} name="obligationId" className="input" defaultValue={action?.obligationId ?? ""}>
          <option value="">— none —</option>
          {action?.obligationId && !obligations.some((o) => o.id === action.obligationId) ? <option value={action.obligationId}>{`#${action.obligationId} (deleted or no longer applicable)`}</option> : null}
          {obligations.map((o) => <option key={o.id} value={o.id}>{`${o.provision}${o.systemId === null ? " (organisation-level)" : ""}`}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={id("controlId")}>Linked control</label>
        <select id={id("controlId")} name="controlId" className="input" defaultValue={action?.controlId ?? ""}>
          <option value="">— none —</option>
          {action?.controlId && !controls.some((x) => x.id === action.controlId) ? <option value={action.controlId}>{`#${action.controlId} (deleted)`}</option> : null}
          {controls.map((x) => <option key={x.id} value={x.id}>{controlLabel(x)}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={id("riskId")}>Linked risk</label>
        <select id={id("riskId")} name="riskId" className="input" defaultValue={action?.riskId ?? ""}>
          <option value="">— none —</option>
          {risks.map((r, i) => <option key={r.id} value={r.id}>{`${ia.riskRef(i)} — ${r.description.slice(0, 60)}`}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={id("owner")}>Action owner</label>
        <input id={id("owner")} name="owner" className="input" defaultValue={action?.owner ?? ""} />
      </div>
      <div>
        <label className="label" htmlFor={id("dueDate")}>Due date (YYYY-MM-DD)</label>
        <input id={id("dueDate")} name="dueDate" className="input" defaultValue={action?.dueDate ?? ""} />
      </div>
      <div>
        <label className="label" htmlFor={id("dueDateBasis")}>Why this date</label>
        <input id={id("dueDateBasis")} name="dueDateBasis" className="input" defaultValue={action?.dueDateBasis ?? ""} placeholder="internal deadline, or a key date of the law" />
      </div>
      <div>
        <label className="label" htmlFor={id("priority")}>Priority</label>
        <select id={id("priority")} name="priority" className="input" defaultValue={action?.priority ?? "medium"}>
          {rm.REMEDIATION_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={id("status")}>Action status</label>
        <select id={id("status")} name="status" className="input" defaultValue={action?.status ?? "open"}>
          {rm.REMEDIATION_STATUSES.map((p) => <option key={p} value={p}>{rm.REMEDIATION_STATUS_LABELS[p]}</option>)}
        </select>
      </div>
    </>
  );
}

export function RemediationPlan({
  ws,
  systemId,
  actions,
  obligations,
  controls,
  risks,
  readOnly,
}: {
  ws: string;
  systemId: number;
  actions: rm.RemediationRow[];
  obligations: ObligationOption[];
  controls: ControlOption[];
  risks: ia.LinkedRisk[];
  readOnly: boolean;
}) {
  const ob = new Map(obligations.map((o) => [o.id, o.provision]));
  const ctl = new Map(controls.map((x) => [x.id, x.description]));
  const rk = new Map(risks.map((r, i) => [r.id, ia.riskRef(i)]));
  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        Actions to close gap-analysis findings or treat risks. Create one from a finding on the Gap analysis tab (it keeps the finding and its links) or add one by hand here. The reports print the plan.
      </p>
      {actions.length ? (
        <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="remediation-table">
            <thead>
              <tr><th>Ref</th><th>Action</th><th>Linked to</th><th>From finding</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th></tr>
            </thead>
            <tbody>
              {actions.map((a, i) => (
                <tr key={a.id}>
                  <td className="text-xs font-semibold">{rm.remediationRef(i)}</td>
                  <td className="text-sm">{a.title}{a.description ? <div className="text-xs text-muted">{a.description}</div> : null}</td>
                  <td className="text-xs">
                    {[
                      a.obligationId !== null ? `Obligation ${ob.get(a.obligationId) ?? `#${a.obligationId} (deleted)`}` : "",
                      a.controlId !== null ? `Control: ${ctl.get(a.controlId) ?? `#${a.controlId} (deleted)`}` : "",
                      a.riskId !== null ? `Risk ${rk.get(a.riskId) ?? `#${a.riskId}`}` : "",
                    ]
                      .filter(Boolean)
                      .join("; ") || <span className="text-muted">none</span>}
                  </td>
                  <td className="text-xs">{a.gapKind ? a.gapKind.replace(/_/g, " ") : <span className="text-muted">by hand</span>}</td>
                  <td className="text-xs">{a.owner || <span className="text-muted">—</span>}</td>
                  <td className="text-xs">{a.dueDate ?? <span className="text-muted">—</span>}{a.dueDateBasis ? <div className="text-muted">{a.dueDateBasis}</div> : null}</td>
                  <td className="text-xs"><Pill tone={a.priority === "high" ? "bad" : a.priority === "medium" ? "warn" : "neutral"}>{a.priority}</Pill></td>
                  <td className="text-xs">{rm.REMEDIATION_STATUS_LABELS[a.status as rm.RemediationStatus] ?? a.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted">No remediation actions recorded.</p>
      )}
      {readOnly ? null : (
        <>
          {actions.length ? (
            <div className="mt-4 space-y-2">
              {actions.map((a, i) => (
                <details key={a.id} className="card text-sm" data-testid={`edit-remediation-${a.id}`}>
                  <summary className="cursor-pointer">Edit {rm.remediationRef(i)} — <span className="text-muted">{a.title.length > 90 ? `${a.title.slice(0, 90)}…` : a.title}</span></summary>
                  <ActionForm action={updateRemediationAction} className="mt-3 grid gap-2 md:grid-cols-3">
                    <Hidden ws={ws} systemId={systemId} />
                    <input type="hidden" name="id" value={a.id} />
                    <RemediationFields idPrefix={`remediation-${a.id}`} action={a} obligations={obligations} controls={controls} risks={risks} />
                    <div><SubmitButton primary={false}>Save action</SubmitButton></div>
                  </ActionForm>
                  <ActionForm action={deleteRemediationAction} className="mt-2">
                    <Hidden ws={ws} systemId={systemId} />
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton primary={false} pendingLabel="Removing…">Remove {rm.remediationRef(i)}</SubmitButton>
                  </ActionForm>
                </details>
              ))}
            </div>
          ) : null}
          <h4 className="mt-6 mb-2 text-sm font-semibold">Add an action by hand</h4>
          <ActionForm action={addRemediationAction} className="grid gap-2 md:grid-cols-3">
            <Hidden ws={ws} systemId={systemId} />
            <RemediationFields idPrefix="add-remediation" obligations={obligations} controls={controls} risks={risks} />
            <div><SubmitButton>Add action</SubmitButton></div>
          </ActionForm>
        </>
      )}
    </div>
  );
}

/**
 * Under a gap-analysis finding: a link to the action already created from it,
 * or a button that creates one (once created, the page shows the link instead).
 */
export function GapRemediation({
  ws,
  systemId,
  gap,
  existing,
  planHref,
  readOnly,
}: {
  ws: string;
  systemId: number;
  gap: c.Gap;
  existing: { ref: string; status: string } | null;
  planHref: string;
  readOnly: boolean;
}) {
  if (existing)
    return (
      <Link className="text-xs link" href={planHref}>
        Remediation {existing.ref}: {rm.REMEDIATION_STATUS_LABELS[existing.status as rm.RemediationStatus] ?? existing.status}
      </Link>
    );
  if (readOnly) return null;
  return (
    <ActionForm action={createRemediationFromGapAction} className="inline">
      <Hidden ws={ws} systemId={systemId} />
      <input type="hidden" name="gapKind" value={gap.kind} />
      <input type="hidden" name="obligationId" value={gap.obligationId ?? ""} />
      <input type="hidden" name="controlId" value={gap.controlId ?? ""} />
      <button type="submit" className="text-xs underline">Create remediation action</button>
    </ActionForm>
  );
}
