import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getCase, type CaseExercise, type ExerciseLinkTarget } from "@/lib/content/cases";
import { getSourcesByIds } from "@/lib/services/library";
import { findWrittenWork, getOpenSession, lastCompletedSession, listRevisions } from "@/lib/services/progress";
import { caseRecords } from "@/lib/services/case-packs";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Markdown } from "@/components/ui/Markdown";
import { ExampleBadge, VerificationBadge } from "@/components/ui/Badges";
import { WrittenWorkEditor } from "@/components/learning/WrittenWorkEditor";
import { SessionPanel } from "@/components/learning/SessionPanel";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const c = getCase((await params).id);
  return { title: c ? `Case: ${c.title}` : "Case not found" };
}

type Records = ReturnType<typeof caseRecords>;

/** Where an exercise link leads in the study workspace, or null when its record is not (or no longer) in the database. */
function linkHref(records: Records, target: ExerciseLinkTarget, systemKey: string | undefined): string | null {
  if (target === "organization") return records.organizationId ? `/compliance/orgs/${records.organizationId}?ws=study` : null;
  const sys = systemKey ? records.systems.get(systemKey) : undefined;
  if (!sys) return null;
  if (target === "wizard") return `/compliance/wizard?system=${sys.id}&ws=study`;
  return `/compliance/systems/${sys.id}?tab=${target}&ws=study`;
}

function ExerciseLinks({ ex, records }: { ex: CaseExercise; records: Records }) {
  if (!ex.links.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2" data-testid="exercise-links">
      {ex.links.map((l) => {
        const href = linkHref(records, l.target, l.system);
        return href ? (
          <Link key={l.label} href={href} className="btn">
            {l.label} →
          </Link>
        ) : (
          <span key={l.label} className="text-sm text-muted">
            {l.label}: record not found in the study workspace
          </span>
        );
      })}
    </div>
  );
}

export default async function CasePage({ params }: Props) {
  const c = getCase((await params).id);
  if (!c) notFound();
  const db = getDb();
  const records = caseRecords(db, c.id);
  const open = getOpenSession(db);
  const weeks = [...new Set(c.exercises.map((e) => e.week))].sort((a, b) => a - b);
  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href="/compliance" className="link">Compliance Lab</Link> · <Link href="/compliance/cases" className="link">Cases</Link>
          </>
        }
        title={c.title}
        subtitle={`Fictional teaching scenario, facts as of ${c.asOf}. Exercises for Academy week${weeks.length > 1 ? "s" : ""} ${weeks.join(", ")}.`}
        actions={
          <>
            <ExampleBadge />
            {records.organizationId ? (
              <Link href={`/compliance/orgs/${records.organizationId}?ws=study`} className="btn">
                Open the organisation record →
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
              <section key={ex.id} id={ex.id} className="mt-10 border-t border-line pt-6" data-testid={`exercise-${ex.id}`}>
                <p className="text-xs text-muted">
                  <Link className="link" href={`/academy/weeks/${ex.week}`}>Week {ex.week}</Link>
                </p>
                <h2 className="h2">{ex.title}</h2>
                <p className="mt-2 max-w-3xl">{ex.prompt}</p>
                <ExerciseLinks ex={ex} records={records} />
                <details className="mt-3 max-w-3xl text-sm">
                  <summary className="cursor-pointer text-accent">Guiding questions (open after a first attempt)</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5">{ex.guidance.map((g) => <li key={g}>{g}</li>)}</ul>
                </details>
                <div className="mt-4">
                  <WrittenWorkEditor contextType="case_study" contextId={c.id} exerciseId={ex.id} initialBody={saved?.body ?? ""} lastSaved={saved?.updatedAt ?? null} label={ex.answerLabel} />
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
                <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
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
                <h3 className="h3 mt-6 mb-2">Source references</h3>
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
          <Section title="Exercises">
            <ul className="space-y-1 text-sm">
              {c.exercises.map((ex) => (
                <li key={ex.id}>
                  <a className="link" href={`#${ex.id}`}>
                    Week {ex.week}: {ex.title}
                  </a>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Study session">
            <SessionPanel open={open} lastCompleted={lastCompletedSession(db)} defaultFocus={`Case study: ${c.title}`} />
          </Section>
          <Section title="Records in the Compliance Lab">
            <ul className="space-y-1 text-sm" data-testid="case-records">
              {records.organizationId ? (
                <li>
                  <Link className="link" href={`/compliance/orgs/${records.organizationId}?ws=study`}>
                    Organisation, organisation-level obligations and engagement report
                  </Link>
                </li>
              ) : (
                <li className="text-muted">The case&apos;s organisation record is not in the study workspace (it may have been deleted; restore it from the Deleted records panel).</li>
              )}
              {[...records.systems.values()].map((sys) => (
                <li key={sys.id}>
                  <Link className="link" href={`/compliance/systems/${sys.id}?ws=study`}>
                    {sys.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </aside>
      </div>
    </div>
  );
}
