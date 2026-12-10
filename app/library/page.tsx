import Link from "next/link";
import { GlassButtonGroup } from "@/components/liquid-glass";
import { GlassLinkButton, GlassLinkItem } from "@/components/ui/GlassLinks";
import { getDb } from "@/lib/db";
import { allSubJurisdictions, allSubjects, listSources } from "@/lib/services/library";
import { pendingReferenceUpdates } from "@/lib/services/reference-data";
import { freshnessIndex, listReviewItems, needsAttention } from "@/lib/services/source-checks";
import { FRESHNESS_TONES, OutcomeBadge, WarningList } from "@/components/library/Freshness";
import { JURISDICTIONS, JURISDICTION_LABELS, SOURCE_TYPES, SOURCE_TYPE_LABELS, VERIFICATION_STATUSES, VERIFICATION_LABELS, subJurisdictionLabel, type SourceType } from "@/lib/models/taxonomy";
import { PageHeader } from "@/components/layout/PageHeader";
import { VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { importSourcesAction } from "@/app/actions/library";
import { FRESHNESS_STATES, FRESHNESS_STATE_LABELS, freshnessOverview, libraryCoverage } from "@/lib/services/overview";
import { StackedBar, Swatch } from "@/components/visualizations/StackedBar";
import { CoverageBars } from "@/components/visualizations/CoverageBars";

/** The library URL with one filter replaced (and the others kept). */
function withFilter(sp: Record<string, string | undefined>, key: string, value: string | null): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (v && k !== key) q.set(k, v);
  if (value) q.set(key, value);
  const str = q.toString();
  return str ? `/library?${str}` : "/library";
}

export const metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const filter = { q: sp.q?.slice(0, 200), type: sp.type, jurisdiction: sp.jurisdiction, subJurisdiction: sp.sub, status: sp.status, subject: sp.subject };
  const fresh = freshnessIndex(db);
  const attentionOnly = sp.attention === "1";
  const rows = listSources(db, filter).filter((r) => !attentionOnly || needsAttention(fresh.get(r.id)!));
  const openItems = listReviewItems(db, { status: "open" }).length;
  const subjects = allSubjects(db);
  const subJurisdictions = allSubJurisdictions(db);
  const counts = Object.fromEntries(VERIFICATION_STATUSES.map((s) => [s, listSources(db, { status: s }).length]));
  const all = pendingReferenceUpdates(db);
  const pending = all.filter((p) => !p.refused);
  const refused = all.length - pending.length;
  const overview = freshnessOverview(db);
  const coverage = libraryCoverage(db);
  const typeCounts = [...listSources(db).reduce((m, r) => m.set(r.sourceType, (m.get(r.sourceType) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const filtered = Boolean(filter.q || filter.type || filter.jurisdiction || filter.subJurisdiction || filter.status || filter.subject || attentionOnly);
  return (
    <div>
      <PageHeader
        title="Research and knowledge library"
        subtitle={
          <>
            <span className="num">{overview.total}</span> records: <span className="num">{counts.VERIFIED}</span> verified, <span className="num">{counts.UNVERIFIED}</span> unverified,{" "}
            <span className="num">{counts.REQUIRES_UPDATE}</span> requiring update. Statuses are set by a recorded human or build-session check, never automatically; the source refresh (
            <code className="text-xs">npm run sources:refresh</code>) only records checks and review items.{" "}
            <Link href="/settings#source-policy" className="link">
              Source policy
            </Link>
          </>
        }
        actions={
          <>
            <GlassLinkButton href="/library/new" primary>Add source</GlassLinkButton>
            <GlassButtonGroup aria-label="Library records" className="bg-surface text-ink">
              <GlassLinkItem href="/library/review" testId="review-queue-link">{`Review queue (${openItems} open)`}</GlassLinkItem>
              <GlassLinkItem href="/api/export/library" plain>Export JSON</GlassLinkItem>
            </GlassButtonGroup>
          </>
        }
      />
      {pending.length || refused ? (
        <p className="notice-warn mb-4" role="status" data-testid="pending-reference-updates">
          {pending.length ? `${pending.length} newer reference version${pending.length === 1 ? "" : "s"} of records you edited locally ${pending.length === 1 ? "is" : "are"} waiting for your decision. ` : null}
          {refused ? `${refused} newer reference version${refused === 1 ? " was" : "s were"} refused: ${refused === 1 ? "it changes" : "they change"} the legal status of a record that stays VERIFIED, which only a revision setting REQUIRES_UPDATE may do. ` : null}
          <Link href="/library/updates" className="link">
            Review reference updates
          </Link>
        </p>
      ) : null}
      <div className="mb-6 grid gap-4 xl:grid-cols-12">
        <section className="panel xl:col-span-8" aria-labelledby="coverage-h">
          <header className="mb-4 flex items-baseline justify-between gap-3">
            <div>
              <h2 id="coverage-h" className="panel-title">
                Coverage by jurisdiction
              </h2>
              <p className="mt-0.5 text-xs text-muted">All {overview.total} records · select a jurisdiction to filter the list</p>
            </div>
            {filter.jurisdiction ? (
              <Link href={withFilter({ ...sp, sub: undefined }, "jurisdiction", null)} className="link shrink-0 text-[13px]">
                All jurisdictions
              </Link>
            ) : null}
          </header>
          <CoverageBars
            rows={coverage.map((r) => ({
              key: r.jurisdiction,
              label: JURISDICTION_LABELS[r.jurisdiction as (typeof JURISDICTIONS)[number]] ?? r.jurisdiction,
              href: withFilter({ ...sp, sub: undefined }, "jurisdiction", r.jurisdiction),
              verified: r.VERIFIED,
              unverified: r.UNVERIFIED,
              requiresUpdate: r.REQUIRES_UPDATE,
              total: r.total,
              active: filter.jurisdiction === r.jurisdiction,
            }))}
          />
          <h3 className="mt-5 mb-1.5 text-[13px] font-medium text-ink">By source type</h3>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]" data-testid="type-counts">
            {typeCounts.map(([t, n]) => (
              <li key={t}>
                <Link href={withFilter(sp, "type", t)} className={`hover:underline ${filter.type === t ? "font-medium text-ink" : "text-ink"}`}>
                  {SOURCE_TYPE_LABELS[t as SourceType] ?? t}
                </Link>{" "}
                <span className="num text-muted">{n}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel flex flex-col xl:col-span-4" aria-labelledby="lib-fresh-h" data-testid="library-freshness">
          <header className="mb-4 flex items-baseline justify-between gap-3">
            <div>
              <h2 id="lib-fresh-h" className="panel-title">
                Freshness
              </h2>
              <p className="mt-0.5 text-xs text-muted">Each record counted once, under its most urgent warning</p>
            </div>
            <Link href={attentionOnly ? withFilter(sp, "attention", null) : withFilter(sp, "attention", "1")} className="link shrink-0 text-[13px]">
              {attentionOnly ? "Show all" : "Needs attention only"}
            </Link>
          </header>
          <p className="mb-4 flex flex-wrap items-baseline gap-x-2">
            <span className={`num text-[28px] leading-none font-semibold tracking-tight ${overview.attention ? "text-ink" : "text-muted"}`}>{overview.attention}</span>
            <span className="text-sm text-ink">
              of <span className="num">{overview.total}</span> need attention
            </span>
          </p>
          <StackedBar
            id="lib-freshness"
            label="Library records by freshness"
            legend="none"
            segments={FRESHNESS_STATES.map((st) => ({ key: st, label: FRESHNESS_STATE_LABELS[st], value: overview.byState[st], tone: FRESHNESS_TONES[st] }))}
          />
          <ul className="mt-3 mb-4 text-[13px]">
            {FRESHNESS_STATES.map((st) => (
              <li key={st} className="flex h-7 items-center gap-2">
                <Swatch tone={FRESHNESS_TONES[st]} id={`lf-${st}`} />
                <span className={`min-w-0 flex-1 truncate ${overview.byState[st] ? "text-ink" : "text-muted"}`}>{FRESHNESS_STATE_LABELS[st]}</span>
                <span className={`num ${overview.byState[st] ? "text-ink" : "text-muted"}`}>{overview.byState[st]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-auto flex flex-wrap justify-between gap-2 border-t border-rule pt-3 text-xs text-muted">
            <span>Newest check on record {overview.lastCheck ? overview.lastCheck.slice(0, 10) : "none"}</span>
            <Link href="/library/review" className="link">
              Review queue ({openItems} open)
            </Link>
          </p>
        </section>
      </div>
      <form className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-surface p-3 md:grid-cols-3 xl:grid-cols-6 dark:border dark:border-line" role="search" aria-label="Filter sources">
        <input name="q" defaultValue={sp.q} className="input col-span-2 md:col-span-2 xl:col-span-5" placeholder="Search title, authority, notes…" aria-label="Search" />
        <select name="type" defaultValue={sp.type ?? ""} className="input" aria-label="Source type">
          <option value="">All types</option>
          {SOURCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {SOURCE_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select name="jurisdiction" defaultValue={sp.jurisdiction ?? ""} className="input" aria-label="Jurisdiction">
          <option value="">All jurisdictions</option>
          {JURISDICTIONS.map((j) => (
            <option key={j} value={j}>
              {JURISDICTION_LABELS[j]}
            </option>
          ))}
        </select>
        <select name="sub" defaultValue={sp.sub ?? ""} className="input" aria-label="Sub-jurisdiction">
          <option value="">Any state or region</option>
          {subJurisdictions.map((j) => (
            <option key={j} value={j}>
              {subJurisdictionLabel(j)}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={sp.status ?? ""} className="input" aria-label="Verification status">
          <option value="">Any status</option>
          {VERIFICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {VERIFICATION_LABELS[s]}
            </option>
          ))}
        </select>
        <select name="attention" defaultValue={sp.attention ?? ""} className="input" aria-label="Attention">
          <option value="">Any freshness</option>
          <option value="1">Needs attention</option>
        </select>
        <div className="contents">
          <select name="subject" defaultValue={sp.subject ?? ""} className="input" aria-label="Subject tag">
            <option value="">Any tag</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2 flex justify-end md:col-span-1 md:col-start-3 md:row-start-1 xl:col-start-6">
          <button className="btn-primary w-full justify-center" type="submit">
            Filter
          </button>
        </div>
      </form>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
        <span>
          {filtered ? (
            <>
              <span className="num text-ink">{rows.length}</span> of <span className="num">{overview.total}</span> records match ·{" "}
              <Link href="/library" className="link">
                Clear filters
              </Link>
            </>
          ) : (
            <>
              <span className="num text-ink">{rows.length}</span> records
            </>
          )}
        </span>
        <span>Sorted by jurisdiction, then title</span>
      </div>
      <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
        <table className="table" data-testid="library-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Jurisdiction</th>
              <th>Type</th>
              <th className="text-right">Date</th>
              <th>Last verified / checked</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const f = fresh.get(r.id)!;
              return (
                <tr key={r.id}>
                  <td>
                    <Link href={`/library/${r.id}`} className="font-medium text-ink hover:underline">
                      {r.title}
                    </Link>
                    <div className="text-[13px] text-muted">{r.authority}</div>
                    <WarningList warnings={f.warnings} compact />
                    {f.openItems ? (
                      <div className="text-xs text-warn">
                        {f.openItems} open review item{f.openItems === 1 ? "" : "s"}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {r.jurisdiction}
                    {r.subJurisdiction ? <div className="text-[13px] text-muted">{subJurisdictionLabel(r.subJurisdiction)}</div> : null}
                  </td>
                  <td className="text-[13px]">{SOURCE_TYPE_LABELS[r.sourceType as SourceType] ?? r.sourceType}</td>
                  <td className="num text-right text-[13px] whitespace-nowrap">{r.publicationDate ?? <span className="text-muted">—</span>}</td>
                  <td className="num text-[13px] whitespace-nowrap" data-testid={`last-checked-${r.id}`}>
                    <div>verified {r.lastVerifiedDate ?? <span className="text-muted">never</span>}</div>
                    <div className="flex items-center gap-1">
                      <span className={f.lastChecked ? "" : "text-muted"}>checked {f.lastChecked ? f.lastChecked.checkedAt.slice(0, 10) : "never"}</span>
                      {f.lastChecked ? <OutcomeBadge outcome={f.lastChecked.outcome} /> : null}
                    </div>
                  </td>
                  <td>
                    <VerificationBadge status={r.verificationStatus} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className="mt-10 max-w-2xl">
        <h2 className="h2 mb-2">Import sources (JSON)</h2>
        <p className="mb-2 text-sm text-muted">
          Accepts a file exported from this library (max 1 MB). Every imported record is stored as UNVERIFIED with a provenance note, whatever status the file claims. Existing ids are skipped.
        </p>
        <ActionForm action={importSourcesAction} className="flex flex-wrap items-center gap-2">
          <input type="file" name="file" accept="application/json,.json" className="text-sm" aria-label="JSON file" />
          <SubmitButton primary={false}>Import</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
