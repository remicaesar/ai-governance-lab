import Link from "next/link";
import { GlassButtonGroup } from "@/components/liquid-glass";
import { GlassLinkButton, GlassLinkItem } from "@/components/ui/GlassLinks";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import { ORG_TYPES, ORG_TYPE_LABELS, listDeletedRecords, listOrganizations, listSystems, latestClassification, type OrgType } from "@/lib/services/compliance";
import { INDICATION_LABELS } from "@/lib/assessment/classification";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ExampleBadge, Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { DeletedRecordsPanel, OrganizationEditForm } from "@/components/compliance/RecordForms";
import { createOrganizationAction, importPluginInventoryAction } from "@/app/actions/compliance";

export const metadata = { title: "Compliance Lab" };

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ ws?: string }> }) {
  const ws = await pageWorkspace((await searchParams).ws);
  const db = ws.db;
  const orgs = listOrganizations(db);
  const systems = listSystems(db);
  const deleted = listDeletedRecords(db);
  const matter = ws.kind === "matter";
  return (
    <div>
      <PageHeader
        eyebrow={<WorkspaceTag ws={ws} />}
        title="Compliance Laboratory"
        subtitle={
          matter
            ? "Client-matter workspace: records here live only in this matter's own database file. Work through classification, impact assessment, obligations, controls, gap analysis and the reports. Outputs are drafts for review by counsel — never certifications or statements of compliance."
            : "Study workspace: fictional organisations only. Work through classification, impact assessment, obligations, controls, gap analysis and a draft audit report. Outputs are drafts for human review — never certifications or statements of compliance."
        }
        actions={
          <>
            {!matter ? (
              <GlassLinkButton href="/compliance/cases" primary>Case studies</GlassLinkButton>
            ) : null}
            <GlassButtonGroup aria-label="Assess a system" className="bg-surface text-ink">
              <GlassLinkItem href={wsHref("/compliance/systems/new", ws.key)}>Register AI system</GlassLinkItem>
              <GlassLinkItem href={wsHref("/compliance/wizard", ws.key)}>Risk assessment wizard</GlassLinkItem>
            </GlassButtonGroup>
            <GlassButtonGroup aria-label="Evidence and reports" className="bg-surface text-ink">
              <GlassLinkItem href={wsHref("/compliance/repositories", ws.key)} testId="repositories-link">Repositories</GlassLinkItem>
              <GlassLinkItem href={wsHref("/compliance/reports", ws.key)} testId="reports-link">Reports</GlassLinkItem>
              <GlassLinkItem href="/matters">{matter ? "Switch matter" : "Client matters"}</GlassLinkItem>
            </GlassButtonGroup>
          </>
        }
      />
      <Section title="AI system inventory">
        <div className="table-wrap overflow-x-auto rounded-xl bg-surface px-2 dark:border dark:border-line">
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
                      <Link className="link" href={wsHref(`/compliance/systems/${s.id}`, ws.key)}>
                        {s.name}
                      </Link>
                      <div className="text-xs text-muted">{s.businessPurpose.slice(0, 120)}</div>
                    </td>
                    <td className="text-sm">
                      {org ? <Link className="link" href={wsHref(`/compliance/orgs/${org.id}`, ws.key)}>{org.name}</Link> : null} {org?.exampleKey ? <ExampleBadge /> : null}
                    </td>
                    <td className="text-xs">{s.lifecycleStage}</td>
                    <td className="text-xs">{cls ? INDICATION_LABELS[cls.result.highRisk.status] : <span className="text-muted">not screened</span>}</td>
                    <td className="text-xs">{s.origin}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {systems.length === 0 ? <p className="mt-2 text-sm text-muted">No systems registered in this workspace yet.</p> : null}
      </Section>
      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Organisations and reports">
          <ul className="mb-4 space-y-2 text-sm" data-testid="org-list">
            {orgs.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2">
                <Link className="link" href={wsHref(`/compliance/orgs/${o.id}`, ws.key)} data-testid={`org-link-${o.id}`}>
                  {o.name}
                </Link>
                <span className="text-xs text-muted">
                  ({o.jurisdiction}
                  {o.sector ? `, ${o.sector}` : ""})
                </span>
                <Pill tone={o.orgType === "fictional" ? "neutral" : "warn"}>{ORG_TYPE_LABELS[o.orgType as OrgType] ?? o.orgType}</Pill>
                <span className="text-xs">
                  Engagement report:{" "}
                  <a className="link" href={`/api/export/engagement/${o.id}?ws=${ws.key}&format=md`} data-testid={`engagement-md-${o.id}`}>
                    Markdown
                  </a>{" "}
                  ·{" "}
                  <a className="link" href={`/api/export/engagement/${o.id}?ws=${ws.key}&format=docx`} data-testid={`engagement-docx-${o.id}`}>
                    Word
                  </a>{" "}
                  · with change log:{" "}
                  <a className="link" href={`/api/export/engagement/${o.id}?ws=${ws.key}&format=md&changelog=1`} data-testid={`engagement-changelog-md-${o.id}`}>
                    Markdown
                  </a>{" "}
                  ·{" "}
                  <a className="link" href={`/api/export/engagement/${o.id}?ws=${ws.key}&format=docx&changelog=1`}>
                    Word
                  </a>
                </span>
                {ws.readOnly ? null : <OrganizationEditForm ws={ws.key} org={o} matter={matter} />}
              </li>
            ))}
          </ul>
          {ws.readOnly ? null : (
            <ActionForm action={createOrganizationAction} className="card grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="ws" value={ws.key} />
              <input name="name" className="input" placeholder={matter ? "Organisation name" : "Fictional organisation name"} aria-label="Organisation name" required />
              <input name="jurisdiction" className="input" placeholder="Jurisdiction (e.g. EU)" aria-label="Jurisdiction" />
              <input name="sector" className="input" placeholder="Sector" aria-label="Sector" />
              <input name="description" className="input" placeholder="Short description" aria-label="Description" />
              {matter ? (
                <select name="orgType" className="input" aria-label="Organisation type" defaultValue="real_client">
                  {ORG_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ORG_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              ) : null}
              <div>
                <SubmitButton primary={false}>{matter ? "Add organisation" : "Add fictional organisation"}</SubmitButton>
              </div>
            </ActionForm>
          )}
          {matter ? (
            <p className="mt-2 text-xs text-muted">Exports from this matter carry the legend &quot;Confidential - draft for review by counsel&quot;.</p>
          ) : (
            <p className="mt-2 text-xs text-muted">
              The study workspace is for fictional or anonymised teaching material. For a real client or your own company, <Link className="link" href="/matters/new">open a client matter</Link>: it gets its own database file.
            </p>
          )}
        </Section>
        <Section title="ai-governance-legal plugin: import and export">
          <p className="mb-2 text-sm text-muted">
            Imports systems from the plugin&apos;s <code>ai-systems.yaml</code> (ai-inventory format, plus the extended fields listed in <code>docs/MATTERS.md</code>) into this workspace. Role and tier analysis is kept as the plugin&apos;s own record, not as a classification. See{" "}
            <Link className="link" href="/settings#plugins">
              plugin workflows
            </Link>
            .
          </p>
          {ws.readOnly || orgs.length === 0 ? (
            <p className="text-sm text-muted">{ws.readOnly ? "This matter is closed." : "Add an organisation first."}</p>
          ) : (
            <ActionForm action={importPluginInventoryAction} className="card space-y-2">
              <input type="hidden" name="ws" value={ws.key} />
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
          )}
          <p className="mt-2 text-sm">
            <a className="link" href={`/api/export/plugin-inventory?ws=${ws.key}`}>
              Export this workspace&apos;s inventory as ai-systems.yaml
            </a>
          </p>
        </Section>
      </div>
      <Section title={`Deleted records (${deleted.length})`} id="deleted-records">
        <p className="mb-3 text-sm text-muted">
          Deleted organisations, systems, obligations and controls are kept, with their audit trail, but leave every list, the gap analysis, the reports and the plugin export. A deleted organisation hides its systems; a deleted system hides its records. Restore puts a record back exactly as it was.
        </p>
        <DeletedRecordsPanel ws={ws.key} records={deleted} readOnly={ws.readOnly} />
      </Section>
    </div>
  );
}
