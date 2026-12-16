import Link from "next/link";
import { notFound } from "next/navigation";
import { caseHref } from "@/lib/content/cases";
import { getDb, type DB } from "@/lib/db";
import { getMatterStore, pageWorkspace, wsHref, type Workspace } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { auditMarkdown } from "@/lib/services/reports";
import { listEvidence, listMatterFiles } from "@/lib/services/evidence";
import { evidenceRecheck, repoEvidenceSources } from "@/lib/services/repo-evidence-state";
import { listRisks } from "@/lib/services/impact";
import { actionForGap, listRemediation, remediationRef } from "@/lib/services/remediation";
import { getSourcesByIds, snapshotDrift } from "@/lib/services/library";
import { GROUP_LABELS, INDICATION_LABELS, QUESTIONS, isRelevant, naReasonKey, type Finding } from "@/lib/assessment/classification";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ExampleBadge, Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { SystemFields } from "@/components/compliance/SystemFields";
import { ControlEditForm, DeleteRecordForm, ObligationEditForm } from "@/components/compliance/RecordForms";
import { AddControlForm, AddObligationForm, ControlSummary, ObligationsTable, sourceOptions } from "@/components/compliance/ObligationViews";
import { GapFindings } from "@/components/compliance/GapFindings";
import { EvidenceRegister, GapRemediation, RemediationPlan, RiskRegister } from "@/components/compliance/RegisterViews";
import { ProposalsPanel, RescreenFlag } from "@/components/compliance/Proposals";
import { ReassessmentPanel } from "@/components/compliance/RepoChanges";
import { modelDraftedFields, modelOriginText, reassessmentForSystem } from "@/lib/services/repo-assessment";
import * as cat from "@/lib/services/obligation-catalogue";
import {
  addComponentAction,
  addDependencyAction,
  deleteComponentAction,
  deleteDependencyAction,
  saveImpactAssessmentAction,
  updateSystemAction,
} from "@/app/actions/compliance";

const FIELD_LABEL = new Map<string, string>(c.SYSTEM_FIELD_LABELS);

const TABS = [
  ["inventory", "Inventory"],
  ["classification", "Classification"],
  ["impact", "Impact assessment"],
  ["obligations", "Obligations matrix"],
  ["controls", "Controls"],
  ["evidence", "Evidence"],
  ["gaps", "Gap analysis"],
  ["remediation", "Remediation plan"],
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
  const modelDrafted = tab === "inventory" ? modelDraftedFields(db, system.id) : {};
  // Every obligation that applies (own, then organisation-level) and every control that can address them (own, then organisation-level).
  const { obligations: applicable, controls: inScope, gaps } = c.systemGapView(db, system.id);
  const obligations = applicable.filter((o) => o.systemId !== null);
  const inherited = applicable.filter((o) => o.systemId === null);
  const controls = inScope.filter((x) => x.systemId !== null);
  const orgControls = inScope.filter((x) => x.systemId === null);
  const citedIds = applicable.map((o) => o.sourceId).filter((x): x is string => Boolean(x));
  const sources = getSourcesByIds(db, citedIds);
  const drift = ws.kind === "matter" ? snapshotDrift(db, getDb(), citedIds) : [];
  const srcOptions = tab === "obligations" ? sourceOptions(db) : [];
  // The matter's own files/ folder (the study workspace has none).
  const filesDir = ws.kind === "matter" ? getMatterStore().paths(ws.key).files : null;
  const evidence = listEvidence(db, system.id);
  const actions = listRemediation(db, system.id);
  const proposals = cat.systemProposals(db, system.id);
  const reassessment = reassessmentForSystem(db, system.id);

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} /> ·{" "}
            <Link href={href(`/compliance/orgs/${org.id}`)} className="link">{org.name}</Link>
          </>
        }
        title={system.name}
        subtitle={system.businessPurpose}
        actions={
          <>
            {org.exampleKey ? <ExampleBadge /> : null}
            {org.exampleKey && ws.kind === "study" ? <Link className="btn" href={caseHref(org.exampleKey)}>Case study</Link> : null}
            {ws.readOnly ? <Pill tone="warn">closed matter — read-only</Pill> : <Link className="btn" href={href(`/compliance/wizard?system=${system.id}`)}>Run wizard</Link>}
          </>
        }
      />
      {reassessment ? <ReassessmentPanel r={reassessment} href={href} readOnly={ws.readOnly} /> : null}
      <nav aria-label="System sections" className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.map(([k, label]) => (
          <Link key={k} href={href(`/compliance/systems/${system.id}?tab=${k}`)} aria-current={tab === k ? "page" : undefined} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap ${tab === k ? "border-accent font-semibold" : "border-transparent text-muted hover:text-ink"}`}>
            {label}
            {k === "gaps"
              ? ` (${gaps.length})`
              : k === "obligations"
                ? ` (${applicable.length}${proposals.pending.length ? `, ${proposals.pending.length} proposed` : ""})`
                : k === "controls"
                  ? ` (${inScope.length})`
                  : k === "evidence"
                    ? ` (${evidence.length})`
                    : k === "remediation"
                      ? ` (${actions.length})`
                      : ""}
          </Link>
        ))}
      </nav>

      {tab === "inventory" ? (
        <Section title="AI system inventory record">
          {system.provenance ? <p className="notice mb-3">Provenance: {system.provenance}</p> : null}
          {Object.keys(modelDrafted).length ? (
            <ul className="notice mb-3 list-disc pl-5" data-testid="model-drafted-fields">
              {Object.entries(modelDrafted).map(([k, o]) => (
                <li key={k}>
                  {FIELD_LABEL.get(k) ?? k}: {modelOriginText(db, system, k, o)}. Review it before relying on it.
                </li>
              ))}
            </ul>
          ) : null}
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

      {tab === "classification" ? (
        <>
          <RescreenFlag reasons={proposals.rescreen} wizardHref={ws.readOnly ? null : href(`/compliance/wizard?system=${system.id}`)} />
          {proposals.pending.length ? (
            <p className="notice mb-4" data-testid="proposals-notice">
              The obligation catalogue proposes {proposals.pending.length} obligation(s) on this screening.{" "}
              <Link className="link" href={href(`/compliance/systems/${system.id}?tab=obligations`)}>Review the proposed obligations</Link>.
            </p>
          ) : null}
          <ClassificationTab db={db} ws={ws} systemId={system.id} />
        </>
      ) : null}

      {tab === "impact" ? <ImpactTab db={db} ws={ws} systemId={system.id} controls={inScope} /> : null}

      {tab === "obligations" ? (
        <Section title="Obligations matrix">
          <ProposalsPanel db={db} library={getDb()} ws={ws.key} readOnly={ws.readOnly} systemId={system.id} view={proposals} href={href} />
          <h3 className="h3 mb-2">Recorded obligations</h3>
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
          <ObligationsTable rows={obligations} sources={sources} href={href} ws={ws.key} statusScope={ws.readOnly ? null : { systemId: system.id }} testId="obligations-table" />
          {obligations.length === 0 ? <p className="mt-2 text-sm text-muted">{inherited.length ? "No obligations recorded for this system alone." : "Not assessed: no obligations recorded for this system yet."}</p> : null}
          <h3 className="h3 mt-8 mb-2">Organisation-level obligations ({inherited.length})</h3>
          <p className="mb-2 text-sm text-muted">
            Recorded once for {org.name} and applying to every system of the organisation. They are read-only here; edit them on the <Link className="link" href={href(`/compliance/orgs/${org.id}`)}>organisation page</Link>.
          </p>
          {inherited.length ? <ObligationsTable rows={inherited} sources={sources} href={href} ws={ws.key} statusScope={null} testId="inherited-obligations-table" /> : <p className="text-sm text-muted">None recorded.</p>}
          {ws.readOnly || obligations.length === 0 ? null : (
            <>
              <h3 className="h3 mt-8 mb-2">Edit or delete an obligation</h3>
              <div className="space-y-2">
                {obligations.map((o) => <ObligationEditForm key={o.id} ws={ws.key} scope={{ systemId: system.id }} obligation={o} sourceOptions={srcOptions} />)}
              </div>
            </>
          )}
          {ws.readOnly ? null : (<>
          <h3 className="h3 mt-8 mb-2">Add an obligation</h3>
          <AddObligationForm ws={ws.key} scope={{ systemId: system.id }} sourceOptions={srcOptions} />
          <p className="mt-2 text-xs text-muted">This adds an obligation of this system only. To record a duty once for every system of {org.name}, add it on the <Link className="link" href={href(`/compliance/orgs/${org.id}`)}>organisation page</Link>.</p>
          {ws.kind === "matter" ? <p className="mt-2 text-xs text-muted">A study-library source cited here is copied into this matter&apos;s file (with its verification status at that moment), so the matter is complete on its own.</p> : null}
          </>)}
        </Section>
      ) : null}

      {tab === "controls" ? (
        <Section title="Control register">
          <p className="mb-3 text-sm text-muted">A control can address several obligations: this system&apos;s own and the organisation-level ones.</p>
          <div className="space-y-3">
            {controls.map((ctl) =>
              ws.readOnly ? (
                <ControlSummary key={ctl.id} control={ctl} obligations={applicable} />
              ) : (
                <ControlEditForm key={ctl.id} ws={ws.key} scope={{ systemId: system.id }} control={ctl} obligations={applicable} />
              ),
            )}
          </div>
          {controls.length === 0 ? <p className="text-sm text-muted">No controls recorded for this system yet.</p> : null}
          <h3 className="h3 mt-8 mb-2">Organisation-level controls ({orgControls.length})</h3>
          <p className="mb-2 text-sm text-muted">
            Recorded for {org.name} as a whole; they count for this system&apos;s obligations they address. Edit them on the <Link className="link" href={href(`/compliance/orgs/${org.id}`)}>organisation page</Link>.
          </p>
          {orgControls.length ? (
            <div className="space-y-3">
              {orgControls.map((ctl) => <ControlSummary key={ctl.id} control={ctl} obligations={applicable} />)}
            </div>
          ) : (
            <p className="text-sm text-muted">None recorded.</p>
          )}
          {ws.readOnly ? null : (<>
          <h3 className="h3 mt-8 mb-2">Add a control</h3>
          <AddControlForm ws={ws.key} scope={{ systemId: system.id }} obligations={applicable} />
          </>)}
        </Section>
      ) : null}

      {tab === "evidence" ? (
        <Section title="Evidence register">
          <EvidenceRegister ws={ws.key} systemId={system.id} items={evidence} controls={inScope} files={listMatterFiles(filesDir)} filesDir={filesDir} readOnly={ws.readOnly} recheck={evidenceRecheck(db, evidence)} repoSources={repoEvidenceSources(db, evidence)} />
        </Section>
      ) : null}

      {tab === "remediation" ? (
        <Section title="Remediation plan">
          <RemediationPlan ws={ws.key} systemId={system.id} actions={actions} obligations={applicable} controls={inScope} risks={listRisks(db, system.id)} readOnly={ws.readOnly} />
        </Section>
      ) : null}

      {tab === "gaps" ? (
        <Section title="Compliance gap analysis">
          <p className="notice mb-4">
            Mechanical comparison of the recorded obligations (this system&apos;s own and the organisation-level ones) and the controls that address them. Substantive findings — missing, unimplemented or ineffective controls, missing evidence for operating controls, open questions — come first, by obligation; record-hygiene findings follow. Findings about voluntary commitments (non-binding frameworks, technical standards) are not legal gaps and never rated above low. It cannot find issues that were never recorded.
          </p>
          {applicable.length === 0 && controls.length === 0 ? (
            <p className="text-sm text-muted">Not assessed: no obligations or controls have been recorded, so there is nothing to compare. This is not a clean result.</p>
          ) : gaps.length === 0 ? (
            <p className="text-sm text-muted">No gaps detected in the recorded data. This does not mean that no gaps exist.</p>
          ) : (
            <GapFindings
              gaps={gaps}
              obligations={applicable}
              controls={inScope}
              renderAction={(g) => {
                const a = actionForGap(actions, g);
                return <GapRemediation ws={ws.key} systemId={system.id} gap={g} existing={a ? { ref: remediationRef(actions.indexOf(a)), status: a.status } : null} planHref={href(`/compliance/systems/${system.id}?tab=remediation`)} readOnly={ws.readOnly} />;
              }}
            />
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
              <Link className="btn" href={href(`/compliance/reports?product=system-report&subject=${system.id}`)} data-testid="report-versions">Versions and other reports</Link>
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
          {f.caveat ? <div className="text-xs text-warn">{f.caveat}</div> : null}
        </li>
      ))}
    </ul>
  );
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
        <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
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
        </div>
        {latest.analystNotes ? <p className="card mt-3 text-sm whitespace-pre-wrap">Analyst notes: {latest.analystNotes}</p> : null}
        <p className="mt-2 text-xs text-muted">Ruleset {latest.rulesetVersion} · saved {latest.createdAt.slice(0, 16).replace("T", " ")} UTC · {history.length} screening(s) on record. Supporting legal sources: the AI Act and amending regulation in the library.</p>
      </Section>
    </div>
  );
}

function ImpactTab({ db, ws, systemId, controls }: { db: DB; ws: Workspace; systemId: number; controls: c.LinkedControl[] }) {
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
      <RiskRegister ws={ws.key} systemId={systemId} risks={listRisks(db, systemId)} controls={controls} readOnly={ws.readOnly} />
    </Section>
  );
}
