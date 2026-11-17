import Link from "next/link";
import { getDb } from "@/lib/db";
import { getQuiz, getWeeks, getAllLessons } from "@/lib/content/curriculum";
import { dashboardData, listQuizAttempts } from "@/lib/services/progress";
import { latestAttemptPerQuiz } from "@/lib/assessment/competency";
import { COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { DataLocationNotice } from "@/components/layout/DataLocationNotice";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { Pill } from "@/components/ui/Badges";
import { CompetencyBars } from "@/components/visualizations/CompetencyBars";
import { startSessionAction } from "@/app/actions/learning";
import { freshnessIndex, latestRun, listReviewItems, needsAttention } from "@/lib/services/source-checks";
import { WARNING_LABELS, type WarningKind } from "@/lib/sources/freshness";
import { ActionForm } from "@/components/ui/ActionForm";

export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  const db = getDb();
  const weeks = getWeeks();
  const lessons = getAllLessons();
  const byWeek = Object.fromEntries(weeks.map((w) => [w.number, w.lessons]));
  const d = dashboardData(db, byWeek);
  const lessonTitle = new Map(lessons.map((l) => [l.slug, l.title]));

  // Lessons whose latest quiz attempt is below the pass mark.
  const fresh = [...freshnessIndex(db).values()];
  const attention = fresh.filter(needsAttention).length;
  const warningCounts = new Map<WarningKind, number>();
  for (const f of fresh) for (const w of f.warnings) warningCounts.set(w.kind, (warningCounts.get(w.kind) ?? 0) + 1);
  const openItems = listReviewItems(db, { status: "open" }).length;
  const run = latestRun(db);
  const lastCheck = fresh.map((f) => f.lastChecked?.checkedAt ?? "").sort().at(-1) || null;

  const weakLessons = latestAttemptPerQuiz(listQuizAttempts(db))
    .map((a) => ({ a, quiz: getQuiz(a.quizId) }))
    .filter(({ a, quiz }) => quiz && a.percent < quiz.passPercent);


  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Everything on this page is computed from your saved records in the local database. Nothing is estimated or pre-filled."
        actions={
          d.openSession ? (
            <Link href="/academy/journal" className="btn-primary">
              Session open: {d.openSession.focus} — complete it
            </Link>
          ) : (
            <ActionForm action={startSessionAction} className="flex gap-2">
              <label htmlFor="focus" className="sr-only">
                Session focus
              </label>
              <input id="focus" name="focus" className="input w-56" placeholder="Session focus (e.g. Week 1)" />
              <button className="btn-primary" type="submit">
                Start study session
              </button>
            </ActionForm>
          )
        }
      />
      <DataLocationNotice loc={resolveDataLocation()} />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Lessons completed" value={`${d.totals.lessonsCompleted}`} hint={`${d.totals.lessonsStarted} started`} />
        <Stat label="Quiz attempts" value={`${d.totals.quizAttempts}`} hint={`${d.today.quizAttempts} today · ${d.last7Days.quizAttempts} in 7 days`} />
        <Stat label="Written work saved" value={`${d.totals.writtenWork}`} hint={`${d.today.writtenSaved} updated today`} />
        <Stat label="Sessions completed (7 days)" value={`${d.last7Days.sessionsCompleted}`} hint={d.lastJournal ? `last journal ${d.lastJournal.createdAt.slice(0, 10)}` : "no journal entries yet"} />
      </div>

      <Section title="Eight-week roadmap" actions={<Link href="/academy" className="link text-sm">Open the Academy →</Link>}>
        <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {weeks.map((w) => {
            const p = d.weeks.find((x) => x.week === w.number)!;
            return (
              <li key={w.number}>
                <Link href={`/academy/weeks/${w.number}`} className="card block h-full hover:bg-surface-2" data-testid={`week-card-${w.number}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted uppercase">Week {w.number}</span>
                    {w.status === "full" ? <Pill tone="ok">Full content</Pill> : <Pill>Outline</Pill>}
                  </div>
                  <div className="mt-1 text-sm font-semibold">{w.title}</div>
                  <div className="mt-2 text-xs text-muted">
                    {p.total > 0 ? (
                      <>
                        <Progress value={p.completed} max={p.total} label={`Week ${w.number} lessons completed`} />
                        <span data-testid={`week-progress-${w.number}`}>
                          {p.completed}/{p.total} lessons completed
                        </span>
                      </>
                    ) : (
                      "Outline and source index; lessons not yet written"
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Competency overview" actions={<Link href="/progress" className="link text-sm">Details →</Link>}>
          <CompetencyBars assessed={d.assessed} selfRatings={d.selfRatings} />
        </Section>

        <Section title="Areas requiring revision">
          {weakLessons.length === 0 && d.revision.length === 0 ? (
            <p className="text-sm text-muted">No evidence of weak areas yet. This list fills only from quiz attempts below the pass mark.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {weakLessons.map(({ a, quiz }) => (
                <li key={a.id} className="card">
                  <Link className="link" href={`/academy/lessons/${a.lessonSlug}#quiz`}>
                    {lessonTitle.get(a.lessonSlug) ?? a.lessonSlug}
                  </Link>{" "}
                  — latest attempt {a.percent}% (pass {quiz!.passPercent}%)
                </li>
              ))}
              {d.revision.map((r) => (
                <li key={r.competency} className="card">
                  {COMPETENCY_LABELS[r.competency]}: {r.correct}/{r.answered} correct in latest attempts ({r.percent}%)
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Source freshness" actions={<Link href="/library?attention=1" className="link text-sm">Needs attention →</Link>}>
        <div className="card text-sm" data-testid="source-freshness-card">
          <p>
            <span className="text-2xl font-semibold tabular-nums">{attention}</span> of {fresh.length} library records need attention ·{" "}
            <Link href="/library/review" className="link">
              {openItems} open review item{openItems === 1 ? "" : "s"}
            </Link>
          </p>
          {warningCounts.size ? (
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {[...warningCounts].map(([k, n]) => (
                <li key={k}>
                  {WARNING_LABELS[k]}: {n}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-2 text-xs text-muted">
            {run ? `Last refresh here: ${run.checkedAt.slice(0, 16).replace("T", " ")}.` : "No refresh has run in this database."} {lastCheck ? `Newest check on record: ${lastCheck.slice(0, 10)}.` : "No checks on record."} Checks come from <code>npm run sources:refresh</code> or from reference data; they never change a status.
          </p>
        </div>
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Recent written work" actions={<Link href="/portfolio" className="link text-sm">Portfolio →</Link>}>
          {d.recentWork.length === 0 ? (
            <p className="text-sm text-muted">Nothing saved yet. Start with the <Link className="link" href="/compliance/cases/fintech-credit-scoring">fintech case exercise</Link>.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {d.recentWork.map((w) => (
                <li key={w.id} className="flex justify-between gap-2 border-b border-line py-1">
                  <Link href={`/portfolio/${w.id}`} className="link truncate">
                    {w.title}
                  </Link>
                  <span className="shrink-0 text-xs text-muted">
                    {w.wordCount} words · {w.updatedAt.slice(0, 10)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Recent quiz attempts">
          {d.recentAttempts.length === 0 ? (
            <p className="text-sm text-muted">No quiz attempts yet.</p>
          ) : (
            <ul className="space-y-1 text-sm" data-testid="recent-attempts">
              {d.recentAttempts.map((a) => (
                <li key={a.id} className="flex justify-between gap-2 border-b border-line py-1">
                  <Link className="link truncate" href={`/academy/lessons/${a.lessonSlug}#quiz`}>
                    {lessonTitle.get(a.lessonSlug) ?? a.lessonSlug}
                  </Link>
                  <span className="shrink-0 text-xs text-muted">
                    {a.score}/{a.maxScore} ({a.percent}%) · {a.createdAt.slice(0, 16).replace("T", " ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card">
      <div className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint ? <div className="text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

function Progress({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div className="mb-1 h-1.5 w-full rounded bg-surface-2" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <div className="h-1.5 rounded bg-accent" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </div>
  );
}
