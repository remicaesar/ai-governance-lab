import Link from "next/link";
import { getDb } from "@/lib/db";
import { listOrganizations, listSystems, latestClassification } from "@/lib/services/compliance";
import { INDICATION_LABELS } from "@/lib/assessment/classification";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ExampleBadge, Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { createOrganizationAction, importPluginInventoryAction } from "@/app/actions/compliance";

export const metadata = { title: "Compliance Lab" };

export default function CompliancePage() {
  const db = getDb();
  const orgs = listOrganizations(db);
  const systems = listSystems(db);
  return (
    <div>
      <PageHeader
        title="Compliance Laboratory"
        subtitle="Register fictional organisations and their AI systems, then work through classification, impact assessment, obligations, controls, gap analysis and a draft audit report. Outputs are drafts for human review — never certifications or statements of compliance."
        actions={
          <>
            <Link href="/compliance/case-study" className="btn-primary">
              Fintech case study
            </Link>
            <Link href="/compliance/systems/new" className="btn">
              Register AI system
            </Link>
            <Link href="/compliance/wizard" className="btn">
              Risk assessment wizard
            </Link>
          </>
        }
      />
      <Section title="AI system inventory">
        <table className="table" data-testid="systems-table">
          <thead>
            <tr>
              <th>System</th>
              <th>Organisation</th>
              <th>Lifecycle</th>
              <th>Latest screening (high-risk)</th>
              <th>Origin</th>
            </tr>
          </thead>
          <tbody>
            {systems.map((s) => {
              const org = orgs.find((o) => o.id === s.organizationId);
              const cls = latestClassification(db, s.id);
              return (
                <tr key={s.id}>
                  <td>
                    <Link className="link" href={`/compliance/systems/${s.id}`}>
                      {s.name}
                    </Link>
                    <div className="text-xs text-muted">{s.businessPurpose.slice(0, 120)}</div>
                  </td>
                  <td className="text-sm">
                    {org?.name} {org?.exampleKey ? <ExampleBadge /> : null}
                  </td>
                  <td className="text-xs">{s.lifecycleStage}</td>
                  <td className="text-xs">{cls ? INDICATION_LABELS[cls.result.highRisk.status] : <span className="text-muted">not screened</span>}</td>
                  <td className="text-xs">{s.origin}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Organisations">
          <ul className="mb-4 space-y-1 text-sm">
            {orgs.map((o) => (
              <li key={o.id} className="flex items-center gap-2">
                {o.name} <span className="text-xs text-muted">({o.jurisdiction}{o.sector ? `, ${o.sector}` : ""})</span> {o.orgType === "fictional" ? <Pill>fictional</Pill> : null}
              </li>
            ))}
          </ul>
          <ActionForm action={createOrganizationAction} className="card grid gap-2 sm:grid-cols-2">
            <input name="name" className="input" placeholder="Fictional organisation name" aria-label="Organisation name" required />
            <input name="jurisdiction" className="input" placeholder="Jurisdiction (e.g. EU)" aria-label="Jurisdiction" />
            <input name="sector" className="input" placeholder="Sector" aria-label="Sector" />
            <input name="description" className="input" placeholder="Short description" aria-label="Description" />
            <div>
              <SubmitButton primary={false}>Add fictional organisation</SubmitButton>
            </div>
          </ActionForm>
          <p className="mt-2 text-xs text-muted">This lab is for fictional or anonymised teaching material. Do not enter real client data.</p>
        </Section>
        <Section title="Import from the ai-governance-legal plugin">
          <p className="mb-2 text-sm text-muted">
            Imports systems from the plugin&apos;s <code>ai-systems.yaml</code> (ai-inventory format). Role and tier analysis is kept as provenance-tagged documentation, not as a classification. See <Link className="link" href="/settings#plugins">plugin workflows</Link>.
          </p>
          <ActionForm action={importPluginInventoryAction} className="card space-y-2">
            <label className="label" htmlFor="org">
              Import into organisation
            </label>
            <select id="org" name="organizationId" className="input">
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <input type="file" name="file" accept=".yaml,.yml" className="text-sm" aria-label="YAML file" />
            <SubmitButton primary={false}>Import inventory</SubmitButton>
          </ActionForm>
        </Section>
      </div>
    </div>
  );
}
