import Link from "next/link";
import { GlassButtonGroup } from "@/components/liquid-glass";
import { GlassLinkButton, GlassLinkItem } from "@/components/ui/GlassLinks";
import { getDb } from "@/lib/db";
import { listComparisonEntries, listDevelopments } from "@/lib/services/policy";
import { listSources } from "@/lib/services/library";
import { ADAPTER_INFO, lastDiscoveryRun, listCandidates } from "@/lib/services/monitoring";
import { DEVELOPMENT_EVENT_TYPES, EVENT_TYPE_LABELS, JURISDICTION_LABELS, type DevelopmentEventType, type Jurisdiction } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { GlassSurface } from "@/components/ui/GlassSurface";
import { Pill, VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addDevelopmentAction } from "@/app/actions/policy";

export const metadata = { title: "Policy Observatory" };

const FOCUS: Jurisdiction[] = ["EU", "UK", "US", "TR"];

export default async function PolicyPage({ searchParams }: { searchParams: Promise<{ j?: string; type?: string }> }) {
  const sp = await searchParams;
  const db = getDb();
  const entries = listComparisonEntries(db);
  const devs = listDevelopments(db, { order: "desc", jurisdiction: sp.j });
  const shown = sp.type ? devs.filter((d) => d.eventType === sp.type) : devs;
  const openCandidates = listCandidates(db, { status: "open" }).length;
  return (
    <div>
      <PageHeader
        title="AI Policy Observatory"
        subtitle="Comparative analysis, legislative development records, a manual development workflow and a discovery queue. Nothing here updates itself: every record was entered from a source on a stated date, and candidates found by npm run sources:discover wait in the discovery queue until a person accepts or dismisses them."
        actions={
          <>
            <GlassLinkButton href="/policy/matrix" primary>Comparison matrix</GlassLinkButton>
            <GlassButtonGroup aria-label="Policy views" className="bg-surface text-ink">
              <GlassLinkItem href="/policy/timeline">Timeline</GlassLinkItem>
              <GlassLinkItem href="/policy/discovery">{`Discovery queue${openCandidates ? ` (${openCandidates})` : ""}`}</GlassLinkItem>
            </GlassButtonGroup>
          </>
        }
      />
      <Section title="Jurisdiction explorer">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {FOCUS.map((j) => {
            const e = entries.filter((x) => x.jurisdiction === j);
            const d = listDevelopments(db, { jurisdiction: j });
            return (
              <GlassSurface key={j} className="rounded-2xl p-5" data-testid={`jurisdiction-${j}`}>
                <h3 className="h3">{JURISDICTION_LABELS[j]}</h3>
                <p className="text-xs text-muted">
                  {e.length} comparison entr{e.length === 1 ? "y" : "ies"} · {d.length} dated development(s)
                </p>
                <p className="mt-2 text-sm">{e.find((x) => x.dimension === "regulatory_model")?.summary ?? "No regulatory-model entry recorded yet."}</p>
                <div className="mt-2 flex gap-2 text-sm">
                  <Link className="link" href={`/policy/matrix?j=${j}`}>Matrix</Link>
                  <Link className="link" href={`/policy?j=${j}#developments`}>Developments</Link>
                </div>
              </GlassSurface>
            );
          })}
        </div>
      </Section>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <Section title="Legislative developments, guidance and consultations" id="developments">
          <form className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-surface p-3 dark:border dark:border-line" aria-label="Filter developments">
            <select name="j" defaultValue={sp.j ?? ""} className="input w-auto" aria-label="Jurisdiction">
              <option value="">All jurisdictions</option>
              {["EU", "UK", "US", "TR", "INTL", "COE"].map((j) => <option key={j} value={j}>{j}</option>)}
            </select>
            <select name="type" defaultValue={sp.type ?? ""} className="input w-auto" aria-label="Event type">
              <option value="">All event types</option>
              {DEVELOPMENT_EVENT_TYPES.map((t) => <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>)}
            </select>
            <button className="btn" type="submit">Filter</button>
          </form>
          <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="developments-table">
            <thead><tr><th>Date</th><th>Jurisdiction</th><th>Development</th><th>Type</th><th>Status</th></tr></thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id}>
                  <td className="whitespace-nowrap text-xs tabular-nums">{d.eventDate}</td>
                  <td className="text-xs">{d.jurisdiction}</td>
                  <td>
                    {d.pending ? <Pill tone="warn">Watch list: expected</Pill> : null} {d.title}
                    <div className="text-xs text-muted">
                      {d.instrumentStatus}
                      {d.sourceId ? <> · <Link className="link" href={`/library/${d.sourceId}`}>source</Link></> : d.url ? <> · <a className="link" href={d.url} target="_blank" rel="noopener noreferrer">source</a></> : null}
                      {d.origin === "user" ? " · manual entry" : d.origin === "monitor" ? " · accepted from the discovery queue" : ""}
                    </div>
                    {d.stakeholders ? <div className="text-xs">Stakeholders: {d.stakeholders}</div> : null}
                    {d.impactNotes ? <div className="text-xs">Impact: {d.impactNotes}</div> : null}
                  </td>
                  <td className="text-xs">{EVENT_TYPE_LABELS[d.eventType as DevelopmentEventType] ?? d.eventType}</td>
                  <td><VerificationBadge status={d.verificationStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Section>
        <aside className="space-y-8">
          <Section title="Add a regulatory development">
            <ActionForm action={addDevelopmentAction} className="card space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <select name="jurisdiction" className="input" aria-label="Jurisdiction">{["EU", "UK", "US", "TR", "INTL", "COE", "OTHER"].map((j) => <option key={j}>{j}</option>)}</select>
                <input name="eventDate" className="input" placeholder="YYYY-MM-DD" aria-label="Event date" required />
              </div>
              <input name="title" className="input" placeholder="Title of the development" aria-label="Title" required />
              <select name="eventType" className="input" aria-label="Event type">{DEVELOPMENT_EVENT_TYPES.map((t) => <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>)}</select>
              <input name="instrumentStatus" className="input" placeholder="Instrument status (e.g. proposal; in force)" aria-label="Instrument status" />
              <select name="sourceId" className="input" aria-label="Library source">
                <option value="">— library source (optional) —</option>
                {listSources(db).map((s) => <option key={s.id} value={s.id}>{s.title.slice(0, 70)}</option>)}
              </select>
              <input name="url" className="input" placeholder="or official URL (https://…)" aria-label="Official URL" />
              <textarea name="summary" rows={2} className="input" placeholder="Summary (what the document says, not your view)" aria-label="Summary" />
              <textarea name="stakeholders" rows={2} className="input" placeholder="Stakeholder analysis (who gains, who bears costs)" aria-label="Stakeholders" />
              <textarea name="impactNotes" rows={2} className="input" placeholder="Regulatory impact notes (your interpretation)" aria-label="Impact notes" />
              <SubmitButton>Record development</SubmitButton>
              <p className="text-xs text-muted">Stored as UNVERIFIED until you verify the linked source.</p>
            </ActionForm>
          </Section>
          <Section title="Discovery (official endpoints)">
            <p className="mb-2 text-sm text-muted">
              <code>npm run sources:discover</code> (run from a terminal) queries these endpoints and queues what it finds. The app never fetches anything, and nothing becomes a development until you accept it in the <Link className="link" href="/policy/discovery">discovery queue</Link> ({openCandidates} open).
            </p>
            <ul className="space-y-1 text-sm">
              {ADAPTER_INFO.map((a) => (
                <li key={a.id} className="card">
                  <div className="flex items-center justify-between gap-2">
                    <span>{a.label}</span>
                    <Pill tone="neutral">{(() => { const d = lastDiscoveryRun(db, a.id); return d ? `read through: ${d}` : "not run yet"; })()}</Pill>
                  </div>
                  <div className="text-xs break-all text-muted">{a.endpoint}</div>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Policy brief template">
            <p className="text-sm">A policy brief template lives at <code>research/policy-briefs/TEMPLATE.md</code>; start a structured brief in the <Link className="link" href="/research">Research Studio</Link>.</p>
          </Section>
        </aside>
      </div>
    </div>
  );
}
