import Link from "next/link";
import { GlassLinkButton } from "@/components/ui/GlassLinks";
import { getDb } from "@/lib/db";
import { getProgram, getTracks, getAllLessons } from "@/lib/content/curriculum";
import { listLessonProgress } from "@/lib/services/progress";
import { COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { Pill } from "@/components/ui/Badges";

export const metadata = { title: "Academy" };

export default function AcademyPage() {
  const program = getProgram();
  const tracks = getTracks();
  const lessons = getAllLessons();
  const progress = new Map(listLessonProgress(getDb()).map((p) => [p.lessonSlug, p]));
  return (
    <div>
      <PageHeader title="Learning Academy" subtitle={program.program.description} actions={
          <GlassLinkButton href="/academy/journal">Learning journal</GlassLinkButton>
        } />
      <Section title={program.program.title}>
        <ol className="space-y-2">
          {program.weeks.map((w) => (
            <li key={w.number} className="card grid gap-x-6 gap-y-2 p-5 sm:grid-cols-[88px_minmax(0,1fr)_auto] sm:items-start">
              <div className="font-serif text-[15px] text-muted sm:pt-1">Week {w.number}</div>
              <div className="min-w-0">
                <Link href={`/academy/weeks/${w.number}`} className="font-serif text-[20px] leading-snug font-semibold tracking-[-0.01em] text-ink underline-offset-4 hover:underline">
                  {w.title}
                </Link>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{w.topics.join(" · ")}</p>
                {w.lessons.length ? (
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {w.lessons.map((slug) => {
                      const l = lessons.find((x) => x.slug === slug);
                      const p = progress.get(slug);
                      return (
                        <li key={slug} className="flex items-center gap-2">
                          {p?.status === "completed" ? <Pill tone="ok">Completed</Pill> : p ? <Pill tone="info">In progress</Pill> : <Pill>Not started</Pill>}
                          <Link className="link" href={`/academy/lessons/${slug}`}>
                            {l?.title ?? slug}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
              <div className="sm:pt-1.5">{w.status === "full" ? <Pill tone="ok">Full content</Pill> : <Pill>Outline + source index</Pill>}</div>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Tracks (multi-year scope)">
        <p className="mb-3 text-sm text-muted">The intensive draws on seven tracks. Topics listed here are the long-term syllabus; lessons are added to a track only when written from verified sources.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {tracks.map((t) => {
            const count = lessons.filter((l) => l.track === t.id).length;
            return (
              <div key={t.id} className="card">
                <div className="flex items-center justify-between">
                  <h3 className="h3">
                    Track {t.number}: {t.title}
                  </h3>
                  <span className="text-xs text-muted">{count} lesson(s)</span>
                </div>
                <p className="text-xs text-muted">Primary competency: {COMPETENCY_LABELS[t.competency]}</p>
                <p className="mt-2 text-sm">{t.topics.join("; ")}</p>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
