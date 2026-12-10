import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { GlassLinkButton } from "@/components/ui/GlassLinks";
import path from "node:path";
import { displayPath, resolveDataLocation } from "@/lib/db/data-dir";
import { getMatterStore, resolveWorkspace } from "@/lib/db/workspace";
import { listSystems } from "@/lib/services/compliance";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Pill } from "@/components/ui/Badges";
import { backupMatterAction, deleteMatterAction, setMatterStatusAction, switchWorkspaceAction, updateMatterAction } from "@/app/actions/matters";

export const metadata = { title: "Client matters" };

export default async function MattersPage() {
  const store = getMatterStore();
  const matters = store.list();
  const active = await resolveWorkspace();
  return (
    <div>
      <PageHeader
        title="Client matters"
        subtitle="Each matter has its own SQLite file, so one client's records can be backed up, exported, returned or deleted on their own. The study workspace (learning progress, the library and the fictional case) is a separate database and never holds client records."
        actions={
          <GlassLinkButton href="/matters/new" primary testId="new-matter">
            New matter (startup intake)
          </GlassLinkButton>
        }
      />
      <Section title="Active workspace">
        <div className="card flex flex-wrap items-center justify-between gap-3 text-sm">
          <span data-testid="active-workspace">{active.kind === "matter" ? `Matter: ${active.info.name} (${active.key})` : "Study workspace (fictional teaching data)"}</span>
          {active.kind === "matter" ? (
            <ActionForm action={switchWorkspaceAction}>
              <input type="hidden" name="ws" value="study" />
              <button className="btn" type="submit" data-testid="switch-to-study">Switch to the study workspace</button>
            </ActionForm>
          ) : null}
        </div>
        <p className="mt-2 break-all text-xs text-muted">Matter files live in <code>{displayPath(store.dir)}</code>; backups go to <code>{displayPath(path.join(resolveDataLocation().backupsDir, "matters"))}</code>.</p>
      </Section>
      <Section title={`Matters (${matters.length})`}>
        {matters.length === 0 ? (
          <EmptyState title="No client matters yet">
            A matter opens with the startup intake and gets its own database file; its systems, obligations and evidence never mix with the study workspace.
          </EmptyState>
        ) : null}
        <div className="space-y-4" data-testid="matters-list">
          {matters.map((m) => {
            const systems = listSystems(store.db(m.slug)).length;
            const isActive = active.kind === "matter" && active.key === m.slug;
            return (
              <div key={m.slug} className="card space-y-3" data-testid={`matter-${m.slug}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">
                      {m.name} <span className="font-mono text-xs text-muted">{m.slug}</span>
                    </div>
                    <div className="text-xs text-muted">
                      Client: {m.clientName || "—"} · {systems} system(s) · {(m.sizeBytes / 1024).toFixed(0)} KB · opened {m.createdAt.slice(0, 10)}
                      {m.closedAt ? ` · closed ${m.closedAt.slice(0, 10)}` : ""} · plugin workspace <code>{m.pluginMatterSlug}</code>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={m.status === "open" ? "ok" : "neutral"}>{m.status}</Pill>
                    {m.confidentiality === "heightened" ? <Pill tone="warn">heightened confidentiality</Pill> : null}
                    {isActive ? <Pill tone="warn">active</Pill> : (
                      <ActionForm action={switchWorkspaceAction}>
                        <input type="hidden" name="ws" value={m.slug} />
                        <button className="btn" type="submit" data-testid={`switch-${m.slug}`}>Switch to this matter</button>
                      </ActionForm>
                    )}
                    <ActionForm action={setMatterStatusAction}>
                      <input type="hidden" name="slug" value={m.slug} />
                      <input type="hidden" name="status" value={m.status === "open" ? "closed" : "open"} />
                      <button className="btn" type="submit">{m.status === "open" ? "Close (read-only)" : "Reopen"}</button>
                    </ActionForm>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link className="link" href={`/matters/${m.slug}`} data-testid={`progress-${m.slug}`}>Progress by system</Link>
                  <Link className="link" href={`/compliance/reports?ws=${m.slug}`} data-testid={`reports-${m.slug}`}>Reports</Link>
                  {m.confidentiality === "heightened" ? null : (
                    <>
                      <a className="link" href={`/api/matters/${m.slug}/backup`} data-testid={`download-${m.slug}`}>Download matter file (.sqlite)</a>
                      <a className="link" href={`/api/matters/${m.slug}/export`}>Export JSON</a>
                    </>
                  )}
                  <a className="link" href={`/api/export/plugin-inventory?ws=${m.slug}`}>Export ai-systems.yaml</a>
                </div>
                {m.confidentiality === "heightened" ? (
                  <div className="space-y-2 text-sm" data-testid={`heightened-download-${m.slug}`}>
                    <p className="text-xs text-muted">Heightened confidentiality: retype the slug <code>{m.slug}</code> to download this matter&apos;s file. Report file names leave out the client&apos;s and the systems&apos; names.</p>
                    {(["backup", "export"] as const).map((kind) => (
                      <form key={kind} method="get" action={`/api/matters/${m.slug}/${kind}`} className="flex flex-wrap items-center gap-2">
                        <input name="confirm" className="input max-w-xs font-mono" autoComplete="off" aria-label={`Retype ${m.slug} to ${kind === "backup" ? "download the matter file" : "export JSON"}`} />
                        <button type="submit" className="btn" data-testid={`${kind === "backup" ? "download" : "export"}-${m.slug}`}>{kind === "backup" ? "Download matter file (.sqlite)" : "Export JSON"}</button>
                      </form>
                    ))}
                  </div>
                ) : null}
                <ActionForm action={backupMatterAction} className="text-sm">
                  <input type="hidden" name="slug" value={m.slug} />
                  <SubmitButton primary={false}>Back up this matter file</SubmitButton>
                </ActionForm>
                <details>
                  <summary className="cursor-pointer text-sm">Edit matter details</summary>
                  <ActionForm action={updateMatterAction} className="mt-2 grid gap-2 sm:grid-cols-2">
                    <input type="hidden" name="slug" value={m.slug} />
                    <input name="name" className="input" defaultValue={m.name} aria-label="Matter name" required />
                    <input name="clientName" className="input" defaultValue={m.clientName} aria-label="Client name" placeholder="Client name" />
                    <input name="preparedBy" className="input" defaultValue={m.preparedBy} aria-label="Prepared by" placeholder="Prepared by" />
                    <input name="pluginMatterSlug" className="input font-mono" defaultValue={m.pluginMatterSlug} aria-label="Plugin matter slug" />
                    <select name="confidentiality" className="input" defaultValue={m.confidentiality} aria-label="Confidentiality">
                      <option value="standard">Standard</option>
                      <option value="heightened">Heightened</option>
                    </select>
                    <textarea name="description" className="input sm:col-span-2" rows={2} defaultValue={m.description} aria-label="Description" />
                    <div><SubmitButton primary={false}>Save details</SubmitButton></div>
                  </ActionForm>
                </details>
                <details>
                  <summary className="cursor-pointer text-sm text-bad">Delete this matter permanently</summary>
                  <ActionForm action={deleteMatterAction} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="slug" value={m.slug} />
                    <label className="text-sm" htmlFor={`confirm-${m.slug}`}>
                      Deletes <code>{m.slug}/</code> and every record in it; other matters and the study workspace are untouched. Type <code>{m.slug}</code> to confirm:
                    </label>
                    <input id={`confirm-${m.slug}`} name="confirm" className="input max-w-xs font-mono" autoComplete="off" aria-label={`Confirm deletion of ${m.slug}`} />
                    <SubmitButton primary={false}>Delete matter</SubmitButton>
                  </ActionForm>
                </details>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
