import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb, type DB } from "@/lib/db";
import { pageWorkspace, wsHref, type Workspace } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { auditMarkdown } from "@/lib/services/reports";
import { listSources, getSourcesByIds, snapshotDrift } from "@/lib/services/library";
import { GROUP_LABELS, INDICATION_LABELS, QUESTIONS, isRelevant, naReasonKey, type Finding } from "@/lib/assessment/classification";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ExampleBadge, Pill, VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { SystemFields } from "@/components/compliance/SystemFields";
import { ControlEditForm, DeleteRecordForm, ObligationEditForm } from "@/components/compliance/RecordForms";
import {
  addComponentAction,
  addControlAction,
  addDependencyAction,
  addObligationAction,
  deleteComponentAction,
  deleteDependencyAction,
  saveImpactAssessmentAction,
  updateObligationStatusAction,
  updateSystemAction,
} from "@/app/actions/compliance";

const TABS = [
  ["inventory", "Inventory"],
  ["classification", "Classification"],
  ["impact", "Impact assessment"],
  ["obligations", "Obligations matrix"],
  ["controls", "Controls"],
  ["gaps", "Gap analysis"],
  ["report", "Report"],
] as const;

export default async function SystemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; ws?: string }> }) {
  const { id } = await params;
  const { tab = "inventory", ws: wsParam } = await searchParams;
  const ws = await pageWorkspace(wsParam);
  const db = ws.db;
  const system = c.getSystem(db, Number(id));
  if (!system) notFound();
  const href = (h: string) => wsHref(h, ws.key);
  const W = <input type="hidden" name="ws" value={ws.key} />;
  const org = c.getOrganization(db, system.organizationId)!;
  const obligations = c.withEffectiveBasis(db, c.listObligations(db, system.id));
  const controls = c.listControls(db, system.id);
  const gaps = c.gapAnalysis(obligations, controls);
  const citedIds = obligations.map((o) => o.sourceId).filter((x): x is string => Boolean(x));
  const sources = getSourcesByIds(db, citedIds);
  const drift = ws.kind === "matter" ? snapshotDrift(db, getDb(), citedIds) : [];
  const srcOptions = tab === "obligations" ? sourceOptions(db) : [];

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} /> · {org.name}
          </>
        }
        title={system.name}
        subtitle={system.businessPurpose}
        actions={
          <>
            {org.exampleKey ? <ExampleBadge /> : null}
            {org.exampleKey && ws.kind === "study" ? <Link className="btn" href="/compliance/case-study">Case study</Link> : null}
            {ws.readOnly ? <Pill tone="warn">closed matter — read-only</Pill> : <Link className="btn" href={href(`/compliance/wizard?system=${system.id}`)}>Run wizard</Link>}
          </>
        }
      />
      <nav aria-label="System sections" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, label]) => (
          <Link key={k} href={href(`/compliance/systems/${system.id}?tab=${k}`)} aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${tab === k ? "border-accent font-semibold" : "border-transparent text-muted hover:text-ink"}`}>
            {label}
            {k === "gaps" ? ` (${gaps.length})` : k === "obligations" ? ` (${obligations.length})` : k === "controls" ? ` (${controls.length})` : ""}
          </Link>
        ))}
      </nav>

      {tab === "inventory" ? (
        <Section title="AI system inventory record">
          {system.provenance ? <p className="notice mb-3">Provenance: {system.provenance}</p> : null}
          <ActionForm action={updateSystemAction} className="space-y-4">
            {W}
            <input type="hidden" name="id" value={system.id} />
            <SystemFields orgs={c.listOrganizations(db)} value={system} />
            {ws.readOnly ? null : <SubmitButton>Save inventory record</SubmitButton>}
          </ActionForm>
          {ws.readOnly ? null : <DeleteRecordForm ws={ws.key} entity="system" id={system.id} what="this system" />}
          {Object.keys(system.pluginData ?? {}).length ? (
            <div className="card mt-4 text-xs">
              <div className="mb-1 font-semibold">Plugin record (ai-governance-legal, unreviewed)</div>
              <dl className="grid grid-cols-[10rem_1fr] gap-1">
                {Object.entries(system.pluginData).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className="break-words">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
          <ComponentsAndDependencies db={db} ws={ws} systemId={system.id} />
        </Section>
      ) : null}

      {tab === "classification" ? <ClassificationTab db={db} ws={ws} systemId={system.id} /> : null}

      {tab === "impact" ? <ImpactTab db={db} ws={ws} systemId={system.id} /> : null}

      {tab === "obligations" ? (
        <Section title="Obligations matrix">
          <p className="notice mb-4">Draft legal analysis. &quot;Basis&quot; shows whether the cited provision was checked against an authoritative copy — not whether the obligation applies. It is the lower of the status recorded on the obligation and what the source&apos;s provision checks support today. Applicability rationales are interpretations requiring legal review.</p>
          {drift.length ? (
            <div className="notice-warn mb-4" role="alert" data-testid="snapshot-drift">
              <p>This matter&apos;s copy of {drift.length === 1 ? "a cited source differs" : `${drift.length} cited sources differ`} from the study library. Bases here follow the matter&apos;s copy until you refresh it.</p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {drift.map((d) => (
                  <li key={d.sourceId}>
                    <Link className="link" href={href(`/library/${d.sourceId}`)}>{d.title.slice(0, 80)}</Link> — {d.changes.length} difference(s); review and refresh on the source page.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="overflow-x-auto">
            <table className="table" data-testid="obligations-table">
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
                {obligations.map((o) => (
                  <tr key={o.id}>
                    <td className="min-w-32">
                      {o.sourceId ? <Link className="link" href={href(`/library/${o.sourceId}`)}>{o.provision}</Link> : o.provision}
                      <div className="text-xs text-muted">{o.sourceId ? sources.get(o.sourceId)?.title.slice(0, 50) : "no source linked"}</div>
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
                      <ActionForm action={updateObligationStatusAction} className="flex flex-col gap-1">
                        {W}
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="systemId" value={system.id} />
                        <select name="implementationStatus" defaultValue={o.implementationStatus} className="input py-0.5 text-xs" aria-label="Implementation status">
                          {["not_started", "in_progress", "implemented", "not_applicable", "unclear"].map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <button className="btn py-0.5 text-xs" type="submit">Update</button>
                      </ActionForm>
                    </td>
                    <td className="text-xs whitespace-nowrap">{o.deadline ?? "—"}</td>
                    <td className="min-w-32" data-testid={`basis-${o.id}`}>
                      <VerificationBadge status={o.verificationStatus} />
                      {o.verificationStatus !== o.recordedVerificationStatus ? <div className="mt-1 text-xs text-muted">recorded as {o.recordedVerificationStatus}</div> : null}
                      {o.verificationStatus !== "VERIFIED" ? <div className="mt-1 text-xs text-muted">{o.basis.reason}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {obligations.length === 0 ? <p className="mt-2 text-sm text-muted">Not assessed: no obligations recorded for this system yet.</p> : null}
          {ws.readOnly || obligations.length === 0 ? null : (
            <>
              <h3 className="h3 mt-8 mb-2">Edit or delete an obligation</h3>
              <div className="space-y-2">
                {obligations.map((o) => <ObligationEditForm key={o.id} ws={ws.key} systemId={system.id} obligation={o} sourceOptions={srcOptions} />)}
              </div>
            </>
          )}
          {ws.readOnly ? null : (<>
          <h3 className="h3 mt-8 mb-2">Add an obligation</h3>
          <ActionForm action={addObligationAction} className="grid gap-2 md:grid-cols-3">
            {W}
            <input type="hidden" name="systemId" value={system.id} />
            <select name="sourceId" className="input" aria-label="Legal source">
              <option value="">— no library source —</option>
              {srcOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <input name="provision" className="input" placeholder="Article or provision" aria-label="Provision" required />
            <input name="actor" className="input" placeholder="Applicable actor" aria-label="Actor" required />
            <textarea name="obligation" className="input md:col-span-3" rows={2} placeholder="Obligation (paraphrase the text precisely)" aria-label="Obligation" required />
            <textarea name="applicabilityRationale" className="input" rows={2} placeholder="Applicability rationale" aria-label="Rationale" />
            <textarea name="requiredControls" className="input" rows={2} placeholder="Required controls" aria-label="Required controls" />
            <textarea name="evidence" className="input" rows={2} placeholder="Evidence" aria-label="Evidence" />
            <input name="controlOwner" className="input" placeholder="Control owner" aria-label="Owner" />
            <select name="implementationStatus" className="input" aria-label="Implementation status" defaultValue="not_started">
              {["not_started", "in_progress", "implemented", "not_applicable", "unclear"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input name="deadline" className="input" placeholder="Deadline YYYY-MM-DD" aria-label="Deadline" />
            <select name="verificationStatus" className="input" aria-label="Basis verification">
              <option value="UNVERIFIED">Basis unverified</option>
              <option value="VERIFIED">Basis verified (kept only if the cited provision is verified on the source)</option>
              <option value="REQUIRES_UPDATE">Basis requires update (may be amended or superseded)</option>
            </select>
            <textarea name="openQuestion" className="input md:col-span-3" rows={2} placeholder="Unresolved legal or factual question" aria-label="Open question" />
            <div><SubmitButton>Add obligation</SubmitButton></div>
          </ActionForm>
          {ws.kind === "matter" ? <p className="mt-2 text-xs text-muted">A study-library source cited here is copied into this matter&apos;s file (with its verification status at that moment), so the matter is complete on its own.</p> : null}
          </>)}
        </Section>
      ) : null}

      {tab === "controls" ? (
        <Section title="Control register">
          <div className="space-y-3">
            {controls.map((ctl) => {
              if (!ws.readOnly) return <ControlEditForm key={ctl.id} ws={ws.key} systemId={system.id} control={ctl} obligations={obligations} />;
              const ob = obligations.find((o) => o.id === ctl.obligationId);
              return (
                <div key={ctl.id} className="card" data-testid={`control-${ctl.id}`}>
                  <div className="font-medium">{ctl.description}</div>
                  <div className="text-xs text-muted">
                    Status: {ctl.status} · Purpose: {ctl.purpose || "—"} · Owner: {ctl.owner || "—"} · Related obligation: {ob ? ob.provision : ctl.obligationId ? "deleted obligation" : "none"} · Review date: {ctl.reviewDate ?? "—"} · Testing: {ctl.testingMethod || "—"} · Evidence: {ctl.evidence || "—"}
                  </div>
                </div>
              );
            })}
          </div>
          {controls.length === 0 ? <p className="text-sm text-muted">No controls recorded for this system yet.</p> : null}
          {ws.readOnly ? null : (<>
          <h3 className="h3 mt-8 mb-2">Add a control</h3>
          <ActionForm action={addControlAction} className="grid gap-2 md:grid-cols-3">
            {W}
            <input type="hidden" name="systemId" value={system.id} />
            <input name="description" className="input md:col-span-2" placeholder="Control description" aria-label="Description" required />
            <select name="obligationId" className="input" aria-label="Related obligation">
              <option value="">— no obligation —</option>
              {obligations.map((o) => <option key={o.id} value={o.id}>{o.provision}</option>)}
            </select>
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
          </>)}
        </Section>
      ) : null}

      {tab === "gaps" ? (
        <Section title="Compliance gap analysis">
          <p className="notice mb-4">Mechanical comparison of the recorded obligations and controls: missing controls, missing evidence, incomplete or ineffective controls, unresolved questions and unverified legal bases. It cannot find issues that were never recorded.</p>
          {obligations.length === 0 && controls.length === 0 ? (
            <p className="text-sm text-muted">Not assessed: no obligations or controls have been recorded, so there is nothing to compare. This is not a clean result.</p>
          ) : gaps.length === 0 ? (
            <p className="text-sm text-muted">No gaps detected in the recorded data. This does not mean that no gaps exist.</p>
          ) : (
            <table className="table" data-testid="gaps-table">
              <thead><tr><th>Severity</th><th>Type</th><th>Finding</th></tr></thead>
              <tbody>
                {gaps.map((g, i) => (
                  <tr key={i}>
                    <td><Pill tone={g.severity === "high" ? "bad" : g.severity === "medium" ? "warn" : "neutral"}>{g.severity}</Pill></td>
                    <td className="text-xs">{g.kind.replace(/_/g, " ")}</td>
                    <td>{g.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      ) : null}

      {tab === "report" ? (
        <Section
          title="Draft audit report (full)"
          actions={
            <div className="flex flex-wrap gap-2">
              <a className="btn-primary" data-testid="export-report-md" href={`/api/export/audit/${system.id}?ws=${ws.key}&format=md`}>Export Markdown</a>
              <a className="btn" data-testid="export-report-docx" href={`/api/export/audit/${system.id}?ws=${ws.key}&format=docx`}>Export Word</a>
              <a className="btn" href={`/api/export/engagement/${org.id}?ws=${ws.key}&format=docx`}>Engagement report (Word)</a>
            </div>
          }
        >
          <p className="mb-3 text-sm">
            With the optional Change log annex (every recorded edit, deletion and restore, from the audit trail):{" "}
            <a className="link" data-testid="export-report-changelog-md" href={`/api/export/audit/${system.id}?ws=${ws.key}&format=md&changelog=1`}>Markdown</a> ·{" "}
            <a className="link" data-testid="export-report-changelog-docx" href={`/api/export/audit/${system.id}?ws=${ws.key}&format=docx&changelog=1`}>Word</a> ·{" "}
            <a className="link" href={`/api/export/engagement/${org.id}?ws=${ws.key}&format=docx&changelog=1`}>Engagement report (Word)</a>
          </p>
          <pre className="card overflow-x-auto text-xs whitespace-pre-wrap" data-testid="report-preview">{auditMarkdown(db, system.id)}</pre>
        </Section>
      ) : null}
    </div>
  );
}

function FindingList({ items, empty }: { items: Finding[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-1 text-sm">
      {items.map((f, i) => (
        <li key={i}>
          {f.text} <span className="text-xs text-muted">({f.ref})</span>
        </li>
      ))}
    </ul>
  );
}

/** Study-library sources plus any sources already held in this matter's file. */
function sourceOptions(db: DB) {
  const study = getDb();
  const own = db === study ? [] : listSources(db);
  const seen = new Set(own.map((x) => x.id));
  return [
    ...own.map((x) => ({ id: x.id, label: `${x.title.slice(0, 70)} (in this matter)` })),
    ...listSources(study).filter((x) => !seen.has(x.id)).map((x) => ({ id: x.id, label: x.title.slice(0, 80) })),
  ];
}

function ComponentsAndDependencies({ db, ws, systemId }: { db: DB; ws: Workspace; systemId: number }) {
  const components = c.listComponents(db, systemId);
  const deps = c.listDependencies(db, systemId);
  const others = c.listSystems(db).filter((x) => x.id !== systemId);
  const name = new Map(c.listSystems(db).map((x) => [x.id, x.name]));
  const W = <input type="hidden" name="ws" value={ws.key} />;
  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-2">
      <div>
        <h3 className="h3 mb-2">Components (models, agents, tools, services)</h3>
        {components.length ? (
          <ul className="mb-3 space-y-1 text-sm" data-testid="components-list">
            {components.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2">
                <strong>{x.name}</strong> <Pill>{x.kind}</Pill>
                <span className="text-xs text-muted">{[x.supplier, x.modelVersion, x.description].filter(Boolean).join(" · ")}</span>
                {ws.readOnly ? null : (
                  <ActionForm action={deleteComponentAction}>
                    {W}
                    <input type="hidden" name="systemId" value={systemId} />
                    <input type="hidden" name="id" value={x.id} />
                    <button className="text-xs text-muted underline" type="submit">remove</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="mb-3 text-sm text-muted">No components recorded.</p>}
        {ws.readOnly ? null : (
          <ActionForm action={addComponentAction} className="grid gap-2 sm:grid-cols-2">
            {W}
            <input type="hidden" name="systemId" value={systemId} />
            <input name="name" className="input" placeholder="Component name" aria-label="Component name" required />
            <select name="kind" className="input" aria-label="Component kind">
              {c.COMPONENT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <input name="supplier" className="input" placeholder="Supplier" aria-label="Supplier" />
            <input name="modelVersion" className="input" placeholder="Model / version" aria-label="Model or version" />
            <input name="description" className="input sm:col-span-2" placeholder="What it does, what it can act on" aria-label="Component description" />
            <div><SubmitButton primary={false}>Add component</SubmitButton></div>
          </ActionForm>
        )}
      </div>
      <div>
        <h3 className="h3 mb-2">Depends on other systems</h3>
        {deps.length ? (
          <ul className="mb-3 space-y-1 text-sm">
            {deps.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <Link className="link" href={wsHref(`/compliance/systems/${d.dependsOnSystemId}`, ws.key)}>{name.get(d.dependsOnSystemId)}</Link>
                <span className="text-xs text-muted">{d.nature}</span>
                {ws.readOnly ? null : (
                  <ActionForm action={deleteDependencyAction}>
                    {W}
                    <input type="hidden" name="systemId" value={systemId} />
                    <input type="hidden" name="id" value={d.id} />
                    <button className="text-xs text-muted underline" type="submit">remove</button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="mb-3 text-sm text-muted">No dependencies recorded.</p>}
        {ws.readOnly || others.length === 0 ? null : (
          <ActionForm action={addDependencyAction} className="grid gap-2 sm:grid-cols-2">
            {W}
            <input type="hidden" name="systemId" value={systemId} />
            <select name="dependsOnSystemId" className="input" aria-label="Depends on system">
              {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <input name="nature" className="input" placeholder="Nature (e.g. delegates payments to)" aria-label="Nature of dependency" />
            <div><SubmitButton primary={false}>Add dependency</SubmitButton></div>
          </ActionForm>
        )}
      </div>
    </div>
  );
}

function ClassificationTab({ db, ws, systemId }: { db: DB; ws: Workspace; systemId: number }) {
  const history = c.listClassifications(db, systemId);
  const latest = c.latestClassification(db, systemId);
  if (!latest) {
    return (
      <Section title="Regulatory classification">
        <p className="text-sm">
          No screening recorded yet. <Link className="link" href={wsHref(`/compliance/wizard?system=${systemId}`, ws.key)}>Run the risk assessment wizard</Link>.
        </p>
      </Section>
    );
  }
  const r = latest.result;
  return (
    <div>
      <p className="notice-warn mb-6">{r.disclaimer}</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Applicability and roles">
          <ul className="space-y-1 text-sm">
            {r.euNexus ? <li>EU nexus (Art. 2(1)): <strong>{INDICATION_LABELS[r.euNexus.status]}</strong></li> : null}
            <li>EU AI Act applicability: <strong>{INDICATION_LABELS[r.applicability]}</strong></li>
            <li>Provider role: <strong>{INDICATION_LABELS[r.roles.provider]}</strong></li>
            <li>Deployer role: <strong>{INDICATION_LABELS[r.roles.deployer]}</strong></li>
          </ul>
          <div className="mt-2"><FindingList items={[...(r.euNexus?.basis ?? []), ...r.roles.notes]} empty="" /></div>
        </Section>
        <Section title="Prohibited-use screening">
          <p className="mb-1 text-sm"><strong>{INDICATION_LABELS[r.prohibited.status]}</strong></p>
          <FindingList items={r.prohibited.flags} empty="No prohibited practice flagged on the answers given." />
        </Section>
        <Section title="High-risk screening">
          <p className="mb-1 text-sm"><strong>{INDICATION_LABELS[r.highRisk.status]}</strong>{r.highRisk.route ? ` — ${r.highRisk.route}` : ""}</p>
          <FindingList items={r.highRisk.findings} empty="" />
        </Section>
        <Section title="Transparency obligations">
          <FindingList items={r.transparency} empty="None indicated on the answers given." />
        </Section>
        <Section title="General-purpose AI considerations">
          <FindingList items={r.gpai} empty="None indicated on the answers given." />
        </Section>
        <Section title="Privacy and data protection">
          <FindingList items={r.privacy} empty="None indicated on the answers given." />
        </Section>
        <Section title="Other sectoral regulation">
          <FindingList items={r.sectoral} empty="None indicated on the answers given." />
        </Section>
        {(r.modules ?? []).map((m) => (
          <Section key={m.id} title={`${m.label} — module ${m.rulesetVersion}`}>
            <p className="mb-1 text-sm">Module applies: <strong>{INDICATION_LABELS[m.gate]}</strong></p>
            <FindingList items={m.findings} empty={m.gate === "indicated" ? "No findings on the answers given." : "Not run: the US gate question is not answered yes."} />
            <p className="mt-1 text-xs text-muted">{m.caveat}</p>
          </Section>
        ))}
        <Section title={`Answered not applicable (${(r.notApplicable ?? []).length})`}>
          <FindingList items={(r.notApplicable ?? []).map((x) => ({ text: `${x.text} — reason: ${x.reason}`, ref: x.ref }))} empty="None." />
        </Section>
        <Section title={`Outstanding factual questions (${r.outstandingQuestions.length})`}>
          <FindingList items={r.outstandingQuestions} empty="None — every relevant question was answered." />
        </Section>
      </div>
      <Section title="Answers recorded">
        <table className="table">
          <thead><tr><th>Group</th><th>Question</th><th>Answer</th></tr></thead>
          <tbody>
            {QUESTIONS.map((q) => (
              <tr key={q.id}>
                <td className="text-xs">{GROUP_LABELS[q.group]}</td>
                <td className="text-sm">{q.text}</td>
                <td className="text-sm">
                  {latest.answers[q.id] === "na" ? `not applicable — ${latest.answers[naReasonKey(q.id)] ?? "no reason"}` : (latest.answers[q.id] ?? "unknown")}
                  {isRelevant(q, latest.answers) ? null : <span className="text-xs text-muted"> (not relevant)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {latest.analystNotes ? <p className="card mt-3 text-sm whitespace-pre-wrap">Analyst notes: {latest.analystNotes}</p> : null}
        <p className="mt-2 text-xs text-muted">Ruleset {latest.rulesetVersion} · saved {latest.createdAt.slice(0, 16).replace("T", " ")} UTC · {history.length} screening(s) on record. Supporting legal sources: the AI Act and amending regulation in the library.</p>
      </Section>
    </div>
  );
}

function ImpactTab({ db, ws, systemId }: { db: DB; ws: Workspace; systemId: number }) {
  const ia = c.getImpactAssessment(db, systemId);
  return (
    <Section title="AI impact assessment">
      <p className="notice mb-4">
        {ws.kind === "matter"
          ? "Record each risk category for this system; a field left empty is printed as \"not completed\" in the reports. Where a GDPR DPIA exists, AI Act Art. 27(4) as amended allows the fundamental rights impact assessment to cross-reference it."
          : "For the fictional case, the purpose and affected-persons fields are pre-filled; the rest is your exercise. For credit scoring, compare the required content of a fundamental rights impact assessment in AI Act Art. 27(1) and the option to cross-reference a GDPR DPIA under Art. 27(4) as amended."}
      </p>
      {ia?.provenance ? <p className="mb-3 text-xs text-muted">Provenance: {ia.provenance}</p> : null}
      <ActionForm action={saveImpactAssessmentAction} className="space-y-3">
        <input type="hidden" name="ws" value={ws.key} />
        <input type="hidden" name="systemId" value={systemId} />
        {c.IA_FIELDS.map(([k, label]) => (
          <div key={k}>
            <label className="label" htmlFor={`ia-${k}`}>{label}</label>
            <textarea id={`ia-${k}`} name={k} rows={3} className="input" defaultValue={ia ? (ia[k] ?? "") : ""} />
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ia-status">Review and approval status</label>
            <select id="ia-status" name="reviewStatus" className="input" defaultValue={ia?.reviewStatus ?? "draft"}>
              <option value="draft">Draft</option>
              <option value="in_review">In review</option>
              <option value="reviewed_internal">Reviewed (internal, named reviewer) — not a legal approval</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ia-reviewer">Reviewer</label>
            <input id="ia-reviewer" name="reviewer" className="input" defaultValue={ia?.reviewer ?? ""} />
          </div>
        </div>
        {ws.readOnly ? null : <SubmitButton>Save impact assessment</SubmitButton>}
      </ActionForm>
    </Section>
  );
}
