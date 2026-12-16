import Link from "next/link";
import { getDb } from "@/lib/db";
import structure from "@/data/frameworks/eu-ai-act-structure.json";
import { listArticleNotes } from "@/lib/services/artifacts";
import { getSource } from "@/lib/services/library";
import { PageHeader } from "@/components/layout/PageHeader";
import { Pill, VerificationBadge } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addArticleNoteAction } from "@/app/actions/artifacts";

export const metadata = { title: "EU AI Act Explorer" };

/** Application dates by chapter/section per Art. 113 as amended by Reg. (EU) 2026/1744 (checked 2026-11-01). */
function applicationNote(chapter: string, section: string | null, article: string): string {
  if (article === "5") return "2 Feb 2025 (points (ba)-(bb), paras 1a-1b: 2 Dec 2026)";
  if (chapter === "I" || chapter === "II") return "2 Feb 2025";
  if (chapter === "III") {
    const s = section?.split(":")[0];
    if (article === "6") return "Art. 6(1): 2 Aug 2028 (Annex I); Art. 6(2)-(4): 2 Dec 2027 (Annex III); see Art. 113(c)";
    if (s === "1" || s === "2" || s === "3") return "2 Dec 2027 (Annex III systems) / 2 Aug 2028 (Annex I systems)";
    if (s === "4") return "2 Aug 2025";
  }
  if (chapter === "V" || chapter === "VII") return "2 Aug 2025";
  if (chapter === "XII") return article === "101" ? "2 Aug 2026" : "2 Aug 2025";
  if (article === "78") return "2 Aug 2025";
  const n = Number(article.replace(/[a-z]/g, ""));
  if (n >= 102 && n <= 110) return "27 Jul 2026";
  return "2 Aug 2026 (general date)";
}

export default async function ExplorerPage({ searchParams }: { searchParams: Promise<{ q?: string; ch?: string; amended?: string; art?: string }> }) {
  const sp = await searchParams;
  const db = getDb();
  const act = getSource(db, "eu-ai-act-2024-1689");
  const omni = getSource(db, "eu-ai-omnibus-2026-1744");
  const q = (sp.q ?? "").toLowerCase().slice(0, 100);
  const arts = structure.articles.filter(
    (a) => (!sp.ch || a.chapter === sp.ch) && (!sp.amended || a.amendedBy.length > 0) && (!q || a.title.toLowerCase().includes(q) || a.number === q.replace(/^art\.?\s*/, "")),
  );
  const notes = listArticleNotes(db);
  const selected = sp.art ? structure.articles.find((a) => a.number === sp.art) : undefined;
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/artifacts" className="link">Tools & Artifacts</Link>}
        title="EU AI Act Explorer"
        subtitle={
          <>
            Chapter and article headings extracted verbatim from the Official Journal texts of Regulation (EU) 2024/1689 and Regulation (EU) 2026/1744 by <code>scripts/extract-ai-act-structure.ts</code> ({structure.generatedAt}). No provision text is reproduced here — open the authoritative text to read it. Application dates follow Art. 113 as amended.
          </>
        }
        actions={
          <>
            {act ? <VerificationBadge status={act.verificationStatus} /> : null}
            <a className="btn" href="https://eur-lex.europa.eu/eli/reg/2024/1689/oj" target="_blank" rel="noopener noreferrer">AI Act on EUR-Lex</a>
            <a className="btn" href={omni?.url ?? "#"} target="_blank" rel="noopener noreferrer">2026/1744 on EUR-Lex</a>
          </>
        }
      />
      <p className="notice-warn mb-4">{structure.note}</p>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input name="q" defaultValue={sp.q} className="input w-64 max-w-full" placeholder="Search headings or article no." aria-label="Search" />
        <select name="ch" defaultValue={sp.ch ?? ""} className="input w-auto max-w-full" aria-label="Chapter">
          <option value="">All chapters</option>
          {structure.chapters.map((c) => <option key={c.number} value={c.number}>Chapter {c.number}: {c.title}</option>)}
        </select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="amended" value="1" defaultChecked={Boolean(sp.amended)} /> Amended in 2026 only</label>
        <button className="btn" type="submit">Apply</button>
      </form>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
        <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="act-table">
            <thead><tr><th>Art.</th><th>Heading</th><th>Chapter / section</th><th>Applies from</th><th>2026 amendment</th></tr></thead>
            <tbody>
              {arts.map((a) => {
                const n = notes.filter((x) => x.articleRef === a.number).length;
                return (
                  <tr key={a.number}>
                    <td className="font-mono">{a.number}</td>
                    <td>
                      <Link className="link" href={`/tools/ai-act-explorer?art=${a.number}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}${sp.ch ? `&ch=${sp.ch}` : ""}`}>{a.title}</Link>
                      {n ? <span className="ml-1 text-xs text-muted">({n} note{n > 1 ? "s" : ""})</span> : null}
                    </td>
                    <td className="text-xs">{a.chapter}{a.section ? ` · ${a.section}` : ""}</td>
                    <td className="text-xs">{applicationNote(a.chapter, a.section, a.number)}</td>
                    <td className="text-xs">{a.amendedBy.length ? <Pill tone="warn">{a.amendedBy.join(", ")}</Pill> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
          <h2 className="h2 mt-8 mb-2">Articles inserted by Regulation (EU) 2026/1744</h2>
          <ul className="text-sm">{structure.insertedByAmendment.map((a) => <li key={a.number}><span className="font-mono">Art. {a.number}</span> — {a.title}</li>)}</ul>
        </div>
        <aside>
          {selected ? (
            <div className="card sticky top-20 space-y-3">
              <h2 className="h3">Art. {selected.number} — {selected.title}</h2>
              <p className="text-xs text-muted">Chapter {selected.chapter}{selected.section ? `, Section ${selected.section}` : ""}. Applies from: {applicationNote(selected.chapter, selected.section, selected.number)}.</p>
              {selected.amendedBy.length ? <p className="text-xs text-warn">Amended by Reg. (EU) 2026/1744 {selected.amendedBy.join(", ")} — read the amending text.</p> : null}
              <ul className="space-y-2">{notes.filter((x) => x.articleRef === selected.number).map((x) => <li key={x.id} className="border-l-2 border-line pl-2 text-sm whitespace-pre-wrap">{x.body}<div className="text-xs text-muted">{x.createdAt.slice(0, 10)}</div></li>)}</ul>
              <ActionForm action={addArticleNoteAction} className="space-y-2">
                <input type="hidden" name="articleRef" value={selected.number} />
                <label className="label" htmlFor="note">Your note on this article</label>
                <textarea id="note" name="body" rows={4} className="input" />
                <SubmitButton primary={false}>Save note</SubmitButton>
              </ActionForm>
            </div>
          ) : (
            <p className="text-sm text-muted">Select an article to see its application date and add your notes.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
