import Link from "next/link";
import { getDb } from "@/lib/db";
import { LOCAL_TOOLS, SANITIZED_EXPORTS, listSpecs } from "@/lib/services/artifacts";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { GlassSurface } from "@/components/ui/GlassSurface";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { createSpecAction, recordPublicationAction } from "@/app/actions/artifacts";

export const metadata = { title: "Tools & Artifact Studio" };

export default function ArtifactsPage() {
  const specs = listSpecs(getDb());
  return (
    <div>
      <PageHeader
        title="Tools and Artifact Studio"
        subtitle="Two different things live here. Local interactive tools run inside this application and save to its database. Publishable Claude Artifacts are standalone pages you create from Claude Code; they cannot read this app's files, database or local server, and nothing syncs between them."
      />
      <Section title="1. Local interactive tools (work without any API key)">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {LOCAL_TOOLS.map((t) => (
            <GlassSurface key={t.key} className="h-full rounded-2xl">
              <Link href={t.href} className="flex h-full flex-col rounded-2xl p-5 transition-colors hover:bg-white/35 dark:hover:bg-white/5">
                <div className="font-semibold text-ink">{t.title}</div>
                <p className="mt-1 text-sm text-muted">{t.description}</p>
              </Link>
            </GlassSurface>
          ))}
        </div>
      </Section>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="panel" aria-labelledby="art-exports-h">
          <h2 id="art-exports-h" className="panel-title mb-2">2. Sanitized data exports for Artifacts</h2>
          <p className="mb-3 text-sm text-muted">Public reference data only. Progress, notes, written work, journal entries and compliance records are never included.</p>
          <ul className="divide-y divide-rule text-sm">
            {Object.entries(SANITIZED_EXPORTS).map(([k, v]) => (
              <li key={k} className="flex justify-between gap-2 py-2 first:pt-0 last:pb-0">
                {v.title}
                <a className="link shrink-0" href={`/api/export/artifact/${k}`}>JSON</a>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel" aria-labelledby="art-pub-h">
          <h2 id="art-pub-h" className="panel-title mb-2">3. How to publish a Claude Artifact (manual, from Claude Code)</h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li>Download a sanitized export above and keep it in <code>artifacts/exports/</code> (generated files are git-ignored).</li>
            <li>In a Claude Code session in this project, ask Claude to build a self-contained HTML page from that file and save it under <code>artifacts/specifications/</code> or the session scratchpad.</li>
            <li>Ask Claude to publish that file with its Artifact tool. Published Artifacts are private by default; you choose whether to share the link.</li>
            <li>Paste the resulting <code>https://claude.ai/…</code> URL into the specification below to keep track of it.</li>
          </ol>
          <p className="mt-3 text-xs text-muted">This application never publishes anything and holds no credentials. See <code>docs/ARTIFACTS.md</code> for supported data flows and limits. Artifact publishing was not exercised during the initial build.</p>
        </section>
      </div>
      <div className="mt-10">
      <Section title="Artifact specifications">
        {specs.length === 0 ? (
          <div className="mb-4">
            <EmptyState title="No specifications stored yet">
              Record a specification below to track standalone Artifact builds, their sanitized data export, and publication links.
            </EmptyState>
          </div>
        ) : (
          <div className="table-wrap mb-4 overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table">
            <thead><tr><th>Title</th><th>Data</th><th>Status</th><th>Publication URL</th></tr></thead>
            <tbody>
              {specs.map((s) => (
                <tr key={s.id}>
                  <td>{s.title}<div className="text-xs text-muted whitespace-pre-wrap">{s.description}</div></td>
                  <td className="text-xs">{s.dataExportKey ?? "—"}{s.containsPersonalData ? <div><Pill tone="bad">personal data — do not publish</Pill></div> : null}</td>
                  <td className="text-xs">{s.status.replace("_", " ")}</td>
                  <td className="text-xs">
                    {s.publicationUrl ? <a className="link break-all" href={s.publicationUrl} target="_blank" rel="noopener noreferrer">{s.publicationUrl}</a> : s.containsPersonalData ? "—" : (
                      <ActionForm action={recordPublicationAction} className="flex gap-1">
                        <input type="hidden" name="id" value={s.id} />
                        <input name="url" className="input py-0.5 text-xs" placeholder="https://claude.ai/…" aria-label="Publication URL" />
                        <SubmitButton primary={false}>Record</SubmitButton>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
        <ActionForm action={createSpecAction} className="card grid max-w-3xl gap-2 md:grid-cols-2">
          <input name="title" className="input" placeholder="Artifact title" aria-label="Title" required />
          <select name="toolKey" className="input" aria-label="Based on tool">
            {LOCAL_TOOLS.map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}
            <option value="other">Other</option>
          </select>
          <select name="dataExportKey" className="input" aria-label="Data export">
            <option value="">No data file</option>
            {Object.entries(SANITIZED_EXPORTS).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="containsPersonalData" value="1" /> Contains personal or confidential data</label>
          <textarea name="description" rows={4} className="input md:col-span-2" placeholder="Specification: audience, what the page shows, interactions, data used, what must not be included" aria-label="Specification" />
          <div><SubmitButton>Store specification</SubmitButton></div>
        </ActionForm>
      </Section>
      </div>
    </div>
  );
}
