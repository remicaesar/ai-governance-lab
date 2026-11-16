import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getWrittenWork, listRevisions } from "@/lib/services/progress";
import { getSourcesByIds } from "@/lib/services/library";
import { workContext } from "@/lib/services/work-context";
import { getModelService } from "@/lib/services/llm";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { VerificationBadge } from "@/components/ui/Badges";
import { saveFeedbackAction, togglePortfolioAction } from "@/app/actions/learning";

export default async function WorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const w = getWrittenWork(db, Number(id));
  if (!w) notFound();
  const ctx = workContext(w);
  const revisions = listRevisions(db, w.id);
  const sources = getSourcesByIds(db, ctx.sourceIds);
  const model = getModelService().status();
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/portfolio" className="link">Portfolio</Link>}
        title={w.title}
        subtitle={
          <>
            {ctx.label} · {w.wordCount} words · last saved {w.updatedAt.slice(0, 16).replace("T", " ")} UTC ·{" "}
            <Link className="link" href={ctx.href}>
              edit in context
            </Link>
          </>
        }
        actions={
          <>
            <a className="btn-primary" href={`/api/export/written/${w.id}`} data-testid="export-md">
              Export to Markdown
            </a>
            <ActionForm action={togglePortfolioAction}>
              <input type="hidden" name="workId" value={w.id} />
              <input type="hidden" name="inPortfolio" value={w.inPortfolio ? "0" : "1"} />
              <button className="btn" type="submit">
                {w.inPortfolio ? "Remove from portfolio selection" : "Add to portfolio selection"}
              </button>
            </ActionForm>
          </>
        }
      />
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          {ctx.prompt ? (
            <Section title="Assignment">
              <p className="text-sm">{ctx.prompt}</p>
            </Section>
          ) : null}
          <Section title="Answer">
            <div className="card prose-academic whitespace-pre-wrap">{w.body}</div>
          </Section>
          <Section title={`Revision history (${revisions.length})`}>
            <ul className="text-sm">
              {revisions.map((r, i) => (
                <li key={r.id} className="border-b border-line py-1">
                  v{revisions.length - i} · {r.savedAt.slice(0, 16).replace("T", " ")} UTC · {r.wordCount} words
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <aside className="space-y-6">
          <Section title="Assessment">
            <p className="mb-2 text-xs text-muted">Self-assessment against the rubric, and/or feedback from a named reviewer. {model.enabled ? "" : "Model-assisted feedback is disabled: no model is configured, so no AI grade is shown."}</p>
            <ActionForm action={saveFeedbackAction} className="space-y-3">
              <input type="hidden" name="workId" value={w.id} />
              {ctx.rubric.map((r) => (
                <div key={r.id}>
                  <label className="label" htmlFor={`rubric_${r.id}`}>
                    {r.criterion} (0–{r.maxScore})
                  </label>
                  <input id={`rubric_${r.id}`} name={`rubric_${r.id}`} type="number" min={0} max={r.maxScore} step={1} className="input w-24" defaultValue={w.rubricSelfScores[r.id] ?? ""} />
                  <p className="text-xs text-muted">{r.description}</p>
                </div>
              ))}
              <div>
                <label className="label" htmlFor="reviewer">
                  Reviewer (leave blank or &quot;self&quot; for self-review)
                </label>
                <input id="reviewer" name="reviewer" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="feedback">
                  Feedback
                </label>
                <textarea id="feedback" name="feedback" rows={5} className="input" defaultValue={w.feedback} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="submitted" value="1" defaultChecked={w.status === "submitted"} /> Mark as final (submitted)
              </label>
              <SubmitButton>Save assessment</SubmitButton>
            </ActionForm>
          </Section>
          {ctx.sourceIds.length ? (
            <Section title="Source references">
              <ul className="space-y-1 text-sm">
                {ctx.sourceIds.map((sid) => {
                  const s = sources.get(sid);
                  return (
                    <li key={sid} className="flex justify-between gap-2">
                      <Link className="link" href={`/library/${sid}`}>
                        {s?.title ?? sid}
                      </Link>
                      {s ? <VerificationBadge status={s.verificationStatus} /> : null}
                    </li>
                  );
                })}
              </ul>
            </Section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
