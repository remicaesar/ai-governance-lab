import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { resolveWorkspace } from "@/lib/db/workspace";
import { getSource, listAnnotations, listCitations, stalenessWarnings } from "@/lib/services/library";
import { getAllLessons, lessonSourceIds } from "@/lib/content/curriculum";
import { JURISDICTION_LABELS, SOURCE_TYPE_LABELS, VERIFICATION_DEFINITIONS, VERIFICATION_STATUSES, VERIFICATION_LABELS, type Jurisdiction, type SourceType } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { VerificationBadge, Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addAnnotationAction, addCitationAction, setVerificationAction, updateSourceNotesAction } from "@/app/actions/library";

export default async function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const s = getSource(db, id);
  if (!s) notFound();
  const warnings = stalenessWarnings(s);
  const annotations = listAnnotations(db, id);
  const ws = await resolveWorkspace();
  const matterAnnotations = ws.kind === "matter" && getSource(ws.db, id) ? listAnnotations(ws.db, id) : [];
  const citations = listCitations(db, id);
  const lessons = getAllLessons().filter((l) => lessonSourceIds(l).includes(id));
  const meta: [string, React.ReactNode][] = [
    ["Issuing authority / author", s.authority],
    ["Jurisdiction", JURISDICTION_LABELS[s.jurisdiction as Jurisdiction] ?? s.jurisdiction],
    ["Source type", SOURCE_TYPE_LABELS[s.sourceType as SourceType] ?? s.sourceType],
    ["Legal status", s.legalStatus],
    ["Publication date", s.publicationDate ?? "—"],
    ["Effective / application date", s.effectiveDate ?? "—"],
    ["Last verified", s.lastVerifiedDate ?? "never"],
    ["Verified by", s.verifiedBy ?? "—"],
    ["Re-verification interval", `${s.reviewIntervalMonths} months`],
    ["Source URL", s.url ? <a className="link break-all" href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a> : "—"],
    ["Local file", s.localFile ?? "—"],
    ["Subjects", s.subjects.length ? s.subjects.join(", ") : "—"],
    ["Related provisions", s.provisions.length ? s.provisions.join("; ") : "—"],
    ["Origin / provenance", `${s.origin}${s.provenance ? ` — ${s.provenance}` : ""}`],
  ];
  return (
    <div>
      <PageHeader eyebrow={<Link href="/library" className="link">Library</Link>} title={s.title} actions={<VerificationBadge status={s.verificationStatus} />} />
      {warnings.length ? (
        <div className="notice-warn mb-6" role="alert">
          {warnings.map((w) => (
            <p key={w.kind}>⚠ {w.message}</p>
          ))}
        </div>
      ) : null}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          <Section title="Metadata">
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[14rem_1fr]">
              {meta.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="Verification record">
            <div className="card text-sm">
              <p>
                <VerificationBadge status={s.verificationStatus} /> <span className="text-muted">{VERIFICATION_DEFINITIONS[s.verificationStatus as keyof typeof VERIFICATION_DEFINITIONS]}</span>
              </p>
              <p className="mt-2 whitespace-pre-wrap">{s.verificationNotes || "No verification note recorded."}</p>
            </div>
          </Section>
          <Section title="Notes">
            <ActionForm action={updateSourceNotesAction} className="space-y-2">
              <input type="hidden" name="id" value={s.id} />
              <label className="sr-only" htmlFor="src-notes">Notes</label>
              <textarea id="src-notes" name="notes" rows={4} className="input" defaultValue={s.notes} />
              <SubmitButton primary={false}>Save notes</SubmitButton>
            </ActionForm>
          </Section>
          {ws.kind === "matter" ? (
            <Section title={`Matter annotations — ${ws.info.name} (${matterAnnotations.length})`}>
              <p className="mb-2 text-xs text-muted">Stored only in this matter&apos;s file; not visible in the study library or in other matters.</p>
              <ul className="mb-3 space-y-2" data-testid="matter-annotations">
                {matterAnnotations.map((a) => (
                  <li key={a.id} className="card text-sm">
                    {a.locator ? <div className="text-xs font-semibold text-muted">{a.locator}</div> : null}
                    <p className="whitespace-pre-wrap">{a.body}</p>
                    <div className="text-xs text-muted">{a.createdAt.slice(0, 16).replace("T", " ")}</div>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          <Section title={`Annotations (${annotations.length})`}>
            <ul className="mb-3 space-y-2">
              {annotations.map((a) => (
                <li key={a.id} className="card text-sm">
                  {a.locator ? <div className="text-xs font-semibold text-muted">{a.locator}</div> : null}
                  <p className="whitespace-pre-wrap">{a.body}</p>
                  <div className="text-xs text-muted">{a.createdAt.slice(0, 16).replace("T", " ")}</div>
                </li>
              ))}
            </ul>
            <ActionForm action={addAnnotationAction} className="space-y-2">
              <input type="hidden" name="sourceId" value={s.id} />
              {ws.kind === "matter" && !ws.readOnly ? (
                <select name="scope" className="input" aria-label="Where to store the annotation" defaultValue={ws.key}>
                  <option value={ws.key}>This matter only ({ws.info.name})</option>
                  <option value="study">Study library (visible outside the matter)</option>
                </select>
              ) : (
                <input type="hidden" name="scope" value="study" />
              )}
              <input name="locator" className="input" placeholder="Locator (e.g. Art. 6(3), para 47)" aria-label="Locator" />
              <textarea name="body" rows={3} className="input" placeholder="Annotation" aria-label="Annotation" />
              <SubmitButton primary={false}>Add annotation</SubmitButton>
            </ActionForm>
          </Section>
          <Section title={`Citation records (${citations.length})`}>
            {citations.length ? (
              <table className="table mb-3">
                <thead>
                  <tr>
                    <th>Pinpoint</th>
                    <th>Used in</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {citations.map((c) => (
                    <tr key={c.id}>
                      <td>{c.pinpoint || "—"}</td>
                      <td className="text-xs">
                        {c.contextType}: {c.contextId}
                      </td>
                      <td className="text-xs">{c.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mb-3 text-sm text-muted">No citation records yet.</p>
            )}
            <ActionForm action={addCitationAction} className="grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="sourceId" value={s.id} />
              <input name="pinpoint" className="input" placeholder="Pinpoint (Art. 26(5))" aria-label="Pinpoint" />
              <select name="contextType" className="input" aria-label="Context type">
                <option value="written_work">Written work</option>
                <option value="research_project">Research project</option>
                <option value="obligation">Obligation</option>
                <option value="lesson">Lesson</option>
                <option value="other">Other</option>
              </select>
              <input name="contextId" className="input" placeholder="Context id or title" aria-label="Context" />
              <input name="note" className="input" placeholder="Note" aria-label="Note" />
              <div>
                <SubmitButton primary={false}>Record citation</SubmitButton>
              </div>
            </ActionForm>
          </Section>
        </div>
        <aside className="space-y-6">
          <Section title="Linked lessons">
            {lessons.length ? (
              <ul className="space-y-1 text-sm">
                {lessons.map((l) => (
                  <li key={l.slug}>
                    <Link className="link" href={`/academy/lessons/${l.slug}`}>
                      W{l.week}: {l.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Not referenced by any lesson.</p>
            )}
          </Section>
          <Section title="Change verification status">
            <p className="mb-2 text-xs text-muted">Record what you checked against an authoritative copy. VERIFIED requires a note and a verifier name. <Pill>manual only</Pill></p>
            <ActionForm action={setVerificationAction} className="space-y-2">
              <input type="hidden" name="id" value={s.id} />
              <label className="label" htmlFor="vs">Status</label>
              <select id="vs" name="verificationStatus" className="input" defaultValue={s.verificationStatus}>
                {VERIFICATION_STATUSES.map((v) => <option key={v} value={v}>{VERIFICATION_LABELS[v]}</option>)}
              </select>
              <label className="label" htmlFor="vn">What was checked</label>
              <textarea id="vn" name="verificationNotes" rows={4} className="input" defaultValue="" placeholder="e.g. Read Art. 26 in the consolidated text on EUR-Lex (version of …); confirmed …" />
              <label className="label" htmlFor="vb">Verified by</label>
              <input id="vb" name="verifiedBy" className="input" placeholder="Your name" />
              <SubmitButton>Save status</SubmitButton>
            </ActionForm>
          </Section>
        </aside>
      </div>
    </div>
  );
}
