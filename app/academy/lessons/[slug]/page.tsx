import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getLesson, getQuiz, getTracks } from "@/lib/content/curriculum";
import { getSourcesByIds } from "@/lib/services/library";
import { citationBadges, type CitationBadge } from "@/lib/services/provisions";
import { findWrittenWork, getLessonProgress, listQuizAttempts } from "@/lib/services/progress";
import { COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Markdown } from "@/components/ui/Markdown";
import { Pill, VerificationBadge } from "@/components/ui/Badges";
import { QuizForm } from "@/components/learning/QuizForm";
import { ReadingCheckbox } from "@/components/learning/ReadingCheckbox";
import { WrittenWorkEditor } from "@/components/learning/WrittenWorkEditor";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { saveLessonNotesAction, setLessonCompleteAction } from "@/app/actions/learning";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: getLesson(slug)?.title ?? "Lesson" };
}

export default async function LessonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const lesson = getLesson(slug);
  if (!lesson) notFound();
  const db = getDb();
  const quiz = lesson.quizId ? getQuiz(lesson.quizId) : undefined;
  const progress = getLessonProgress(db, slug);
  const attempts = quiz ? listQuizAttempts(db, quiz.id) : [];
  const allIds = [...lesson.primaryReadings, ...lesson.secondaryReadings, ...lesson.provisions].map((r) => r.sourceId).concat(quiz?.questions.flatMap((q) => (q.sourceRef ? [q.sourceRef.sourceId] : [])) ?? []);
  const sources = getSourcesByIds(db, allIds);
  const track = getTracks().find((t) => t.id === lesson.track);
  const readDone = new Set(progress?.readingsCompleted ?? []);
  const completed = progress?.status === "completed";

  const badge = (b: CitationBadge | null, testId: string) =>
    b ? (
      <span className="inline-flex flex-col items-end gap-0.5" title={b.reason} data-testid={testId} data-scope={b.scope}>
        <VerificationBadge status={b.status} />
        <span className="text-[11px] text-muted">{b.scope === "provision" ? "this provision" : "whole record"}</span>
      </span>
    ) : null;

  const readingList = (items: typeof lesson.primaryReadings) => {
    const badges = citationBadges(db, items, "reading");
    return (
    <ul className="space-y-2">
      {items.map((r, i) => {
        const s = sources.get(r.sourceId);
        return (
          <li key={r.sourceId} className="card text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {s ? (
                  <Link href={`/library/${s.id}`} className="link">
                    {s.title}
                  </Link>
                ) : (
                  <span className="text-bad">Missing library record: {r.sourceId}</span>
                )}
                <div className="text-xs text-muted">
                  {r.pinpoint}
                  {r.note ? ` — ${r.note}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {badge(badges[i], `reading-status-${r.sourceId}`)}
                <ReadingCheckbox slug={slug} sourceId={r.sourceId} done={readDone.has(r.sourceId)} label={s?.title ?? r.sourceId} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
    );
  };
  const provisionBadges = citationBadges(db, lesson.provisions, "provision");

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={`/academy/weeks/${lesson.week}`} className="link">
              Week {lesson.week}
            </Link>{" "}
            · Lesson {lesson.order} · {track ? `Track ${track.number}: ${track.title}` : lesson.track}
          </>
        }
        title={lesson.title}
        subtitle={
          <span>
            ~{lesson.estimatedMinutes} minutes · Competencies: {lesson.competencies.map((c) => COMPETENCY_LABELS[c]).join(", ")}
          </span>
        }
        actions={completed ? <Pill tone="ok">Completed {progress?.completedAt?.slice(0, 10)}</Pill> : progress ? <Pill tone="info">In progress</Pill> : <Pill>Not started</Pill>}
      />

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <article className="min-w-0">
          <Section title="Before you read: diagnostic questions">
            <p className="mb-2 text-sm text-muted">Write down a short answer to the first question before reading on. Return to the others after the lesson.</p>
            <ol className="list-decimal space-y-1 pl-5 text-sm">{lesson.socraticQuestions.map((q) => <li key={q}>{q}</li>)}</ol>
          </Section>

          <Section title="Learning objectives">
            <ul className="list-disc space-y-1 pl-5 text-sm">{lesson.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          </Section>

          <Section title="Lesson">
            <Markdown>{lesson.body}</Markdown>
          </Section>

          <Section title="Important legal provisions" id="provisions">
            <p className="mb-2 text-xs text-muted">For legislation the status is the cited provision&apos;s own recorded check; a provision with no recorded check shows Unverified. For judgments, papers, frameworks, guidance and executive orders it is the status of the whole record.</p>
            <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
            <table className="table">
              <thead>
                <tr>
                  <th>Provision</th>
                  <th>Why it matters</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {lesson.provisions.map((p, i) => {
                  const s = sources.get(p.sourceId);
                  return (
                    <tr key={p.sourceId + p.pinpoint} data-testid={`provision-row-${p.sourceId}-${p.pinpoint}`}>
                      <td className="whitespace-nowrap">
                        <Link className="link" href={`/library/${p.sourceId}`}>
                          {p.pinpoint}
                        </Link>
                        <div className="text-xs text-muted">{s?.title.slice(0, 60)}</div>
                      </td>
                      <td>{p.why}</td>
                      <td>{badge(provisionBadges[i], `provision-status-${p.sourceId}-${p.pinpoint}`) ?? "missing"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </Section>

          <Section title="Practical exercises" id="exercises">
            <div className="space-y-6">
              {lesson.exercises.map((ex) => {
                const saved = findWrittenWork(db, "lesson", slug, ex.id);
                return (
                  <div key={ex.id} className="card">
                    <h3 className="h3">{ex.title}</h3>
                    <p className="mt-1 mb-3 text-sm">{ex.prompt}</p>
                    <WrittenWorkEditor contextType="lesson" contextId={slug} exerciseId={ex.id} initialBody={saved?.body ?? ""} lastSaved={saved?.updatedAt ?? null} rows={8} />
                  </div>
                );
              })}
            </div>
          </Section>

          {quiz ? (
            <Section title="Self-assessment quiz" id="quiz">
              <QuizForm
                quizId={quiz.id}
                title={quiz.title}
                passPercent={quiz.passPercent}
                questions={quiz.questions.map((q) => ({
                  id: q.id,
                  prompt: q.prompt,
                  options: q.options,
                  correct: q.correct,
                  explanation: q.explanation,
                  sourceLabel: q.sourceRef ? `${sources.get(q.sourceRef.sourceId)?.title ?? q.sourceRef.sourceId}${q.sourceRef.pinpoint ? `, ${q.sourceRef.pinpoint}` : ""}` : null,
                }))}
              />
              {attempts.length ? (
                <div className="mt-4">
                  <h3 className="h3 mb-1">Saved attempts</h3>
                  <ul className="text-sm" data-testid="attempt-history">
                    {attempts.map((a) => (
                      <li key={a.id} className="border-b border-line py-1">
                        #{a.id} · {a.createdAt.slice(0, 16).replace("T", " ")} UTC · {a.score}/{a.maxScore} ({a.percent}%) · method {a.gradingMethod}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Section>
          ) : null}
        </article>

        <aside className="min-w-0 space-y-8">
          <Section title="Primary readings">{readingList(lesson.primaryReadings)}</Section>
          {lesson.secondaryReadings.length ? <Section title="Secondary readings">{readingList(lesson.secondaryReadings)}</Section> : null}
          <Section title="Prerequisites">
            <ul className="list-disc pl-5 text-sm">{lesson.prerequisites.map((p) => <li key={p}>{p}</li>)}</ul>
          </Section>
          <Section title="Your notes">
            <ActionForm action={saveLessonNotesAction} className="space-y-2">
              <input type="hidden" name="slug" value={slug} />
              <label htmlFor="notes" className="sr-only">
                Lesson notes
              </label>
              <textarea id="notes" name="notes" rows={8} className="input" defaultValue={progress?.notes ?? ""} />
              <SubmitButton>Save notes</SubmitButton>
            </ActionForm>
          </Section>
          <Section title="Completion">
            <ActionForm action={setLessonCompleteAction} className="space-y-2">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="completed" value={completed ? "0" : "1"} />
              <p className="text-xs text-muted">Mark complete only when you have read the lesson and its primary readings and attempted the quiz. {attempts.length ? `${attempts.length} quiz attempt(s) saved.` : "No quiz attempt saved yet."}</p>
              <SubmitButton primary={!completed} data-testid="lesson-complete-button">
                {completed ? "Mark as not complete" : "Mark lesson complete"}
              </SubmitButton>
            </ActionForm>
          </Section>
        </aside>
      </div>
    </div>
  );
}
