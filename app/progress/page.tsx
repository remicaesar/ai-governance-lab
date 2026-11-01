import Link from "next/link";
import { getDb } from "@/lib/db";
import { getWeeks, getAllLessons } from "@/lib/content/curriculum";
import { dashboardData, listQuizAttempts, listWrittenWork, listLessonProgress, recentUtcDays } from "@/lib/services/progress";
import { COMPETENCIES, COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { CompetencyBars } from "@/components/visualizations/CompetencyBars";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addSelfRatingAction } from "@/app/actions/learning";

export const metadata = { title: "Progress" };

export default function ProgressPage() {
  const db = getDb();
  const weeks = getWeeks();
  const lessons = getAllLessons();
  const d = dashboardData(db, Object.fromEntries(weeks.map((w) => [w.number, w.lessons])));
  const attempts = listQuizAttempts(db);
  const progress = listLessonProgress(db);
  const work = listWrittenWork(db);
  const title = new Map(lessons.map((l) => [l.slug, l.title]));
  // Completed-work history: one merged, dated list of real events.
  const history = [
    ...attempts.map((a) => ({ at: a.createdAt, text: `Quiz attempt — ${title.get(a.lessonSlug) ?? a.lessonSlug}: ${a.score}/${a.maxScore} (${a.percent}%)` })),
    ...progress.filter((p) => p.completedAt).map((p) => ({ at: p.completedAt!, text: `Lesson completed — ${title.get(p.lessonSlug) ?? p.lessonSlug}` })),
    ...work.map((w) => ({ at: w.updatedAt, text: `Written work saved — ${w.title} (${w.wordCount} words)` })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  // Daily activity for the last 14 days, from the same events.
  const days = recentUtcDays(14).map((dt) => ({ day: dt, n: history.filter((h) => h.at.slice(0, 10) === dt).length }));
  const max = Math.max(1, ...days.map((x) => x.n));
  return (
    <div>
      <PageHeader title="Learning progress" subtitle="Visualisation of your recorded activity only. Empty charts mean no activity has been recorded — no history is invented." />
      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Week completion">
          <svg viewBox="0 0 400 180" className="w-full max-w-lg" role="img" aria-label="Lessons completed per week">
            {d.weeks.map((w, i) => {
              const x = 15 + i * 48;
              const h = w.total ? (w.completed / w.total) * 120 : 0;
              return (
                <g key={w.week}>
                  <rect x={x} y={20} width={32} height={120} fill="var(--surface-2)" stroke="var(--border)" />
                  <rect x={x} y={140 - h} width={32} height={h} fill="var(--accent)" />
                  <text x={x + 16} y={158} textAnchor="middle" fontSize="11" fill="var(--muted)">W{w.week}</text>
                  <text x={x + 16} y={172} textAnchor="middle" fontSize="10" fill="var(--muted)">{w.total ? `${w.completed}/${w.total}` : "—"}</text>
                </g>
              );
            })}
          </svg>
          <p className="text-xs text-muted">Weeks 2–8 have no lessons yet (outline only), shown as “—”.</p>
        </Section>
        <Section title="Activity, last 14 days">
          <svg viewBox="0 0 420 140" className="w-full max-w-lg" role="img" aria-label="Recorded events per day for the last 14 days">
            {days.map((x, i) => {
              const h = (x.n / max) * 100;
              return (
                <g key={x.day}>
                  <rect x={10 + i * 29} y={110 - h} width={22} height={h} fill="var(--accent)" />
                  <text x={21 + i * 29} y={125} textAnchor="middle" fontSize="9" fill="var(--muted)">{x.day.slice(8)}</text>
                  {x.n ? <text x={21 + i * 29} y={106 - h} textAnchor="middle" fontSize="9" fill="var(--text)">{x.n}</text> : null}
                </g>
              );
            })}
            <line x1="5" x2="415" y1="110" y2="110" stroke="var(--border)" />
          </svg>
          <p className="text-xs text-muted">Counts quiz attempts, lesson completions and written-work saves (UTC days).</p>
        </Section>
      </div>
      <Section title="Competencies: assessed vs self-reported">
        <CompetencyBars assessed={d.assessed} selfRatings={d.selfRatings} />
        <ActionForm action={addSelfRatingAction} className="card mt-4 grid max-w-3xl gap-2 sm:grid-cols-4">
          <select name="competency" className="input sm:col-span-2" aria-label="Competency">
            {COMPETENCIES.map((c) => <option key={c} value={c}>{COMPETENCY_LABELS[c]}</option>)}
          </select>
          <select name="rating" className="input" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}
          </select>
          <SubmitButton primary={false}>Record self-rating</SubmitButton>
          <input name="note" className="input sm:col-span-4" placeholder="Why this rating? (optional)" aria-label="Note" />
        </ActionForm>
      </Section>
      <Section title="Areas requiring revision">
        {d.revision.length === 0 ? <p className="text-sm text-muted">No assessed competency below 70% in latest attempts.</p> : (
          <ul className="list-disc pl-5 text-sm">{d.revision.map((r) => <li key={r.competency}>{COMPETENCY_LABELS[r.competency]} — {r.percent}%</li>)}</ul>
        )}
      </Section>
      <Section title="Completed work history">
        {history.length === 0 ? <p className="text-sm text-muted">No recorded activity yet. <Link className="link" href="/academy/weeks/1">Start Week 1</Link>.</p> : (
          <ul className="text-sm" data-testid="history">
            {history.slice(0, 100).map((h, i) => <li key={i} className="border-b border-line py-1"><span className="mr-2 font-mono text-xs text-muted">{h.at.slice(0, 16).replace("T", " ")}</span>{h.text}</li>)}
          </ul>
        )}
      </Section>
    </div>
  );
}
