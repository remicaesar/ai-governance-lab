import Link from "next/link";
import { getDb } from "@/lib/db";
import { getCase } from "@/lib/content/cases";
import { getSourcesByIds } from "@/lib/services/library";
import { findWrittenWork, getOpenSession, lastCompletedSession, listRevisions } from "@/lib/services/progress";
import { getExampleSystem } from "@/lib/services/compliance";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Markdown } from "@/components/ui/Markdown";
import { ExampleBadge, VerificationBadge } from "@/components/ui/Badges";
import { WrittenWorkEditor } from "@/components/learning/WrittenWorkEditor";
import { SessionPanel } from "@/components/learning/SessionPanel";

export const metadata = { title: "Case study: fintech credit scoring" };

export default function CaseStudyPage() {
  const c = getCase("fintech-credit-scoring")!;
  const db = getDb();
  const system = getExampleSystem(db, "fintech-credit-scoring");
  const open = getOpenSession(db);
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/compliance" className="link">Compliance Lab</Link>}
        title={c.title}
        subtitle={`Fictional teaching scenario, facts as of ${c.asOf}. It connects Week 1 of the Academy to the Compliance Lab.`}
        actions={
          <>
            <ExampleBadge />
            {system ? (
              <Link href={`/compliance/systems/${system.id}?ws=study`} className="btn">
                Open the system record →
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <Markdown>{c.body}</Markdown>
          {c.exercises.map((ex) => {
            const saved = findWrittenWork(db, "case_study", c.id, ex.id);
            const revisions = saved ? listRevisions(db, saved.id).length : 0;
            const sources = getSourcesByIds(db, ex.sourceIds);
            return (
              <section key={ex.id} id={ex.id} className="mt-10 border-t border-line pt-6">
                <h2 className="h2">{ex.title}</h2>
                <p className="mt-2 max-w-3xl">{ex.prompt}</p>
                <details className="mt-3 max-w-3xl text-sm">
                  <summary className="cursor-pointer text-accent">Guiding questions (open after a first attempt)</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5">{ex.guidance.map((g) => <li key={g}>{g}</li>)}</ul>
                </details>
                <div className="mt-4">
                  <WrittenWorkEditor contextType="case_study" contextId={c.id} exerciseId={ex.id} initialBody={saved?.body ?? ""} lastSaved={saved?.updatedAt ?? null} label="Your issue-spotting memo" />
                  {saved ? (
                    <p className="mt-2 text-sm">
                      {revisions} saved revision(s).{" "}
                      <Link className="link" href={`/portfolio/${saved.id}`}>
                        Self-assess against the rubric, add feedback or export to Markdown →
                      </Link>
                    </p>
                  ) : null}
                </div>
                <h3 className="h3 mt-6 mb-2">Rubric</h3>
                <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Criterion</th>
                      <th>What good looks like</th>
                      <th>Max</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ex.rubric.map((r) => (
                      <tr key={r.id}>
                        <td className="font-medium">{r.criterion}</td>
                        <td>{r.description}</td>
                        <td>{r.maxScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                <p className="mt-1 text-xs text-muted">Open-ended work is not machine-graded. Use the rubric to self-assess or record a named reviewer&apos;s feedback. No AI grade is produced because no model is configured.</p>
                <h3 className="h3 mt-6 mb-2" id="sources">
                  Source references
                </h3>
                <ul className="space-y-1 text-sm" data-testid="case-sources">
                  {ex.sourceIds.map((id) => {
                    const s = sources.get(id);
                    return (
                      <li key={id} className="flex items-start justify-between gap-2 border-b border-line py-1">
                        {s ? (
                          <Link href={`/library/${id}`} className="link">
                            {s.title}
                          </Link>
                        ) : (
                          <span className="text-bad">Missing: {id}</span>
                        )}
                        {s ? <VerificationBadge status={s.verificationStatus} /> : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        <aside className="min-w-0 space-y-6">
          <Section title="Study session">
            <SessionPanel open={open} lastCompleted={lastCompletedSession(db)} defaultFocus="Week 1: fintech case issue-spotting" />
          </Section>
          <Section title="Related records">
            <ul className="space-y-1 text-sm">
              {system ? (
                <>
                  <li>
                    <Link className="link" href={`/compliance/systems/${system.id}?ws=study`}>
                      AI inventory record
                    </Link>
                  </li>
                  <li>
                    <Link className="link" href={`/compliance/systems/${system.id}?tab=obligations&ws=study`}>
                      Obligations matrix (draft)
                    </Link>
                  </li>
                  <li>
                    <Link className="link" href={`/compliance/systems/${system.id}?tab=impact&ws=study`}>
                      Impact assessment exercise
                    </Link>
                  </li>
                  <li>
                    <Link className="link" href={`/compliance/wizard?system=${system.id}&ws=study`}>
                      Run the risk assessment wizard
                    </Link>
                  </li>
                </>
              ) : (
                <li className="text-muted">Example records not found.</li>
              )}
              <li>
                <Link className="link" href="/academy/weeks/1">
                  Week 1 lessons
                </Link>
              </li>
            </ul>
          </Section>
        </aside>
      </div>
    </div>
  );
}
