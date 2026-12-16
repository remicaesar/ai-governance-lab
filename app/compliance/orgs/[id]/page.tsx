import Link from "next/link";
import { notFound } from "next/navigation";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { getSourcesByIds } from "@/lib/services/library";
import { INDICATION_LABELS } from "@/lib/assessment/classification";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ExampleBadge, Pill } from "@/components/ui/Badges";
import { ControlEditForm, ObligationEditForm, OrganizationEditForm } from "@/components/compliance/RecordForms";
import { AddControlForm, AddObligationForm, ControlSummary, ObligationsTable, sourceOptions } from "@/components/compliance/ObligationViews";
import { GapFindings } from "@/components/compliance/GapFindings";

export const metadata = { title: "Organisation — Compliance Lab" };

/**
 * One organisation: its systems, and the obligations and controls recorded
 * once for the whole organisation. Organisation-level obligations apply to
 * every system of the organisation (each system shows them read-only); an
 * organisation-level control can address any of the organisation's
 * obligations.
 */
export default async function OrganizationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string }> }) {
  const { id } = await params;
  const ws = await pageWorkspace((await searchParams).ws);
  const db = ws.db;
  const org = c.getOrganization(db, Number(id));
  if (!org) notFound();
  const href = (h: string) => wsHref(h, ws.key);
  const scope = { organizationId: org.id };
  const systems = c.listSystems(db, org.id);
  const systemNames = new Map(systems.map((x) => [x.id, x.name]));
  const obligations = c.assessObligations(db, c.listOrganizationObligations(db, org.id));
  const controls = c.listOrganizationControls(db, org.id);
  const linkable = c.linkableObligations(db, scope);
  const sources = getSourcesByIds(db, obligations.map((o) => o.sourceId).filter((x): x is string => Boolean(x)));
  const views = new Map(systems.map((x) => [x.id, c.systemGapView(db, x.id)]));
  // Findings about the organisation-level records themselves (owners, sources, controls' testing and links).
  const hygiene = c.gapAnalysis(obligations, controls).filter((g) => g.category === "record_hygiene");
  const srcOptions = ws.readOnly ? [] : sourceOptions(db);

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title={org.name}
        subtitle={org.description || undefined}
        actions={
          <>
            {org.exampleKey ? <ExampleBadge /> : null}
            <Pill tone={org.orgType === "fictional" ? "neutral" : "warn"}>{c.ORG_TYPE_LABELS[org.orgType as c.OrgType] ?? org.orgType}</Pill>
            <a className="btn" href={`/api/export/engagement/${org.id}?ws=${ws.key}&format=md`}>Engagement report (Markdown)</a>
            <a className="btn" href={`/api/export/engagement/${org.id}?ws=${ws.key}&format=docx`}>Engagement report (Word)</a>
            <Link className="btn" href={href("/compliance/reports")}>All reports</Link>
          </>
        }
      />
      <p className="mb-6 text-sm text-muted">
        {org.jurisdiction}
        {org.sector ? ` · ${org.sector}` : ""}
      </p>
      {ws.readOnly ? null : <div className="mb-6"><OrganizationEditForm ws={ws.key} org={org} matter={ws.kind === "matter"} returnToLab /></div>}

      <Section title={`Systems (${systems.length})`}>
        {systems.length ? (
          <ul className="space-y-1 text-sm" data-testid="org-systems">
            {systems.map((x) => {
              const cls = c.latestClassification(db, x.id);
              const gaps = views.get(x.id)!.gaps;
              return (
                <li key={x.id}>
                  <Link className="link" href={href(`/compliance/systems/${x.id}`)}>{x.name}</Link>{" "}
                  <span className="text-xs text-muted">
                    {x.lifecycleStage} · high-risk screening: {cls ? INDICATION_LABELS[cls.result.highRisk.status] : "not screened"} · substantive findings: {c.countGaps(gaps, "substantive")} ({c.countGaps(gaps, "substantive", "high")} high)
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">No systems registered for this organisation. <Link className="link" href={href("/compliance/systems/new")}>Register one</Link>.</p>
        )}
      </Section>

      <Section title={`Organisation-level obligations (${obligations.length})`}>
        <p className="notice mb-4">
          Record a duty here once when it applies to the organisation as a whole (for example AI literacy, or a governance process every system follows). It then applies to every system of {org.name}: each system lists it read-only and its gap analysis checks it against that system&apos;s own controls and the organisation-level controls.
        </p>
        {obligations.length ? (
          <ObligationsTable rows={obligations} sources={sources} href={href} ws={ws.key} statusScope={ws.readOnly ? null : scope} testId="org-obligations-table" />
        ) : (
          <p className="text-sm text-muted">No organisation-level obligations recorded.</p>
        )}
        {obligations.length && systems.length ? (
          <>
            <h3 className="h3 mt-8 mb-2">Coverage by system</h3>
            <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
              <table className="table" data-testid="org-coverage">
                <thead>
                  <tr>
                    <th>Obligation</th>
                    {systems.map((x) => <th key={x.id}>{x.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {obligations.map((o) => (
                    <tr key={o.id}>
                      <td className="min-w-32 text-sm">{o.provision}</td>
                      {systems.map((x) => {
                        const gaps = views.get(x.id)!.gaps.filter((g) => g.obligationId === o.id && g.category === "substantive");
                        return (
                          <td key={x.id} className="min-w-48 text-xs">
                            {gaps.length ? (
                              <ul className="space-y-1">
                                {gaps.map((g, i) => (
                                  <li key={i}>
                                    <Pill tone={g.severity === "high" ? "bad" : g.severity === "medium" ? "warn" : "neutral"}>{g.severity}</Pill> {g.kind.replace(/_/g, " ")}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-muted">no substantive findings</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
        {ws.readOnly || obligations.length === 0 ? null : (
          <>
            <h3 className="h3 mt-8 mb-2">Edit or delete an organisation-level obligation</h3>
            <div className="space-y-2">
              {obligations.map((o) => <ObligationEditForm key={o.id} ws={ws.key} scope={scope} obligation={o} sourceOptions={srcOptions} />)}
            </div>
          </>
        )}
        {ws.readOnly ? null : (
          <>
            <h3 className="h3 mt-8 mb-2">Add an organisation-level obligation</h3>
            <AddObligationForm ws={ws.key} scope={scope} sourceOptions={srcOptions} />
          </>
        )}
      </Section>

      <Section title={`Organisation-level controls (${controls.length})`}>
        <p className="mb-3 text-sm text-muted">
          A control operated for the whole organisation. It can address the organisation-level obligations and any system&apos;s own obligations; it counts in the gap analysis of every system whose obligations it addresses.
        </p>
        <div className="space-y-3">
          {controls.map((ctl) =>
            ws.readOnly ? (
              <ControlSummary key={ctl.id} control={ctl} obligations={linkable} />
            ) : (
              <ControlEditForm key={ctl.id} ws={ws.key} scope={scope} control={ctl} obligations={linkable} systemNames={systemNames} />
            ),
          )}
        </div>
        {controls.length === 0 ? <p className="text-sm text-muted">No organisation-level controls recorded.</p> : null}
        {ws.readOnly ? null : (
          <>
            <h3 className="h3 mt-8 mb-2">Add an organisation-level control</h3>
            <AddControlForm ws={ws.key} scope={scope} obligations={linkable} systemNames={systemNames} />
          </>
        )}
      </Section>

      <Section title="Record hygiene of the organisation-level records">
        <p className="mb-3 text-sm text-muted">Substantive findings on the organisation-level obligations are in each system&apos;s gap analysis and in the coverage table above.</p>
        <GapFindings gaps={hygiene} obligations={obligations} controls={controls} hygieneOnly />
      </Section>
    </div>
  );
}
