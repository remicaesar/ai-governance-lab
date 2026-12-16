import Link from "next/link";
import { getDb } from "@/lib/db";
import { listComparisonEntries } from "@/lib/services/policy";
import { getSourcesByIds, listSources } from "@/lib/services/library";
import { COMPARISON_DIMENSIONS, DIMENSION_LABELS, NATURES, NATURE_LABELS } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { NatureBadge, VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addComparisonAction } from "@/app/actions/policy";

export const metadata = { title: "Jurisdiction Comparison Matrix" };

const COLS = ["EU", "UK", "US", "TR"] as const;

export default async function MatrixPage({ searchParams }: { searchParams: Promise<{ j?: string; d?: string }> }) {
  const sp = await searchParams;
  const db = getDb();
  const entries = listComparisonEntries(db);
  const sources = getSourcesByIds(db, entries.flatMap((e) => e.sourceIds));
  const cols = sp.j && (COLS as readonly string[]).includes(sp.j) ? [sp.j] : [...COLS];
  const dims = sp.d && (COMPARISON_DIMENSIONS as readonly string[]).includes(sp.d) ? [sp.d as (typeof COMPARISON_DIMENSIONS)[number]] : [...COMPARISON_DIMENSIONS];
  const intl = entries.filter((e) => !(COLS as readonly string[]).includes(e.jurisdiction));
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/policy" className="link">Policy Observatory</Link>}
        title="Jurisdiction comparison matrix"
        subtitle="Each cell is one sourced claim, labelled as law in force, proposal, guidance or this project's interpretation, with its verification status. An empty cell means nothing has been recorded — not that the jurisdiction is silent."
      />
      <form className="mb-4 flex flex-wrap gap-2" aria-label="Filter matrix">
        <select name="j" defaultValue={sp.j ?? ""} className="input w-auto" aria-label="Jurisdiction">
          <option value="">All four jurisdictions</option>
          {COLS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select name="d" defaultValue={sp.d ?? ""} className="input w-auto" aria-label="Dimension">
          <option value="">All dimensions</option>
          {COMPARISON_DIMENSIONS.map((d) => <option key={d} value={d}>{DIMENSION_LABELS[d]}</option>)}
        </select>
        <button className="btn" type="submit">Apply</button>
      </form>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">{NATURES.map((n) => <NatureBadge key={n} nature={n} />)}</div>
      <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
        <table className="table min-w-[900px]" data-testid="matrix-table">
          <thead>
            <tr>
              <th className="w-44">Dimension</th>
              {cols.map((c) => <th key={c}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {dims.map((d) => (
              <tr key={d}>
                <th scope="row" className="!text-xs">{DIMENSION_LABELS[d]}</th>
                {cols.map((c) => {
                  const cell = entries.filter((e) => e.jurisdiction === c && e.dimension === d);
                  return (
                    <td key={c} className="min-w-56">
                      {cell.length === 0 ? <span className="text-xs text-muted">No entry recorded.</span> : null}
                      {cell.map((e) => (
                        <div key={e.id} className="mb-2">
                          <div className="mb-1 flex flex-wrap gap-1"><NatureBadge nature={e.nature} /><VerificationBadge status={e.verificationStatus} /></div>
                          <p className="text-sm">{e.summary}</p>
                          <div className="mt-1 text-xs text-muted">
                            Sources:{" "}
                            {e.sourceIds.map((id, i) => (
                              <span key={id}>
                                {i ? "; " : ""}
                                <Link className="link" href={`/library/${id}`}>{sources.get(id)?.title.slice(0, 40) ?? id}</Link>
                              </span>
                            ))}{" "}
                            · as of {e.asOf}
                          </div>
                        </div>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {intl.length ? (
        <Section title="International and Council of Europe entries">
          <ul className="space-y-2">
            {intl.map((e) => (
              <li key={e.id} className="card text-sm">
                <div className="mb-1 flex gap-1"><NatureBadge nature={e.nature} /><VerificationBadge status={e.verificationStatus} /> <span className="text-xs text-muted">{e.jurisdiction} · {DIMENSION_LABELS[e.dimension as keyof typeof DIMENSION_LABELS]}</span></div>
                {e.summary}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <Section title="Add a comparison entry">
        <ActionForm action={addComparisonAction} className="grid max-w-3xl gap-2 md:grid-cols-3">
          <select name="jurisdiction" className="input" aria-label="Jurisdiction">{[...COLS, "INTL", "COE"].map((c) => <option key={c}>{c}</option>)}</select>
          <select name="dimension" className="input" aria-label="Dimension">{COMPARISON_DIMENSIONS.map((d) => <option key={d} value={d}>{DIMENSION_LABELS[d]}</option>)}</select>
          <select name="nature" className="input" aria-label="Nature">{NATURES.map((n) => <option key={n} value={n}>{NATURE_LABELS[n]}</option>)}</select>
          <textarea name="summary" rows={3} className="input md:col-span-3" placeholder="One claim, stated precisely" aria-label="Summary" required />
          <select name="sourceIds" multiple size={6} className="input md:col-span-3" aria-label="Supporting sources (select one or more)">
            {listSources(db).map((s) => <option key={s.id} value={s.id}>[{s.verificationStatus}] {s.title.slice(0, 100)}</option>)}
          </select>
          <div><SubmitButton>Add entry (UNVERIFIED)</SubmitButton></div>
        </ActionForm>
      </Section>
    </div>
  );
}
