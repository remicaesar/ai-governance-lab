import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import * as r from "@/lib/services/research";
import { listSources } from "@/lib/services/library";
import { RESEARCH_STAGES, RESEARCH_STAGE_LABELS, type ResearchStage } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addFeedbackAction, addMilestoneAction, addNoteAction, linkSourceAction, saveDraftAction, setSourceReviewAction, toggleMilestoneAction, updateProjectAction } from "@/app/actions/research";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ stage?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const p = r.getProject(db, Number(id));
  if (!p) notFound();
  const stage = (RESEARCH_STAGES as readonly string[]).includes(sp.stage ?? "") ? (sp.stage as ResearchStage) : (p.stage as ResearchStage);
  const g = r.STAGE_GUIDANCE[stage];
  const sources = r.projectSources(db, p.id);
  const drafts = r.listDrafts(db, p.id);
  const feedback = r.listFeedback(db, p.id);
  const milestones = r.listMilestones(db, p.id);
  const notes = r.listNotes(db, p.id);
  const linked = new Set(sources.map((s) => s.source.id));
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/research" className="link">Research Studio</Link>}
        title={p.title}
        subtitle={`${p.theme || "No theme"} · current stage: ${RESEARCH_STAGE_LABELS[p.stage as ResearchStage]}`}
        actions={<a className="btn-primary" href={`/api/export/research/${p.id}`}>Export Markdown</a>}
      />
      <nav aria-label="Research stages" className="mb-6">
        <ol className="flex flex-wrap gap-1 text-xs">
          {RESEARCH_STAGES.map((s, i) => (
            <li key={s}>
              <Link href={`/research/${p.id}?stage=${s}`} aria-current={s === stage ? "step" : undefined} className={`block rounded px-2 py-1 ${s === stage ? "bg-accent text-accent-contrast" : s === p.stage ? "border border-accent text-accent" : "bg-surface-2 text-muted"}`}>
                {i + 1}. {RESEARCH_STAGE_LABELS[s]}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          <Section title={`Stage: ${RESEARCH_STAGE_LABELS[stage]}`}>
            <p className="notice mb-3">{g.prompt}</p>
            {g.field ? (
              <ActionForm action={updateProjectAction} className="space-y-2">
                <input type="hidden" name="id" value={p.id} />
                <label className="sr-only" htmlFor="field">{RESEARCH_STAGE_LABELS[stage]}</label>
                <textarea id="field" name={g.field} rows={stage === "outline" || stage === "final" || stage === "literature_review" ? 16 : 8} className="input font-serif" defaultValue={String(p[g.field] ?? "")} />
                {stage === "question" ? (
                  <>
                    <label className="label" htmlFor="hyp">Hypotheses</label>
                    <textarea id="hyp" name="hypotheses" rows={4} className="input" defaultValue={p.hypotheses} />
                  </>
                ) : null}
                <SubmitButton>Save</SubmitButton>
              </ActionForm>
            ) : null}
            {stage === "sources" ? (
              <div>
                <div className="mb-4 overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
                <table className="table">
                  <thead><tr><th>Source</th><th>Role</th><th>Reading</th><th>Status</th></tr></thead>
                  <tbody>
                    {sources.map(({ link, source }) => (
                      <tr key={source.id}>
                        <td><Link className="link" href={`/library/${source.id}`}>{source.title}</Link>{link.note ? <div className="text-xs text-muted">{link.note}</div> : null}</td>
                        <td className="text-xs">{link.role}</td>
                        <td>
                          <ActionForm action={setSourceReviewAction} className="flex gap-1">
                            <input type="hidden" name="projectId" value={p.id} />
                            <input type="hidden" name="sourceId" value={source.id} />
                            <select name="reviewStatus" defaultValue={link.reviewStatus} className="input py-0.5 text-xs" aria-label="Reading status">
                              <option value="to_read">to read</option><option value="read">read</option><option value="annotated">annotated</option>
                            </select>
                            <button className="btn py-0.5 text-xs" type="submit">Set</button>
                          </ActionForm>
                        </td>
                        <td><VerificationBadge status={source.verificationStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                <ActionForm action={linkSourceAction} className="grid gap-2 md:grid-cols-3">
                  <input type="hidden" name="projectId" value={p.id} />
                  <select name="sourceId" className="input md:col-span-2" aria-label="Library source">
                    {listSources(db).filter((s) => !linked.has(s.id)).map((s) => <option key={s.id} value={s.id}>[{s.verificationStatus}] {s.title.slice(0, 90)}</option>)}
                  </select>
                  <select name="role" className="input" aria-label="Role"><option>primary</option><option>secondary</option><option>background</option></select>
                  <input name="note" className="input md:col-span-2" placeholder="Why this source matters" aria-label="Note" />
                  <div><SubmitButton primary={false}>Link source</SubmitButton></div>
                </ActionForm>
                <p className="mt-2 text-xs text-muted">Need a source that is not in the library? <Link className="link" href="/library/new">Add it</Link> (it starts UNVERIFIED).</p>
              </div>
            ) : null}
            {stage === "draft" ? (
              <div>
                <ActionForm action={saveDraftAction} className="space-y-2">
                  <input type="hidden" name="projectId" value={p.id} />
                  <label className="sr-only" htmlFor="draft">Draft</label>
                  <textarea id="draft" name="body" rows={20} className="input font-serif" defaultValue={drafts[0]?.body ?? ""} />
                  <SubmitButton>Save as new draft version</SubmitButton>
                </ActionForm>
                <ul className="mt-3 text-sm">{drafts.map((d) => <li key={d.id}>v{d.version} · {d.createdAt.slice(0, 16).replace("T", " ")} · {d.body.trim().split(/\s+/).length} words</li>)}</ul>
              </div>
            ) : null}
            {stage === "review" ? (
              <div>
                <ActionForm action={addFeedbackAction} className="grid gap-2 md:grid-cols-3">
                  <input type="hidden" name="projectId" value={p.id} />
                  <input name="reviewer" className="input" placeholder="Reviewer name (or 'self')" aria-label="Reviewer" required />
                  <select name="draftVersion" className="input" aria-label="Draft version"><option value="">— general —</option>{drafts.map((d) => <option key={d.id} value={d.version}>v{d.version}</option>)}</select>
                  <textarea name="body" rows={4} className="input md:col-span-3" placeholder="Feedback" aria-label="Feedback" required />
                  <div><SubmitButton>Record feedback</SubmitButton></div>
                </ActionForm>
                <ul className="mt-4 space-y-2">{feedback.map((f) => <li key={f.id} className="card text-sm"><strong>{f.reviewer}</strong> <span className="text-xs text-muted">{f.createdAt.slice(0, 10)}{f.draftVersion ? ` · v${f.draftVersion}` : ""}</span><p className="whitespace-pre-wrap">{f.body}</p></li>)}</ul>
              </div>
            ) : null}
          </Section>
          <ActionForm action={updateProjectAction} className="flex items-center gap-2">
            <input type="hidden" name="id" value={p.id} />
            <label htmlFor="stage" className="text-sm">Project stage</label>
            <select id="stage" name="stage" defaultValue={p.stage} className="input w-auto">{RESEARCH_STAGES.map((s) => <option key={s} value={s}>{RESEARCH_STAGE_LABELS[s]}</option>)}</select>
            <SubmitButton primary={false}>Set stage</SubmitButton>
          </ActionForm>
        </div>
        <aside className="space-y-6">
          <Section title="Writing milestones">
            <ul className="mb-2 space-y-1 text-sm">
              {milestones.map((m) => (
                <li key={m.id}>
                  <ActionForm action={toggleMilestoneAction} className="flex items-center gap-2">
                    <input type="hidden" name="projectId" value={p.id} />
                    <input type="hidden" name="milestoneId" value={m.id} />
                    <input type="hidden" name="done" value={m.completedAt ? "0" : "1"} />
                    <button type="submit" className="btn px-1.5 py-0 text-xs" aria-label={m.completedAt ? `Mark not done: ${m.title}` : `Mark done: ${m.title}`}>{m.completedAt ? "✓" : "○"}</button>
                    <span className={m.completedAt ? "line-through text-muted" : ""}>{m.title}{m.dueDate ? ` (due ${m.dueDate})` : ""}</span>
                  </ActionForm>
                </li>
              ))}
            </ul>
            <ActionForm action={addMilestoneAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="projectId" value={p.id} />
              <input name="title" className="input flex-1" placeholder="New milestone" aria-label="Milestone" />
              <input name="dueDate" className="input w-32" placeholder="YYYY-MM-DD" aria-label="Due date" />
              <SubmitButton primary={false}>Add</SubmitButton>
            </ActionForm>
          </Section>
          <Section title="Research notes">
            <ActionForm action={addNoteAction} className="mb-3 space-y-2">
              <input type="hidden" name="projectId" value={p.id} />
              <textarea name="body" rows={3} className="input" aria-label="Note" />
              <SubmitButton primary={false}>Add note</SubmitButton>
            </ActionForm>
            <ul className="space-y-2">{notes.map((n) => <li key={n.id} className="card text-sm whitespace-pre-wrap"><div className="text-xs text-muted">{n.createdAt.slice(0, 16).replace("T", " ")}</div>{n.body}</li>)}</ul>
          </Section>
        </aside>
      </div>
    </div>
  );
}
