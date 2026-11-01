import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import * as c from "@/lib/services/compliance";
import { auditMarkdown } from "@/lib/services/reports";
import { listSources, getSourcesByIds } from "@/lib/services/library";
import { GROUP_LABELS, INDICATION_LABELS, QUESTIONS, type Finding } from "@/lib/assessment/classification";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ExampleBadge, Pill, VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { SystemFields } from "@/components/compliance/SystemFields";
import { addControlAction, addObligationAction, saveImpactAssessmentAction, updateControlAction, updateObligationStatusAction, updateSystemAction } from "@/app/actions/compliance";

const TABS = [
  ["inventory", "Inventory"],
  ["classification", "Classification"],
  ["impact", "Impact assessment"],
  ["obligations", "Obligations matrix"],
  ["controls", "Controls"],
  ["gaps", "Gap analysis"],
  ["report", "Audit report"],
] as const;

export default async function SystemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab = "inventory" } = await searchParams;
  const db = getDb();
  const system = c.getSystem(db, Number(id));
  if (!system) notFound();
  const org = c.getOrganization(db, system.organizationId)!;
  const obligations = c.listObligations(db, system.id);
  const controls = c.listControls(db, system.id);
  const gaps = c.gapAnalysis(obligations, controls);
  const sources = getSourcesByIds(db, obligations.map((o) => o.sourceId).filter((x): x is string => Boolean(x)));

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href="/compliance" className="link">Compliance Lab</Link> · {org.name}
          </>
        }
        title={system.name}
        subtitle={system.businessPurpose}
        actions={
          <>
            {org.exampleKey ? <ExampleBadge /> : null}
            {org.exampleKey ? <Link className="btn" href="/compliance/case-study">Case study</Link> : null}
            <Link className="btn" href={`/compliance/wizard?system=${system.id}`}>Run wizard</Link>
          </>
        }
      />
      <nav aria-label="System sections" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/compliance/systems/${system.id}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${tab === k ? "border-accent font-semibold" : "border-transparent text-muted hover:text-ink"}`}>
            {label}
            {k === "gaps" ? ` (${gaps.length})` : k === "obligations" ? ` (${obligations.length})` : k === "controls" ? ` (${controls.length})` : ""}
          </Link>
        ))}
      </nav>

      {tab === "inventory" ? (
        <Section title="AI system inventory record">
          {system.provenance ? <p className="notice mb-3">Provenance: {system.provenance}</p> : null}
          <ActionForm action={updateSystemAction} className="space-y-4">
            <input type="hidden" name="id" value={system.id} />
            <SystemFields orgs={c.listOrganizations(db)} value={system} />
            <SubmitButton>Save inventory record</SubmitButton>
          </ActionForm>
        </Section>
      ) : null}

      {tab === "classification" ? <ClassificationTab systemId={system.id} /> : null}

      {tab === "impact" ? <ImpactTab systemId={system.id} /> : null}

      {tab === "obligations" ? (
        <Section title="Obligations matrix">
          <p className="notice mb-4">Draft legal analysis. &quot;Basis&quot; shows whether the cited provision was checked against an authoritative copy — not whether the obligation applies. Applicability rationales are interpretations requiring legal review.</p>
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
                      {o.sourceId ? <Link className="link" href={`/library/${o.sourceId}`}>{o.provision}</Link> : o.provision}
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
                      <form action={updateObligationStatusAction} className="flex flex-col gap-1">
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="systemId" value={system.id} />
                        <select name="implementationStatus" defaultValue={o.implementationStatus} className="input py-0.5 text-xs" aria-label="Implementation status">
                          {["not_started", "in_progress", "implemented", "not_applicable", "unclear"].map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <button className="btn py-0.5 text-xs" type="submit">Update</button>
                      </form>
                    </td>
                    <td className="text-xs whitespace-nowrap">{o.deadline ?? "—"}</td>
                    <td><VerificationBadge status={o.verificationStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="h3 mt-8 mb-2">Add an obligation</h3>
          <ActionForm action={addObligationAction} className="grid gap-2 md:grid-cols-3">
            <input type="hidden" name="systemId" value={system.id} />
            <select name="sourceId" className="input" aria-label="Legal source">
              <option value="">— no library source —</option>
              {listSources(db).map((s) => <option key={s.id} value={s.id}>{s.title.slice(0, 80)}</option>)}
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
              <option value="VERIFIED">Basis verified (only kept if the source is VERIFIED)</option>
            </select>
            <textarea name="openQuestion" className="input md:col-span-3" rows={2} placeholder="Unresolved legal or factual question" aria-label="Open question" />
            <div><SubmitButton>Add obligation</SubmitButton></div>
          </ActionForm>
        </Section>
      ) : null}

      {tab === "controls" ? (
        <Section title="Control register">
          <div className="space-y-3">
            {controls.map((ctl) => {
              const ob = obligations.find((o) => o.id === ctl.obligationId);
              return (
                <ActionForm key={ctl.id} action={updateControlAction} className="card grid gap-2 md:grid-cols-4">
                  <input type="hidden" name="id" value={ctl.id} />
                  <input type="hidden" name="systemId" value={system.id} />
                  <div className="md:col-span-4">
                    <div className="font-medium">{ctl.description}</div>
                    <div className="text-xs text-muted">
                      Purpose: {ctl.purpose || "—"} · Owner: {ctl.owner || "—"} · Related obligation: {ob ? ob.provision : "none"} · Review date: {ctl.reviewDate ?? "—"}
                    </div>
                  </div>
                  <select name="status" defaultValue={ctl.status} className="input" aria-label="Control status">
                    {["design", "implemented", "tested", "ineffective"].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input name="testingMethod" defaultValue={ctl.testingMethod} className="input" placeholder="Testing method" aria-label="Testing method" />
                  <input name="evidence" defaultValue={ctl.evidence} className="input" placeholder="Evidence" aria-label="Evidence" />
                  <div><SubmitButton primary={false}>Update</SubmitButton></div>
                </ActionForm>
              );
            })}
          </div>
          <h3 className="h3 mt-8 mb-2">Add a control</h3>
          <ActionForm action={addControlAction} className="grid gap-2 md:grid-cols-3">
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
        </Section>
      ) : null}

      {tab === "gaps" ? (
        <Section title="Compliance gap analysis">
          <p className="notice mb-4">Mechanical comparison of the recorded obligations and controls: missing controls, missing evidence, incomplete or ineffective controls, unresolved questions and unverified legal bases. It cannot find issues that were never recorded.</p>
          {gaps.length === 0 ? (
            <p className="text-sm text-muted">No gaps detected in the recorded data.</p>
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
        <Section title="Draft audit report" actions={<a className="btn-primary" href={`/api/export/audit/${system.id}`}>Export Markdown</a>}>
          <pre className="card overflow-x-auto text-xs whitespace-pre-wrap">{auditMarkdown(db, system.id)}</pre>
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

function ClassificationTab({ systemId }: { systemId: number }) {
  const db = getDb();
  const history = c.listClassifications(db, systemId);
  const latest = c.latestClassification(db, systemId);
  if (!latest) {
    return (
      <Section title="Regulatory classification">
        <p className="text-sm">
          No screening recorded yet. <Link className="link" href={`/compliance/wizard?system=${systemId}`}>Run the risk assessment wizard</Link>.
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
            <li>Applicable jurisdiction / scope: <strong>{INDICATION_LABELS[r.applicability]}</strong></li>
            <li>Provider role: <strong>{INDICATION_LABELS[r.roles.provider]}</strong></li>
            <li>Deployer role: <strong>{INDICATION_LABELS[r.roles.deployer]}</strong></li>
          </ul>
          <div className="mt-2"><FindingList items={r.roles.notes} empty="" /></div>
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
        <Section title={`Outstanding factual questions (${r.outstandingQuestions.length})`}>
          <FindingList items={r.outstandingQuestions} empty="None — every question was answered." />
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
                <td className="text-sm">{latest.answers[q.id] ?? "unknown"}</td>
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

function ImpactTab({ systemId }: { systemId: number }) {
  const ia = c.getImpactAssessment(getDb(), systemId);
  return (
    <Section title="AI impact assessment">
      <p className="notice mb-4">For the fictional case, the purpose and affected-persons fields are pre-filled; the rest is your exercise. For credit scoring, compare the required content of a fundamental rights impact assessment in AI Act Art. 27(1) and the option to cross-reference a GDPR DPIA under Art. 27(4) as amended.</p>
      {ia?.provenance ? <p className="mb-3 text-xs text-muted">Provenance: {ia.provenance}</p> : null}
      <ActionForm action={saveImpactAssessmentAction} className="space-y-3">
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
        <SubmitButton>Save impact assessment</SubmitButton>
      </ActionForm>
    </Section>
  );
}
