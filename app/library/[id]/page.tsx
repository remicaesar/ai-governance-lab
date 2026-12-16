import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { resolveWorkspace } from "@/lib/db/workspace";
import {
  getSource,
  listAnnotations,
  listCitations,
  listReferenceChanges,
  listVerificationHistory,
  snapshotDrift,
} from "@/lib/services/library";
import { listChecks, listReviewItems, readCheckDiff, sourceFreshness } from "@/lib/services/source-checks";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { FETCH_RECIPES, FETCH_RECIPE_LABELS, FETCH_TARGET_HINTS, LICENCE_CLASSES, LICENCE_LABELS } from "@/lib/sources/recipes";
import { MANUAL_OUTCOMES, MANUAL_OUTCOME_LABELS } from "@/lib/validation/source-checks";
import { OutcomeBadge, ReviewItems, WarningList } from "@/components/library/Freshness";
import { listProvisionChecks } from "@/lib/services/provisions";
import { pendingReferenceUpdates } from "@/lib/services/reference-data";
import { getAllLessons, lessonSourceIds } from "@/lib/content/curriculum";
import {
  JURISDICTIONS,
  JURISDICTION_LABELS,
  SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  VERIFICATION_DEFINITIONS,
  VERIFICATION_METHOD_LABELS,
  VERIFICATION_STATUSES,
  VERIFICATION_LABELS,
  subJurisdictionLabel,
  type Jurisdiction,
  type SourceType,
  type VerificationMethod,
} from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { VerificationBadge, Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { ChangeTable } from "@/components/library/ChangeTable";
import {
  addAnnotationAction,
  addCitationAction,
  decideReferenceUpdateAction,
  recordManualCheckAction,
  recordVerificationAction,
  refreshSnapshotAction,
  updateSourceMetadataAction,
  updateSourceNotesAction,
} from "@/app/actions/library";

const ACTION_LABELS: Record<string, string> = {
  edit: "Metadata edited",
  reference_insert: "Added from reference data",
  reference_update: "Reference update applied",
  reference_accepted: "Reference version accepted",
  snapshot_refresh: "Matter snapshot refreshed",
};

export default async function SourcePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string }> }) {
  const { id } = await params;
  const { ws: wsParam } = await searchParams;
  const db = getDb();
  const s = getSource(db, id);
  if (!s) notFound();
  const fresh = sourceFreshness(db, id)!;
  const warnings = fresh.warnings;
  const sourceChecks = listChecks(db, id);
  const reviewItems = listReviewItems(db, { sourceId: id });
  const cacheDir = resolveDataLocation().cacheDir;
  const recipe = fresh.recipe;
  const annotations = listAnnotations(db, id);
  const ws = await resolveWorkspace(wsParam).catch(() => resolveWorkspace());
  const matterCopy = ws.kind === "matter" ? getSource(ws.db, id) : null;
  const matterAnnotations = matterCopy ? listAnnotations(ws.db, id) : [];
  const drift = ws.kind === "matter" && matterCopy ? (snapshotDrift(ws.db, db, [id])[0] ?? null) : null;
  const matterHistory = ws.kind === "matter" && matterCopy ? listReferenceChanges(ws.db, "source", id) : [];
  const citations = listCitations(db, id);
  const checks = listProvisionChecks(db, id);
  const history = listVerificationHistory(db, id);
  const changes = listReferenceChanges(db, "source", id);
  const pending = pendingReferenceUpdates(db, undefined, { entity: "source", key: id })[0] ?? null;
  const lessons = getAllLessons().filter((l) => lessonSourceIds(l).includes(id));
  const meta: [string, React.ReactNode][] = [
    ["Issuing authority / author", s.authority],
    ["Jurisdiction", JURISDICTION_LABELS[s.jurisdiction as Jurisdiction] ?? s.jurisdiction],
    ["Sub-jurisdiction", s.subJurisdiction ? subJurisdictionLabel(s.subJurisdiction) : "—"],
    ["Source type", SOURCE_TYPE_LABELS[s.sourceType as SourceType] ?? s.sourceType],
    ["Legal status", s.legalStatus],
    ["Publication date", s.publicationDate ?? "—"],
    ["Effective / application date", s.effectiveDate ?? "—"],
    ["Last verified", s.lastVerifiedDate ?? "never"],
    [
      "Last checked",
      fresh.lastChecked ? (
        <span data-testid="last-checked">
          {fresh.lastChecked.checkedAt.slice(0, 10)} <OutcomeBadge outcome={fresh.lastChecked.outcome} /> <span className="text-xs text-muted">({fresh.lastChecked.origin === "reference" ? "carried in from reference data" : fresh.lastChecked.origin})</span>
        </span>
      ) : (
        <span data-testid="last-checked">never</span>
      ),
    ],
    ["Next check due", `${fresh.nextDue} (every ${fresh.cadenceDays} days${recipe.recipe === "manual" ? ", by hand" : ""})`],
    ["Fetch recipe", `${FETCH_RECIPE_LABELS[recipe.recipe]}${recipe.target ? ` — ${recipe.target}` : ""}${recipe.derived ? " (derived from the URL)" : recipe.origin === "user" ? " (set in the app)" : recipe.origin === "seed" ? " (reference data)" : ""}`],
    ["Licence class", LICENCE_LABELS[recipe.licence]],
    ["Verified by", s.verifiedBy ?? "—"],
    ["Re-verification interval", `${s.reviewIntervalMonths} months`],
    ["Source URL", s.url ? <a className="link break-all" href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a> : "—"],
    ["Local file", s.localFile ?? "—"],
    ["Subjects", s.subjects.length ? s.subjects.join(", ") : "—"],
    ["Related provisions", s.provisions.length ? s.provisions.join("; ") : "—"],
    ["Origin / provenance", `${s.origin}${s.provenance ? ` — ${s.provenance}` : ""}`],
    ...(s.origin === "seed" ? ([["Reference revision", s.seedRev === null ? "not yet tracked" : s.seedRev === 0 ? "edited before revisions were tracked" : `rev ${s.seedRev}`]] as [string, React.ReactNode][]) : []),
  ];
  return (
    <div>
      <PageHeader eyebrow={<Link href="/library" className="link">Library</Link>} title={s.title} actions={<VerificationBadge status={s.verificationStatus} />} />
      {warnings.length ? (
        <div className="notice-warn mb-6" role="alert">
          <WarningList warnings={warnings} />
        </div>
      ) : null}
      {pending ? (
        <section className="notice-warn mb-6" data-testid="reference-update">
          <p className="mb-2">
            {pending.refused ? (
              <>
                <strong>Newer reference version refused</strong> (rev {pending.toRev}; this record holds rev {pending.fromRev}). {pending.refused} The differences:
              </>
            ) : (
              <>
                <strong>Newer reference version available</strong> (rev {pending.toRev}; this record holds {pending.fromRev === 0 ? "a version edited before revisions were tracked" : `rev ${pending.fromRev} with local edits`}). It was not applied because the record was edited here. Review the differences:
              </>
            )}
          </p>
          <ChangeTable changes={pending.changes} fromLabel="This record" toLabel={`Reference rev ${pending.toRev}`} testId="reference-diff" />
          {pending.refused ? null : (
            <div className="mt-2 flex flex-wrap gap-2">
              <ActionForm action={decideReferenceUpdateAction}>
                <input type="hidden" name="entity" value="source" />
                <input type="hidden" name="key" value={s.id} />
                <SubmitButton>Accept the reference version</SubmitButton>
              </ActionForm>
            </div>
          )}
        </section>
      ) : null}
      {drift && ws.kind === "matter" ? (
        <section className="notice-warn mb-6" data-testid="snapshot-drift">
          <p className="mb-2">
            Matter <strong>{ws.info.name}</strong> holds its own copy of this source, which differs from the study library. Obligations in the matter rest on the matter&apos;s copy until you refresh it.
          </p>
          <ChangeTable changes={drift.changes} fromLabel="Matter copy" toLabel="Study library" testId="snapshot-diff" />
          {ws.readOnly ? (
            <p className="mt-2 text-sm">The matter is closed; reopen it to refresh its copy.</p>
          ) : (
            <ActionForm action={refreshSnapshotAction} className="mt-2">
              <input type="hidden" name="ws" value={ws.key} />
              <input type="hidden" name="sourceId" value={s.id} />
              <SubmitButton>Refresh the matter&apos;s copy</SubmitButton>
            </ActionForm>
          )}
        </section>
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
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium">Edit metadata</summary>
              <p className="my-2 text-xs text-muted">Edits are recorded in the record history below. They never change the verification status; record a verification for that. {s.origin === "seed" ? "Editing a reference record means later reference updates are offered for review instead of being applied automatically." : ""}</p>
              <ActionForm action={updateSourceMetadataAction} className="grid gap-2 md:grid-cols-2">
                <input type="hidden" name="id" value={s.id} />
                <Field name="title" label="Title" value={s.title} wide />
                <Field name="authority" label="Issuing authority or author" value={s.authority} />
                <div>
                  <label className="label" htmlFor="meta-jurisdiction">Jurisdiction</label>
                  <select id="meta-jurisdiction" name="jurisdiction" className="input" defaultValue={s.jurisdiction}>
                    {JURISDICTIONS.map((j) => <option key={j} value={j}>{JURISDICTION_LABELS[j]}</option>)}
                  </select>
                </div>
                <Field name="subJurisdiction" label="Sub-jurisdiction (e.g. US-CO)" value={s.subJurisdiction ?? ""} />
                <div>
                  <label className="label" htmlFor="meta-sourceType">Source type</label>
                  <select id="meta-sourceType" name="sourceType" className="input" defaultValue={s.sourceType}>
                    {SOURCE_TYPES.map((t) => <option key={t} value={t}>{SOURCE_TYPE_LABELS[t]}</option>)}
                  </select>
                </div>
                <Field name="legalStatus" label="Legal status" value={s.legalStatus} />
                <Field name="publicationDate" label="Publication date (YYYY[-MM[-DD]])" value={s.publicationDate ?? ""} />
                <Field name="effectiveDate" label="Effective / application date" value={s.effectiveDate ?? ""} />
                <Field name="url" label="Source URL (http/https)" value={s.url ?? ""} />
                <Field name="reviewIntervalMonths" label="Re-verify every (months)" value={String(s.reviewIntervalMonths)} />
                <Field name="subjects" label="Subject tags (comma-separated)" value={s.subjects.join(", ")} />
                <Field name="provisions" label="Related provisions (separate with ;)" value={s.provisions.join("; ")} wide />
                <div>
                  <label className="label" htmlFor="meta-fetchRecipe">Fetch recipe (source refresh)</label>
                  <select id="meta-fetchRecipe" name="fetchRecipe" className="input" defaultValue={s.fetchRecipe ?? ""}>
                    <option value="">Derive from the URL</option>
                    {FETCH_RECIPES.map((r) => <option key={r} value={r}>{r} — {FETCH_TARGET_HINTS[r]}</option>)}
                  </select>
                </div>
                <Field name="fetchTarget" label="Recipe target (CELEX, document number, path or URL)" value={s.fetchTarget ?? ""} />
                <div className="md:col-span-2">
                  <label className="label" htmlFor="meta-licenceClass">Licence class</label>
                  <select id="meta-licenceClass" name="licenceClass" className="input" defaultValue={s.licenceClass === "open" ? "open" : "metadata-only"}>
                    {LICENCE_CLASSES.map((l) => <option key={l} value={l}>{LICENCE_LABELS[l]}</option>)}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <SubmitButton primary={false}>Save metadata</SubmitButton>
                </div>
              </ActionForm>
            </details>
          </Section>
          <Section title="Verification record">
            <div className="card text-sm">
              <p>
                <VerificationBadge status={s.verificationStatus} /> <span className="text-muted">{VERIFICATION_DEFINITIONS[s.verificationStatus as keyof typeof VERIFICATION_DEFINITIONS]}</span>
              </p>
              <p className="mt-2 whitespace-pre-wrap">{s.verificationNotes || "No verification note recorded."}</p>
            </div>
          </Section>
          <Section title={`Provision checks (${checks.length})`}>
            <p className="mb-2 text-xs text-muted">
              An obligation citing this source is VERIFIED only when the source is VERIFIED and every provision it cites falls under a VERIFIED check here (a check for Art. 26 covers Art. 26(1); one for Art. 26(1) does not cover Art. 26). The weakest check that covers a provision decides: a weaker check on a part lowers the whole, and a narrower check cannot lift a weaker check recorded on its parent — re-record the parent instead. A provision qualified by another instrument (&quot;AI Act Art. 4&quot; on an amending regulation) needs a check for that instrument.
            </p>
            {checks.length ? (
              <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
                <table className="table text-sm" data-testid="provision-checks">
                  <thead>
                    <tr>
                      <th>Provision</th>
                      <th>Status</th>
                      <th>Checked</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((k) => (
                      <tr key={k.id}>
                        <td className="whitespace-nowrap">{k.provision}</td>
                        <td><VerificationBadge status={k.status} /></td>
                        <td className="text-xs">{[k.verifiedDate, k.verifiedBy].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="text-xs">{k.note || "See the verification note."}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">No provision has been checked on this record, so no obligation citing it can rest on a verified provision.</p>
            )}
          </Section>
          <Section title={`Verification history (${history.length})`}>
            {history.length ? (
              <ol className="space-y-2" data-testid="verification-history">
                {history.map((h) => (
                  <li key={h.id} className="card text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerificationBadge status={h.status} />
                      <span className="text-xs text-muted">
                        {h.verifiedDate ?? h.createdAt.slice(0, 10)} · {h.verifiedBy ?? "no verifier recorded"} · {VERIFICATION_METHOD_LABELS[h.method as VerificationMethod] ?? h.method}
                      </span>
                      <Pill>{h.scope === "provisions" ? "provisions only" : "whole record"}</Pill>
                    </div>
                    {h.provisions.length ? <p className="mt-1 text-xs">Provisions: {h.provisions.join(", ")}</p> : null}
                    <p className="mt-1 whitespace-pre-wrap text-xs">{h.note || "No note."}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">No verification decision recorded yet.</p>
            )}
          </Section>
          <Section title={`Review items (${reviewItems.filter((i) => i.status === "open").length} open)`}>
            <p className="mb-2 text-xs text-muted">Raised by the source refresh when the text or a verified provision changed, or a check failed. Resolving one records why; it never changes the verification status.</p>
            <ReviewItems items={reviewItems} />
          </Section>
          <Section title={`Source checks (${sourceChecks.length})`}>
            <p className="mb-2 text-xs text-muted">
              Every check by <code>npm run sources:refresh</code>, by hand, or carried in from reference data. A check records what the endpoint returned (a block page counts as blocked, not as a reading) and hashes of the normalised text and of each verified provision. It never changes a status. Diffs are kept only for open-licence texts, in the local cache.
            </p>
            {sourceChecks.length ? (
              <div className="overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
                <table className="table text-xs" data-testid="source-checks">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>By</th>
                      <th>Outcome</th>
                      <th>HTTP</th>
                      <th>Provisions</th>
                      <th>Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sourceChecks.map((c) => {
                      const diff = c.diffSummary && c.outcome === "changed" ? readCheckDiff(cacheDir, s.id, c, sourceChecks) : null;
                      const located = Object.values(c.provisionHashes).filter(Boolean).length;
                      const total = Object.keys(c.provisionHashes).length;
                      return (
                        <tr key={c.id}>
                          <td className="whitespace-nowrap">{c.checkedAt.slice(0, 16).replace("T", " ")}</td>
                          <td className="whitespace-nowrap">
                            {c.origin === "manual" ? `${c.checkedBy ?? "—"} (manual)` : c.origin === "reference" ? "reference data" : "refresh"}
                            <div className="text-muted">{c.recipe}</div>
                          </td>
                          <td><OutcomeBadge outcome={c.outcome} /></td>
                          <td>{c.httpStatus ?? "—"}</td>
                          <td className="whitespace-nowrap">{total ? `${located}/${total} located` : "—"}</td>
                          <td className="min-w-64">
                            {c.endpoint ? <div className="break-all text-muted">{c.endpoint}</div> : null}
                            {c.diffSummary ? <div>{c.diffSummary}</div> : null}
                            {c.detail ? <div className="whitespace-pre-wrap">{c.detail}</div> : null}
                            {c.documentHash ? <div className="font-mono text-muted" title={c.documentHash}>sha256 {c.documentHash.slice(0, 12)}…</div> : null}
                            {diff ? (
                              <details className="mt-1">
                                <summary className="cursor-pointer">Show diff</summary>
                                <pre className="mt-1 max-h-96 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2 text-[11px]" data-testid={`diff-${c.id}`}>{diff}</pre>
                              </details>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">Never checked. Run <code>npm run sources:refresh -- --ids {s.id}</code>{recipe.recipe === "manual" ? ", or record a manual check" : ""}.</p>
            )}
          </Section>
          <Section title={`Record history (${changes.length})`}>
            {changes.length ? (
              <ol className="space-y-2" data-testid="record-history">
                {changes.map((c) => (
                  <li key={c.id} className="card text-sm">
                    <div className="text-xs text-muted">
                      {c.createdAt.slice(0, 16).replace("T", " ")} · {ACTION_LABELS[c.action] ?? c.action}
                      {c.actor ? ` · ${c.actor}` : ""}
                    </div>
                    {c.note ? <p className="mt-1 text-xs">{c.note}</p> : null}
                    {c.changes.length ? <div className="mt-1"><ChangeTable changes={c.changes} fromLabel="Before" toLabel="After" /></div> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">No metadata edits or reference updates recorded.</p>
            )}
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
              {matterHistory.length ? (
                <>
                  <h3 className="h3 mb-1">Matter copy history</h3>
                  <ol className="space-y-2" data-testid="matter-record-history">
                    {matterHistory.map((c) => (
                      <li key={c.id} className="card text-xs">
                        {c.createdAt.slice(0, 16).replace("T", " ")} · {ACTION_LABELS[c.action] ?? c.action}
                        {c.actor ? ` · ${c.actor}` : ""} — {c.changes.length} change(s). {c.note}
                      </li>
                    ))}
                  </ol>
                </>
              ) : null}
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
              <div className="mb-3 overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
              <table className="table">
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
              </div>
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
          <Section title="Record a manual check">
            <p className="mb-2 text-xs text-muted">For a source the refresh cannot read (recipe: manual), or any source you looked at yourself. It adds a check to the history{recipe.recipe === "manual" ? " and clears the manual-check reminder" : ""}; it does not change the status.</p>
            <ActionForm action={recordManualCheckAction} className="space-y-2">
              <input type="hidden" name="sourceId" value={s.id} />
              <label className="label" htmlFor="mc-outcome">What you found</label>
              <select id="mc-outcome" name="outcome" className="input" defaultValue="unchanged">
                {MANUAL_OUTCOMES.map((o) => <option key={o} value={o}>{MANUAL_OUTCOME_LABELS[o]}</option>)}
              </select>
              <label className="label" htmlFor="mc-note">What you looked at</label>
              <textarea id="mc-note" name="note" rows={3} className="input" placeholder="e.g. Opened the bill page on …; no new version or amendment listed." />
              <label className="label" htmlFor="mc-by">Checked by</label>
              <input id="mc-by" name="checkedBy" className="input" placeholder="Your name" />
              <SubmitButton primary={false}>Record manual check</SubmitButton>
            </ActionForm>
          </Section>
          <Section title="Record a verification">
            <p className="mb-2 text-xs text-muted">Record what you checked against an authoritative copy. Every decision is kept in the history. VERIFIED requires a note and a verifier name. <Pill>never automatic</Pill></p>
            <ActionForm action={recordVerificationAction} className="space-y-2">
              <input type="hidden" name="id" value={s.id} />
              <label className="label" htmlFor="vscope">Applies to</label>
              <select id="vscope" name="scope" className="input" defaultValue="source">
                <option value="source">The whole record (sets its status)</option>
                <option value="provisions">Only the provisions listed (record status unchanged)</option>
              </select>
              <label className="label" htmlFor="vs">Status</label>
              <select id="vs" name="verificationStatus" className="input" defaultValue={s.verificationStatus}>
                {VERIFICATION_STATUSES.map((v) => <option key={v} value={v}>{VERIFICATION_LABELS[v]}</option>)}
              </select>
              <label className="label" htmlFor="vp">Provisions checked</label>
              <input id="vp" name="provisions" className="input" placeholder="e.g. Art. 22(1)-(4); Art. 99(2)" />
              <label className="label" htmlFor="vn">What was checked</label>
              <textarea id="vn" name="verificationNotes" rows={4} className="input" defaultValue="" placeholder="e.g. Read Art. 26 in the consolidated text on EUR-Lex (version of …); confirmed …" />
              <label className="label" htmlFor="vb">Verified by</label>
              <input id="vb" name="verifiedBy" className="input" placeholder="Your name" />
              <label className="label" htmlFor="vm">Method</label>
              <select id="vm" name="method" className="input" defaultValue="manual">
                <option value="manual">{VERIFICATION_METHOD_LABELS.manual}</option>
                <option value="agent">{VERIFICATION_METHOD_LABELS.agent}</option>
              </select>
              <SubmitButton>Record verification</SubmitButton>
            </ActionForm>
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Field({ name, label, value, wide }: { name: string; label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "md:col-span-2" : undefined}>
      <label className="label" htmlFor={`meta-${name}`}>{label}</label>
      <input id={`meta-${name}`} name={name} className="input" defaultValue={value} />
    </div>
  );
}
