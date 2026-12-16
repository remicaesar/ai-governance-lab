import fs from "node:fs";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { getModelService } from "@/lib/services/llm";
import { referenceDataStatus } from "@/lib/services/reference-data";
import { VERIFICATION_DEFINITIONS, VERIFICATION_STATUSES, VERIFICATION_LABELS } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { DataLocationNotice } from "@/components/layout/DataLocationNotice";
import { VerificationBadge, Pill } from "@/components/ui/Badges";
import { sql } from "drizzle-orm";

export const metadata = { title: "Settings & data" };

const PLUGINS = [
  { name: "ai-governance-legal", status: "installed", use: "/ai-governance-legal:ai-inventory, :use-case-triage, :aia-generation, :reg-gap-analysis — output can be imported (inventory YAML) or saved as Markdown into compliance-workspace/." },
  { name: "regulatory-legal", status: "installed", use: "/regulatory-legal:policy-diff, :reg-feed-watcher (only with configured feeds) — save reviewed digests into the Policy Observatory via 'Add development'." },
  { name: "privacy-legal", status: "installed", use: "/privacy-legal:use-case-triage, :pia-generation — DPIA drafts go to compliance-workspace/impact-assessments/ and are cross-referenced from the impact assessment." },
  { name: "law-student", status: "not installed", use: "Socratic drilling, IRAC practice and study plans. Install only with your approval: in Claude Code run /plugin install law-student@claude-for-legal (marketplace already added), then restart Claude Code." },
];

const LOCATION_SOURCE = {
  AIGL_DB_PATH: "the AIGL_DB_PATH environment variable",
  AIGL_DATA_DIR: "the AIGL_DATA_DIR environment variable",
  "app-data": "the default app-data directory",
  repository: "an existing database inside the repository folder (see the notice above)",
} as const;

export default function SettingsPage() {
  const db = getDb();
  const loc = resolveDataLocation();
  const file = loc.dbPath;
  const size = fs.existsSync(/* turbopackIgnore: true */ file) ? fs.statSync(/* turbopackIgnore: true */ file).size : 0;
  const refData = referenceDataStatus(db);
  const migrations = db.all<{ id: number; hash: string; created_at: number }>(sql`select id, hash, created_at from __drizzle_migrations order by id`);
  const model = getModelService().status();
  return (
    <div>
      <PageHeader title="Settings, data and policies" subtitle="Where your data lives, how to back it up, what leaves this machine (nothing, in this release), and how the legal plugins fit in." />
      <DataLocationNotice loc={loc} />
      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <section className="panel" aria-labelledby="settings-data-h">
          <h2 id="settings-data-h" className="panel-title mb-3">Local data</h2>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted">Database file</dt><dd className="break-all font-mono text-xs" data-testid="db-path">{displayPath(file)}</dd>
            <dt className="text-muted">Chosen by</dt><dd>{LOCATION_SOURCE[loc.source]}</dd>
            <dt className="text-muted">Client matters</dt><dd className="break-all font-mono text-xs">{displayPath(loc.mattersDir)}</dd>
            <dt className="text-muted">Backups</dt><dd className="break-all font-mono text-xs">{displayPath(loc.backupsDir)}</dd>
            <dt className="text-muted">Generated reports</dt><dd className="break-all font-mono text-xs">{displayPath(loc.reportsDir)}</dd>
            <dt className="text-muted">Size</dt><dd>{(size / 1024).toFixed(0)} KB</dd>
            <dt className="text-muted">Migrations applied</dt><dd>{migrations.length}</dd>
            <dt className="text-muted">Reference data</dt>
            <dd data-testid="reference-data-status">
              version {refData.applied ?? "not applied"}{refData.upToDate ? " (current)" : ` (shipped: ${refData.current})`}
              {refData.pending ? <> · <Link className="link" href="/library/updates">{refData.pending} update(s) awaiting your decision</Link></> : " · no update awaiting a decision"}
              {refData.refused ? <> · <Link className="link" href="/library/updates">{refData.refused} update(s) refused by the legal-status guard</Link></> : null}
            </dd>
          </dl>
          <h3 className="h3 mt-5 mb-1.5">Backup and export</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li><a className="link" href="/api/export/backup">Download a full JSON backup of the study database</a> (every table; client matters are not in it).</li>
            <li>Or run <code>npm run backup</code> to copy the study SQLite file to <code>{displayPath(loc.backupsDir)}</code> using SQLite&apos;s online backup.</li>
            <li>Client matters are separate files: back up, export or delete each one on the <Link className="link" href="/matters">Client matters</Link> page, or run <code>npm run backup -- --matter &lt;slug&gt;</code>.</li>
            <li>
              <a className="link" href="/api/export/library">Library (JSON)</a> ·{" "}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler, not a page */}
              <a className="link" href="/api/export/written">Written work (Markdown)</a> ·{" "}
              <a className="link" href="/api/export/journal">Journal (Markdown)</a>
            </li>
          </ul>
        </section>
        <section className="panel" aria-labelledby="settings-model-h">
          <h2 id="settings-model-h" className="panel-title mb-3">Model integration and data leaving this machine</h2>
          <p className="text-sm" data-testid="model-status"><Pill tone={model.enabled ? "warn" : "ok"}>{model.enabled ? "enabled" : "not called from the app"}</Pill> {model.enabled ? "" : model.reason}</p>
          <p className="mt-2 text-sm text-muted">The app server sends nothing to any external service. Data leaves this machine only through commands you run in a terminal: the source refresh and discovery run (official endpoints, nothing about you or your records), <code>npm run repo:fetch</code> (GitHub), and <code>npm run assist</code> (the Anthropic API: finding metadata and redacted snippets of one scan, printed in full before you confirm the send). Links to official sources open in your browser. Claude Code (a separate program) and the legal plugins act only when you run them in a terminal session.</p>
        </section>
      </div>
      <Section title="Source verification policy" id="source-policy">
        <div className="panel">
          <ul className="space-y-1.5 text-sm">
            {VERIFICATION_STATUSES.map((v) => <li key={v}><VerificationBadge status={v} /> <strong>{VERIFICATION_LABELS[v]}:</strong> {VERIFICATION_DEFINITIONS[v]}</li>)}
          </ul>
          <p className="mt-3 text-sm text-muted">A status is never set to VERIFIED automatically. Imports always arrive UNVERIFIED. Verification is recorded per record and per provision, and every decision is kept in the record&apos;s history; an obligation&apos;s basis is VERIFIED only when every provision it cites is. Re-verification warnings come from the recorded verification date and interval; freshness warnings (changed since verified, check failing or overdue, manual check due) come from the checks recorded by <code>npm run sources:refresh</code>, by hand or from reference data, and never change a status. The app itself makes no network requests. Full policy: <code>docs/SOURCE_POLICY.md</code>.</p>
        </div>
      </Section>
      <Section title="Claude for Legal plugins" id="plugins">
        <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table">
            <thead><tr><th>Plugin</th><th>Status on this machine (checked 2026-11-01)</th><th>Workflow with this project</th></tr></thead>
            <tbody>{PLUGINS.map((p) => <tr key={p.name}><td className="font-mono text-xs">{p.name}</td><td>{p.status === "installed" ? <Pill tone="ok">installed</Pill> : <Pill tone="warn">not installed</Pill>}</td><td className="text-sm">{p.use}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Plugins run inside Claude Code, not inside this web application. Plugin output is a draft for attorney review; import it with provenance and verify before relying on it. Each Lab matter maps to a plugin matter workspace with the same slug (editable on the Matters page): keep client plugin outputs in that plugin matter folder or in the Lab matter&apos;s <code>files/</code> folder, never in the repository. Details: <code>docs/MATTERS.md</code> and <code>docs/COMPLIANCE_WORKFLOWS.md</code>.</p>
      </Section>
    </div>
  );
}
