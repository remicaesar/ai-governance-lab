import Link from "next/link";
import { GlassButton } from "@/components/liquid-glass";
import { GlassLinkButton } from "@/components/ui/GlassLinks";
import { getDb } from "@/lib/db";
import { resolveWorkspace, wsHref } from "@/lib/db/workspace";
import { getQuiz, getWeeks, getAllLessons } from "@/lib/content/curriculum";
import { KEY_DATES_VERSION } from "@/lib/content/frameworks";
import { dashboardData, listQuizAttempts, listLessonProgress } from "@/lib/services/progress";
import { latestAttemptPerQuiz } from "@/lib/assessment/competency";
import { COMPETENCY_LABELS } from "@/lib/models/taxonomy";
import { WARNING_LABELS } from "@/lib/sources/freshness";
import { latestRun, listReviewItems } from "@/lib/services/source-checks";
import { FRESHNESS_STATE_LABELS, complianceOverview, discoveryOverview, freshnessOverview, keyDateRows, passedDeadlines, type FreshnessState } from "@/lib/services/overview";
import { PageHeader } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { DataLocationNotice } from "@/components/layout/DataLocationNotice";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { CompetencyBars } from "@/components/visualizations/CompetencyBars";
import { StackedBar, Swatch as StateSwatch } from "@/components/visualizations/StackedBar";
import { scaleBand } from "@visx/scale";
import { FindingsBars } from "@/components/visualizations/FindingsBars";
import { LegalClock, LegalClockLegend } from "@/components/visualizations/LegalClock";
import { startSessionAction } from "@/app/actions/learning";
import { ActionForm } from "@/components/ui/ActionForm";
import { GlassSurface } from "@/components/ui/GlassSurface";
import { FRESHNESS_TONES } from "@/components/library/Freshness";

export const metadata = { title: "Dashboard" };

const fmt = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const inDays = (n: number) => (n === 0 ? "today" : n > 0 ? `in ${plural(n, "day")}` : `${plural(-n, "day")} ago`);

export default async function DashboardPage() {
  const db = getDb();
  const ws = await resolveWorkspace();
  const today = new Date().toISOString().slice(0, 10);

  // Learning (study database).
  const weeks = getWeeks();
  const lessons = getAllLessons();
  const byWeek = Object.fromEntries(weeks.map((w) => [w.number, w.lessons]));
  const d = dashboardData(db, byWeek);
  const lessonTitle = new Map(lessons.map((l) => [l.slug, l.title]));
  const progress = new Map(listLessonProgress(db).map((p) => [p.lessonSlug, p.status]));
  const totalLessons = d.weeks.reduce((n, w) => n + w.total, 0);
  const weakLessons = latestAttemptPerQuiz(listQuizAttempts(db))
    .map((a) => ({ a, quiz: getQuiz(a.quizId) }))
    .filter(({ a, quiz }) => quiz && a.percent < quiz.passPercent);

  // Sources and discovery (study library).
  const fresh = freshnessOverview(db, today);
  const openItems = listReviewItems(db, { status: "open" }).length;
  const run = latestRun(db);
  const discovery = discoveryOverview(db);

  // Compliance (the active workspace: the study workspace or a client matter).
  const c = complianceOverview(ws.db);
  const passed = passedDeadlines(c.deadlines, today);
  const keyDates = keyDateRows(c.deadlines, today);
  const ahead = keyDates.filter((k) => k.daysFromToday >= 0);
  const next = ahead[0] ?? null;
  const deadlineMarks = [...new Set(c.deadlines.map((x) => x.date))].sort().map((date) => {
    const on = c.deadlines.filter((x) => x.date === date);
    return { date, total: on.length, passedOpen: passedDeadlines(on, today).length };
  });

  const finding = [
    passed.length ? `${plural(passed.length, "obligation deadline")} passed without the obligation being implemented` : null,
    `${fresh.attention} of ${plural(fresh.total, "library record")} need attention`,
    next ? `next legal date ${inDays(next.daysFromToday)}: ${next.label}` : null,
  ].filter(Boolean) as string[];
  const findingText = finding.join("; ");

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={
          <span data-testid="dashboard-finding" className="block font-serif text-[19px] leading-snug text-ink md:text-[22px]">
            {findingText.charAt(0).toUpperCase() + findingText.slice(1)}.
          </span>
        }
        actions={
          d.openSession ? (
            <GlassLinkButton href="/academy/journal" primary>{`Session open: ${d.openSession.focus} — complete it`}</GlassLinkButton>
          ) : (
            <ActionForm action={startSessionAction} className="flex flex-wrap items-center gap-2">
              <label htmlFor="focus" className="sr-only">
                Session focus
              </label>
              <input id="focus" name="focus" className="input h-10 w-56 rounded-full px-4" placeholder="Session focus (e.g. Week 1)" />
              <GlassButton material="tinted" className="bg-primary text-primary-contrast" type="submit">
                Start study session
              </GlassButton>
            </ActionForm>
          )
        }
      />
      <DataLocationNotice loc={resolveDataLocation()} />

      <div className="grid gap-4 xl:grid-cols-12">
        {/* ------------------------------------------------ compliance posture */}
        <section className="panel xl:col-span-6" aria-labelledby="posture-h" data-testid="compliance-posture">
          <PanelHead id="posture-h" title="Compliance posture" href={wsHref("/compliance", ws.key)} link="Compliance Lab">
            <WorkspaceTag ws={ws} /> · {plural(c.organizations, "organisation")} · {plural(c.systems, "system")}
          </PanelHead>
          {c.systems === 0 && c.obligations.total === 0 ? (
            <EmptyBlock>
              No AI systems or obligations in this workspace yet.{" "}
              <Link className="link" href={wsHref("/compliance/systems/new", ws.key)}>
                Register an AI system
              </Link>
            </EmptyBlock>
          ) : (
            <>
              <Lead figure={c.obligations.byStatus.implemented} of={c.obligations.total} noun="obligations implemented">
                {plural(c.gaps.high, "high-severity finding")} open across the gap analyses
              </Lead>
              <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-[13px] font-medium text-ink">Obligations by status</h3>
                  <StackedBar
                    id="obligations"
                    label="Obligations by implementation status"
                    segments={[
                      { key: "implemented", label: "Implemented", value: c.obligations.byStatus.implemented, tone: "hue" },
                      { key: "in_progress", label: "In progress", value: c.obligations.byStatus.in_progress, tone: "hue-soft" },
                      { key: "unclear", label: "Unclear", value: c.obligations.byStatus.unclear, tone: "hatch" },
                      { key: "not_started", label: "Not started", value: c.obligations.byStatus.not_started, tone: "grey" },
                      { key: "not_applicable", label: "Not applicable", value: c.obligations.byStatus.not_applicable, tone: "track" },
                    ]}
                  />
                </div>
                <div>
                  <h3 className="mb-2 text-[13px] font-medium text-ink">Controls by status</h3>
                  <StackedBar
                    id="controls"
                    label="Controls by status"
                    segments={[
                      { key: "tested", label: "Tested", value: c.controls.byStatus.tested, tone: "hue" },
                      { key: "implemented", label: "Implemented", value: c.controls.byStatus.implemented, tone: "hue-soft" },
                      { key: "ineffective", label: "Ineffective", value: c.controls.byStatus.ineffective, tone: "bad" },
                      { key: "design", label: "Design stage", value: c.controls.byStatus.design, tone: "grey" },
                    ]}
                  />
                </div>
              </div>
              <div className="mt-6">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h3 className="text-[13px] font-medium text-ink">Open findings by system</h3>
                  <span className="text-xs text-muted">high · medium</span>
                </div>
                <FindingsBars
                  testId="findings-by-system"
                  rows={c.gaps.bySystem.map((s) => ({ ...s, href: wsHref(`/compliance/systems/${s.id}?tab=gaps`, ws.key) }))}
                />
                {c.systems > 5 ? (
                  <Link href={wsHref("/compliance", ws.key)} className="link mt-2 inline-block text-[13px]">
                    All {c.systems} systems
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </section>

        {/* ------------------------------------------------ source freshness */}
        <section className="panel xl:col-span-6" aria-labelledby="freshness-h" data-testid="source-freshness-card">
          <PanelHead id="freshness-h" title="Source freshness" href="/library?attention=1" link="Needs attention">
            {run ? `Last refresh here ${fmt(run.checkedAt)}` : "No refresh has run in this database"} · newest check {fresh.lastCheck ? fmt(fresh.lastCheck) : "none"} ·{" "}
            <Link href="/library/review" className="link">
              {plural(openItems, "open review item")}
            </Link>
          </PanelHead>
          <Lead figure={fresh.attention} of={fresh.total} noun="library records need attention">
            Checks come from <code className="text-xs">npm run sources:refresh</code> or from reference data; they never change a verification status.
          </Lead>
          <StackedBar
            id="freshness"
            label="Library records by freshness"
            legend="none"
            segments={(Object.keys(FRESHNESS_TONES) as FreshnessState[]).map((st) => ({ key: st, label: FRESHNESS_STATE_LABELS[st], value: fresh.byState[st], tone: FRESHNESS_TONES[st] }))}
          />
          <div className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <StateTable byState={fresh.byState} total={fresh.total} />
            <div>
              <h3 className="mb-1 text-[13px] font-medium text-ink">Most urgent</h3>
              {fresh.attentionRows.length ? (
                <ul className="divide-y divide-rule" data-testid="attention-list">
                  {fresh.attentionRows.slice(0, 5).map((r) => (
                    <li key={r.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <Link href={`/library/${r.id}`} className="min-w-0 truncate text-ink hover:underline" title={r.title}>
                        {r.title}
                      </Link>
                      <span className="shrink-0 text-xs text-muted">{r.firstWarning ? WARNING_LABELS[r.firstWarning] : plural(r.openItems, "open item")}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyBlock>Every record is current: no warnings and no open review items.</EmptyBlock>
              )}
              {fresh.attentionRows.length > 5 ? (
                <Link href="/library?attention=1" className="link mt-1.5 inline-block text-[13px]">
                  All {fresh.attention} records needing attention
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ legal clock */}
        <section className="panel xl:col-span-12" aria-labelledby="clock-h" data-testid="legal-clock-panel">
          <PanelHead id="clock-h" title="Legal clock" href="/policy/timeline" link="Policy timeline">
            {plural(keyDates.length, "key date")} · {KEY_DATES_VERSION}
          </PanelHead>
          <div className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0">
              {next ? (
                <Lead figure={next.daysFromToday} unit={next.daysFromToday === 1 ? "day" : "days"} noun={`to ${fmt(next.date)}`}>
                  {next.label} ({next.instrumentName})
                </Lead>
              ) : (
                <p className="mb-4 text-sm text-muted">No key date lies ahead.</p>
              )}
              <LegalClock today={today} dates={keyDates.map((k) => ({ key: k.key, date: k.date, kind: k.kind, label: k.label, instrument: k.instrumentName }))} deadlines={deadlineMarks} />
              <div className="mt-2">
                <LegalClockLegend passed={passed.length > 0} />
              </div>
            </div>
            <div className="min-w-0">
              {passed.length ? (
                <p className="mb-3 text-[13px] text-bad" data-testid="passed-deadlines">
                  {plural(passed.length, "deadline")} passed without the obligation being implemented: {[...new Set(passed.map((p) => fmt(p.date)))].join(", ")}.
                </p>
              ) : null}
              <h3 className="mb-1 text-[13px] font-medium text-ink">Ahead</h3>
              <ul className="divide-y divide-rule">
                {ahead.slice(0, 4).map((k) => (
                  <li key={k.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-baseline gap-3 py-2 text-[13px]">
                    <span className="num text-ink">{fmt(k.date)}</span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-ink">{k.label}</span>
                      <span className="text-xs text-muted">
                        {k.instrumentName}
                        {k.condition ? " · conditional" : ""}
                      </span>
                    </span>
                    <span className="num text-right text-xs whitespace-nowrap text-muted">{k.obligations ? `${plural(k.obligations, "obligation")}` : "—"}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ the intensive: short tiles, on glass over the ambient ground */}
        <section className="py-2 xl:col-span-12" aria-labelledby="roadmap-h">
          <PanelHead id="roadmap-h" title="Eight-week intensive" href="/academy" link="Academy">
            <span className="num">{d.totals.lessonsCompleted}</span> of <span className="num">{plural(totalLessons, "lesson")}</span> completed · {plural(d.totals.quizAttempts, "quiz attempt")} ·{" "}
            {plural(d.totals.writtenWork, "piece")} of written work · {plural(d.last7Days.sessionsCompleted, "session")} completed in 7 days
          </PanelHead>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
            {weeks.map((w) => {
              const p = d.weeks.find((x) => x.week === w.number)!;
              return (
                <li key={w.number}>
                  <GlassSurface className="h-full rounded-2xl">
                    <Link href={`/academy/weeks/${w.number}`} className="flex h-full flex-col rounded-2xl px-3.5 py-3 transition-colors hover:bg-white/35 dark:hover:bg-white/5" data-testid={`week-card-${w.number}`}>
                      <span className="text-xs text-muted">Week {w.number}</span>
                      <span className="mt-0.5 line-clamp-3 text-[13px] leading-snug font-medium text-ink" title={w.title}>
                        {w.title}
                      </span>
                      <span className="mt-auto pt-2.5">
                        {p.total > 0 ? (
                          <>
                            <LessonUnits slugs={w.lessons} status={progress} />
                            <span className="num mt-1.5 block text-xs text-muted" data-testid={`week-progress-${w.number}`}>
                              {p.completed}/{p.total} lessons completed
                            </span>
                          </>
                        ) : (
                          <span className="block text-xs text-muted">Outline only</span>
                        )}
                      </span>
                    </Link>
                  </GlassSurface>
                </li>
              );
            })}
          </ol>
        </section>

        {/* ------------------------------------------------ discovery */}
        <section className="panel xl:col-span-5" aria-labelledby="discovery-h" data-testid="discovery-panel">
          <PanelHead id="discovery-h" title="Discovery queue" href="/policy/discovery" link="Open the queue">
            {discovery.accepted} accepted · {discovery.dismissed} dismissed so far
          </PanelHead>
          <Lead figure={discovery.open.length} noun={discovery.open.length === 1 ? "candidate waiting for review" : "candidates waiting for review"}>
            Found on official endpoints by <code className="text-xs">npm run sources:discover</code>; nothing becomes a development until you accept it.
          </Lead>
          {discovery.open.length ? (
            <>
              <StackedBar
                id="discovery"
                label="Open candidates by jurisdiction"
                legend="inline"
                segments={discovery.openByJurisdiction.map((j, i) => ({
                  key: j.jurisdiction,
                  label: j.jurisdiction,
                  value: j.n,
                  tone: (["hue", "hue-soft", "grey", "track"] as const)[Math.min(i, 3)],
                }))}
              />
              <ul className="mt-4 divide-y divide-rule">
                {discovery.open.slice(0, 5).map((cand) => (
                  <li key={cand.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2 text-[13px]">
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-ink">{cand.title}</span>
                      <span className="text-xs text-muted">
                        {cand.jurisdiction} · {cand.kind === "newer_version" ? "newer version of a library record" : cand.eventType}
                      </span>
                    </span>
                    <span className="num text-xs whitespace-nowrap text-muted">{cand.eventDate}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <EmptyBlock>Nothing is waiting for review.</EmptyBlock>
              <h3 className="mt-5 mb-1 text-[13px] font-medium text-ink">Sources watched</h3>
              <ul className="divide-y divide-rule">
                {discovery.adapters.map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between gap-3 py-2 text-[13px]">
                    <span className="min-w-0 text-ink">{a.label}</span>
                    <span className="num shrink-0 text-xs text-muted">{a.lastRun ? `read to ${fmt(a.lastRun)}` : "never run"}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* ------------------------------------------------ competencies */}
        <section className="panel xl:col-span-7" aria-labelledby="competency-h">
          <PanelHead id="competency-h" title="Competencies" href="/progress" link="Progress">
            Assessed from quiz answers, beside your own ratings
          </PanelHead>
          <CompetencyBars assessed={d.assessed} selfRatings={d.selfRatings} />
        </section>

        {/* ------------------------------------------------ revision and recent work */}
        <section className="panel xl:col-span-12" aria-labelledby="recent-h">
          <PanelHead id="recent-h" title="Revision and recent work" href="/portfolio" link="Portfolio">
            {d.lastJournal ? `Last journal entry ${fmt(d.lastJournal.createdAt)}` : "No journal entries yet"}
          </PanelHead>
          <div className="grid gap-x-8 gap-y-5 md:grid-cols-3">
            <div className="min-w-0">
              <h3 className="mb-1 text-[13px] font-medium text-ink">Areas requiring revision</h3>
              {weakLessons.length === 0 && d.revision.length === 0 ? (
                <p className="text-[13px] text-muted">No evidence of weak areas yet. This list fills only from quiz attempts below the pass mark.</p>
              ) : (
                <ul className="divide-y divide-rule">
                  {weakLessons.map(({ a, quiz }) => (
                    <li key={a.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <Link className="link min-w-0 truncate" href={`/academy/lessons/${a.lessonSlug}#quiz`}>
                        {lessonTitle.get(a.lessonSlug) ?? a.lessonSlug}
                      </Link>
                      <span className="num shrink-0 text-xs text-muted">
                        {a.percent}% <span>(pass {quiz!.passPercent}%)</span>
                      </span>
                    </li>
                  ))}
                  {d.revision.map((r) => (
                    <li key={r.competency} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <span className="text-ink">{COMPETENCY_LABELS[r.competency]}</span>
                      <span className="num shrink-0 text-xs text-muted">
                        {r.correct}/{r.answered} correct ({r.percent}%)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="mb-1 text-[13px] font-medium text-ink">Recent quiz attempts</h3>
              {d.recentAttempts.length === 0 ? (
                <p className="text-[13px] text-muted">No quiz attempts yet.</p>
              ) : (
                <ul className="divide-y divide-rule" data-testid="recent-attempts">
                  {d.recentAttempts.map((a) => (
                    <li key={a.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <Link className="link min-w-0 truncate" href={`/academy/lessons/${a.lessonSlug}#quiz`}>
                        {lessonTitle.get(a.lessonSlug) ?? a.lessonSlug}
                      </Link>
                      <span className="num shrink-0 text-xs text-muted">
                        {a.score}/{a.maxScore} ({a.percent}%) · {fmt(a.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="mb-1 text-[13px] font-medium text-ink">Recent written work</h3>
              {d.recentWork.length === 0 ? (
                <p className="text-[13px] text-muted">
                  Nothing saved yet. Start with the{" "}
                  <Link className="link" href="/compliance/cases/fintech-credit-scoring">
                    fintech case exercise
                  </Link>
                  .
                </p>
              ) : (
                <ul className="divide-y divide-rule">
                  {d.recentWork.map((w) => (
                    <li key={w.id} className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
                      <Link href={`/portfolio/${w.id}`} className="link min-w-0 truncate">
                        {w.title}
                      </Link>
                      <span className="num shrink-0 text-xs text-muted">
                        {w.wordCount} words · {fmt(w.updatedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function PanelHead({ id, title, href, link, children }: { id: string; title: string; href: string; link: string; children?: React.ReactNode }) {
  return (
    <header className="mb-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="panel-title">
          {title}
        </h2>
        <Link href={href} className="link shrink-0 text-[13px]">
          {link}
        </Link>
      </div>
      {children ? <p className="mt-0.5 text-xs text-muted">{children}</p> : null}
    </header>
  );
}

/** The panel's answer: one figure at 28px, its noun beside it, one line of context under it. */
function Lead({ figure, of, unit, noun, children }: { figure: number; of?: number; unit?: string; noun: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className={`num font-serif text-[44px] leading-none font-semibold tracking-[-0.02em] ${figure === 0 ? "text-muted" : "text-ink"}`}>
          {figure}
          {unit ? <span className="ml-1 text-base font-normal text-muted">{unit}</span> : null}
        </span>
        <span className="text-[15px] text-ink">
          {of !== undefined ? (
            <>
              of <span className="num">{of}</span>{" "}
            </>
          ) : null}
          {noun}
        </span>
      </p>
      {children ? <p className="mt-1.5 text-[13px] text-muted">{children}</p> : null}
    </div>
  );
}

function EmptyBlock({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-surface-2 px-3.5 py-3 text-[13px] text-muted">{children}</p>;
}

/** One small mark per lesson (visx band scale, in % of the cell): completed in the data hue, started in its pale tint, not started as the track. */
function LessonUnits({ slugs, status }: { slugs: string[]; status: Map<string, string> }) {
  const done = slugs.filter((s) => status.get(s) === "completed").length;
  const x = scaleBand<string>({ domain: slugs, range: [0, 100], paddingInner: 0.08 });
  return (
    <svg width="100%" height="6" role="img" aria-label={`${done} of ${slugs.length} lessons completed`} className="block">
      {slugs.map((s) => {
        const st = status.get(s);
        return <rect key={s} x={`${x(s)}%`} width={`${x.bandwidth()}%`} height="6" rx="1.5" fill={st === "completed" ? "var(--accent)" : st ? "var(--accent-soft)" : "var(--control)"} />;
      })}
    </svg>
  );
}

function StateTable({ byState, total }: { byState: Record<FreshnessState, number>; total: number }) {
  return (
    <table className="w-full text-[13px]">
      <tbody>
        {(Object.keys(FRESHNESS_TONES) as FreshnessState[]).map((st) => (
          <tr key={st} className="h-7">
            <td className="w-4 pr-2 align-middle">
              <StateSwatch tone={FRESHNESS_TONES[st]} id={`fs-${st}`} />
            </td>
            <td className={`align-middle ${byState[st] ? "text-ink" : "text-muted"}`}>{FRESHNESS_STATE_LABELS[st]}</td>
            <td className={`num w-10 text-right align-middle ${byState[st] ? "text-ink" : "text-muted"}`}>{byState[st]}</td>
            <td className="num w-10 text-right align-middle text-muted">{total ? `${Math.round((byState[st] / total) * 100)}%` : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
