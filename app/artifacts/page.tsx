import Link from "next/link";
import { getDb } from "@/lib/db";
import { LOCAL_TOOLS, SANITIZED_EXPORTS, listSpecs } from "@/lib/services/artifacts";
import { PageHeader, Section } from "@/components/layout/PageHeader";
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
            <Link key={t.key} href={t.href} className="card block hover:bg-surface-2">
              <div className="font-semibold">{t.title}</div>
              <p className="mt-1 text-sm text-muted">{t.description}</p>
            </Link>
          ))}
        </div>
      </Section>
      <div className="grid gap-8 xl:grid-cols-2">
        <Section title="2. Sanitized data exports for Artifacts">
          <p className="mb-2 text-sm text-muted">Public reference data only. Progress, notes, written work, journal entries and compliance records are never included.</p>
          <ul className="space-y-1 text-sm">
            {Object.entries(SANITIZED_EXPORTS).map(([k, v]) => (
              <li key={k} className="flex justify-between gap-2 border-b border-line py-1">
                {v.title}
                <a className="link shrink-0" href={`/api/export/artifact/${k}`}>JSON</a>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="3. How to publish a Claude Artifact (manual, from Claude Code)">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Download a sanitized export above and keep it in <code>artifacts/exports/</code> (generated files are git-ignored).</li>
            <li>In a Claude Code session in this project, ask Claude to build a self-contained HTML page from that file and save it under <code>artifacts/specifications/</code> or the session scratchpad.</li>
            <li>Ask Claude to publish that file with its Artifact tool. Published Artifacts are private by default; you choose whether to share the link.</li>
            <li>Paste the resulting <code>https://claude.ai/…</code> URL into the specification below to keep track of it.</li>
          </ol>
          <p className="mt-2 text-xs text-muted">This application never publishes anything and holds no credentials. See <code>docs/ARTIFACTS.md</code> for supported data flows and limits. Artifact publishing was not exercised during the initial build.</p>
        </Section>
      </div>
      <Section title="Artifact specifications">
        {specs.length === 0 ? <p className="mb-3 text-sm text-muted">No specifications stored yet.</p> : (
          <table className="table mb-4">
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
  );
}
