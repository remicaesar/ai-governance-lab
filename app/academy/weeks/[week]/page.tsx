import Link from "next/link";
import { notFound } from "next/navigation";
import { caseHref } from "@/lib/content/cases";
import { getDb } from "@/lib/db";
import { getWeek, getLesson, getTracks } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { listLessonProgress } from "@/lib/services/progress";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Pill, VerificationBadge } from "@/components/ui/Badges";

export default async function WeekPage({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  const w = getWeek(Number(week));
  if (!w) notFound();
  const db = getDb();
  const sources = getSourcesByIds(db, w.readings.map((r) => r.sourceId));
  const progress = new Map(listLessonProgress(db).map((p) => [p.lessonSlug, p]));
  const tracks = getTracks().filter((t) => w.tracks.includes(t.id));
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/academy" className="link">Academy</Link>}
        title={`Week ${w.number}: ${w.title}`}
        subtitle={w.status === "full" ? "Full content: lessons, quizzes and a case exercise." : "Outline and source index. Deep content for this week is built from verified sources when you reach it — nothing here is pre-invented."}
        actions={w.status === "full" ? <Pill tone="ok">Full content</Pill> : <Pill>Outline</Pill>}
      />
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {w.lessons.length ? (
            <Section title="Lessons">
              <ol className="space-y-2">
                {w.lessons.map((slug, i) => {
                  const l = getLesson(slug);
                  const p = progress.get(slug);
                  return (
                    <li key={slug} className="card">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/academy/lessons/${slug}`} className="link font-semibold" data-testid={`lesson-link-${i + 1}`}>
                          {i + 1}. {l?.title ?? slug}
                        </Link>
                        {p?.status === "completed" ? <Pill tone="ok">Completed</Pill> : p ? <Pill tone="info">In progress</Pill> : <Pill>Not started</Pill>}
                      </div>
                      {l ? <p className="mt-1 text-xs text-muted">~{l.estimatedMinutes} min · {l.objectives.length} objectives · quiz {l.quizId ? "yes" : "no"}</p> : null}
                    </li>
                  );
                })}
              </ol>
            </Section>
          ) : null}
          <Section title="Objectives">
            <ul className="list-disc space-y-1 pl-5 text-sm">{w.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          </Section>
          <Section title="Topics">
            <p className="text-sm">{w.topics.join(" · ")}</p>
          </Section>
          <Section title="Practical exercises">
            <ul className="list-disc space-y-1 pl-5 text-sm">{w.exercises.map((o) => <li key={o}>{o}</li>)}</ul>
          </Section>
          <Section title="Assignment and deliverable">
            <div className="card text-sm">
              <p className="font-semibold">{w.assignment.title}</p>
              {w.assignment.exerciseRef ? (
                <p className="mt-1">
                  <Link className="link" href={caseHref(w.assignment.exerciseRef.caseId, w.assignment.exerciseRef.exerciseId)}>
                    Open the case exercise →
                  </Link>
                </p>
              ) : null}
              <p className="mt-2 text-muted">Expected deliverable: {w.deliverable}</p>
            </div>
          </Section>
          <Section title="Self-assessment criteria">
            <ul className="list-disc space-y-1 pl-5 text-sm">{w.selfAssessment.map((o) => <li key={o}>{o}</li>)}</ul>
          </Section>
        </div>
        <aside>
          <Section title="Reading recommendations">
            <ul className="space-y-2 text-sm">
              {w.readings.map((r) => {
                const s = sources.get(r.sourceId);
                return (
                  <li key={r.sourceId} className="card">
                    {s ? (
                      <>
                        <Link href={`/library/${s.id}`} className="link">
                          {s.title}
                        </Link>
                        <div className="mt-1">
                          <VerificationBadge status={s.verificationStatus} />
                        </div>
                      </>
                    ) : (
                      <span className="text-bad">Missing library record: {r.sourceId}</span>
                    )}
                    {r.note ? <p className="mt-1 text-xs text-muted">{r.note}</p> : null}
                  </li>
                );
              })}
            </ul>
          </Section>
          <Section title="Prerequisites">
            <ul className="list-disc pl-5 text-sm">{w.prerequisites.map((p) => <li key={p}>{p}</li>)}</ul>
          </Section>
          <Section title="Tracks">
            <ul className="text-sm">{tracks.map((t) => <li key={t.id}>Track {t.number}: {t.title}</li>)}</ul>
          </Section>
        </aside>
      </div>
    </div>
  );
}
