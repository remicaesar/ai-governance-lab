import Link from "next/link";
import { getDb } from "@/lib/db";
import { allSubJurisdictions, allSubjects, listSources } from "@/lib/services/library";
import { pendingReferenceUpdates } from "@/lib/services/reference-data";
import { freshnessIndex, listReviewItems, needsAttention } from "@/lib/services/source-checks";
import { OutcomeBadge, WarningList } from "@/components/library/Freshness";
import { JURISDICTIONS, JURISDICTION_LABELS, SOURCE_TYPES, SOURCE_TYPE_LABELS, VERIFICATION_STATUSES, VERIFICATION_LABELS, subJurisdictionLabel, type SourceType } from "@/lib/models/taxonomy";
import { PageHeader } from "@/components/layout/PageHeader";
import { VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { importSourcesAction } from "@/app/actions/library";

export const metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const filter = { q: sp.q?.slice(0, 200), type: sp.type, jurisdiction: sp.jurisdiction, subJurisdiction: sp.sub, status: sp.status, subject: sp.subject };
  const fresh = freshnessIndex(db);
  const attentionOnly = sp.attention === "1";
  const rows = listSources(db, filter).filter((r) => !attentionOnly || needsAttention(fresh.get(r.id)!));
  const attentionCount = [...fresh.values()].filter(needsAttention).length;
  const openItems = listReviewItems(db, { status: "open" }).length;
  const subjects = allSubjects(db);
  const subJurisdictions = allSubJurisdictions(db);
  const counts = Object.fromEntries(VERIFICATION_STATUSES.map((s) => [s, listSources(db, { status: s }).length]));
  const pending = pendingReferenceUpdates(db);
  return (
    <div>
      <PageHeader
        title="Research and knowledge library"
        subtitle={
          <>
            {counts.VERIFIED} verified · {counts.UNVERIFIED} unverified · {counts.REQUIRES_UPDATE} requiring update · {attentionCount} need attention. Statuses are set by a recorded human or build-session check, never automatically; the source refresh (<code>npm run sources:refresh</code>) only records checks and review items.{" "}
            <Link href="/settings#source-policy" className="link">
              Source policy
            </Link>
          </>
        }
        actions={
          <>
            <Link href="/library/new" className="btn-primary">
              Add source
            </Link>
            <Link href="/library/review" className="btn" data-testid="review-queue-link">
              Review queue ({openItems} open)
            </Link>
            <a href="/api/export/library" className="btn">
              Export JSON
            </a>
          </>
        }
      />
      {pending.length ? (
        <p className="notice-warn mb-4" role="status" data-testid="pending-reference-updates">
          {pending.length} newer reference version{pending.length === 1 ? "" : "s"} of records you edited locally {pending.length === 1 ? "is" : "are"} waiting for your decision.{" "}
          <Link href="/library/updates" className="link">Review reference updates</Link>
        </p>
      ) : null}
      <form className="mb-4 grid gap-2 md:grid-cols-8" role="search" aria-label="Filter sources">
        <input name="q" defaultValue={sp.q} className="input md:col-span-2" placeholder="Search title, authority, notes…" aria-label="Search" />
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
        <div className="flex gap-2">
          <select name="subject" defaultValue={sp.subject ?? ""} className="input" aria-label="Subject tag">
            <option value="">Any tag</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button className="btn" type="submit">
            Filter
          </button>
        </div>
      </form>
      <p className="mb-2 text-xs text-muted">{rows.length} record(s)</p>
      <div className="overflow-x-auto">
        <table className="table" data-testid="library-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Jurisdiction</th>
              <th>Type</th>
              <th>Date</th>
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
                    <Link href={`/library/${r.id}`} className="link">
                      {r.title}
                    </Link>
                    <div className="text-xs text-muted">{r.authority}</div>
                    <WarningList warnings={f.warnings} compact />
                    {f.openItems ? <div className="text-xs text-warn">{f.openItems} open review item{f.openItems === 1 ? "" : "s"}</div> : null}
                  </td>
                  <td>
                    {r.jurisdiction}
                    {r.subJurisdiction ? <div className="text-xs text-muted">{subJurisdictionLabel(r.subJurisdiction)}</div> : null}
                  </td>
                  <td className="text-xs">{SOURCE_TYPE_LABELS[r.sourceType as SourceType] ?? r.sourceType}</td>
                  <td className="whitespace-nowrap text-xs">{r.publicationDate ?? "—"}</td>
                  <td className="whitespace-nowrap text-xs" data-testid={`last-checked-${r.id}`}>
                    <div>verified {r.lastVerifiedDate ?? "never"}</div>
                    <div className="flex items-center gap-1">
                      checked {f.lastChecked ? f.lastChecked.checkedAt.slice(0, 10) : "never"}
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
      <section className="mt-10 max-w-xl">
        <h2 className="h2 mb-2">Import sources (JSON)</h2>
        <p className="mb-2 text-sm text-muted">Accepts a file exported from this library (max 1 MB). Every imported record is stored as UNVERIFIED with a provenance note, whatever status the file claims. Existing ids are skipped.</p>
        <ActionForm action={importSourcesAction} className="flex flex-wrap items-center gap-2">
          <input type="file" name="file" accept="application/json,.json" className="text-sm" aria-label="JSON file" />
          <SubmitButton primary={false}>Import</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
